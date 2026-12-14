'use client'

import { useCallback, useEffect, useRef } from 'react'

// Un message est lu quand il est réellement à l'écran : visible à 50 % au
// moins (ou occupant au moins la moitié de la hauteur de la zone visible,
// pour un message plus haut que l'écran) pendant 1 s, onglet au premier plan.
// Les messages lus sont envoyés ensemble (regroupement de 300 ms) à marquer
// (useFil().marquerLus).
// Utilisation : <div ref={refLu(m.id)}> sur les messages des autres non lus
// seulement ; un message déjà lu ne reçoit pas de ref (il n'est plus observé).
// Chaque id n'est envoyé qu'une fois par montage.

const SEUIL = 0.5
const DUREE_MS = 1000
const REGROUPEMENT_MS = 300

export function useMarquerLuQuandVisible(marquer: (ids: string[]) => void) {
  const marquerRef = useRef(marquer)
  marquerRef.current = marquer

  const observateur = useRef<IntersectionObserver | null>(null)
  const elements = useRef(new Map<string, Element>())
  const visibles = useRef(new Set<string>())
  const minuteurs = useRef(new Map<string, number>())
  const aEnvoyer = useRef(new Set<string>())
  const envoyes = useRef(new Set<string>())
  const envoi = useRef<number | null>(null)
  const refs = useRef(new Map<string, (el: Element | null) => void>())

  const vider = useCallback(() => {
    if (envoi.current !== null) window.clearTimeout(envoi.current)
    envoi.current = null
    const ids = Array.from(aEnvoyer.current)
    aEnvoyer.current.clear()
    if (ids.length > 0) marquerRef.current(ids)
  }, [])

  const arreter = useCallback((id: string) => {
    const t = minuteurs.current.get(id)
    if (t !== undefined) window.clearTimeout(t)
    minuteurs.current.delete(id)
  }, [])

  const demarrer = useCallback(
    (id: string) => {
      if (envoyes.current.has(id) || minuteurs.current.has(id)) return
      if (document.visibilityState !== 'visible') return
      minuteurs.current.set(
        id,
        window.setTimeout(() => {
          minuteurs.current.delete(id)
          if (!visibles.current.has(id) || document.visibilityState !== 'visible') return
          envoyes.current.add(id)
          aEnvoyer.current.add(id)
          if (envoi.current === null) envoi.current = window.setTimeout(vider, REGROUPEMENT_MS)
        }, DUREE_MS),
      )
    },
    [vider],
  )

  const obtenirObservateur = useCallback(() => {
    if (observateur.current) return observateur.current
    observateur.current = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          const id = e.target.getAttribute('data-fil-lu')
          if (!id) continue
          const hauteurZone = e.rootBounds?.height ?? window.innerHeight
          const assez =
            e.isIntersecting && (e.intersectionRatio >= SEUIL || e.intersectionRect.height >= hauteurZone * SEUIL)
          if (assez) {
            visibles.current.add(id)
            demarrer(id)
          } else {
            visibles.current.delete(id)
            arreter(id)
          }
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    )
    return observateur.current
  }, [demarrer, arreter])

  // Onglet masqué : comptes à rebours annulés ; de retour, repris pour les
  // messages toujours visibles.
  useEffect(() => {
    function changement() {
      if (document.visibilityState === 'visible') visibles.current.forEach((id) => demarrer(id))
      else Array.from(minuteurs.current.keys()).forEach(arreter)
    }
    document.addEventListener('visibilitychange', changement)
    return () => document.removeEventListener('visibilitychange', changement)
  }, [demarrer, arreter])

  // Démontage : observation arrêtée, ce qui est déjà lu est envoyé.
  useEffect(() => {
    const m = minuteurs.current
    return () => {
      observateur.current?.disconnect()
      observateur.current = null
      m.forEach((t) => window.clearTimeout(t))
      m.clear()
      vider()
    }
  }, [vider])

  // Ref stable par id.
  return useCallback(
    (id: string) => {
      let ref = refs.current.get(id)
      if (!ref) {
        ref = (el: Element | null) => {
          const obs = obtenirObservateur()
          const avant = elements.current.get(id)
          if (avant && avant !== el) {
            obs.unobserve(avant)
            elements.current.delete(id)
            visibles.current.delete(id)
            arreter(id)
          }
          if (el && avant !== el) {
            el.setAttribute('data-fil-lu', id)
            elements.current.set(id, el)
            obs.observe(el)
          }
        }
        refs.current.set(id, ref)
      }
      return ref
    },
    [obtenirObservateur, arreter],
  )
}
