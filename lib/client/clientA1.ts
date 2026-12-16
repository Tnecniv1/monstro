// ACT-128 : message A1 au client (celui qui paye, le plus souvent le parent) après le paiement.
// Le client vit dans Sauron : il est lu UNE fois, par la graine de l'élève, puis ajouté comme
// référent de l'élève (lien est_client). Ensuite Monstro le gère seul : ses réponses WhatsApp
// arrivent dans son fil référent de /suivi (rattachement par numéro).
//
// Deux déclencheurs, une seule fonction idempotente (traiterClientA1) :
// - immédiat : webhook Stripe (supabase/functions/abonnement-webhook) → app/api/client-a1 ;
// - filet de sécurité : cron horaire des relances (traiterClientsA1EnAttente), qui envoie aussi A1
//   quand Vincent a rattaché une graine à la main.
//
// ACT128_ACTIF différent de « true » : tout est calculé et journalisé, mais rien n'est écrit
// (ni référent, ni lien, ni date) et aucun message ne part.
//
// Un seul envoi même si plusieurs passages se chevauchent (Stripe envoie « created » et « updated »
// à ~2 s d'écart, le cron peut tomber au même moment) : après l'appel à Sauron, a1_envoye_at est
// réservée en base par une mise à jour conditionnelle (« where a1_envoye_at is null ») ; seul le
// passage qui obtient la ligne écrit le référent, le lien client et envoie. Tout échec après la
// réservation (référent, lien, envoi Twilio) l'annule (null).
// Serveur uniquement : `supabase` doit être le client service role.
import type { SupabaseClient } from '@supabase/supabase-js'
import { memeNumero } from '@/lib/relances/eleveLuiMeme'
import { envoyerModeleWhatsApp } from '@/lib/twilio/envoi'
import { normaliserTelephone } from '@/lib/twilio/telephone'
import { LIBELLES_AUTOMATIQUES, insererMessageWhatsApp } from '@/lib/twilio/whatsappMessage'

const VARIABLE_MODELE = 'TWILIO_TPL_CLIENT_A1'
// Sauron est hébergé sur Render : le premier appel peut attendre son réveil
const DELAI_SAURON_MS = 25_000

export type IssueClientA1 = {
  eleveId: string
  statut:
    | 'envoye'
    | 'simulation'
    | 'deja_envoye'
    | 'en_cours'
    | 'non_concerne'
    | 'sans_graine'
    | 'client_introuvable'
    | 'erreur'
  detail: string
}

export type ClientSauron = {
  prenom: string | null
  nom: string | null
  telephone: string | null
  source: 'client' | 'lead'
  id: string
}

/** Envois réels et écritures autorisés seulement si ACT128_ACTIF vaut exactement « true ». */
export function act128Actif(): boolean {
  return process.env.ACT128_ACTIF === 'true'
}

/** Date de mise en service (ACT128_DEPUIS), ou null si absente ou invalide. */
export function act128Depuis(): Date | null {
  const brut = process.env.ACT128_DEPUIS
  if (!brut || Number.isNaN(Date.parse(brut))) return null
  return new Date(brut)
}

function journal(issue: IssueClientA1): IssueClientA1 {
  const ligne = `[client A1] ${issue.eleveId.slice(0, 8)} ${issue.statut} — ${issue.detail}`
  if (issue.statut === 'erreur' || issue.statut === 'client_introuvable') console.error(ligne)
  else console.log(ligne)
  return issue
}

type ReponseSauron = { ok: true; client: ClientSauron } | { ok: false; statut: IssueClientA1['statut']; detail: string }

/** GET {SAURON_API_URL}/api/monstro/client?graine=… Ne lève jamais. */
export async function lireClientSauron(graine: string): Promise<ReponseSauron> {
  const base = process.env.SAURON_API_URL
  const secret = process.env.MONSTRO_API_SECRET
  if (!base || !secret) {
    return { ok: false, statut: 'erreur', detail: 'SAURON_API_URL ou MONSTRO_API_SECRET non configurée' }
  }
  const url = `${base.replace(/\/+$/, '')}/api/monstro/client?graine=${encodeURIComponent(graine)}`
  let rep: Response
  try {
    rep = await fetch(url, {
      headers: { Authorization: `Bearer ${secret}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(DELAI_SAURON_MS),
    })
  } catch (e) {
    return { ok: false, statut: 'erreur', detail: `Sauron injoignable : ${(e as Error).message}` }
  }
  if (rep.status === 404) return { ok: false, statut: 'client_introuvable', detail: `graine « ${graine} » inconnue de Sauron (404)` }
  if (rep.status === 409) return { ok: false, statut: 'client_introuvable', detail: `graine « ${graine} » ambiguë dans Sauron (409)` }
  if (!rep.ok) return { ok: false, statut: 'erreur', detail: `Sauron a répondu HTTP ${rep.status}` }
  try {
    const client = (await rep.json()) as ClientSauron
    return { ok: true, client }
  } catch {
    return { ok: false, statut: 'erreur', detail: 'réponse de Sauron illisible' }
  }
}

type Profil = { id: string; plan: string | null; graine: string | null; a1_envoye_at: string | null }
type Referent = { id: string; telephone: string | null; relation: string | null }

/**
 * Envoie A1 au client de l'élève, au plus une fois (a1_envoye_at). Ne lève jamais : toute
 * situation est renvoyée et journalisée. Rien n'est écrit tant que Sauron n'a pas renvoyé un
 * client avec un téléphone.
 */
export async function traiterClientA1(supabase: SupabaseClient, eleveId: string): Promise<IssueClientA1> {
  try {
    return journal(await traiter(supabase, eleveId))
  } catch (e) {
    return journal({ eleveId, statut: 'erreur', detail: (e as Error).message })
  }
}

async function traiter(supabase: SupabaseClient, eleveId: string): Promise<IssueClientA1> {
  const actif = act128Actif()
  const { data: profil, error: errProfil } = await supabase
    .from('user_profile')
    .select('id, plan, graine, a1_envoye_at')
    .eq('id', eleveId)
    .maybeSingle<Profil>()
  if (errProfil) throw new Error(`profil illisible : ${errProfil.message}`)
  if (!profil) return { eleveId, statut: 'non_concerne', detail: 'élève introuvable' }
  if (profil.a1_envoye_at) return { eleveId, statut: 'deja_envoye', detail: `A1 déjà envoyé le ${profil.a1_envoye_at}` }
  if (profil.plan !== 'abonne') return { eleveId, statut: 'non_concerne', detail: `plan « ${profil.plan ?? 'aucun'} »` }
  const graine = profil.graine?.trim()
  if (!graine) return { eleveId, statut: 'sans_graine', detail: 'graine vide : rattachement manuel à faire' }

  const depuis = act128Depuis()
  if (!depuis) return { eleveId, statut: 'erreur', detail: 'ACT128_DEPUIS absente ou invalide' }
  const { data: abonnement, error: errAbo } = await supabase
    .from('abonnement')
    .select('created_at')
    .eq('user_id', eleveId)
    .maybeSingle<{ created_at: string | null }>()
  if (errAbo) throw new Error(`abonnement illisible : ${errAbo.message}`)
  if (!abonnement?.created_at || Date.parse(abonnement.created_at) < depuis.getTime()) {
    return { eleveId, statut: 'non_concerne', detail: 'abonnement antérieur à ACT128_DEPUIS' }
  }

  const contentSid = process.env[VARIABLE_MODELE]
  if (!contentSid) return { eleveId, statut: 'erreur', detail: `${VARIABLE_MODELE} non configurée` }

  const sauron = await lireClientSauron(graine)
  if (!sauron.ok) return { eleveId, statut: sauron.statut, detail: sauron.detail }
  const client = sauron.client
  const telephone = normaliserTelephone(client.telephone ?? '')
  if (!telephone) return { eleveId, statut: 'client_introuvable', detail: `client Sauron ${client.id} sans téléphone` }
  const prenom = client.prenom?.trim() || null
  const nom = client.nom?.trim() || prenom || 'Client'

  // Référent : d'abord un suiveur de l'élève au même numéro, sinon tout référent existant à ce
  // numéro (frère ou sœur déjà suivi : un seul fil par numéro), sinon un nouveau.
  const { data: liens, error: errLiens } = await supabase
    .from('referent_eleve')
    .select('referent(id, telephone, relation)')
    .eq('eleve_id', eleveId)
  if (errLiens) throw new Error(`référents illisibles : ${errLiens.message}`)
  const suiveurs = (liens ?? [])
    .map((l) => (Array.isArray(l.referent) ? l.referent[0] : l.referent) as Referent | null)
    .filter((r): r is Referent => !!r)
  let referent = suiveurs.find((r) => memeNumero(r.telephone, telephone)) ?? null
  let origine = 'suiveur existant de l’élève'
  if (!referent) {
    const { data: tous, error: errTous } = await supabase.from('referent').select('id, telephone, relation')
    if (errTous) throw new Error(`référents illisibles : ${errTous.message}`)
    referent = ((tous ?? []) as Referent[]).find((r) => memeNumero(r.telephone, telephone)) ?? null
    origine = referent ? 'référent existant d’un autre élève' : 'nouveau référent'
  }
  // Numéro partagé avec l'élève lui-même (relation « moi ») : relation inchangée, seul le lien
  // est marqué client
  const garderRelation = referent?.relation === 'moi'
  if (garderRelation) {
    console.warn(`[client A1] ${eleveId.slice(0, 8)} référent ${referent!.id} en relation « moi » : relation conservée, lien marqué client`)
  }

  const resume = `${prenom ?? ''} ${client.nom ?? ''}`.trim() + ` (${client.source} ${client.id}), ${telephone}, ${origine}`
  if (!actif) return { eleveId, statut: 'simulation', detail: `A1 serait envoyé à ${resume}` }

  // Réservation atomique : seul le passage qui obtient la ligne écrit et envoie
  const { data: reserve, error: errReserve } = await supabase
    .from('user_profile')
    .update({ a1_envoye_at: new Date().toISOString() })
    .eq('id', eleveId)
    .is('a1_envoye_at', null)
    .select('id')
  if (errReserve) throw new Error(`réservation de a1_envoye_at impossible : ${errReserve.message}`)
  if (!reserve?.length) return { eleveId, statut: 'en_cours', detail: 'A1 déjà réservé par un autre passage' }

  let referentId: string
  let res: Awaited<ReturnType<typeof envoyerModeleWhatsApp>>
  try {
    referentId = await enregistrerReferentClient(supabase, eleveId, referent, garderRelation, { prenom, nom, telephone })
    res = await envoyerModeleWhatsApp({ numero: telephone, contentSid, variables: {} })
    if (!res.ok) throw new Error(`envoi refusé : ${res.erreur}`)
  } catch (e) {
    const { error: errAnnul } = await supabase.from('user_profile').update({ a1_envoye_at: null }).eq('id', eleveId)
    if (errAnnul) console.error('[client A1] réservation NON annulée : remettre a1_envoye_at à null à la main', eleveId, errAnnul.message)
    return { eleveId, statut: 'erreur', detail: (e as Error).message }
  }

  // Historique de la messagerie : fil du référent, comme les autres envois
  try {
    await insererMessageWhatsApp(supabase, {
      telephone,
      referent_id: referentId,
      eleve_id: null,
      sens: 'sortant',
      contenu: res.texte ?? LIBELLES_AUTOMATIQUES.client_a1,
      media_path: null,
      media_type: null,
      rapport_id: null,
      twilio_sid: res.sid,
      lu_le: new Date().toISOString(),
    })
  } catch (e) {
    console.error('[client A1] historique non enregistré', (e as Error).message)
  }
  return { eleveId, statut: 'envoye', detail: `A1 envoyé à ${resume}` }
}

/** Référent client : réutilisé (relation « parent » sauf « moi ») ou créé, puis lien est_client. Lève en cas d'échec. */
async function enregistrerReferentClient(
  supabase: SupabaseClient,
  eleveId: string,
  referent: Referent | null,
  garderRelation: boolean,
  client: { prenom: string | null; nom: string; telephone: string },
): Promise<string> {
  let referentId: string
  if (referent) {
    referentId = referent.id
    if (!garderRelation) {
      const { error } = await supabase.from('referent').update({ relation: 'parent' }).eq('id', referentId)
      if (error) throw new Error(`référent non mis à jour : ${error.message}`)
    }
  } else {
    const { data, error } = await supabase
      .from('referent')
      .insert({ ...client, relation: 'parent', mode: 'whatsapp' })
      .select('id')
      .single()
    if (error) throw new Error(`référent non créé : ${error.message}`)
    referentId = data.id
  }
  const { error: errLien } = await supabase
    .from('referent_eleve')
    .upsert({ referent_id: referentId, eleve_id: eleveId, est_client: true }, { onConflict: 'referent_id,eleve_id' })
  if (errLien) throw new Error(`lien client non enregistré : ${errLien.message}`)
  return referentId
}

/**
 * Filet de sécurité (cron horaire) : abonnés avec graine, A1 pas encore envoyé, abonnement créé
 * à partir de ACT128_DEPUIS, faux comptes exclus. Ne lève jamais.
 */
export async function traiterClientsA1EnAttente(supabase: SupabaseClient, eleveId?: string): Promise<IssueClientA1[]> {
  const depuis = act128Depuis()
  if (!depuis) {
    console.warn('[client A1] filet désactivé : ACT128_DEPUIS absente ou invalide')
    return []
  }
  try {
    let requete = supabase
      .from('user_profile')
      .select('id')
      .eq('role', 'etudiant')
      .eq('plan', 'abonne')
      .not('graine', 'is', null)
      .neq('graine', '')
      .is('a1_envoye_at', null)
    if (eleveId) requete = requete.eq('id', eleveId)
    const [{ data: profils, error: errProfils }, { data: faux, error: errFaux }] = await Promise.all([
      requete,
      supabase.rpc('get_fake_user_ids'),
    ])
    if (errProfils) throw new Error(`profils illisibles : ${errProfils.message}`)
    if (errFaux) throw new Error(`faux comptes illisibles : ${errFaux.message}`)
    const fauxIds = new Set(((faux ?? []) as { user_id: string }[]).map((f) => f.user_id))
    const ids = ((profils ?? []) as { id: string }[]).map((p) => p.id).filter((id) => !fauxIds.has(id))
    if (ids.length === 0) return []

    const { data: abonnements, error: errAbo } = await supabase
      .from('abonnement')
      .select('user_id')
      .in('user_id', ids)
      .gte('created_at', depuis.toISOString())
    if (errAbo) throw new Error(`abonnements illisibles : ${errAbo.message}`)

    const issues: IssueClientA1[] = []
    for (const { user_id } of (abonnements ?? []) as { user_id: string }[]) {
      issues.push(await traiterClientA1(supabase, user_id))
    }
    return issues
  } catch (e) {
    console.error('[client A1] filet', (e as Error).message)
    return []
  }
}
