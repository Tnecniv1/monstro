'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'
import { voitConversations } from '@/lib/featureFlags'
import { useFil, type Fil } from '@/lib/fil/useFil'

// Fil de l'utilisateur connecté (Conversations, ACT-127), partagé par la
// barre latérale, le bandeau et les pages : un seul chargement et un seul
// abonnement Realtime. Monté dans app/layout.tsx, qui ne se démonte jamais.
// Inerte (aucune requête) tant qu'une page ne l'a pas activé avec
// activer(userId, role), et seulement si le drapeau CONVERSATIONS
// (lib/featureFlags.ts) est vrai pour ce compte. Remis à zéro à la
// déconnexion.

type Valeur = Fil & {
  actif: boolean
  activer: (userId: string, role: string | null) => void
}

const FilContext = createContext<Valeur | null>(null)

export function FilProvider({ children }: { children: ReactNode }) {
  const [moiId, setMoiId] = useState<string | null>(null)

  const activer = useCallback((userId: string, role: string | null) => {
    const id = voitConversations(userId, role) ? userId : null
    setMoiId((avant) => (avant === id ? avant : id))
  }, [])

  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setMoiId(null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // Le fil de l'utilisateur est le sien : eleve_id = moi.
  const fil = useFil(moiId, moiId)
  const valeur = useMemo(() => ({ ...fil, actif: moiId !== null, activer }), [fil, moiId, activer])
  return <FilContext.Provider value={valeur}>{children}</FilContext.Provider>
}

export function useFilContexte(): Valeur {
  const v = useContext(FilContext)
  if (!v) throw new Error('useFilContexte hors de FilProvider (app/layout.tsx).')
  return v
}
