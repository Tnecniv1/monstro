import type { Metadata } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { requireAdmin } from '@/lib/admin/requireAdmin'
import EnTeteSuivi from '../components/EnTeteSuivi'

// Page admin monstro.fr/data : indépendante de l'application, comme /suivi et
// /forum (en-tête partagé EnTeteSuivi ; bandeau de l'app exclu dans
// AppDownloadBanner). Réservée aux admins (requireAdmin : redirection vers
// « / » sinon). Police Plus Jakarta Sans, chargée pour cette section seulement.

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Data — Monstro',
  robots: { index: false, follow: false },
}

export default async function DataLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin()
  return (
    <div className={`${jakarta.className} min-h-dvh bg-[#FAFAFA] text-[#1E2233]`}>
      <EnTeteSuivi page="data" />
      {children}
    </div>
  )
}
