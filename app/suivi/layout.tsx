import type { Metadata } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { requireAdmin } from '@/lib/admin/requireAdmin'

// Page admin monstro.fr/suivi : indépendante de l'application élève (ni
// barre d'onglets ni navigation de l'app ; bandeau de l'app exclu dans
// AppDownloadBanner). Réservée aux admins (requireAdmin : redirection vers
// « / » sinon). Police Plus Jakarta Sans, chargée pour cette section seulement.

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Suivi — Monstro',
  robots: { index: false, follow: false },
}

export default async function SuiviLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin()
  return <div className={`${jakarta.className} h-dvh overflow-hidden bg-[#FAFAFA] text-[#1E2233]`}>{children}</div>
}
