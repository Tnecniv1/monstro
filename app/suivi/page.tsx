import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/requireAdmin'
import { estSansReponse } from '@/lib/forum/sansReponse'
import { createClient } from '@/lib/supabase/server'
import BoutonPastille from '../components/BoutonPastille'
import VueMessages from './VueMessages'
import VuePosition from './VuePosition'
import VueSituation from './VueSituation'

// Suivi (admin) : en-tête « MONSTRO » et bascule Messages | Situation |
// Position ; la vue vient de l'adresse (?vue=, Messages par défaut).
// Situation : régularité des élèves (VueSituation). Position : avancée dans
// les 7 premières étapes (VuePosition).
// À droite du sélecteur : bouton « Forum », pastille = questions sans réponse
// (règle de lib/forum/sansReponse.ts, la même que le filtre de /forum).

type Vue = 'messages' | 'situation' | 'position'

// Questions du forum (sans topic) sans réponse ; 0 si la lecture échoue.
async function compterSansReponse(): Promise<number> {
  const supabase = createClient()
  const { data: questions, error } = await supabase.from('forum_tickets').select('id, user_id').is('topic_id', null)
  if (error || !questions?.length) return 0
  const messages: { ticket_id: string; user_id: string }[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error: e } = await supabase.from('forum_messages').select('ticket_id, user_id').order('id').range(de, de + 999)
    if (e) return 0
    messages.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) break
  }
  return questions.filter((q) => estSansReponse(q, messages)).length
}

const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'messages', libelle: 'Messages' },
  { cle: 'situation', libelle: 'Situation' },
  { cle: 'position', libelle: 'Position' },
]

export default async function SuiviPage({ searchParams }: { searchParams: { vue?: string | string[] } }) {
  await requireAdmin()
  const brut = Array.isArray(searchParams.vue) ? searchParams.vue[0] : searchParams.vue
  const vue: Vue = VUES.some((v) => v.cle === brut) ? (brut as Vue) : 'messages'
  const sansReponse = await compterSansReponse()

  return (
    <div className="flex h-full flex-col">
      <header className="grid min-h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-[#ECECEF] bg-white px-5 py-2">
        <span className="text-[17px] font-extrabold tracking-[0.06em] text-[#6D28D9]">MONSTRO</span>
        {/* Sélecteur, puis bouton « Forum » (dessous si la place manque). */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <nav aria-label="Vues du suivi" className="flex rounded-full border border-[#ECECEF] bg-[#FAFAFA] p-1">
            {VUES.map((v) => {
              const active = v.cle === vue
              return (
                <Link
                  key={v.cle}
                  href={v.cle === 'messages' ? '/suivi' : `/suivi?vue=${v.cle}`}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-8 items-center rounded-full px-4 text-sm font-bold transition-colors ${
                    active ? 'border border-[#ECECEF] bg-white text-[#1E2233]' : 'border border-transparent text-[#5B5D6E] hover:text-[#1E2233]'
                  }`}
                >
                  {v.libelle}
                </Link>
              )
            })}
          </nav>
          <BoutonPastille href="/forum" libelle="Forum" count={sansReponse} sensPastille="sans réponse" />
        </div>
        <span />
      </header>

      <main className="min-h-0 flex-1">
        {vue === 'messages' ? (
          <VueMessages />
        ) : vue === 'situation' ? (
          <VueSituation />
        ) : (
          <VuePosition />
        )}
      </main>
    </div>
  )
}
