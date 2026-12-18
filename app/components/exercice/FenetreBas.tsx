'use client'

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// Fenêtre de l'écran Exercice (Suggestion, menu du + en version étroite),
// montée dans <body> :
// - centre : fenêtre de 480 px au centre, qui monte de 24 px en apparaissant
//   (grand écran, comme le mobile) ;
// - sinon : feuille qui monte du bas, avec une poignée ; glissée vers le bas
//   de plus de 100 px, elle demande sa fermeture (comme sur iPhone).
// Fond assombri. Fond cliqué, Échap, glissement : onDemandeFermeture (le
// parent décide, puis appelle fermer() pour l'animation de sortie).

const SEUIL_FERMETURE = 100
const DUREE_OUVERTURE = 250
const DUREE_FERMETURE = 200
const DEPART_CENTRE = 24
const SORTIE = 'cubic-bezier(0.32, 0, 0.67, 0)'
const ENTREE = 'cubic-bezier(0.33, 1, 0.68, 1)'

export const LARGEUR_GRAND_ECRAN = 900

// Vrai à partir de `px` de large (suivi des changements de taille).
export function useLargeurMin(px: number): boolean {
  const [ok, setOk] = useState(() => typeof window !== 'undefined' && window.matchMedia(`(min-width: ${px}px)`).matches)
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${px}px)`)
    const maj = () => setOk(mq.matches)
    maj()
    mq.addEventListener('change', maj)
    return () => mq.removeEventListener('change', maj)
  }, [px])
  return ok
}

// Vrai à partir de 900 px (même seuil que l'écran Tailwind « grand »).
export function useGrandEcran(): boolean {
  return useLargeurMin(LARGEUR_GRAND_ECRAN)
}

function mouvementsReduits(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export type FenetreBasRef = { fermer: () => Promise<void> }

// Réglages optionnels de l'apparence ; sans eux, l'apparence par défaut
// (fenêtre de 480 px, 85 % de la hauteur, rayon 20, poignée 40×4 #ECECEF, fond #111827 à 45 %).
export type AspectFenetre = {
  largeurCentre?: number
  // Hauteur maximale en % de la hauteur d'écran (85 par défaut).
  hauteurMax?: number
  rayon?: number
  voile?: string
  poignee?: { hauteur: number; couleur: string }
}

const FenetreBas = forwardRef<
  FenetreBasRef,
  {
    centre: boolean
    label: string
    onDemandeFermeture?: () => void
    // Fond et Échap gérés par le contenu (menu du + : clic extérieur, Échap).
    fermetureParContenu?: boolean
    // Fermeture bloquée : fond, Échap et glissement ne demandent pas la
    // fermeture (la feuille glissée revient à sa place).
    bloquee?: boolean
    aspect?: AspectFenetre
    children: ReactNode
  }
>(function FenetreBas({ centre, label, onDemandeFermeture, fermetureParContenu = false, bloquee = false, aspect, children }, ref) {
  const panneauRef = useRef<HTMLDivElement>(null)
  const fondRef = useRef<HTMLDivElement>(null)
  const demandeRef = useRef(onDemandeFermeture)
  demandeRef.current = onDemandeFermeture
  const bloqueeRef = useRef(bloquee)
  bloqueeRef.current = bloquee
  const [monte, setMonte] = useState(false)
  useEffect(() => setMonte(true), [])

  const depart = () => (centre ? `translateY(${DEPART_CENTRE}px)` : 'translateY(100%)')

  // Ouverture.
  useLayoutEffect(() => {
    if (!monte || mouvementsReduits()) return
    panneauRef.current?.animate(
      centre ? [{ transform: depart(), opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ transform: depart() }, { transform: 'none' }],
      { duration: DUREE_OUVERTURE, easing: ENTREE },
    )
    fondRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUREE_OUVERTURE })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monte])

  useImperativeHandle(ref, () => ({
    fermer: () =>
      new Promise<void>((fini) => {
        const p = panneauRef.current
        if (!p || mouvementsReduits()) return fini()
        const actuel = getComputedStyle(p).transform
        const anim = p.animate(
          centre
            ? [{ transform: actuel === 'none' ? 'none' : actuel, opacity: 1 }, { transform: depart(), opacity: 0 }]
            : [{ transform: actuel === 'none' ? 'none' : actuel }, { transform: depart() }],
          { duration: DUREE_FERMETURE, easing: SORTIE, fill: 'forwards' },
        )
        fondRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DUREE_FERMETURE, fill: 'forwards' })
        anim.onfinish = () => fini()
      }),
  }))

  // Échap.
  useEffect(() => {
    if (fermetureParContenu) return
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape' && !bloqueeRef.current) demandeRef.current?.()
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  }, [fermetureParContenu])

  // Glissement de la feuille par la poignée.
  const glisse = useRef<{ y: number; id: number } | null>(null)
  function debut(e: React.PointerEvent<HTMLDivElement>) {
    if (centre) return
    glisse.current = { y: e.clientY, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function mouvement(e: React.PointerEvent<HTMLDivElement>) {
    const g = glisse.current
    if (!g || g.id !== e.pointerId || !panneauRef.current) return
    panneauRef.current.style.transform = `translateY(${Math.max(0, e.clientY - g.y)}px)`
  }
  function fin(e: React.PointerEvent<HTMLDivElement>) {
    const g = glisse.current
    if (!g || g.id !== e.pointerId) return
    glisse.current = null
    const p = panneauRef.current
    if (!p) return
    if (e.clientY - g.y > SEUIL_FERMETURE && e.type === 'pointerup' && !bloqueeRef.current) {
      demandeRef.current?.()
      return
    }
    const actuel = p.style.transform
    p.style.transform = ''
    if (actuel && !mouvementsReduits()) p.animate([{ transform: actuel }, { transform: 'none' }], { duration: 180, easing: ENTREE })
  }

  if (!monte) return null

  return createPortal(
    <div className="fixed inset-0 z-[70]">
      <div
        ref={fondRef}
        aria-hidden
        className="absolute inset-0 bg-[#111827]/45"
        style={aspect?.voile ? { background: aspect.voile } : undefined}
        onClick={fermetureParContenu ? undefined : () => !bloqueeRef.current && demandeRef.current?.()}
      />
      {centre ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div
            ref={panneauRef}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="pointer-events-auto flex max-h-[85dvh] w-[480px] max-w-full flex-col overflow-hidden rounded-[20px] bg-white shadow-[0_24px_64px_rgba(30,34,51,0.22)]"
            style={{
              ...(aspect?.largeurCentre ? { width: aspect.largeurCentre } : {}),
              ...(aspect?.hauteurMax ? { maxHeight: `${aspect.hauteurMax}dvh` } : {}),
              ...(aspect?.rayon ? { borderRadius: aspect.rayon } : {}),
            }}
          >
            {children}
          </div>
        </div>
      ) : (
        <div
          ref={panneauRef}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col overflow-hidden rounded-t-[20px] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_32px_rgba(30,34,51,0.16)]"
          style={{
            ...(aspect?.rayon ? { borderTopLeftRadius: aspect.rayon, borderTopRightRadius: aspect.rayon } : {}),
            ...(aspect?.hauteurMax ? { maxHeight: `${aspect.hauteurMax}dvh` } : {}),
          }}
        >
          <div
            onPointerDown={debut}
            onPointerMove={mouvement}
            onPointerUp={fin}
            onPointerCancel={fin}
            className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing"
          >
            <span
              aria-hidden
              className="h-1 w-10 rounded-full bg-[#ECECEF]"
              style={aspect?.poignee ? { height: aspect.poignee.hauteur, background: aspect.poignee.couleur } : undefined}
            />
          </div>
          {children}
        </div>
      )}
    </div>,
    document.body,
  )
})

export default FenetreBas
