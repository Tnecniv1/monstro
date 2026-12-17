import type { ReactNode } from 'react'
import { VIOLET, VIOLET_FOND } from './couleursFrise'

// Briques de la frise verticale « Mon parcours » (PleinEcranParcours.tsx),
// partagées avec l'onboarding (/bienvenue) : point de départ, point
// d'arrivée, ligne d'étape (rail + carte) et étiquette. Les couleurs des
// segments sont passées par l'appelant (couleurSegment de couleursFrise.ts).

export const LARGEUR_FRISE = 44
export const AXE = 11 // left de la ligne de 2px : centre à 12px (ronds de 24px)

// Départ : rond violet plein, segment vers le bas.
export function PointDepart({ libelle, segmentBas }: { libelle: string; segmentBas: string }) {
  return (
    <li className="flex items-center">
      <div className="relative self-stretch shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span aria-hidden className="absolute bottom-0 top-1/2 w-[2px]" style={{ left: AXE, background: segmentBas }} />
        <span
          aria-hidden
          className="absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full"
          style={{ background: VIOLET, boxShadow: `0 0 0 5px ${VIOLET_FOND}` }}
        />
      </div>
      <p className="py-2.5 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Départ</span>
        <span className="text-text-muted"> · </span>
        <span className="font-semibold">{libelle}</span>
      </p>
    </li>
  )
}

// Arrivée : rond blanc cerclé de violet, segment vers le haut.
export function PointArrivee({ libelle, segmentHaut }: { libelle: string; segmentHaut: string }) {
  return (
    <li className="flex items-center">
      <div className="relative self-stretch shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span aria-hidden className="absolute bottom-1/2 top-0 w-[2px]" style={{ left: AXE, background: segmentHaut }} />
        <span
          aria-hidden
          className="absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full border-2 bg-white"
          style={{ borderColor: VIOLET }}
        />
      </div>
      <p className="min-w-0 py-2.5 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Arrivée</span>
        <span className="text-text-muted"> · </span>
        <span className="font-semibold">{libelle}</span>
      </p>
    </li>
  )
}

// Une étape : demi-segment haut (sa couleur), demi-segment bas (couleur de la
// suivante), trait horizontal vers la carte passée en enfant.
export function LigneFrise({
  couleur,
  segmentBas,
  courante = false,
  children,
}: {
  couleur: string
  segmentBas: string
  courante?: boolean
  children: ReactNode
}) {
  return (
    <li className="flex" aria-current={courante ? 'step' : undefined}>
      <div aria-hidden className="relative shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span className="absolute top-0 h-1/2 w-[2px]" style={{ left: AXE, background: couleur }} />
        <span className="absolute bottom-0 top-1/2 w-[2px]" style={{ left: AXE, background: segmentBas }} />
        <span className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2" style={{ left: AXE, background: couleur }} />
      </div>
      <div className="min-w-0 flex-1 py-1.5">{children}</div>
    </li>
  )
}

export function Etiquette({ texte, couleur, fond }: { texte: string; couleur: string; fond: string }) {
  return (
    <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: couleur, background: fond }}>
      {texte}
    </span>
  )
}
