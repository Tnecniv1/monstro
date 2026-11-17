// Relances WhatsApp automatiques (lib/relances/relances.ts), appelées toutes les heures par un
// Cron Job Render. Protégées par CRON_SECRET (en-tête « Authorization: Bearer <secret> »).
// - À chaque appel : bienvenue des nouveaux abonnés.
// - À l'appel de 18 h heure de Paris seulement (Render planifie en UTC) : vérification des absences.
//
// RELANCES_DRY_RUN : simulation (décisions enregistrées en « dry_run », rien n'est envoyé) sauf si
// la variable vaut exactement « false ».
// RELANCES_ABSENCES_DEPUIS (YYYY-MM-DD) : mise en service. Les jours d'absence sont comptés à partir
// de max(derniere_session, cette date) : aucun épisode n'est ignoré. Obligatoire en mode réel ;
// absente en simulation, pas de règle de démarrage.
//
// Paramètres de test (optionnels) :
//   ?force=1             lance la vérification des absences quelle que soit l'heure
//   ?eleve=<uuid>        ne traite que cet élève
//   ?date=YYYY-MM-DD     jour simulé (Paris) : J+2, J+3 et reprise sans attendre
//   ?dry=1               force la simulation, même si RELANCES_DRY_RUN=false
import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { maintenantParis } from '@/lib/agora/planning'
import { configurationManquante, executerRelances } from '@/lib/relances/relances'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const HEURE_PARIS = 18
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
  const verificationQuotidienne = heureParis === HEURE_PARIS || params.get('force') === '1'

  // Mise en service des relances d'absence : les épisodes commencés avant sont ignorés
  const brut = process.env.RELANCES_ABSENCES_DEPUIS?.trim()
  const absencesDepuis = brut && dateValide(brut) ? brut : null
  if (!absencesDepuis) {
    console.warn('[cron relances] RELANCES_ABSENCES_DEPUIS absente ou invalide (YYYY-MM-DD attendu)')
  }

  // Envoi réel : configuration complète exigée AVANT toute décision, pour ne jamais
  // enregistrer une relance comme traitée alors qu'elle n'aurait pas pu partir
  if (!dryRun) {
    const manquantes = configurationManquante()
    if (!absencesDepuis) manquantes.push('RELANCES_ABSENCES_DEPUIS (date YYYY-MM-DD)')
    if (manquantes.length > 0) {
      console.error('[cron relances] configuration manquante', manquantes)
      return NextResponse.json({ erreur: `Configuration manquante : ${manquantes.join(', ')}` }, { status: 500 })
    }
  }

  try {
    const issue = await executerRelances(createAdminClient(), {
      aujourdhui: dateSimulee ?? maintenant.date,
      dryRun,
      verificationQuotidienne,
      eleveId,
      absencesDepuis,
    })
    if (issue.occupe) return NextResponse.json({ ignore: 'traitement déjà en cours' })
    console.log(
      '[cron relances]',
      JSON.stringify({ aujourdhui: issue.aujourdhui, dryRun, verificationQuotidienne, heureParis, bilan: issue.bilan }),
    )
    return NextResponse.json({ heureParis, ...issue })
  } catch (e) {
    console.error('[cron relances]', (e as Error).message)
    return NextResponse.json({ erreur: (e as Error).message }, { status: 500 })
  }
}

export const GET = traiter
export const POST = traiter
