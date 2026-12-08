'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ChaotiqueFrise, EtapeFrise, Frise } from './frise'
import { BORDURE, couleurSegment, SARCELLE, SARCELLE_FOND, TEXTE, VIOLET, VIOLET_FOND } from './couleursFrise'
import { jakarta } from './police'

// Bouton « Plein écran » du bloc Parcours et sa fenêtre « Mon parcours » :
// fenêtre centrée de 390px sur la page assombrie, fermée par la croix, Échap
// ou un clic sur le fond. Réorganisation (poignées, ajout, enregistrement)
// pas encore branchée : contrôles inactifs, infobulle « Bientôt disponible ».

const STATUT: Record<EtapeFrise['statut'], { texte: string; couleur: string }> = {
  en_cours: { texte: 'En cours', couleur: VIOLET },
  terminee: { texte: 'Terminée', couleur: '#69707D' },
  a_venir: { texte: 'À venir', couleur: '#69707D' },
}

const LARGEUR_FRISE = 44
const AXE = 11 // left de la ligne de 2px : centre à 12px (ronds de 24px)

export default function PleinEcranParcours({ frise }: { frise: Frise }) {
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

function Fenetre({ frise, onFermer }: { frise: Frise; onFermer: () => void }) {
  const { objectif, etapes, termine, chaotiques } = frise
  const titreId = useId()
  const fenetre = useRef<HTMLDivElement>(null)
  const croix = useRef<HTMLButtonElement>(null)
  const fermer = useRef(onFermer)
  fermer.current = onFermer

  // Focus sur la croix, Échap, focus gardé dans la fenêtre, page figée.
  useEffect(() => {
    croix.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        fermer.current()
        return
      }
      if (e.key !== 'Tab' || !fenetre.current) return
      const focusables = fenetre.current.querySelectorAll<HTMLElement>('button')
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

  const versArrivee = couleurSegment('arrivee', termine)

  return (
    <div
      className={`${jakarta.className} fixed inset-0 z-50 flex items-center justify-center p-4`}
      style={{ background: 'rgba(30,34,51,0.45)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFermer()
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
          <button
            ref={croix}
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white hover:text-[#1E2233]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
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

        {/* Pied */}
        <div className="flex gap-3 border-t px-5 py-4" style={{ borderColor: BORDURE }}>
          <BoutonBientot className="border bg-white text-[#1E2233]" style={{ borderColor: BORDURE }}>
            + Ajouter une feuille
          </BoutonBientot>
          <BoutonBientot className="text-white" style={{ background: VIOLET }}>
            Enregistrer
          </BoutonBientot>
        </div>
      </div>
    </div>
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
          className="flex items-center gap-1 rounded-[14px] border bg-white py-2 pl-1 pr-3"
          style={{ borderColor: courante ? VIOLET : BORDURE }}
        >
          <BoutonBientot
            variante="poignee"
            aria-label={`Déplacer ${etape.titre}`}
            className="h-11 w-11 shrink-0 rounded-lg text-[#A3A7B3]"
          >
            <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden>
              {[3, 9].map((x) => [3, 9, 15].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
            </svg>
          </BoutonBientot>
          <div className="min-w-0 flex-1 space-y-1.5 py-1">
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
              {courante ? `${etape.faits} / ${etape.total}` : etape.total} exercices
              {etape.examen && (
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{ color: VIOLET, background: VIOLET_FOND }}
                >
                  Examen
                </span>
              )}
            </p>
            <div className="h-[5px] w-full overflow-hidden rounded-full bg-track">
              <div className="h-full rounded-full" style={{ width: `${etape.pct}%`, background: VIOLET }} />
            </div>
          </div>
        </div>
      </div>
    </li>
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

// Bouton inactif (aria-disabled, pour rester focalisable et montrer
// l'infobulle au survol comme au clavier) : « Bientôt disponible ».
function BoutonBientot({
  children,
  className,
  style,
  variante = 'pied',
  'aria-label': ariaLabel,
}: {
  children: React.ReactNode
  className: string
  style?: React.CSSProperties
  variante?: 'pied' | 'poignee'
  'aria-label'?: string
}) {
  const bulleId = useId()
  const pied = variante === 'pied'
  return (
    <span className={`group relative ${pied ? 'flex-1' : 'shrink-0'}`}>
      <button
        type="button"
        aria-disabled="true"
        aria-label={ariaLabel}
        aria-describedby={bulleId}
        onClick={(e) => e.preventDefault()}
        className={`${className} ${
          pied ? 'h-12 w-full rounded-xl text-sm font-semibold opacity-50' : 'flex items-center justify-center'
        } cursor-not-allowed`}
        style={style}
      >
        {children}
      </button>
      <span
        id={bulleId}
        role="tooltip"
        className={`pointer-events-none absolute z-20 hidden whitespace-nowrap rounded-md bg-[#1E2233] px-2 py-1 text-xs font-medium text-white group-focus-within:block group-hover:block ${
          pied ? 'bottom-full left-1/2 mb-2 -translate-x-1/2' : 'bottom-full left-0 mb-1'
        }`}
      >
        Bientôt disponible
      </span>
    </span>
  )
}

function IconeAgrandir() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  )
}
