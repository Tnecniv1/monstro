import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getUser } from '@/lib/supabase/getUser'
import { voitConversations } from '@/lib/featureFlags'
import ListeQuestions, { type FiltreListe } from './ListeQuestions'
import Messagerie from './Messagerie'
import MessagerieFil from './MessagerieFil'
import { isForumAdmin } from './adminGate'
import type { Feuille } from './types'

// Forum. Admin : messagerie façon WhatsApp Web (Messagerie), toutes les
// questions à gauche, la question ouverte à droite. Élève : une seule liste
// de questions (ListeQuestions), une ligne par question, dépliée sur place
// avec ses réponses et un champ pour répondre ; ?filtre=toutes : toutes les
// questions ; sinon celles sans réponse.
// Admin avec le drapeau CONVERSATIONS : MessagerieFil (un fil par élève) à
// la place de Messagerie.
// Élève avec le drapeau CONVERSATIONS : redirigé vers /conversations (la
// liste de questions ne sert plus qu'en retour arrière, drapeau coupé).
// En-tête et bouton « Suivi » : layout.tsx.
export default async function ForumPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined }
}) {
  const { user, profile } = await getUser()
  if (!isForumAdmin(profile?.role) && voitConversations(user.id, profile?.role)) {
    redirect('/conversations')
  }
  const brut = Array.isArray(searchParams.filtre) ? searchParams.filtre[0] : searchParams.filtre
  const filtre: FiltreListe = brut === 'toutes' ? 'toutes' : 'sans-reponse'

  // Référence des questions (« Feuille · Exo n »).
  const { data: feuilles } = await createClient().from('feuille_entrainement').select('id, titre, volume')

  if (isForumAdmin(profile?.role)) {
    return (
      <main className="h-full">
        {voitConversations(user.id, profile?.role) ? (
          <MessagerieFil feuilles={(feuilles ?? []) as Feuille[]} userId={user.id} />
        ) : (
          <Messagerie feuilles={(feuilles ?? []) as Feuille[]} userId={user.id} />
        )}
      </main>
    )
  }

  return (
    <main className="mx-auto flex max-w-[820px] flex-col gap-4 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-[22px] font-extrabold tracking-[-0.01em]">Questions</h1>
        <nav aria-label="Filtre des questions" className="flex rounded-full border border-[#ECECEF] bg-white p-1">
          {(
            [
              { cle: 'sans-reponse', libelle: 'Sans réponse', href: '/forum' },
              { cle: 'toutes', libelle: 'Toutes', href: '/forum?filtre=toutes' },
            ] as const
          ).map((f) => {
            const actif = f.cle === filtre
            return (
              <Link
                key={f.cle}
                href={f.href}
                aria-current={actif ? 'page' : undefined}
                className={`flex h-8 items-center rounded-full px-4 text-sm font-bold transition-colors ${
                  actif ? 'bg-[#F3EEFD] text-[#6D28D9]' : 'text-[#5B5D6E] hover:text-[#1E2233]'
                }`}
              >
                {f.libelle}
              </Link>
            )
          })}
        </nav>
      </div>

      <ListeQuestions
        filtre={filtre}
        feuilles={(feuilles ?? []) as Feuille[]}
        userId={user.id}
        isAdmin={false}
      />
    </main>
  )
}
