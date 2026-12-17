import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { compterARepondre, compterWhatsAppNonLus } from '@/lib/forum/compteurs'
import { voitConversations } from '@/lib/featureFlags'
import { compterFilsEnAttente } from '@/lib/fil/donnees'
import BoutonPastille from './BoutonPastille'

// En-tête partagé de /suivi, /forum et /data (pages indépendantes de l'app) :
// « MONSTRO » à gauche ; au centre, le sélecteur passé par la page (vues de
// /suivi) ; à droite, pour un admin seulement, « Suivi » (WhatsApp non lus),
// « Forum » (questions à répondre) et « Data », la page courante active.
// Non-admin (élève sur /forum) : « MONSTRO · Forum », sans compteur.
// Sous 768 px, les blocs passent à la ligne si la place manque.
// Drapeau CONVERSATIONS : la pastille « Forum » compte les élèves dont le fil
// attend une réponse (fil_resume), au lieu des questions du forum.

export type PageSuivi = 'suivi' | 'forum' | 'data'

export default async function EnTeteSuivi({ page, selecteur }: { page: PageSuivi; selecteur?: ReactNode }) {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: profil } = user
    ? await supabase.from('user_profile').select('role').eq('id', user.id).single()
    : { data: null }
  const admin = profil?.role === 'admin'
  const compterForum = () =>
    user && voitConversations(user.id, profil?.role) ? compterFilsEnAttente(supabase).catch(() => 0) : compterARepondre()
  const [nonLus, aRepondre] = admin ? await Promise.all([compterWhatsAppNonLus(), compterForum()]) : [0, 0]

  return (
    <header className="sticky top-0 z-20 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#ECECEF] bg-white px-5 py-2 md:grid md:grid-cols-[1fr_auto_1fr]">
      <span className="flex items-baseline gap-3">
        <span className="text-[17px] font-extrabold tracking-[0.06em] text-[#6D28D9]">MONSTRO</span>
        {!admin && page === 'forum' && <span className="text-base font-bold text-[#1E2233]">Forum</span>}
      </span>
      <div className="flex justify-center">{selecteur}</div>
      {admin ? (
        <nav aria-label="Pages d'administration" className="flex flex-wrap items-center gap-3 md:justify-self-end">
          <BoutonPastille href="/suivi" libelle="Suivi" count={nonLus} sensPastille="non lus" actif={page === 'suivi'} />
          <BoutonPastille href="/forum" libelle="Forum" count={aRepondre} sensPastille="à répondre" actif={page === 'forum'} />
          <BoutonPastille href="/data" libelle="Data" actif={page === 'data'} />
        </nav>
      ) : (
        <span />
      )}
    </header>
  )
}
