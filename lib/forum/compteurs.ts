import { createClient } from '@/lib/supabase/server'
import { estSansReponse } from './sansReponse'

// Compteurs des boutons de l'en-tête partagé (EnTeteSuivi), lus côté serveur
// avec la session admin. 0 si la lecture échoue : pas de pastille.

const PAGE = 1000

// Questions du forum (sans topic) sans réponse : règle de sansReponse.ts, la
// même que le filtre de /forum.
export async function compterSansReponse(): Promise<number> {
  const supabase = createClient()
  const { data: questions, error } = await supabase.from('forum_tickets').select('id, user_id').is('topic_id', null)
  if (error || !questions?.length) return 0
  const messages: { ticket_id: string; user_id: string }[] = []
  for (let de = 0; ; de += PAGE) {
    const { data, error: e } = await supabase.from('forum_messages').select('ticket_id, user_id').order('id').range(de, de + PAGE - 1)
    if (e) return 0
    messages.push(...(data ?? []))
    if ((data?.length ?? 0) < PAGE) break
  }
  return questions.filter((q) => estSansReponse(q, messages)).length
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
