'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { chargerTitresFeuilles } from './donnees'

// Titres des feuilles demandées, lus une fois par onglet (cache du module) et
// par lot ; chaque composant qui les utilise est prévenu à leur arrivée.
// Feuille absente ou pas encore lue : pas d'entrée.

const cache = new Map<string, string>()
const demandees = new Set<string>()
const abonnes = new Set<() => void>()

export function useTitresFeuilles(ids: (string | null | undefined)[]): Map<string, string> {
  const [version, setVersion] = useState(0)
  const cle = Array.from(new Set(ids.filter((id): id is string => !!id))).sort().join(',')

  useEffect(() => {
    const prevenir = () => setVersion((v) => v + 1)
    abonnes.add(prevenir)
    return () => {
      abonnes.delete(prevenir)
    }
  }, [])

  useEffect(() => {
    const manquants = cle ? cle.split(',').filter((id) => !cache.has(id) && !demandees.has(id)) : []
    if (manquants.length === 0) return
    manquants.forEach((id) => demandees.add(id))
    chargerTitresFeuilles(createClient(), manquants)
      .then((titres) => {
        titres.forEach((t, id) => cache.set(id, t))
        abonnes.forEach((f) => f())
      })
      // Échec : nouvelle tentative au prochain changement.
      .catch(() => manquants.forEach((id) => demandees.delete(id)))
  }, [cle])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => new Map(cache), [cle, version])
}
