import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { voitConversations } from '@/lib/featureFlags'
import { getUser } from '@/lib/supabase/getUser'
import { createClient } from '@/lib/supabase/server'
import DebugFil, { type EleveDebug } from './DebugFil'

// Page de test TEMPORAIRE de la couche de données des Conversations (ACT-127,
// étape a) : à supprimer à la fin du chantier. Comptes du drapeau
// CONVERSATIONS seulement (admin, compte de test qui joue l'élève) ; sinon 404.
// Un élève ne lit que son propre fil (RLS) : la liste ne montre que le sien.

export const metadata: Metadata = { title: 'Debug fil — Monstro', robots: { index: false, follow: false } }

export default async function DebugFilPage() {
  const { user, profile } = await getUser()
  if (!voitConversations(user.id, profile?.role)) notFound()

  const supabase = createClient()
  // Élèves ayant un fil : tous pour l'admin ; sinon le sien seulement (la RLS
  // laisserait aussi passer les messages publiés des autres).
  const requete = supabase.from('fil_message').select('eleve_id')
  const { data: lignes } = await (profile?.role === 'admin' ? requete : requete.eq('eleve_id', user.id))
  const compte = new Map<string, number>()
  for (const l of (lignes ?? []) as { eleve_id: string }[]) compte.set(l.eleve_id, (compte.get(l.eleve_id) ?? 0) + 1)
  const ids = Array.from(compte.keys())
  const { data: profils } = ids.length
    ? await supabase.from('profil_public').select('id, pseudo').in('id', ids)
    : { data: [] }
  const pseudos = new Map(((profils ?? []) as { id: string; pseudo: string | null }[]).map((p) => [p.id, p.pseudo]))
  const eleves: EleveDebug[] = ids
    .map((id) => ({ id, pseudo: pseudos.get(id)?.trim() || id.slice(0, 8), messages: compte.get(id) ?? 0 }))
    .sort((a, b) => a.pseudo.localeCompare(b.pseudo))

  const { data: feuilles } = await supabase.from('feuille_entrainement').select('id, titre').order('titre')

  return (
    <DebugFil
      moiId={user.id}
      role={profile?.role ?? null}
      eleves={eleves}
      feuilles={((feuilles ?? []) as { id: string; titre: string | null }[]).map((f) => ({ id: f.id, titre: f.titre ?? f.id }))}
    />
  )
}
