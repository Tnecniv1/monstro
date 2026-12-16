import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { voitConversations } from '@/lib/featureFlags'
import { createClient } from '@/lib/supabase/server'
import AvecBarreOnglets from '../components/navigation/AvecBarreOnglets'
import PageConversations from './PageConversations'

// Page Conversations (ACT-127) : le fil complet de l'élève avec Vincent, en
// blocs par exercice + Général (PageConversations). Réservée au drapeau
// CONVERSATIONS (lib/featureFlags.ts) : sans lui, retour à « / ». Même mise
// en page que l'écran Exercice (barre latérale à gauche).

export const metadata: Metadata = { title: 'Conversations — Monstro' }

export default async function ConversationsPage() {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data } = await supabase.from('user_profile').select('role, confidentiel').eq('id', user.id).single()
  const profil = data as { role: string | null; confidentiel: boolean | null } | null
  if (!voitConversations(user.id, profil?.role)) redirect('/')

  return (
    <AvecBarreOnglets profil={{ role: profil?.role ?? null, confidentiel: profil?.confidentiel ?? null, userId: user.id }}>
      <PageConversations userId={user.id} isAdmin={profil?.role === 'admin'} />
    </AvecBarreOnglets>
  )
}
