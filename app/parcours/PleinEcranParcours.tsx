'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import type { GroupeAjoutable, FeuilleAjoutable } from '@/lib/parcours/consolidation'
import type { ChaotiqueFrise, EtapeFrise, Frise } from './frise'
import {
  BORDURE,
  CONSOLIDATION_FOND,
  CONSOLIDATION_TEXTE,
  couleurSegment,
  SARCELLE,
  SARCELLE_FOND,
  TEXTE,
  VIOLET,
  VIOLET_FOND,
} from './couleursFrise'
import { jakarta } from './police'

// Bouton « Plein écran » du bloc Parcours et sa fenêtre « Mon parcours » :
// fenêtre centrée de 390px sur la page assombrie, fermée par la croix, Échap
// ou un clic sur le fond. « Ajouter une feuille » ouvre la liste des feuilles
// ajoutables (groupées par sous-filtre), puis une confirmation : l'ajout est
// enregistré tout de suite (POST /api/parcours/consolidation), définitif, et
// la page est relue (router.refresh). Les étapes ne se déplacent pas.

const STATUT: Record<EtapeFrise['statut'], { texte: string; couleur: string }> = {
  en_cours: { texte: 'En cours', couleur: VIOLET },
  en_pause: { texte: 'En pause', couleur: '#69707D' },
  terminee: { texte: 'Terminée', couleur: '#69707D' },
  a_venir: { texte: 'À venir', couleur: '#69707D' },
}

const LARGEUR_FRISE = 44
const AXE = 11 // left de la ligne de 2px : centre à 12px (ronds de 24px)

const ERREURS: Record<string, string> = {
  parcours_termine: 'Ton parcours est terminé : tu ne peux plus ajouter de feuille.',
  feuille_non_ajoutable: "Cette feuille ne peut plus être ajoutée.",
  deja_ajoutee: 'Cette feuille est déjà dans ton parcours.',
}
const ERREUR_PAR_DEFAUT = 'Une erreur est survenue. Réessaie.'

export type Ajout = {
  groupes: GroupeAjoutable[]
  // Étape que l'élève reprendra après la feuille ajoutée ; null : parcours
  // terminé, ajout impossible.
  reprise: string | null
}

type Vue = { nom: 'frise' } | { nom: 'liste' } | { nom: 'confirmation'; feuille: FeuilleAjoutable }

function exercices(n: number) {
  return `${n} ${n > 1 ? 'exercices' : 'exercice'}`
}

export default function PleinEcranParcours({ frise, ajout }: { frise: Frise; ajout: Ajout }) {
  const [ouvert, setOuvert] = useState(false)
  const declencheur = useRef<HTMLButtonElement>(null)

  return (
    <>
      <button
        ref={declencheur}
        type="button"
        onClick={() => setOuvert(true)}
        className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-2 text-xs text-text-muted transition-colors hover:text-text-secondary"
      >
        <IconeAgrandir />
        Plein écran
      </button>
      {ouvert &&
        createPortal(
          <Fenetre
            frise={frise}
            ajout={ajout}
            onFermer={() => {
              setOuvert(false)
              declencheur.current?.focus()
            }}
          />,
          document.body
        )}
    </>
  )
}

function Fenetre({ frise, ajout, onFermer }: { frise: Frise; ajout: Ajout; onFermer: () => void }) {
  const router = useRouter()
  const titreId = useId()
  const fenetre = useRef<HTMLDivElement>(null)
  const premierFocus = useRef<HTMLButtonElement>(null)
  const [vue, setVue] = useState<Vue>({ nom: 'frise' })
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  // Échap : remonte d'un niveau (confirmation → liste → frise), puis ferme.
  const retour = useRef<() => void>(onFermer)
  retour.current = () => {
    if (envoi) return
    setErreur(null)
    if (vue.nom === 'confirmation') setVue({ nom: 'liste' })
    else if (vue.nom === 'liste') setVue({ nom: 'frise' })
    else onFermer()
  }

  // À chaque vue : focus sur son premier bouton (croix, retour, annuler).
  useEffect(() => {
    premierFocus.current?.focus()
  }, [vue.nom])

  // Échap, focus gardé dans la fenêtre, page figée.
  useEffect(() => {
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        retour.current()
        return
      }
      if (e.key !== 'Tab' || !fenetre.current) return
      const focusables = fenetre.current.querySelectorAll<HTMLElement>('button:not([disabled])')
      if (focusables.length === 0) return
      const premier = focusables[0]
      const dernier = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === premier) {
        e.preventDefault()
        dernier.focus()
      } else if (!e.shiftKey && document.activeElement === dernier) {
        e.preventDefault()
        premier.focus()
      }
    }
    document.addEventListener('keydown', surTouche)
    return () => {
      document.removeEventListener('keydown', surTouche)
      document.body.style.overflow = overflow
    }
  }, [])

  async function ajouter(feuille: FeuilleAjoutable) {
    setEnvoi(true)
    setErreur(null)
    try {
      const reponse = await fetch('/api/parcours/consolidation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feuilleId: feuille.id }),
      })
      if (!reponse.ok) {
        const corps = (await reponse.json().catch(() => null)) as { error?: string } | null
        setErreur(ERREURS[corps?.error ?? ''] ?? ERREUR_PAR_DEFAUT)
        return
      }
      setVue({ nom: 'frise' })
      router.refresh()
    } catch {
      setErreur(ERREUR_PAR_DEFAUT)
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <div
      className={`${jakarta.className} fixed inset-0 z-50 flex items-center justify-center p-4`}
      style={{ background: 'rgba(30,34,51,0.45)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !envoi) onFermer()
      }}
    >
      <div
        ref={fenetre}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titreId}
        className="flex max-h-[min(844px,100%)] w-[390px] max-w-full flex-col overflow-hidden rounded-[20px] border bg-[#FAFAFA]"
        style={{ borderColor: BORDURE, color: TEXTE }}
      >
        {vue.nom === 'frise' && (
          <VueFrise frise={frise} ajout={ajout} titreId={titreId} croix={premierFocus} onFermer={onFermer} onAjouter={() => setVue({ nom: 'liste' })} />
        )}
        {vue.nom === 'liste' && (
          <VueListe
            ajout={ajout}
            titreId={titreId}
            retourRef={premierFocus}
            onRetour={() => setVue({ nom: 'frise' })}
            onChoisir={(feuille) => setVue({ nom: 'confirmation', feuille })}
          />
        )}
        {vue.nom === 'confirmation' && (
          <VueConfirmation
            feuille={vue.feuille}
            reprise={ajout.reprise}
            titreId={titreId}
            annulerRef={premierFocus}
            envoi={envoi}
            erreur={erreur}
            onAnnuler={() => {
              setErreur(null)
              setVue({ nom: 'liste' })
            }}
            onAjouter={() => ajouter(vue.feuille)}
          />
        )}
      </div>
    </div>
  )
}

function BoutonCroix({ refBouton, onClick }: { refBouton: React.RefObject<HTMLButtonElement>; onClick: () => void }) {
  return (
    <button
      ref={refBouton}
      type="button"
      onClick={onClick}
      aria-label="Fermer"
      className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white hover:text-[#1E2233]"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  )
}

function VueFrise({
  frise,
  ajout,
  titreId,
  croix,
  onFermer,
  onAjouter,
}: {
  frise: Frise
  ajout: Ajout
  titreId: string
  croix: React.RefObject<HTMLButtonElement>
  onFermer: () => void
  onAjouter: () => void
}) {
  const { objectif, etapes, termine, chaotiques } = frise
  const versArrivee = couleurSegment('arrivee', termine)
  const bulleId = useId()
  const ajoutImpossible = ajout.reprise === null

  return (
    <>
      {/* En-tête */}
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0">
          <h2 id={titreId} className="text-xl font-bold">
            Mon parcours
          </h2>
          <p className="mt-0.5 truncate text-xs font-semibold uppercase tracking-wide text-text-muted">
            {objectif} · {etapes.length} {etapes.length > 1 ? 'feuilles' : 'feuille'}
          </p>
        </div>
        <BoutonCroix refBouton={croix} onClick={onFermer} />
      </div>

      {/* Frise */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        {/* Feuilles parallèles : piste sarcelle, séparée de la frise. */}
        {chaotiques.length > 0 && (
          <div className="mb-6">
            <p
              className="pb-1 text-xs font-semibold uppercase tracking-wide text-text-muted"
              style={{ marginLeft: LARGEUR_FRISE }}
            >
              En parallèle
            </p>
            <ul>
              {chaotiques.map((c) => (
                <CarteChaotique key={c.id} chaotique={c} />
              ))}
            </ul>
          </div>
        )}

        <ol>
          <li className="flex items-center">
            <div className="relative self-stretch shrink-0" style={{ width: LARGEUR_FRISE }}>
              <span
                aria-hidden
                className="absolute bottom-0 top-1/2 w-[2px]"
                style={{ left: AXE, background: couleurSegment(etapes[0].statut) }}
              />
              <span
                aria-hidden
                className="absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full"
                style={{ background: VIOLET, boxShadow: `0 0 0 5px ${VIOLET_FOND}` }}
              />
            </div>
            <p className="py-2.5 text-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Départ</span>
              <span className="text-text-muted"> · </span>
              <span className="font-semibold">Positionnement</span>
            </p>
          </li>

          {etapes.map((e, i) => (
            <CarteEtape
              key={e.id}
              etape={e}
              segmentBas={etapes[i + 1] ? couleurSegment(etapes[i + 1].statut) : versArrivee}
            />
          ))}

          <li className="flex items-center">
            <div className="relative self-stretch shrink-0" style={{ width: LARGEUR_FRISE }}>
              <span
                aria-hidden
                className="absolute bottom-1/2 top-0 w-[2px]"
                style={{ left: AXE, background: versArrivee }}
              />
              <span
                aria-hidden
                className="absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full border-2 bg-white"
                style={{ borderColor: VIOLET }}
              />
            </div>
            <p className="min-w-0 py-2.5 text-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Arrivée</span>
              <span className="text-text-muted"> · </span>
              <span className="font-semibold">Objectif {objectif}</span>
            </p>
          </li>
        </ol>
      </div>

      {/* Pied : ajout, inactif si le parcours est terminé (aria-disabled, pour
          rester focalisable et montrer l'infobulle au survol comme au clavier). */}
      <div className="border-t px-5 py-4" style={{ borderColor: BORDURE }}>
        <span className="group relative block">
          <button
            type="button"
            aria-disabled={ajoutImpossible || undefined}
            aria-describedby={ajoutImpossible ? bulleId : undefined}
            onClick={ajoutImpossible ? undefined : onAjouter}
            className={`h-12 w-full rounded-xl border bg-white text-sm font-semibold text-[#1E2233] transition-colors ${
              ajoutImpossible ? 'cursor-not-allowed opacity-50' : 'hover:bg-[#F3EEFD]'
            }`}
            style={{ borderColor: BORDURE }}
          >
            + Ajouter une feuille
          </button>
          {ajoutImpossible && (
            <span
              id={bulleId}
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1E2233] px-2 py-1 text-xs font-medium text-white group-focus-within:block group-hover:block"
            >
              Ton parcours est terminé
            </span>
          )}
        </span>
      </div>
    </>
  )
}

function BoutonRetour({ refBouton, onClick }: { refBouton: React.RefObject<HTMLButtonElement>; onClick: () => void }) {
  return (
    <button
      ref={refBouton}
      type="button"
      onClick={onClick}
      aria-label="Retour au parcours"
      className="-ml-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white hover:text-[#1E2233]"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  )
}

function VueListe({
  ajout,
  titreId,
  retourRef,
  onRetour,
  onChoisir,
}: {
  ajout: Ajout
  titreId: string
  retourRef: React.RefObject<HTMLButtonElement>
  onRetour: () => void
  onChoisir: (feuille: FeuilleAjoutable) => void
}) {
  return (
    <>
      <div className="flex items-start gap-1 px-5 pb-3 pt-5">
        <BoutonRetour refBouton={retourRef} onClick={onRetour} />
        <div className="min-w-0">
          <h2 id={titreId} className="text-xl font-bold">
            Ajouter une feuille
          </h2>
          {ajout.reprise && (
            <p className="mt-0.5 text-xs text-text-muted">
              À faire avant de reprendre <span className="font-semibold">{ajout.reprise}</span>
            </p>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        {ajout.groupes.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-muted">Aucune feuille à ajouter pour l&apos;instant.</p>
        ) : (
          <div className="space-y-5">
            {ajout.groupes.map((g) => (
              <section key={g.sousFiltre} aria-label={g.sousFiltre}>
                <h3 className="pb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">{g.sousFiltre}</h3>
                <ul className="overflow-hidden rounded-[14px] border bg-white" style={{ borderColor: BORDURE }}>
                  {g.feuilles.map((f, i) => (
                    <li key={f.id} className={i > 0 ? 'border-t' : undefined} style={{ borderColor: BORDURE }}>
                      <button
                        type="button"
                        onClick={() => onChoisir(f)}
                        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F3EEFD]"
                      >
                        <span className="line-clamp-2 text-sm font-semibold">{f.titre}</span>
                        <span className="shrink-0 text-xs text-text-muted">{exercices(f.volume)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

function VueConfirmation({
  feuille,
  reprise,
  titreId,
  annulerRef,
  envoi,
  erreur,
  onAnnuler,
  onAjouter,
}: {
  feuille: FeuilleAjoutable
  reprise: string | null
  titreId: string
  annulerRef: React.RefObject<HTMLButtonElement>
  envoi: boolean
  erreur: string | null
  onAnnuler: () => void
  onAjouter: () => void
}) {
  return (
    <>
      <div className="px-5 pb-2 pt-6">
        <h2 id={titreId} className="text-xl font-bold">
          {feuille.titre}
        </h2>
      </div>
      <div className="space-y-3 px-5 pb-5">
        <p className="text-sm leading-relaxed text-text-secondary">
          Cette feuille de {exercices(feuille.volume)} sera à faire avant de reprendre{' '}
          <span className="font-semibold text-[#1E2233]">{reprise ?? 'ton parcours'}</span>. Tu ne pourras pas la
          retirer.
        </p>
        {erreur && (
          <p role="alert" className="text-sm font-medium text-[#B8472A]">
            {erreur}
          </p>
        )}
      </div>
      <div className="flex gap-3 border-t px-5 py-4" style={{ borderColor: BORDURE }}>
        <button
          ref={annulerRef}
          type="button"
          onClick={onAnnuler}
          disabled={envoi}
          className="h-12 flex-1 rounded-xl border bg-white text-sm font-semibold text-[#1E2233] transition-colors hover:bg-[#F3EEFD] disabled:opacity-50"
          style={{ borderColor: BORDURE }}
        >
          Annuler
        </button>
        <button
          type="button"
          onClick={onAjouter}
          disabled={envoi}
          aria-busy={envoi || undefined}
          className="h-12 flex-1 rounded-xl text-sm font-semibold text-white transition-opacity disabled:opacity-60"
          style={{ background: VIOLET }}
        >
          {envoi ? 'Ajout…' : 'Ajouter'}
        </button>
      </div>
    </>
  )
}

function CarteEtape({ etape, segmentBas }: { etape: EtapeFrise; segmentBas: string }) {
  const couleur = couleurSegment(etape.statut)
  const statut = STATUT[etape.statut]
  const courante = etape.statut === 'en_cours'
  return (
    <li className="flex" aria-current={courante ? 'step' : undefined}>
      <div aria-hidden className="relative shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span className="absolute top-0 h-1/2 w-[2px]" style={{ left: AXE, background: couleur }} />
        <span className="absolute bottom-0 top-1/2 w-[2px]" style={{ left: AXE, background: segmentBas }} />
        <span className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2" style={{ left: AXE, background: couleur }} />
      </div>
      <div className="min-w-0 flex-1 py-1.5">
        <div
          className="space-y-1.5 rounded-[14px] border bg-white px-3 py-3"
          style={{ borderColor: courante ? VIOLET : BORDURE }}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`${etape.examen ? 'line-clamp-2' : 'truncate'} text-sm font-semibold`}
              title={etape.titre}
            >
              {etape.titre}
            </span>
            <span className="shrink-0 text-xs font-semibold" style={{ color: statut.couleur }}>
              {statut.texte}
            </span>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-text-muted">
            {courante ? `${etape.faits} / ${etape.total} exercices` : exercices(etape.total)}
            {etape.examen && <Etiquette texte="Examen" couleur={VIOLET} fond={VIOLET_FOND} />}
            {etape.consolidation && (
              <Etiquette texte="Consolidation" couleur={CONSOLIDATION_TEXTE} fond={CONSOLIDATION_FOND} />
            )}
          </p>
          <div className="h-[5px] w-full overflow-hidden rounded-full bg-track">
            <div className="h-full rounded-full" style={{ width: `${etape.pct}%`, background: VIOLET }} />
          </div>
        </div>
      </div>
    </li>
  )
}

function Etiquette({ texte, couleur, fond }: { texte: string; couleur: string; fond: string }) {
  return (
    <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: couleur, background: fond }}>
      {texte}
    </span>
  )
}

function CarteChaotique({ chaotique }: { chaotique: ChaotiqueFrise }) {
  return (
    <li className="flex">
      <div aria-hidden className="relative shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span className="absolute bottom-0 top-0 w-[2px]" style={{ left: AXE, background: SARCELLE }} />
        <span className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2" style={{ left: AXE, background: SARCELLE }} />
      </div>
      <div className="min-w-0 flex-1 py-1.5">
        <div className="space-y-1.5 rounded-[14px] border bg-white px-3 py-3" style={{ borderColor: BORDURE }}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold" title={chaotique.titre}>
              {chaotique.titre}
            </span>
            <span
              className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ color: SARCELLE, background: SARCELLE_FOND }}
            >
              1 problème sur {chaotique.rythme}
            </span>
          </div>
          <p className="text-xs text-text-muted">
            {chaotique.faits} / {chaotique.total} exercices
          </p>
          <div className="h-[5px] w-full overflow-hidden rounded-full bg-track">
            <div className="h-full rounded-full" style={{ width: `${chaotique.pct}%`, background: SARCELLE }} />
          </div>
        </div>
      </div>
    </li>
  )
}

function IconeAgrandir() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  )
}
