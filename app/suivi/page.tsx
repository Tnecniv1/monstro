import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/requireAdmin'
import EnTeteSuivi from '../components/EnTeteSuivi'
import VueMessages from './VueMessages'
import VuePosition from './VuePosition'
import VueSituation from './VueSituation'

// Suivi (admin) : en-tête « MONSTRO » et bascule Messages | Situation |
// Position ; la vue vient de l'adresse (?vue=, Messages par défaut).
// Situation : régularité des élèves (VueSituation). Position : avancée dans
// les 7 premières étapes (VuePosition).
// En-tête partagé avec /forum et /data (EnTeteSuivi) : le sélecteur des vues
// y est passé au centre.

type Vue = 'messages' | 'situation' | 'position'

const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'messages', libelle: 'Messages' },
  { cle: 'situation', libelle: 'Situation' },
  { cle: 'position', libelle: 'Position' },
]

export default async function SuiviPage({ searchParams }: { searchParams: { vue?: string | string[] } }) {
  await requireAdmin()
  const brut = Array.isArray(searchParams.vue) ? searchParams.vue[0] : searchParams.vue
  const vue: Vue = VUES.some((v) => v.cle === brut) ? (brut as Vue) : 'messages'

  return (
    <div className="flex h-full flex-col">
      <EnTeteSuivi
        page="suivi"
        selecteur={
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
        }
      />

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
