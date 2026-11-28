import type { Metadata } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import EnTeteSuivi from '../components/EnTeteSuivi'

// Section /forum/* : indépendante de l'application (ni barre d'onglets ni
// barre latérale ; bandeau de l'app exclu dans AppDownloadBanner), comme
// /suivi. Accès inchangé : session et plan vérifiés par le middleware, rôle
// admin par isForumAdmin. En-tête partagé avec /suivi et /data (EnTeteSuivi) :
// boutons Suivi | Forum | Data pour l'admin, « MONSTRO · Forum » sinon.
// Police Plus Jakarta Sans, chargée pour cette section seulement.

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Forum — Monstro',
}

export default function ForumLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${jakarta.className} min-h-dvh bg-[#FAFAFA] text-[#1E2233]`}>
      <EnTeteSuivi page="forum" />
      {children}
    </div>
  )
}
