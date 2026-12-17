'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { chargerPseudos, chargerResumes } from './donnees'
import type { ResumeFil } from './types'

// Liste des fils pour l'admin (vue fil_resume + pseudos), tenue à jour :
// Realtime sur fil_message SANS filtre d'élève (l'admin voit tout), chaque
// changement relit fil_resume, au plus une fois toutes les 2 s (la dernière
// relecture demandée est faite à la fin du délai) ; relue aussi au retour
// sur l'onglet et au focus. actif false : inerte.
// marquerVu(eleveId) : après « Vu », la ligne quitte « à répondre » tout de
// suite, avant la relecture.

const DELAI_MS = 2000

let compteurCanaux = 0

export function useResumes(actif: boolean) {
  const supabase = useMemo(() => createClient(), [])
  const [resumes, setResumes] = useState<ResumeFil[]>([])
  const [pseudos, setPseudos] = useState<Map<string, string>>(() => new Map())
  const [pret, setPret] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const derniere = useRef(0)
  const attente = useRef<number | null>(null)
  const lecture = useRef(0)
  const pseudosRef = useRef(pseudos)
  pseudosRef.current = pseudos

  const lire = useCallback(async () => {
    const n = ++lecture.current
    derniere.current = Date.now()
    try {
      const lus = await chargerResumes(supabase)
      if (n !== lecture.current) return
      setResumes(lus)
      setErreur(null)
      const manquants = lus.map((r) => r.eleveId).filter((id) => !pseudosRef.current.has(id))
      if (manquants.length > 0) {
        const nouveaux = await chargerPseudos(supabase, manquants)
        setPseudos((p) => new Map([...Array.from(p), ...Array.from(nouveaux)]))
      }
    } catch (e) {
      if (n === lecture.current) setErreur((e as Error).message)
    } finally {
      if (n === lecture.current) setPret(true)
    }
  }, [supabase])

  // Relecture limitée : tout de suite si la dernière date de plus de 2 s,
  // sinon une seule, à la fin du délai.
  const demander = useCallback(() => {
    if (attente.current !== null) return
    const reste = DELAI_MS - (Date.now() - derniere.current)
    if (reste <= 0) {
      lire()
      return
    }
    attente.current = window.setTimeout(() => {
      attente.current = null
      lire()
    }, reste)
  }, [lire])

  useEffect(() => {
    if (!actif) return
    lire()
    const canal = supabase
      .channel(`fil_resume:${++compteurCanaux}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fil_message' }, () => demander())
      .subscribe((statut) => {
        // Réabonnement après une coupure : relecture.
        if (statut === 'SUBSCRIBED') demander()
      })
    function retour() {
      if (document.visibilityState === 'visible') demander()
    }
    document.addEventListener('visibilitychange', retour)
    window.addEventListener('focus', retour)
    return () => {
      supabase.removeChannel(canal)
      document.removeEventListener('visibilitychange', retour)
      window.removeEventListener('focus', retour)
      if (attente.current !== null) window.clearTimeout(attente.current)
      attente.current = null
    }
  }, [actif, supabase, lire, demander])

  const marquerVu = useCallback(
    (eleveId: string) => {
      setResumes((liste) => liste.map((r) => (r.eleveId === eleveId ? { ...r, attendReponse: false } : r)))
      demander()
    },
    [demander],
  )

  return { resumes, pseudos, pret, erreur, relire: demander, marquerVu }
}
