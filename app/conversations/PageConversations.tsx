'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { blocDeplie, cleBloc, deLEleve, estNonLu } from '@/lib/fil/regles'
import type { BlocFil, MessageFil } from '@/lib/fil/types'
import { useMarquerLuQuandVisible } from '@/lib/fil/useMarquerLuQuandVisible'
import { useTitresFeuilles } from '@/lib/fil/useTitresFeuilles'
import { useFilContexte } from '../components/FilProvider'
import { useBarreExercice } from '../components/exercice/BarreExerciceProvider'
import { lienExercice, titreExercice } from '../components/exercice/donnees'
import { dateCourte, ListeMessagesFil, TEXTE_DELAI_REPONSE } from '../components/fil/MessageFil'
import ZoneReponse from '../components/fil/ZoneReponse'

// Page Conversations (drapeau CONVERSATIONS) : tout le fil de l'élève
// (FilProvider), en blocs par exercice + Général, le bloc au message le plus
// récent en bas (grouperEnBlocs).
// - Bloc replié : une ligne (référence, « publié », point violet si réponse
//   non lue, « n messages · date ») ; clic : déplié / replié (état local).
// - Ouverture de la page : dépliés selon blocDeplie (réponse non lue, attend
//   Vincent, exercice en cours de l'historique) ; défilement jusqu'à la
//   première réponse non lue, sinon tout en bas.
// - Bloc déplié : « Revoir l'exercice » (lienExercice, comme le bandeau),
//   messages (réponses de Vincent marquées lues quand elles sont à l'écran),
//   zone de réponse sur une ligne rattachée à l'exercice du bloc (pas pour
//   Général : la zone du bas suffit).
// - En bas, fixe : « Écris à Vincent… » → bloc Général. Sous la liste, un
//   espace de 36 px (fondu de 24 px au-dessus de la zone + 12 px de marge) :
//   le dernier bloc n'est jamais caché par le fondu.
// - Après un envoi : bloc déplié, délai de réponse sous le message, amené à
//   l'écran. Nouvelle réponse de Vincent (temps réel) : son bloc se déplie.

const VIOLET = '#6D28D9'

export default function PageConversations({ userId, isAdmin }: { userId: string; isAdmin: boolean }) {
  const fil = useFilContexte()
  const { activer } = fil
  useEffect(() => {
    activer(userId, isAdmin ? 'admin' : null)
  }, [activer, userId, isAdmin])

  // La page elle-même ne défile pas (comme l'écran Exercice).
  useEffect(() => {
    const html = document.documentElement
    const avant = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = avant
    }
  }, [])

  const { lignes, parcours } = useBarreExercice()
  const pret = fil.actif && fil.pret && fil.eleveId === userId
  const titres = useTitresFeuilles(fil.blocs.map((b) => b.feuilleId))
  const refLu = useMarquerLuQuandVisible(fil.marquerLus)
  const zoneRef = useRef<HTMLDivElement>(null)

  const ligneEnCours = lignes.find((l) => l.etat === 'en_cours') ?? null
  const enCours = useMemo(
    () => (ligneEnCours ? { feuilleId: ligneEnCours.feuilleId, numero: ligneEnCours.exo } : null),
    [ligneEnCours],
  )
  const cleEnCours = enCours ? cleBloc(enCours.feuilleId, enCours.numero) : null

  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set())
  const [initialise, setInitialise] = useState(false)
  const vus = useRef(new Set<string>())
  const premierNonLu = useRef<string | null>(null)

  // Ouverture : blocs dépliés selon blocDeplie, première réponse non lue notée.
  useEffect(() => {
    if (!pret || initialise) return
    setOuverts(new Set(fil.blocs.filter((b) => blocDeplie(b, enCours)).map((b) => b.cle)))
    fil.messages.forEach((m) => vus.current.add(m.id))
    premierNonLu.current =
      fil.blocs.flatMap((b) => b.messages).find((m) => estNonLu(m, userId))?.id ?? null
    setInitialise(true)
  }, [pret, initialise, fil.blocs, fil.messages, enCours, userId])

  // Exercice en cours connu après l'ouverture (historique lu plus tard) : déplié.
  useEffect(() => {
    if (!initialise || !cleEnCours) return
    setOuverts((o) => (o.has(cleEnCours) ? o : new Set(o).add(cleEnCours)))
  }, [initialise, cleEnCours])

  // Défilement d'ouverture : première réponse non lue, sinon tout en bas.
  useEffect(() => {
    if (!initialise) return
    requestAnimationFrame(() => {
      const zone = zoneRef.current
      if (!zone) return
      const id = premierNonLu.current
      const el = id ? zone.querySelector(`[data-message-id="${id}"]`) : null
      if (el) el.scrollIntoView({ block: 'center' })
      else zone.scrollTop = zone.scrollHeight
    })
  }, [initialise])

  // Nouvelle réponse de Vincent arrivée en temps réel : son bloc est déplié
  // (il passe tout seul en bas, grouperEnBlocs).
  useEffect(() => {
    if (!initialise) return
    const nouveaux = fil.messages.filter((m) => !vus.current.has(m.id))
    if (nouveaux.length === 0) return
    nouveaux.forEach((m) => vus.current.add(m.id))
    const cles = nouveaux.filter((m) => m.envoi === 'envoye' && m.auteurId !== userId).map((m) => cleBloc(m.feuilleId, m.numero))
    if (cles.length > 0) setOuverts((o) => new Set([...Array.from(o), ...cles]))
  }, [initialise, fil.messages, userId])

  // Après un envoi : délai de réponse sous le bloc, amené à l'écran.
  const [envoye, setEnvoye] = useState<{ cle: string; n: number } | null>(null)
  useEffect(() => {
    if (!envoye) return
    requestAnimationFrame(() =>
      zoneRef.current?.querySelector('[data-note-envoi]')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    )
  }, [envoye])

  async function envoyerDans(feuilleId: string | null, numero: number | null, texte: string, images: File[]) {
    const cle = cleBloc(feuilleId, numero)
    setOuverts((o) => (o.has(cle) ? o : new Set(o).add(cle)))
    // Le message s'affiche tout de suite, son bloc passe en bas : on y va.
    requestAnimationFrame(() => {
      const zone = zoneRef.current
      if (zone) zone.scrollTo({ top: zone.scrollHeight, behavior: 'smooth' })
    })
    const err = await fil.envoyer({ feuilleId, numero, contenu: texte, fichiers: images })
    if (err === null) setEnvoye((e) => ({ cle, n: (e?.n ?? 0) + 1 }))
    return err
  }

  function basculer(cle: string) {
    setOuverts((o) => {
      const s = new Set(o)
      if (s.has(cle)) s.delete(cle)
      else s.add(cle)
      return s
    })
  }

  function titreBloc(b: BlocFil): string {
    if (!b.feuilleId || b.numero == null) return 'Général'
    return [titreExercice(parcours, b.feuilleId, b.numero), titres.get(b.feuilleId)].filter(Boolean).join(' · ')
  }

  let contenu: React.ReactNode
  if (!pret) {
    contenu = fil.erreur ? (
      <p className="py-10 text-center text-[15px] text-danger">{fil.erreur}</p>
    ) : (
      <div className="flex justify-center py-10" aria-label="Chargement">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
      </div>
    )
  } else if (fil.blocs.length === 0) {
    contenu = (
      <p className="py-16 text-center text-[15px] leading-6 text-[#6B6D80]">
        Pose ta première question depuis un exercice, ou écris à Vincent ici.
      </p>
    )
  } else {
    contenu = (
      <div className="space-y-3">
        {fil.blocs.map((b) => (
          <Bloc
            key={b.cle}
            bloc={b}
            titre={titreBloc(b)}
            lien={b.feuilleId && b.numero != null ? lienExercice(lignes, b.feuilleId, b.numero) : null}
            ouvert={ouverts.has(b.cle)}
            onBasculer={() => basculer(b.cle)}
            moiId={userId}
            refLu={(m) => (estNonLu(m, userId) ? refLu(m.id) : undefined)}
            onReessayer={(m) => fil.reessayer(m.clientId)}
            envoyer={(texte, images) => envoyerDans(b.feuilleId, b.numero, texte, images)}
            avecNote={envoye?.cle === b.cle}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#FAFAFA]">
      {/* Place du ☰ de la barre latérale (en surimpression à gauche). */}
      <header className="h-14 shrink-0 pt-[env(safe-area-inset-top)]" />

      <div ref={zoneRef} className="defilement-fin min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <main className="mx-auto w-full max-w-[720px] px-5 pb-9 grand:px-6">
          <div className="mb-6">
            <h1 className="text-[30px] font-extrabold leading-[38px] text-[#1E2233]">Conversations</h1>
            <p className="mt-0.5 text-[15px] text-[#6B6D80]">Vincent te répond en général avant 12h le lendemain.</p>
          </div>
          {contenu}
        </main>
      </div>

      <div className="relative z-10 shrink-0 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-full h-6 bg-gradient-to-t from-[#FAFAFA] to-[#FAFAFA]/0" />
        <div className="relative mx-auto w-full max-w-[720px] px-5 grand:px-6">
          <ZoneReponse
            userId={userId}
            placeholder="Écris à Vincent…"
            envoyer={(texte, images) => envoyerDans(null, null, texte, images)}
          />
        </div>
      </div>
    </div>
  )
}

function Chevron({ ouvert }: { ouvert: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d={ouvert ? 'M6 15l6-6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  )
}

function Bloc({
  bloc,
  titre,
  lien,
  ouvert,
  onBasculer,
  moiId,
  refLu,
  onReessayer,
  envoyer,
  avecNote,
}: {
  bloc: BlocFil
  titre: string
  lien: string | null
  ouvert: boolean
  onBasculer: () => void
  moiId: string
  refLu: (m: MessageFil) => ((el: Element | null) => void) | undefined
  onReessayer: (m: MessageFil) => void
  envoyer: (texte: string, images: File[]) => Promise<string | null>
  avecNote: boolean
}) {
  const publie = bloc.messages.some((m) => m.publieAt)
  const n = bloc.messages.length

  if (!ouvert) {
    return (
      <button
        type="button"
        onClick={onBasculer}
        aria-expanded={false}
        className="flex min-h-[52px] w-full items-center gap-2.5 rounded-[14px] border border-[#ECECEF] bg-white px-3.5 text-left hover:bg-[#FAFAFA]"
      >
        <Chevron ouvert={false} />
        <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#1E2233]">{titre}</span>
        {publie && <MentionPublie />}
        {bloc.nonLus > 0 && (
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: VIOLET }} title="Réponse de Vincent non lue">
            <span className="sr-only">Réponse de Vincent non lue</span>
          </span>
        )}
        <span className="shrink-0 text-xs text-[#6B6D80]">
          {n} message{n > 1 ? 's' : ''} · {dateCourte(bloc.dernierAt)}
        </span>
      </button>
    )
  }

  return (
    <section className="space-y-3 rounded-[14px] border border-[#ECECEF] bg-white px-3.5 pb-3.5 pt-1">
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={onBasculer} aria-expanded className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2.5 text-left">
          <Chevron ouvert />
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#1E2233]">{titre}</span>
        </button>
        {publie && <MentionPublie />}
        {lien && (
          <Link href={lien} className="shrink-0 text-[13px] font-bold text-[#6D28D9] underline-offset-2 hover:underline">
            Revoir l’exercice
          </Link>
        )}
      </div>
      <ListeMessagesFil
        messages={bloc.messages}
        moiId={moiId}
        nomDe={(m) => (deLEleve(m) ? undefined : 'Vincent')}
        refLu={refLu}
        onReessayer={onReessayer}
        afficherVu
      />
      {avecNote && (
        <p data-note-envoi className="text-[13px] leading-5 text-[#6B6D80]">
          {TEXTE_DELAI_REPONSE}
        </p>
      )}
      {/* Général : pas de zone propre, celle du bas de la page y écrit. */}
      {bloc.feuilleId && (
        <ZoneReponse userId={moiId} compact placeholder={`Répondre sur ${titre.split(' · ')[0]}…`} envoyer={envoyer} />
      )}
    </section>
  )
}

function MentionPublie() {
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[#16784C]" title="Publié sous l’exercice">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      publié
    </span>
  )
}
