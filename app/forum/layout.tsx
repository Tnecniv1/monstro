import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { createClient } from '@/lib/supabase/server'
import BoutonPastille from '../components/BoutonPastille'
import { isForumAdmin } from './adminGate'

// Section /forum/* : indépendante de l'application (ni barre d'onglets ni
// barre latérale ; bandeau de l'app exclu dans AppDownloadBanner), comme
// /suivi. Accès inchangé : session et plan vérifiés par le middleware, rôle
// admin par isForumAdmin. En-tête : « MONSTRO · Forum » et, pour l'admin,
// « Suivi » (pastille : messages WhatsApp non lus), même bouton que
// « Forum » dans l'en-tête de /suivi.
// Police Plus Jakarta Sans, chargée pour cette section seulement.

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Forum — Monstro',
}

export default async function ForumLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: profil } = user
    ? await supabase.from('user_profile').select('role').eq('id', user.id).single()
    : { data: null }
  const isAdmin = isForumAdmin(profil?.role)
  const { count: nonLus } = isAdmin
    ? await supabase.from('whatsapp_message').select('id', { count: 'exact', head: true }).eq('sens', 'entrant').is('lu_le', null)
    : { count: 0 }

  return (
    <div className={`${jakarta.className} min-h-dvh bg-[#FAFAFA] text-[#1E2233]`}>
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#ECECEF] bg-white px-5">
        <Link href="/forum" className="flex items-baseline gap-3">
          <span className="text-[17px] font-extrabold tracking-[0.06em] text-[#6D28D9]">MONSTRO</span>
          <span className="text-base font-bold text-[#1E2233]">Forum</span>
        </Link>
        {isAdmin && <BoutonPastille href="/suivi" libelle="Suivi" count={nonLus ?? 0} sensPastille="non lus" />}
      </header>
      {children}
    </div>
  )
}
