import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getUser } from '@/lib/supabase/getUser'
import { isForumAdmin } from '../../../adminGate'
import ProblemeClient from './ProblemeClient'

// Page d'un problème du forum (feuille + numéro) : énoncé (lien vers le PDF de
// la feuille, l'énoncé seul n'existant pas en base), question, fil.
export default async function ProblemePage({ params }: { params: { feuilleId: string; numero: string } }) {
  const numero = Number(params.numero)
  if (!/^[0-9a-f-]{36}$/i.test(params.feuilleId) || !Number.isInteger(numero) || numero < 1) notFound()

  const { user, profile } = await getUser()
  const { data: feuille } = await createClient()
    .from('feuille_entrainement')
    .select('id, titre, pdf_url')
    .eq('id', params.feuilleId)
    .maybeSingle()
  if (!feuille) notFound()

  return (
    <div>
      <div className="mx-auto max-w-[760px] space-y-5 px-4 py-5">
        <Link
          href="/forum"
          className="-ml-2 inline-flex min-h-[44px] items-center px-2 text-sm font-medium text-text-secondary hover:text-text-primary transition-colors"
        >
          ‹ Retour au forum
        </Link>

        <ProblemeClient
          feuille={feuille as { id: string; titre: string; pdf_url: string | null }}
          numero={numero}
          userId={user.id}
          isAdmin={isForumAdmin(profile?.role)}
        />
      </div>
    </div>
  )
}
