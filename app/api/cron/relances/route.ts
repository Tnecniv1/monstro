// Relances WhatsApp automatiques (lib/relances/relances.ts), appelées toutes les heures par un
// Cron Job Render. Protégées par CRON_SECRET (en-tête « Authorization: Bearer <secret> »).
// - À chaque appel : message A1 au client (ACT-128, filet de sécurité du webhook Stripe), puis
//   bienvenue des nouveaux abonnés.
// - À l'appel de 16 h 30 heure de Paris seulement : vérification des absences. Render planifie en
//   UTC ; avec « 30 * * * * », un appel tombe chaque jour à 16 h 30 de Paris, heure d'été comme
//   d'hiver. La fenêtre [16 h 30, 17 h 30[ ne contient qu'un appel horaire.
//
// RELANCES_DRY_RUN : simulation des relances d'absence (décisions enregistrées en « dry_run », rien
// n'est envoyé) sauf si la variable vaut exactement « false ». La bienvenue part toujours en réel.
//
// Paramètres de test (optionnels) :
//   ?force=1             lance la vérification des absences quelle que soit l'heure
//   ?eleve=<uuid>        ne traite que cet élève
//   ?date=YYYY-MM-DD     jour simulé (Paris) : J=2 et J=3 sans attendre
//   ?dry=1               force la simulation des absences, même si RELANCES_DRY_RUN=false
import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { maintenantParis } from '@/lib/agora/planning'
import { traiterClientsA1EnAttente } from '@/lib/client/clientA1'
import { configurationManquante, executerRelances } from '@/lib/relances/relances'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Vérification des absences : 16 h 30 heure de Paris (minutes depuis minuit)
const DEBUT_VERIFICATION = 16 * 60 + 30
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function autorise(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const recu = Buffer.from(req.headers.get('authorization') ?? '')
  const attendu = Buffer.from(`Bearer ${secret}`)
  return recu.length === attendu.length && timingSafeEqual(recu, attendu)
}

function dateValide(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
}

async function traiter(req: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ erreur: 'CRON_SECRET non configuré sur le serveur' }, { status: 500 })
  }
  if (!autorise(req)) return NextResponse.json({ erreur: 'Non autorisé' }, { status: 401 })

  const params = req.nextUrl.searchParams
  const eleveId = params.get('eleve') ?? undefined
  if (eleveId && !UUID.test(eleveId)) return NextResponse.json({ erreur: 'Paramètre eleve invalide' }, { status: 400 })
  const dateSimulee = params.get('date')
  if (dateSimulee && !dateValide(dateSimulee)) {
    return NextResponse.json({ erreur: 'Paramètre date invalide (YYYY-MM-DD)' }, { status: 400 })
  }

  const maintenant = maintenantParis()
  const heureParis = Math.floor(maintenant.minutes / 60)
  const dryRun = process.env.RELANCES_DRY_RUN !== 'false' || params.get('dry') === '1'
  const verificationQuotidienne =
    (maintenant.minutes >= DEBUT_VERIFICATION && maintenant.minutes < DEBUT_VERIFICATION + 60) ||
    params.get('force') === '1'

  // Configuration complète exigée AVANT toute décision, même en simulation (la bienvenue part
  // toujours en réel) : jamais de relance enregistrée comme traitée sans avoir pu partir
  const manquantes = configurationManquante()
  if (manquantes.length > 0) {
    console.error('[cron relances] configuration manquante', manquantes)
    return NextResponse.json({ erreur: `Configuration manquante : ${manquantes.join(', ')}` }, { status: 500 })
  }

  try {
    const supabase = createAdminClient()
    // ACT-128 avant la bienvenue : le référent client doit exister pour qu'elle le voie. Ne lève jamais.
    const clientsA1 = await traiterClientsA1EnAttente(supabase, eleveId)
    const issue = await executerRelances(supabase, {
      aujourdhui: dateSimulee ?? maintenant.date,
      dryRun,
      verificationQuotidienne,
      eleveId,
    })
    if (issue.occupe) return NextResponse.json({ ignore: 'traitement déjà en cours' })
    console.log(
      '[cron relances]',
      JSON.stringify({ aujourdhui: issue.aujourdhui, dryRun, verificationQuotidienne, heureParis, bilan: issue.bilan }),
    )
    return NextResponse.json({ heureParis, clientsA1, ...issue })
  } catch (e) {
    console.error('[cron relances]', (e as Error).message)
    return NextResponse.json({ erreur: (e as Error).message }, { status: 500 })
  }
}

export const GET = traiter
export const POST = traiter
