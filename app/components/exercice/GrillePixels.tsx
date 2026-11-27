'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getLevelInfo, niveauPixels, ordreDesCases } from '@/lib/pixels'
import PixelGrid from '../PixelGrid'

// Grille des pixels par-dessus l'écran Exercice : elle couvre la zone de
// contenu (la barre latérale reste visible), grandit depuis l'anneau du
// compteur et y retourne à la fermeture. Port de monstro-expo
// components/exercice/GrillePixels.tsx.
// Célébration (après un Succès), une fois la grille ouverte : un carré violet
// part du centre de l'anneau, grossit à mi-parcours en tournant, et se pose
// sur la case du nouveau pixel ; la case s'allume, puis un halo. Badge
// « <titre> réussi ! », « Niveau N terminé ! » en fin de niveau, bouton
// « Exercice suivant ». Mouvements réduits (réglage du système) : ni vol ni
// halo, grille en fondu, case allumée directement.
// Fermeture : croix, Échap, « Exercice suivant ».

// Rectangle de l'anneau dans la fenêtre ; null : ouverture depuis le centre.
export type Origine = { x: number; y: number; taille: number } | null
// titre : « Problème N », « Exo N »… (titre affiché sur l'écran).
export type Celebration = { de: number; a: number; titre: string }

type Cible = { x: number; y: number; taille: number }

const DUREE_OUVERTURE = 380
const DUREE_FERMETURE = 260
const DELAI_VOL = 150
const DUREE_VOL = 1100
const DUREE_HALO = 700
const GAP = 1
const TAILLE_DEPART = 12
const TAILLE_MI_PARCOURS = 40
const HAUTEUR_ARC = 80

const VERT = '#16784C'
const VERT_FOND = '#E6F4EC'
const ACCENT = '#6D28D9'
const SORTIE = 'cubic-bezier(0.33, 1, 0.68, 1)'

function infoNiveau(count: number) {
  const { levelIdx, level, pixelsLit } = getLevelInfo(count)
  return { index: levelIdx, niveau: level, allumes: pixelsLit }
}

export default function GrillePixels({
  pixels,
  origine,
  celebration,
  objectif,
  zoneRef,
  onFermee,
}: {
  pixels: number
  origine: Origine
  celebration: Celebration | null
  // Objectif du parcours (« BAC spé maths · J-48 »), en haut ; null : rien.
  objectif: string | null
  // Zone de contenu couverte (bord gauche : celui de l'écran Exercice).
  zoneRef: React.RefObject<HTMLElement>
  // suivant : fermée par « Exercice suivant » (le parent ouvre Suggestion).
  onFermee: (suivant: boolean) => void
}) {
  const feuilleRef = useRef<HTMLDivElement>(null)
  const [gauche, setGauche] = useState(0)
  const [reduits] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [ouverte, setOuverte] = useState(false)
  const [cible, setCible] = useState<Cible | null>(null)
  const [enVol, setEnVol] = useState(false)
  const [allumee, setAllumee] = useState(false)
  const fermeture = useRef(false)

  const affiche = celebration ? (allumee ? celebration.a : celebration.de) : pixels

  // Bord gauche de la zone couverte, suivi au redimensionnement.
  useLayoutEffect(() => {
    function mesurer() {
      setGauche(Math.max(0, zoneRef.current?.getBoundingClientRect().left ?? 0))
    }
    mesurer()
    window.addEventListener('resize', mesurer)
    return () => window.removeEventListener('resize', mesurer)
  }, [zoneRef])

  // Pas de défilement de la page derrière.
  useEffect(() => {
    const avant = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = avant
    }
  }, [])

  // Transformation de départ : depuis l'anneau (décalage de son centre et
  // échelle taille de l'anneau / largeur), sinon légèrement réduite.
  function depart(): string {
    const el = feuilleRef.current
    if (!el || reduits) return 'none'
    if (!origine) return 'scale(0.85)'
    const b = el.getBoundingClientRect()
    const dx = origine.x + origine.taille / 2 - (b.left + b.width / 2)
    const dy = origine.y + origine.taille / 2 - (b.top + b.height / 2)
    const echelle = Math.max(origine.taille / b.width, 0.05)
    return `translate(${dx}px, ${dy}px) scale(${echelle})`
  }

  // Ouverture.
  useLayoutEffect(() => {
    const el = feuilleRef.current
    if (!el) return
    const anim = el.animate(
      [
        { transform: depart(), opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: reduits ? 200 : DUREE_OUVERTURE, easing: SORTIE },
    )
    anim.onfinish = () => setOuverte(true)
    return () => anim.cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Célébration : grille ouverte et case cible mesurée → vol, puis allumage.
  useEffect(() => {
    if (!celebration || !ouverte || allumee) return
    // Aucune nouvelle case dans ce niveau (plafond de 10 000 pixels) : rien à faire voler.
    const { niveau, allumes } = infoNiveau(celebration.de)
    const aDesNouvelles = Math.min(celebration.a, niveau.end) - niveau.start > allumes
    if (reduits || !origine || !aDesNouvelles) {
      setAllumee(true)
      return
    }
    if (!cible) return
    const t = setTimeout(() => setEnVol(true), DELAI_VOL)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouverte, cible !== null])

  function fermer(suivant = false) {
    if (fermeture.current) return
    fermeture.current = true
    setEnVol(false)
    const el = feuilleRef.current
    if (!el) {
      onFermee(suivant)
      return
    }
    const anim = el.animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.8 },
        { transform: depart(), opacity: 0 },
      ],
      { duration: reduits ? 150 : DUREE_FERMETURE, easing: 'cubic-bezier(0.32, 0, 0.67, 0)', fill: 'forwards' },
    )
    anim.onfinish = () => onFermee(suivant)
  }
  const fermerRef = useRef(fermer)
  fermerRef.current = fermer

  useEffect(() => {
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape') fermerRef.current()
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [])

  const niveauComplet = celebration ? infoNiveau(celebration.de).index !== infoNiveau(celebration.a).index : false
  const gain = celebration ? celebration.a - celebration.de : 0

  return (
    <>
      <div
        ref={feuilleRef}
        role="dialog"
        aria-modal="true"
        aria-label="Grille des pixels"
        className="fixed inset-y-0 right-0 z-50 flex flex-col bg-[#FAFAFA] pb-6 pt-[env(safe-area-inset-top)]"
        style={{ left: gauche }}
      >
        <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col">
          <div className="flex h-14 shrink-0 items-center gap-2 pl-5 pr-2">
            <p className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-[#1E2233]">{objectif ?? ''}</p>
            <button
              type="button"
              onClick={() => fermer()}
              aria-label="Fermer"
              autoFocus
              className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-[#EEEEF1]"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          {celebration && (
            <p
              className="mx-auto mb-2.5 rounded-full px-3.5 py-1.5 text-sm font-extrabold"
              style={{ background: VERT_FOND, color: VERT }}
            >
              {celebration.titre} réussi !
            </p>
          )}

          <p className="text-center text-[22px] font-extrabold tabular-nums text-[#1E2233]" aria-live="polite">
            {affiche} pixels
          </p>
          <p
            className={`mt-0.5 text-center text-sm font-extrabold text-[#6D28D9] ${celebration && allumee ? '' : 'invisible'}`}
          >
            +{gain} pixel{gain > 1 ? 's' : ''}
          </p>

          <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
            {celebration ? (
              <GrilleCelebration
                de={celebration.de}
                a={celebration.a}
                mesurer={ouverte}
                allumee={allumee}
                halo={!reduits}
                onCible={setCible}
              />
            ) : (
              <PixelGrid count={pixels} ajuster />
            )}
          </div>

          {celebration && niveauComplet && allumee && (
            <p className="mb-1 text-center text-[17px] font-extrabold text-[#1E2233]">
              Niveau {infoNiveau(celebration.de).index + 1} terminé !
            </p>
          )}
          <p className="text-center text-sm font-bold text-[#6D28D9]">Niveau {niveauPixels(affiche)} / 12</p>

          {celebration && (
            <button
              type="button"
              onClick={() => fermer(true)}
              className="mx-auto mt-4 flex h-12 min-w-[200px] items-center justify-center rounded-[14px] bg-[#6D28D9] px-6 text-[15px] font-extrabold text-white hover:opacity-90"
            >
              Exercice suivant
            </button>
          )}
        </div>
      </div>

      {enVol && origine && cible && (
        <CarreVolant
          origine={origine}
          cible={cible}
          onArrivee={() => {
            setAllumee(true)
            setEnVol(false)
          }}
        />
      )}
    </>
  )
}

// Carré du vol, en coordonnées fenêtre : du centre de l'anneau au centre de
// la case, sur un arc (Bézier quadratique) ; grossit à mi-parcours en
// tournant, et arrive à la taille de la case, droit.
function CarreVolant({ origine, cible, onArrivee }: { origine: NonNullable<Origine>; cible: Cible; onArrivee: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const arrivee = useRef(onArrivee)
  arrivee.current = onArrivee

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const taille = Math.max(cible.taille, 1)
    const p0 = { x: origine.x + origine.taille / 2, y: origine.y + origine.taille / 2 }
    const p2 = { x: cible.x + cible.taille / 2, y: cible.y + cible.taille / 2 }
    const p1 = { x: (p0.x + p2.x) / 2, y: Math.min(p0.y, p2.y) - HAUTEUR_ARC }
    const bezier = (t: number, k: 'x' | 'y') => (1 - t) * (1 - t) * p0[k] + 2 * (1 - t) * t * p1[k] + t * t * p2[k] - taille / 2
    const echelle = (t: number) =>
      t <= 0.5
        ? TAILLE_DEPART / taille + (Math.max(TAILLE_MI_PARCOURS / taille, 1.5) - TAILLE_DEPART / taille) * (t / 0.5)
        : Math.max(TAILLE_MI_PARCOURS / taille, 1.5) + (1 - Math.max(TAILLE_MI_PARCOURS / taille, 1.5)) * ((t - 0.5) / 0.5)
    const rotation = (t: number) => (t <= 0.5 ? 400 * t : 200 + 320 * (t - 0.5))
    const images = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((t) => ({
      offset: t,
      transform: `translate(${bezier(t, 'x')}px, ${bezier(t, 'y')}px) rotate(${rotation(t)}deg) scale(${echelle(t)})`,
    }))
    el.style.width = `${taille}px`
    el.style.height = `${taille}px`
    const anim = el.animate(images, { duration: DUREE_VOL, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' })
    anim.onfinish = () => arrivee.current()
    return () => anim.cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div ref={ref} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[55]" style={{ background: ACCENT }} />
}

// Grille du niveau de « de » : les pixels déjà allumés, puis les nouveaux
// (jusqu'à « a », dans la limite du niveau), allumés à l'arrivée du carré
// avec un halo. Une fois la grille ouverte (mesurer), la position de la
// première nouvelle case est envoyée à onCible (coordonnées fenêtre).
function GrilleCelebration({
  de,
  a,
  mesurer,
  allumee,
  halo,
  onCible,
}: {
  de: number
  a: number
  mesurer: boolean
  allumee: boolean
  halo: boolean
  onCible: (c: Cible) => void
}) {
  const { niveau, allumes } = infoNiveau(de)
  const positions = ordreDesCases(niveau.cols, niveau.rows)
  const fin = Math.max(allumes, Math.min(a, niveau.end) - niveau.start)
  const anciens = positions.slice(0, allumes)
  const nouveaux = positions.slice(allumes, fin)

  const zoneRef = useRef<HTMLDivElement>(null)
  const grilleRef = useRef<HTMLDivElement>(null)
  const [zone, setZone] = useState<{ l: number; h: number } | null>(null)

  useLayoutEffect(() => {
    const el = zoneRef.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setZone({ l: e.contentRect.width, h: e.contentRect.height }))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const taille = zone
    ? Math.max(0, Math.min((zone.l - GAP * (niveau.cols - 1)) / niveau.cols, (zone.h - GAP * (niveau.rows - 1)) / niveau.rows))
    : 0

  useEffect(() => {
    if (!mesurer || taille <= 0 || nouveaux.length === 0) return
    const b = grilleRef.current?.getBoundingClientRect()
    if (!b) return
    const [r, c] = nouveaux[0]
    onCible({ x: b.left + c * (taille + GAP), y: b.top + r * (taille + GAP), taille })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesurer, taille])

  return (
    <div ref={zoneRef} className="flex min-h-[120px] flex-1 items-center justify-center">
      {taille > 0 && (
        <div
          ref={grilleRef}
          className="relative"
          style={{ width: niveau.cols * taille + GAP * (niveau.cols - 1), height: niveau.rows * taille + GAP * (niveau.rows - 1) }}
        >
          {anciens.map(([r, c], i) => (
            <span
              key={i}
              className="absolute"
              style={{ left: c * (taille + GAP), top: r * (taille + GAP), width: taille, height: taille, background: ACCENT }}
            />
          ))}
          {allumee &&
            nouveaux.map(([r, c], i) => (
              <span
                key={`n${i}`}
                className="absolute"
                style={{ left: c * (taille + GAP), top: r * (taille + GAP), width: taille, height: taille }}
              >
                {halo && <Halo />}
                <span className="absolute inset-0" style={{ background: ACCENT }} />
              </span>
            ))}
        </div>
      )}
    </div>
  )
}

function Halo() {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    ref.current?.animate(
      [
        { transform: 'scale(1)', opacity: 0 },
        { transform: 'scale(1.6)', opacity: 0.45, offset: 0.15 },
        { transform: 'scale(5)', opacity: 0 },
      ],
      { duration: DUREE_HALO, easing: SORTIE, fill: 'forwards' },
    )
  }, [])
  return <span ref={ref} className="absolute inset-0 rounded-full opacity-0" style={{ background: ACCENT }} />
}
