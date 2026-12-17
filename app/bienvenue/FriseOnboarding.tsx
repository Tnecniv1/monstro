import type { ReactNode } from 'react'
import { BORDURE, CONSOLIDATION_FOND, CONSOLIDATION_TEXTE, GRIS_FRISE, SARCELLE, VIOLET, VIOLET_FOND } from '../parcours/couleursFrise'
import type { EtapeParcours, StatutFriseDepart } from './bilan'

// Frise verticale de l'onboarding (écrans Présentation et Positionnement de
// /bienvenue), distincte de celle de la modale « Mon parcours »
// (app/parcours/FriseVerticale.tsx) : rail plus étroit, cartes avec
// étiquette de programme, nombre de problèmes et jauge de difficulté.
//
// Rail et branches violets. Avec une étape de départ (Positionnement) : violet
// jusqu'à l'étape de départ (moitié haute et branche incluses), gris ensuite
// jusqu'à l'arrivée.

const LARGEUR = 28
const AXE = 6 // left du rail de 2 px : centre à 7 px (points de 14 px)
const FOND_ACQUIS = '#F4F4F6'
const TITRE_ACQUIS = '#9A9BA8'
const VIDE_JAUGE = '#E4E4EA'

export type EtapeFriseOnboarding = EtapeParcours & { statut?: StatutFriseDepart }

const petitesCapitales = 'text-[11px] font-bold uppercase tracking-[0.08em]'

export function problemes(n: number): string {
  return `${n} ${n > 1 ? 'problèmes' : 'problème'}`
}

// Jauge de difficulté : 5 rectangles 10×6, remplis jusqu'au niveau.
export function Jauge({ niveau }: { niveau: number }) {
  return (
    <span className="flex shrink-0 gap-[3px]" role="img" aria-label={`Difficulté ${niveau} sur 5`}>
      {[1, 2, 3, 4, 5].map((k) => (
        <span key={k} className="h-[6px] w-[10px] rounded-[2px]" style={{ background: k <= niveau ? VIOLET : VIDE_JAUGE }} />
      ))}
    </span>
  )
}

// « Programme 2de » (feuille) ou « Examen · 1re » (examen) ; rien sans programme.
function EtiquetteProgramme({ etape }: { etape: EtapeParcours }) {
  if (!etape.programme) return null
  const examen = etape.type === 'examen'
  return (
    <span
      className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={examen ? { color: VIOLET, background: VIOLET_FOND } : { color: CONSOLIDATION_TEXTE, background: CONSOLIDATION_FOND }}
    >
      {examen ? `Examen · ${etape.programme}` : `Programme ${etape.programme}`}
    </span>
  )
}

function LigneVolume({ etape }: { etape: EtapeParcours }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs text-text-muted">{problemes(etape.problemes)}</p>
      <Jauge niveau={etape.difficulte} />
    </div>
  )
}

function CarteEtape({ etape }: { etape: EtapeFriseOnboarding }) {
  if (etape.statut === 'acquis') {
    return (
      <div className="flex items-center justify-between gap-2 rounded-[12px] border px-3 py-2.5" style={{ borderColor: BORDURE, background: FOND_ACQUIS }}>
        <p className="min-w-0 truncate text-sm font-bold line-through" style={{ color: TITRE_ACQUIS }} title={etape.titre}>
          {etape.titre}
        </p>
        <span className="shrink-0 whitespace-nowrap text-xs font-bold" style={{ color: SARCELLE }}>
          ✓ Acquis
        </span>
      </div>
    )
  }
  if (etape.statut === 'depart') {
    return (
      <div
        className="space-y-1 rounded-[12px] border-2 bg-white px-3 py-2.5"
        style={{ borderColor: VIOLET, boxShadow: '0 4px 14px rgba(109, 40, 217, 0.12)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <p className={petitesCapitales} style={{ color: VIOLET }}>
            Tu commences ici
          </p>
          <EtiquetteProgramme etape={etape} />
        </div>
        <p className="truncate text-[15px] font-bold" title={etape.titre}>
          {etape.titre}
        </p>
        <LigneVolume etape={etape} />
      </div>
    )
  }
  return (
    <div className="space-y-1 rounded-[12px] border bg-white px-3 py-2.5" style={{ borderColor: BORDURE }}>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-bold" title={etape.titre}>
          {etape.titre}
        </p>
        <EtiquetteProgramme etape={etape} />
      </div>
      <LigneVolume etape={etape} />
    </div>
  )
}

function Point({ plein, segmentHaut, segmentBas, children }: { plein: boolean; segmentHaut?: string; segmentBas?: string; children: ReactNode }) {
  return (
    <li className="flex items-center">
      <div aria-hidden className="relative shrink-0 self-stretch" style={{ width: LARGEUR }}>
        {segmentHaut && <span className="absolute bottom-1/2 top-0 w-[2px]" style={{ left: AXE, background: segmentHaut }} />}
        {segmentBas && <span className="absolute bottom-0 top-1/2 w-[2px]" style={{ left: AXE, background: segmentBas }} />}
        <span
          className={`absolute left-0 top-1/2 h-[14px] w-[14px] -translate-y-1/2 rounded-full ${plein ? '' : 'border-2 bg-white'}`}
          style={plein ? { background: VIOLET, boxShadow: `0 0 0 4px ${VIOLET_FOND}` } : { borderColor: VIOLET }}
        />
      </div>
      <div className="min-w-0 py-2">{children}</div>
    </li>
  )
}

function LigneEtape({ haut, bas, children }: { haut: string; bas: string; children: ReactNode }) {
  return (
    <li className="flex">
      <div aria-hidden className="relative shrink-0" style={{ width: LARGEUR }}>
        <span className="absolute top-0 h-1/2 w-[2px]" style={{ left: AXE, background: haut }} />
        <span className="absolute bottom-0 top-1/2 w-[2px]" style={{ left: AXE, background: bas }} />
        <span className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2" style={{ left: AXE, background: haut }} />
      </div>
      <div className="min-w-0 flex-1 py-1.5">{children}</div>
    </li>
  )
}

export default function FriseOnboarding({
  depart,
  etapes,
  objectif,
}: {
  // Libellé sous « DÉPART ».
  depart: ReactNode
  etapes: EtapeFriseOnboarding[]
  objectif: string
}) {
  const avecDepart = etapes.some((e) => e.statut === 'depart')
  // Couleur au-dessus et au-dessous de chaque étape.
  const haut = (e: EtapeFriseOnboarding) => (e.statut === 'a_venir' ? GRIS_FRISE : VIOLET)
  const bas = (e: EtapeFriseOnboarding) => (!avecDepart || e.statut === 'acquis' ? VIOLET : GRIS_FRISE)

  return (
    <ol>
      <Point plein segmentBas={etapes.length > 0 ? haut(etapes[0]) : avecDepart ? GRIS_FRISE : VIOLET}>
        <p className={`${petitesCapitales} text-text-muted`}>Départ</p>
        {depart}
      </Point>
      {etapes.map((e) => (
        <LigneEtape key={e.id} haut={haut(e)} bas={bas(e)}>
          <CarteEtape etape={e} />
        </LigneEtape>
      ))}
      <Point plein={false} segmentHaut={avecDepart ? GRIS_FRISE : VIOLET}>
        <p className={`${petitesCapitales} text-text-muted`}>Arrivée</p>
        <p className="text-sm font-bold">Objectif : {objectif} réussi</p>
      </Point>
    </ol>
  )
}
