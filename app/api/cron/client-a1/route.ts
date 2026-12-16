// ACT-128 (/api/cron/client-a1, exemptée de session par le middleware) : déclencheur immédiat du message A1 au client, appelé par le webhook Stripe
// (supabase/functions/abonnement-webhook) quand l'élève est au plan « abonne ».
// Protégé par CRON_SECRET (en-tête « Authorization: Bearer <secret> »). Corps : { "eleveId": "<uuid>" }.
// Idempotent : appeler plusieurs fois n'envoie A1 qu'une fois (lib/client/clientA1.ts).
import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { traiterClientA1 } from '@/lib/client/clientA1'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function autorise(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const recu = Buffer.from(req.headers.get('authorization') ?? '')
  const attendu = Buffer.from(`Bearer ${secret}`)
  return recu.length === attendu.length && timingSafeEqual(recu, attendu)
}

export async function POST(req: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ erreur: 'CRON_SECRET non configuré sur le serveur' }, { status: 500 })
  }
  if (!autorise(req)) return NextResponse.json({ erreur: 'Non autorisé' }, { status: 401 })

  const corps = (await req.json().catch(() => null)) as { eleveId?: unknown } | null
  const eleveId = typeof corps?.eleveId === 'string' ? corps.eleveId : ''
  if (!UUID.test(eleveId)) return NextResponse.json({ erreur: 'eleveId invalide' }, { status: 400 })

  const issue = await traiterClientA1(createAdminClient(), eleveId)
  return NextResponse.json(issue, { status: issue.statut === 'erreur' ? 500 : 200 })
}
