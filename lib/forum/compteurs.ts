import { createClient } from '@/lib/supabase/server'
import { estARepondre } from './sansReponse'

// Compteurs des boutons de l'en-tête partagé (EnTeteSuivi), lus côté serveur
// avec la session admin. 0 si la lecture échoue : pas de pastille.

const PAGE = 1000

// Questions du forum (sans topic) à répondre : règle de sansReponse.ts, la
// même que le filtre « À répondre » de /forum.
export async function compterARepondre(): Promise<number> {
  const supabase = createClient()
  const { data: questions, error } = await supabase
    .from('forum_tickets')
    .select('id, user_id, statut, created_at')
    .is('topic_id', null)
  if (error || !questions?.length) return 0
  const { data: profils, error: errAdmins } = await supabase.from('profil_public').select('id').eq('role', 'admin')
  if (errAdmins) return 0
  const admins = new Set((profils ?? []).map((p) => p.id as string))
  const messages: { ticket_id: string; user_id: string; created_at: string }[] = []
  for (let de = 0; ; de += PAGE) {
    const { data, error: e } = await supabase
      .from('forum_messages')
      .select('ticket_id, user_id, created_at')
      .order('id')
      .range(de, de + PAGE - 1)
    if (e) return 0
    messages.push(...(data ?? []))
    if ((data?.length ?? 0) < PAGE) break
  }
  return questions.filter((q) => estARepondre(q, messages, admins)).length
}

// Messages WhatsApp reçus non lus.
export async function compterWhatsAppNonLus(): Promise<number> {
  const { count, error } = await createClient()
    .from('whatsapp_message')
    .select('id', { count: 'exact', head: true })
    .eq('sens', 'entrant')
    .is('lu_le', null)
  return error ? 0 : count ?? 0
}
