'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { chargerObjectifEleve } from '@/lib/fil/donnees'
import { CLE_GENERAL, cleBloc, deLEleve, estNonLu } from '@/lib/fil/regles'
import type { BlocFil, CleBloc, MessageFil, ResumeFil } from '@/lib/fil/types'
import { useFil } from '@/lib/fil/useFil'
import { useMarquerLuQuandVisible } from '@/lib/fil/useMarquerLuQuandVisible'
import { useResumes } from '@/lib/fil/useResumes'
import { dateCourte, ListeMessagesFil } from '../components/fil/MessageFil'
import ZoneReponse from '../components/fil/ZoneReponse'
import ExerciceQuestion from './ExerciceQuestion'
import KebabMenu from './KebabMenu'
import type { Feuille } from './types'

// Messagerie de l'admin sur le nouveau fil (drapeau CONVERSATIONS ; sinon
// Messagerie, l'ancienne, intacte). Même structure : liste à gauche, panneau
// à droite ; moins de 768 px : la liste, puis l'élève ouvert en plein écran.
// - Liste « Conversations » (vue fil_resume, useResumes : temps réel limité
//   à une relecture toutes les 2 s, et au retour sur l'onglet) : une ligne
//   par élève, ceux qui attendent d'abord (le plus ancien en haut), puis les
//   autres (le plus récent en haut). Pastille ambre = temps d'attente.
// - Panneau : en-tête (pseudo, objectif), fil en blocs (récent en bas), tous
//   repliés à l'ouverture, panneau défilé tout en bas. Pastille violette sur
//   un bloc replié = il attend une réponse (dernier message de l'élève, sans
//   traite_at). Clic : le bloc se déplie et le panneau défile jusqu'à sa fin
//   (dernier message, zone de réponse juste dessous) ; second clic : replié.
//   Nouveau message reçu : le bloc passe en bas, sans se déplier ; le panneau
//   ne suit que s'il était déjà tout en bas. Bloc déplié :
//   « Voir l'énoncé » (énoncé + correction), « Publier » (cases à cocher,
//   « Publier la sélection »), messages (admin à droite, élève à gauche avec
//   son pseudo ; « Retirer » sous un message publié, ⋮ → Supprimer), zone de
//   réponse sur une ligne. En bas : « Écrire dans Général ».
// - Lu : messages de l'élève marqués lus une fois à l'écran (1 s) ; ne sert
//   plus qu'au « Vu par Vincent » côté élève.
// - « Vu » dans l'en-tête d'un bloc qui attend : fil_marquer_vu sur tout le
//   fil de l'élève ; la ligne quitte « à répondre », le bloc se replie. Si
//   l'élève réécrit, il revient en attente.

const AMBRE = { fond: '#FEF3C7', texte: '#92400E' }

function initiales(nom: string): string {
  const mots = nom.replace(/^@/, '').split(/\s+/).filter(Boolean)
  return ((mots[0]?.[0] ?? '') + (mots[1]?.[0] ?? '')).toUpperCase() || '?'
}

// Attente compacte : « 12 min », « 3 h », « 2 j ».
function attente(iso: string): string {
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} j`
}

// Attendent d'abord, du plus ancien au plus récent ; puis les autres, du plus
// récent au plus ancien.
function trier(resumes: ResumeFil[]): ResumeFil[] {
  return [...resumes].sort((a, b) => {
    if (a.attendReponse !== b.attendReponse) return a.attendReponse ? -1 : 1
    return a.attendReponse ? a.dernierAt.localeCompare(b.dernierAt) : b.dernierAt.localeCompare(a.dernierAt)
  })
}

export default function MessagerieFil({ feuilles, userId }: { feuilles: Feuille[]; userId: string }) {
  const { resumes, pseudos, pret, erreur, marquerVu } = useResumes(true)
  const [eleveId, setEleveId] = useState<string | null>(null)
  const titres = useMemo(() => new Map(feuilles.map((f) => [f.id, f.titre])), [feuilles])

  // « Livret quatre · Exo 5 », « Exo 5 » sans titre, « Général ».
  const reference = (feuilleId: string | null, numero: number | null): string => {
    if (!feuilleId || numero == null) return 'Général'
    const titre = titres.get(feuilleId)
    return titre ? `${titre} · Exo ${numero}` : `Exo ${numero}`
  }
  const pseudo = (id: string) => pseudos.get(id) ?? 'Élève'

  const liste = useMemo(() => trier(resumes), [resumes])
  const nbARepondre = resumes.filter((r) => r.attendReponse).length

  return (
    <div className="flex h-full">
      <aside
        className={`h-full w-full shrink-0 flex-col border-r border-[#ECECEF] bg-white md:flex md:w-[360px] ${eleveId ? 'hidden' : 'flex'}`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#ECECEF] px-4">
          <h1 className="text-[17px] font-extrabold text-[#1E2233]">Conversations</h1>
          {nbARepondre > 0 && (
            <span className="rounded-full bg-[#F3EEFD] px-2.5 py-1 text-xs font-bold text-[#6D28D9]">{nbARepondre} à répondre</span>
          )}
        </div>
        <ul className="defilement-fin min-h-0 flex-1 overflow-y-auto">
          {!pret && (
            <li className="flex justify-center py-8">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
            </li>
          )}
          {pret && erreur && liste.length === 0 && <li className="px-4 py-6 text-sm text-danger">{erreur}</li>}
          {pret && !erreur && liste.length === 0 && (
            <li className="px-4 py-6 text-sm text-[#5B5D6E]">Aucune conversation pour l’instant.</li>
          )}
          {liste.map((r) => (
            <LigneEleve
              key={r.eleveId}
              resume={r}
              nom={pseudo(r.eleveId)}
              reference={reference(r.dernierFeuilleId, r.dernierNumero)}
              active={r.eleveId === eleveId}
              onOuvrir={() => setEleveId(r.eleveId)}
            />
          ))}
        </ul>
      </aside>

      <section className={`h-full min-w-0 flex-1 flex-col ${eleveId ? 'flex' : 'hidden md:flex'}`}>
        {eleveId ? (
          <PanneauEleve
            key={eleveId}
            eleveId={eleveId}
            nom={pseudo(eleveId)}
            moiId={userId}
            reference={reference}
            onRetour={() => setEleveId(null)}
            onVu={() => marquerVu(eleveId)}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[#F4F2F8] text-sm font-semibold text-[#5B5D6E]">
            Choisis une conversation.
          </div>
        )}
      </section>
    </div>
  )
}

function Rond({ nom, taille = 44 }: { nom: string; taille?: number }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-[#F3EEFD] font-extrabold text-[#6D28D9]"
      style={{ width: taille, height: taille, fontSize: taille * 0.34 }}
    >
      {initiales(nom)}
    </span>
  )
}

function LigneEleve({
  resume: r,
  nom,
  reference,
  active,
  onOuvrir,
}: {
  resume: ResumeFil
  nom: string
  reference: string
  active: boolean
  onOuvrir: () => void
}) {
  const texte = r.dernierContenu.replace(/\s+/g, ' ').trim() || (r.dernierAPhoto ? 'Photo' : '')
  const deVous = r.dernierAuteurId !== r.eleveId
  return (
    <li>
      <button
        type="button"
        onClick={onOuvrir}
        aria-current={active ? 'true' : undefined}
        className={`flex w-full items-center gap-3 border-b border-[#ECECEF] px-3.5 py-3 text-left ${active ? 'bg-[#F4F2F8]' : 'hover:bg-[#FAFAFA]'}`}
      >
        <Rond nom={nom} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#1E2233]">{nom}</span>
            {r.attendReponse ? (
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold"
                style={{ background: AMBRE.fond, color: AMBRE.texte }}
                title="Attend une réponse depuis"
              >
                {attente(r.dernierAt)}
              </span>
            ) : (
              <span className="shrink-0 text-xs text-[#5B5D6E]">{dateCourte(r.dernierAt)}</span>
            )}
          </span>
          <span className="block truncate text-xs font-bold text-[#6D28D9]">{reference}</span>
          <span className="mt-0.5 block truncate text-[13px] text-[#5B5D6E]">
            {deVous ? 'Vous : ' : ''}
            {texte}
          </span>
        </span>
      </button>
    </li>
  )
}

function PanneauEleve({
  eleveId,
  nom,
  moiId,
  reference,
  onRetour,
  onVu,
}: {
  eleveId: string
  nom: string
  moiId: string
  reference: (feuilleId: string | null, numero: number | null) => string
  onRetour: () => void
  // Après « Vu » : la ligne de l'élève quitte « à répondre ».
  onVu: () => void
}) {
  const fil = useFil(eleveId, moiId)
  const refLu = useMarquerLuQuandVisible(fil.marquerLus)
  const zoneRef = useRef<HTMLDivElement>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  // Objectif de l'élève (parcours, date d'examen).
  const [objectif, setObjectif] = useState<string | null>(null)
  useEffect(() => {
    let annule = false
    chargerObjectifEleve(createClient(), eleveId)
      .then((o) => !annule && setObjectif(o))
      .catch(() => {})
    return () => {
      annule = true
    }
  }, [eleveId])

  // Dépliés : au clic seulement (tous repliés à l'ouverture).
  const [ouverts, setOuverts] = useState<Set<CleBloc>>(() => new Set())
  // Bloc dont la fin doit être amenée en bas du panneau (dépliage, envoi).
  const [aMontrer, setAMontrer] = useState<CleBloc | null>(null)
  // Panneau défilé tout en bas (mis à jour au défilement).
  const enBas = useRef(true)

  // Bas du fil à l'ouverture ; ensuite, à chaque nouveau message, seulement
  // si le panneau était déjà tout en bas.
  const nbMessages = fil.messages.length
  const premier = useRef(true)
  useLayoutEffect(() => {
    const el = zoneRef.current
    if (!el || !fil.pret) return
    if (premier.current || enBas.current) el.scrollTop = el.scrollHeight
    premier.current = false
  }, [fil.pret, nbMessages])

  // Fin du bloc à montrer alignée sur le bas du panneau (dernier message et
  // zone de réponse visibles), sans faire défiler la page autour.
  useLayoutEffect(() => {
    const zone = zoneRef.current
    if (!aMontrer || !zone) return
    const bloc = Array.from(zone.querySelectorAll<HTMLElement>('[data-bloc]')).find((e) => e.dataset.bloc === aMontrer)
    if (bloc) zone.scrollTop += bloc.getBoundingClientRect().bottom + 16 - zone.getBoundingClientRect().bottom
    setAMontrer(null)
  }, [aMontrer, fil.blocs])

  function surDefilement() {
    const el = zoneRef.current
    if (el) enBas.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  function basculer(cle: CleBloc) {
    const ouvrir = !ouverts.has(cle)
    setOuverts((o) => {
      const suite = new Set(o)
      if (ouvrir) suite.add(cle)
      else suite.delete(cle)
      return suite
    })
    if (ouvrir) setAMontrer(cle)
  }

  function envoyerDans(feuilleId: string | null, numero: number | null) {
    return (texte: string, images: File[]) => {
      const cle = cleBloc(feuilleId, numero)
      setOuverts((o) => new Set(o).add(cle))
      setAMontrer(cle)
      return fil.envoyer({ feuilleId, numero, contenu: texte, fichiers: images })
    }
  }

  // « Vu » : effet immédiat (ligne, pastille, bloc replié), puis la base.
  async function vu(cle: CleBloc) {
    setErreur(null)
    setOuverts((o) => {
      const suite = new Set(o)
      suite.delete(cle)
      return suite
    })
    onVu()
    setErreur(await fil.marquerVu())
  }

  async function supprimer(m: MessageFil) {
    if (!window.confirm('Supprimer ce message ? Il disparaîtra aussi chez l’élève.')) return
    setErreur(await fil.supprimer(m.id))
  }

  return (
    <div className="flex h-full flex-col bg-[#F4F2F8]">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[#ECECEF] bg-white px-3.5">
        <button
          type="button"
          onClick={onRetour}
          aria-label="Retour aux conversations"
          className="flex h-9 w-9 items-center justify-center rounded-full text-[#1E2233] hover:bg-[#F4F2F8] md:hidden"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <Rond nom={nom} taille={36} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-[#1E2233]">{nom}</span>
          {objectif && <span className="block truncate text-xs text-[#5B5D6E]">{objectif}</span>}
        </span>
      </header>

      <div ref={zoneRef} onScroll={surDefilement} className="defilement-fin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[760px] space-y-2.5 px-4 py-4">
          {erreur && <p className="text-xs text-danger">{erreur}</p>}
          {!fil.pret ? (
            <div className="flex justify-center py-8">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
            </div>
          ) : (
            <>
              {fil.erreur && fil.messages.length === 0 && <p className="text-sm text-danger">{fil.erreur}</p>}
              {fil.blocs.map((b) => (
                <BlocAdmin
                  key={b.cle}
                  bloc={b}
                  titre={reference(b.feuilleId, b.numero)}
                  nom={nom}
                  moiId={moiId}
                  ouvert={ouverts.has(b.cle)}
                  onBasculer={() => basculer(b.cle)}
                  refLu={(m) => (estNonLu(m, moiId) ? refLu(m.id) : undefined)}
                  onReessayer={(m) => m.clientId && fil.reessayer(m.clientId)}
                  envoyer={envoyerDans(b.feuilleId, b.numero)}
                  publier={fil.publier}
                  retirer={fil.retirerPublication}
                  supprimer={supprimer}
                  onVu={() => vu(b.cle)}
                />
              ))}
            </>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-[#ECECEF] bg-white px-4 py-3">
        <div className="mx-auto w-full max-w-[760px]">
          <ZoneReponse userId={moiId} compact placeholder="Écrire dans Général…" envoyer={envoyerDans(null, null)} />
        </div>
      </div>
    </div>
  )
}

function BlocAdmin({
  bloc,
  titre,
  nom,
  moiId,
  ouvert,
  onBasculer,
  refLu,
  onReessayer,
  envoyer,
  publier,
  retirer,
  supprimer,
  onVu,
}: {
  bloc: BlocFil
  titre: string
  nom: string
  moiId: string
  ouvert: boolean
  onBasculer: () => void
  refLu: (m: MessageFil) => ((el: Element | null) => void) | undefined
  onReessayer: (m: MessageFil) => void
  envoyer: (texte: string, images: File[]) => Promise<string | null>
  publier: (ids: string[]) => Promise<string | null>
  retirer: (ids: string[]) => Promise<string | null>
  supprimer: (m: MessageFil) => void
  onVu: () => void
}) {
  const [enonce, setEnonce] = useState(false)
  // Mode publication : messages cochés (null : mode fermé).
  const [selection, setSelection] = useState<Set<string> | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const exercice = bloc.feuilleId && bloc.numero != null ? { feuilleId: bloc.feuilleId, numero: bloc.numero } : null
  const publie = bloc.messages.some((m) => m.publieAt)
  const n = bloc.messages.length

  async function action(f: () => Promise<string | null>) {
    setOccupe(true)
    setErreur(null)
    const e = await f()
    setOccupe(false)
    setErreur(e)
    return e
  }

  async function publierSelection() {
    if (!selection || selection.size === 0) return
    const e = await action(() => publier(Array.from(selection)))
    if (!e) setSelection(null)
  }

  if (!ouvert) {
    return (
      <button
        type="button"
        onClick={onBasculer}
        aria-expanded={false}
        className="flex min-h-[48px] w-full items-center gap-2.5 rounded-[14px] border border-[#ECECEF] bg-white px-3.5 text-left hover:bg-[#FAFAFA]"
      >
        <Chevron ouvert={false} />
        <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#1E2233]">{titre}</span>
        {publie && <IconePublie />}
        {bloc.attendVincent && <span className="h-2 w-2 shrink-0 rounded-full bg-[#6D28D9]" title="Attend une réponse" />}
        <span className="shrink-0 text-xs text-[#6B6D80]">
          {n} message{n > 1 ? 's' : ''} · {dateCourte(bloc.dernierAt)}
        </span>
      </button>
    )
  }

  const confirmes = (m: MessageFil) => m.envoi === 'envoye' && !m.id.startsWith('local:')

  return (
    <section data-bloc={bloc.cle} className="space-y-3 rounded-[14px] border border-[#ECECEF] bg-white px-3.5 pb-3.5 pt-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={onBasculer} aria-expanded className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-left">
          <Chevron ouvert />
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#1E2233]">{titre}</span>
        </button>
        {bloc.attendVincent && (
          <button
            type="button"
            onClick={onVu}
            title="Marquer comme vu, sans répondre"
            className="flex items-center gap-1 text-[13px] font-bold text-[#6B6D80] hover:text-[#1E2233]"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20 6L9 17l-5-5" />
            </svg>
            Vu
          </button>
        )}
        {exercice && (
          <>
            <button type="button" onClick={() => setEnonce((v) => !v)} className="text-[13px] font-bold text-[#6D28D9] hover:underline">
              {enonce ? 'Masquer l’énoncé' : 'Voir l’énoncé'}
            </button>
            {selection === null && (
              <button type="button" onClick={() => setSelection(new Set())} className="text-[13px] font-bold text-[#6D28D9] hover:underline">
                Publier
              </button>
            )}
          </>
        )}
      </div>

      {exercice && enonce && (
        <div className="rounded-xl border border-[#ECECEF] bg-[#FAFAFA] p-3">
          <ExerciceQuestion feuilleId={exercice.feuilleId} numero={exercice.numero} />
        </div>
      )}

      {selection !== null && (
        <p className="text-[13px] text-[#5B5D6E]">Coche les messages à publier sous l’exercice.</p>
      )}

      <ListeMessagesFil
        messages={bloc.messages}
        moiId={moiId}
        nomDe={(m) => (deLEleve(m) ? nom : undefined)}
        refLu={refLu}
        onReessayer={onReessayer}
        extra={(m) => {
          if (!confirmes(m)) return undefined
          const avant =
            selection !== null && !m.publieAt ? (
              <input
                type="checkbox"
                aria-label="Publier ce message"
                checked={selection.has(m.id)}
                onChange={(e) => {
                  const suite = new Set(selection)
                  if (e.target.checked) suite.add(m.id)
                  else suite.delete(m.id)
                  setSelection(suite)
                }}
                className="h-4 w-4 accent-[#6D28D9]"
              />
            ) : undefined
          const outils = (
            <>
              {m.publieAt && (
                <button
                  type="button"
                  disabled={occupe}
                  onClick={() => action(() => retirer([m.id]))}
                  className="font-bold text-[#6D28D9] hover:underline disabled:opacity-50"
                >
                  Retirer
                </button>
              )}
              <KebabMenu
                label="Actions du message"
                align={m.auteurId === moiId ? 'right' : 'left'}
                items={[{ label: 'Supprimer', danger: true, onClick: () => supprimer(m) }]}
                buttonClassName="h-6 w-6"
              />
            </>
          )
          return { avant, outils }
        }}
      />

      {erreur && <p className="text-xs text-danger">{erreur}</p>}

      {selection !== null && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setSelection(null)
              setErreur(null)
            }}
            className="h-9 rounded-full px-4 text-sm font-bold text-[#5B5D6E] hover:bg-[#F4F2F8]"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={occupe || selection.size === 0}
            onClick={publierSelection}
            className="h-9 rounded-full bg-[#6D28D9] px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            Publier la sélection{selection.size > 0 ? ` (${selection.size})` : ''}
          </button>
        </div>
      )}

      {bloc.cle !== CLE_GENERAL && (
        <ZoneReponse userId={moiId} compact placeholder={`Répondre sur Exo ${bloc.numero}…`} envoyer={envoyer} />
      )}
    </section>
  )
}

function Chevron({ ouvert }: { ouvert: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 text-[#6B6D80] transition-transform ${ouvert ? 'rotate-90' : ''}`}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

function IconePublie() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#16784C" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Publié">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}
