// Relances WhatsApp automatiques : bienvenue des nouveaux abonnés, puis suivi des absences
// (message à l'élève à J=2, message à ses référents à J=3).
// Appelé par le cron app/api/cron/relances. Serveur uniquement : `supabase` doit être le client
// service role. Tous les calculs de date se font à l'heure de Paris.
//
// Décision quotidienne (une fois par jour, à 16 h 30), pour chaque élève :
// 1. Au plus une boucle par semaine (lundi–dimanche, Paris).
//    - Boucle complète cette semaine → rien. Boucle complète : tous les messages prévus pour son
//      profil sont partis (élève + référents, référents seuls, ou élève seul).
//    - Boucle ouverte (message élève déjà parti cette semaine, référents prévus pas tous prévenus) :
//      à J=2 d'une nouvelle pause, l'élève ne reçoit rien (saut enregistré, motif « boucle déjà
//      ouverte cette semaine ») ; à J=3, les référents sont prévenus normalement (hors week-end).
//      L'élève ne reçoit donc jamais deux messages dans la même semaine.
// 2. J = jours depuis la dernière session (à défaut, depuis l'inscription).
//    - J = 2 → message à l'élève, s'il est joignable (son numéro, sinon celui de son référent
//      « moi ») ;
//    - J = 3 → message à chacun de ses référents actifs autres que lui-même, sauf le samedi et le
//      dimanche (pas de report au lundi) ;
//    - autre valeur → rien.
// 3. Rotation des versions : chaque personne reçoit la version suivante de la dernière qu'elle a
//    reçue (v1 → v2 → v3 → v1), en commençant par v1. Le Content SID envoyé est enregistré dans
//    relance.modele.
//
// Chaque décision est enregistrée dans `relance`, épisode = date de la dernière session (ou de
// l'inscription). Comme J vaut 2 ou 3 un seul jour par épisode, les index uniques
// (élève, type, épisode, référent) empêchent tout doublon si le job tourne plusieurs fois.
//
// Garde-fous conservés :
// - élèves exclus manuellement (fiche admin), non éligibles à l'Agora, faux comptes : rien ;
// - jamais de message « référent » vers l'élève lui-même (relation « moi », ou même numéro et
//   même prénom : lib/relances/eleveLuiMeme.ts) ;
// - vérifications techniques, motif enregistré : rappels coupés par l'élève, mode SMS, téléphone
//   invalide, numéro de l'élève identique à celui d'un référent.
// La rotation saute les versions inutilisables : v1 sans objectif, v2 sans session.
import type { SupabaseClient } from '@supabase/supabase-js'
import { chargerEligibiliteAgora } from '@/lib/agora/eligibilite'
import { decalerJours, maintenantParis } from '@/lib/agora/planning'
import { estEleveLuiMeme, memeNumero } from '@/lib/relances/eleveLuiMeme'
import { SITE_URL } from '@/lib/site'
import { normaliserTelephone } from '@/lib/telephone'
import { envoyerModeleWhatsApp } from '@/lib/twilio/envoi'
import { normaliserTelephone as normaliserTelTwilio } from '@/lib/twilio/telephone'
import { LIBELLES_AUTOMATIQUES, insererMessageWhatsApp } from '@/lib/twilio/whatsappMessage'

export type TypeRelance = 'bienvenue' | 'relance_eleve' | 'alerte_parents' | 'reprise_parents'
type StatutIgnore =
  | 'ignore_sans_telephone'
  | 'ignore_sans_parcours'
  | 'ignore_sans_referent'
  | 'ignore_mode_sms'
  | 'ignore_numero_parent'
  | 'ignore_desactive_par_eleve'
  | 'ignore_boucle_recente'
export type StatutRelance = 'envoye' | 'erreur' | 'dry_run' | StatutIgnore

type LigneRelance = {
  type: TypeRelance
  referent_id: string | null
  statut: StatutRelance
  erreur: string | null
  modele: string | null
  created_at: string
}

export type ResultatEnvoi = { destinataire: string; statut: StatutRelance | 'deja_traite'; detail?: string }

export type Decision = {
  eleveId: string
  eleve: string
  etape: 'bienvenue' | 'quotidien'
  decision: string
  raison: string
  envois: ResultatEnvoi[]
}

export type IssueRelances =
  | { occupe: true }
  | {
      occupe: false
      aujourdhui: string
      dryRun: boolean
      verificationQuotidienne: boolean
      decisions: Decision[]
      bilan: Record<string, number>
    }

export type OptionsRelances = {
  /** Jour de référence (Paris), 'YYYY-MM-DD' : aujourd'hui, ou une date simulée pour les tests. */
  aujourdhui: string
  /** Simulation des relances d'absence seulement : la bienvenue part toujours en réel. */
  dryRun: boolean
  /** Lancer aussi la vérification quotidienne des absences (sinon : bienvenue seulement). */
  verificationQuotidienne: boolean
  /** Restreindre le traitement à un seul élève (tests). */
  eleveId?: string
}

// Modèle de bienvenue : Content SID lu dans l'environnement
const VARIABLE_BIENVENUE = 'TWILIO_TPL_BIENVENUE'

// Modèles des relances d'absence (Content SID Twilio), dans l'ordre de rotation v1, v2, v3.
// Variables : v1 {{1}} prénom de l'élève, {{2}} libellé de l'objectif ; v2 {{1}} prénom de
// l'élève, {{2}} jour de la dernière session (« mardi ») ; v3 {{1}} prénom de l'élève.
const MODELES_ELEVE = [
  'HX16886033e11fd72bf70f7a7d96b00ae7',
  'HXc549b50cdf715647b62d3ac1c5790d85',
  'HX1b81d62d8e1365cd3d0a260c2609965e',
] as const
const MODELES_REFERENT = [
  'HX329226279e4e4e2c29a9ce109183ead4',
  'HX2bdded917e21a8bcc537993401dbe023',
  'HXdaec2a390108349d3f3f85056dcb2313',
] as const

const PAUSE_ENTRE_ENVOIS_MS = 300
const MARQUE_ENVOI_EN_COURS = 'Envoi en cours : interrompu avant la réponse de Twilio ?'

// Un seul traitement à la fois dans ce process : deux appels qui se chevauchent pourraient
// prendre les mêmes décisions (les index uniques bloqueraient de toute façon le second envoi).
let enCours = false

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Variables d'environnement manquantes pour un envoi réel (vide = configuration complète). */
export function configurationManquante(): string[] {
  const requises = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_WHATSAPP_FROM', VARIABLE_BIENVENUE]
  return requises.filter((nom) => !process.env[nom])
}

function joursEntre(debut: string, fin: string): number {
  const ms = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((ms(fin) - ms(debut)) / 86_400_000)
}

type Contexte = {
  supabase: SupabaseClient
  dryRun: boolean
  decisions: Decision[]
  dernierEnvoiReel: boolean
}

type Destinataire = {
  referentId: string | null
  nom: string
  telephone: string | null
  mode?: string | null
}

/**
 * Enregistre puis, si rien ne s'y oppose, envoie un message. En envoi réel, la ligne est réservée
 * AVANT l'appel à Twilio (statut « erreur » provisoire) : un index unique déjà pris, ou un process
 * interrompu en plein envoi, ne peut donc jamais provoquer de second message.
 */
async function traiterEnvoi(
  ctx: Contexte,
  m: {
    eleveId: string
    type: TypeRelance
    episode: string | null
    dest: Destinataire
    /** Content SID du modèle, enregistré dans relance.modele. */
    modele: string
    variables: Record<string, string>
    /** Motif de ne pas envoyer, déjà connu (ex. rappels coupés). */
    ignore?: StatutIgnore
    /**
     * Saut voulu par la règle 1 (boucle déjà ouverte cette semaine) : rien n'est envoyé, la ligne
     * est enregistrée en « ignore_boucle_recente » (« dry_run » en simulation) avec ce motif
     * lisible dans `erreur`. Ni l'un ni l'autre ne compte comme parti (estParti) : ni pour la
     * boucle, ni pour la rotation.
     */
    saut?: string
  },
): Promise<ResultatEnvoi> {
  const { supabase } = ctx
  const tel = normaliserTelephone(m.dest.telephone ?? '')
  const ignore: StatutIgnore | undefined =
    m.ignore ?? (m.dest.mode === 'sms' ? 'ignore_mode_sms' : !tel.ok ? 'ignore_sans_telephone' : undefined)

  // En simulation, tout est enregistré en « dry_run » (motif d'ignorance dans `erreur`) : ces
  // lignes ne bloquent jamais les vrais envois une fois le mode simulation désactivé.
  if (m.saut) {
    const { error } = await supabase.from('relance').insert({
      eleve_id: m.eleveId,
      referent_id: m.dest.referentId,
      type: m.type,
      episode_debut: m.episode,
      statut: ctx.dryRun ? 'dry_run' : 'ignore_boucle_recente',
      erreur: m.saut,
      modele: null,
    })
    if (error) {
      if (error.code === '23505') return { destinataire: m.dest.nom, statut: 'deja_traite' }
      throw new Error(`relance non enregistrée : ${error.message}`)
    }
    return { destinataire: m.dest.nom, statut: ctx.dryRun ? 'dry_run' : 'ignore_boucle_recente', detail: m.saut }
  }
  const statutInitial: StatutRelance = ctx.dryRun ? 'dry_run' : (ignore ?? 'erreur')
  const erreurInitiale = ctx.dryRun ? (ignore ?? null) : ignore ? null : MARQUE_ENVOI_EN_COURS

  const { data: ligne, error } = await supabase
    .from('relance')
    .insert({
      eleve_id: m.eleveId,
      referent_id: m.dest.referentId,
      type: m.type,
      episode_debut: m.episode,
      statut: statutInitial,
      erreur: erreurInitiale,
      // Modèle seulement pour un message qui part (ou partirait, en simulation)
      modele: ignore ? null : m.modele,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') return { destinataire: m.dest.nom, statut: 'deja_traite' }
    throw new Error(`relance non enregistrée : ${error.message}`)
  }

  if (ctx.dryRun) {
    return { destinataire: m.dest.nom, statut: 'dry_run', detail: ignore ?? `serait envoyé (${m.modele})` }
  }
  if (ignore || !tel.ok) return { destinataire: m.dest.nom, statut: ignore ?? 'ignore_sans_telephone' }

  if (ctx.dernierEnvoiReel) await pause(PAUSE_ENTRE_ENVOIS_MS)
  ctx.dernierEnvoiReel = true
  const res = await envoyerModeleWhatsApp({ numero: tel.numero, contentSid: m.modele, variables: m.variables })

  const { error: errMaj } = await supabase
    .from('relance')
    .update(res.ok ? { statut: 'envoye', twilio_sid: res.sid, erreur: null } : { statut: 'erreur', erreur: res.erreur })
    .eq('id', ligne.id)
  if (errMaj) console.error('[relances] statut non mis à jour', ligne.id, errMaj.message)

  if (!res.ok) return { destinataire: m.dest.nom, statut: 'erreur', detail: res.erreur }

  // Historique de la messagerie : ne doit jamais faire échouer un envoi déjà parti
  try {
    await insererMessageWhatsApp(supabase, {
      telephone: tel.numero,
      // Message au suiveur → son fil ; message à l'élève → fil de l'élève
      referent_id: m.dest.referentId,
      eleve_id: m.dest.referentId ? null : m.eleveId,
      sens: 'sortant',
      // Texte tel que reçu ; libellé seulement si le modèle n'a pas pu être lu
      contenu: res.texte ?? LIBELLES_AUTOMATIQUES[m.type],
      media_path: null,
      media_type: null,
      rapport_id: null,
      twilio_sid: res.sid,
      lu_le: new Date().toISOString(),
    })
  } catch (e) {
    console.error('[relances] historique non enregistré', (e as Error).message)
  }
  return { destinataire: m.dest.nom, statut: 'envoye' }
}

function noter(ctx: Contexte, d: Decision) {
  ctx.decisions.push(d)
  const envois = d.envois.map((e) => `${e.destinataire} → ${e.statut}${e.detail ? ` (${e.detail})` : ''}`).join(' ; ')
  console.log(`[relances] ${d.eleve} [${d.eleveId.slice(0, 8)}] ${d.etape} : ${d.decision} — ${d.raison}${envois ? ` | ${envois}` : ''}`)
}

type Profil = {
  id: string
  pseudo: string | null
  prenom: string | null
  telephone: string | null
  created_at: string | null
  plan: string
  /** Exclusion manuelle (fiche admin) : aucune relance, ni pour l'élève ni pour ses suiveurs. */
  relances_exclues: boolean
  /** Réglage du profil : l'élève reçoit-il ses propres rappels (message J=2) ? */
  rappels_eleve_actifs: boolean
}

const RAISON_EXCLU = 'exclu manuellement des relances'

export async function executerRelances(supabase: SupabaseClient, opts: OptionsRelances): Promise<IssueRelances> {
  if (enCours) return { occupe: true }
  enCours = true
  try {
    return await traiter(supabase, opts)
  } finally {
    enCours = false
  }
}

async function traiter(supabase: SupabaseClient, opts: OptionsRelances): Promise<IssueRelances> {
  const ctx: Contexte = { supabase, dryRun: opts.dryRun, decisions: [], dernierEnvoiReel: false }

  // Élèves (rôle étudiant, faux comptes exclus)
  let requete = supabase.from('user_profile').select('id, pseudo, prenom, telephone, created_at, plan, relances_exclues, rappels_eleve_actifs').eq('role', 'etudiant')
  if (opts.eleveId) requete = requete.eq('id', opts.eleveId)
  const [{ data: profilsBruts, error: errProfils }, { data: faux, error: errFaux }] = await Promise.all([
    requete,
    supabase.rpc('get_fake_user_ids'),
  ])
  if (errProfils) throw new Error(`profils illisibles : ${errProfils.message}`)
  if (errFaux) throw new Error(`faux comptes illisibles : ${errFaux.message}`)
  const fauxIds = new Set(((faux ?? []) as { user_id: string }[]).map((f) => f.user_id))
  const profils = ((profilsBruts ?? []) as Profil[]).filter((p) => !fauxIds.has(p.id))

  // Bienvenue toujours en réel (même contexte, sans simulation) ; décisions communes
  const ctxReel: Contexte = { ...ctx, dryRun: false }
  await traiterBienvenues(ctxReel, profils)
  ctx.dernierEnvoiReel = ctxReel.dernierEnvoiReel
  if (opts.verificationQuotidienne) await verifierAbsences(ctx, profils, opts.aujourdhui)

  const bilan: Record<string, number> = {}
  for (const d of ctx.decisions) for (const e of d.envois) bilan[e.statut] = (bilan[e.statut] ?? 0) + 1
  return {
    occupe: false,
    aujourdhui: opts.aujourdhui,
    dryRun: opts.dryRun,
    verificationQuotidienne: opts.verificationQuotidienne,
    decisions: ctx.decisions,
    bilan,
  }
}

/** Lignes `relance` d'un élève prises en compte : en envoi réel, les simulations sont ignorées. */
async function lignesRelance(ctx: Contexte, eleveId: string, types: TypeRelance[]): Promise<LigneRelance[]> {
  let q = ctx.supabase
    .from('relance')
    .select('type, referent_id, statut, erreur, modele, created_at')
    .eq('eleve_id', eleveId)
    .in('type', types)
  if (!ctx.dryRun) q = q.neq('statut', 'dry_run')
  const { data, error } = await q
  if (error) throw new Error(`relances illisibles : ${error.message}`)
  return (data ?? []) as LigneRelance[]
}

const nomEleve = (p: Profil) => p.pseudo?.trim() || p.prenom?.trim() || p.id.slice(0, 8)
const prenomEleve = (p: Profil, defaut: string) => p.prenom?.trim() || p.pseudo?.trim() || defaut

// ─── 1. Bienvenue ────────────────────────────────────────────────────────────────────────────

/**
 * Bienvenue aux élèves au plan « abonne » dont l'abonnement a démarré à partir de
 * RELANCES_BIENVENUE_DEPUIS (mise en service) : un élève gratuit qui s'abonne plus tard la reçoit,
 * les abonnés antérieurs non. Sans numéro valide, rien n'est enregistré : elle partira dès que
 * l'élève aura renseigné son téléphone.
 * ACT-128 : pas de bienvenue si le numéro de l'élève est celui de son référent client (le client a
 * déjà reçu A1 sur ce numéro). Rien n'est enregistré : revérifié à chaque appel.
 */
async function traiterBienvenues(ctx: Contexte, profils: Profil[]) {
  const depuis = process.env.RELANCES_BIENVENUE_DEPUIS
  if (!depuis || Number.isNaN(Date.parse(depuis))) {
    console.warn('[relances] bienvenue désactivée : RELANCES_BIENVENUE_DEPUIS absente ou invalide')
    return
  }
  const abonnes = profils.filter((p) => p.plan === 'abonne')
  if (abonnes.length === 0) return

  const { data: abonnements, error } = await ctx.supabase
    .from('abonnement')
    .select('user_id, created_at')
    .in('user_id', abonnes.map((p) => p.id))
    .gte('created_at', new Date(depuis).toISOString())
  if (error) throw new Error(`abonnements illisibles : ${error.message}`)
  const nouveaux = new Set(((abonnements ?? []) as { user_id: string }[]).map((a) => a.user_id))

  // Numéro du référent client de chaque abonné (un seul par élève : index unique)
  const { data: liensClient, error: errClient } = await ctx.supabase
    .from('referent_eleve')
    .select('eleve_id, referent(telephone)')
    .eq('est_client', true)
    .in('eleve_id', abonnes.map((p) => p.id))
  if (errClient) throw new Error(`référents clients illisibles : ${errClient.message}`)
  const telClient = new Map<string, string | null>()
  for (const l of (liensClient ?? []) as { eleve_id: string; referent: unknown }[]) {
    const r = (Array.isArray(l.referent) ? l.referent[0] : l.referent) as { telephone: string | null } | null
    telClient.set(l.eleve_id, r?.telephone ?? null)
  }

  for (const p of abonnes.filter((x) => nouveaux.has(x.id))) {
    const deja = await lignesRelance(ctx, p.id, ['bienvenue'])
    if (deja.length > 0) continue // déjà accueilli : silencieux, ce cas revient à chaque appel
    if (memeNumero(p.telephone, telClient.get(p.id))) continue // numéro du client : silencieux aussi

    const base = { eleveId: p.id, eleve: nomEleve(p), etape: 'bienvenue' as const }
    // Rien n'est enregistré : la bienvenue partira si l'exclusion est levée
    if (p.relances_exclues) {
      noter(ctx, { ...base, decision: 'rien', raison: RAISON_EXCLU, envois: [] })
      continue
    }
    if (!normaliserTelephone(p.telephone ?? '').ok) {
      noter(ctx, { ...base, decision: 'en attente', raison: 'nouvel abonné sans numéro valide', envois: [] })
      continue
    }
    const envoi = await traiterEnvoi(ctx, {
      eleveId: p.id,
      type: 'bienvenue',
      episode: null,
      dest: { referentId: null, nom: 'élève', telephone: p.telephone },
      modele: process.env[VARIABLE_BIENVENUE] ?? '',
      variables: { '1': prenomEleve(p, ''), '2': SITE_URL },
    })
    noter(ctx, { ...base, decision: 'bienvenue', raison: 'abonnement démarré après la mise en service', envois: [envoi] })
  }
}

// ─── 2. Vérification quotidienne des absences ────────────────────────────────────────────────

type Suiveur = {
  id: string
  nom: string
  telephone: string | null
  mode: string | null
  relation: string | null
  actif: boolean
}

async function verifierAbsences(ctx: Contexte, profils: Profil[], aujourdhui: string) {
  const { supabase } = ctx
  const motifBlocage = await chargerEligibiliteAgora(supabase)
  // Exclus manuellement : rien n'est enregistré
  const actifs: Profil[] = []
  for (const p of profils) {
    if (motifBlocage(p.id) !== null) continue
    if (p.relances_exclues) {
      noter(ctx, { eleveId: p.id, eleve: nomEleve(p), etape: 'quotidien', decision: 'rien', raison: RAISON_EXCLU, envois: [] })
      continue
    }
    actifs.push(p)
  }
  if (actifs.length === 0) return
  const ids = actifs.map((p) => p.id)

  const [{ data: parcours, error: errParcours }, { data: liens, error: errLiens }] = await Promise.all([
    supabase.from('parcours_eleve').select('user_id, parcours(nom)').in('user_id', ids),
    supabase.from('referent_eleve').select('eleve_id, actif, referent(id, prenom, nom, telephone, mode, relation)').in('eleve_id', ids),
  ])
  if (errParcours) throw new Error(`parcours illisibles : ${errParcours.message}`)
  if (errLiens) throw new Error(`suiveurs illisibles : ${errLiens.message}`)

  const objectifDe = new Map<string, string>()
  for (const l of (parcours ?? []) as { user_id: string; parcours: unknown }[]) {
    const pc = (Array.isArray(l.parcours) ? l.parcours[0] : l.parcours) as { nom: string } | null
    if (pc?.nom) objectifDe.set(l.user_id, pc.nom)
  }
  // Tous les suiveurs rattachés, actifs ou non (le référent « moi » sert aussi à joindre l'élève)
  const suiveursDe = new Map<string, Suiveur[]>()
  for (const l of (liens ?? []) as { eleve_id: string; actif: boolean | null; referent: unknown }[]) {
    const r = (Array.isArray(l.referent) ? l.referent[0] : l.referent) as
      | {
          id: string
          prenom: string | null
          nom: string | null
          telephone: string | null
          mode: string | null
          relation: string | null
        }
      | null
    if (!r) continue
    const nom = [r.prenom, r.nom].filter(Boolean).join(' ') || r.id.slice(0, 8)
    const s: Suiveur = { id: r.id, nom, telephone: r.telephone, mode: r.mode, relation: r.relation, actif: l.actif === true }
    suiveursDe.set(l.eleve_id, [...(suiveursDe.get(l.eleve_id) ?? []), s])
  }

  for (const p of actifs) {
    try {
      await verifierEleve(ctx, p, aujourdhui, objectifDe.get(p.id) ?? null, suiveursDe.get(p.id) ?? [])
    } catch (e) {
      // Un élève en erreur n'empêche pas les suivants ; le prochain passage reprendra
      noter(ctx, { eleveId: p.id, eleve: nomEleve(p), etape: 'quotidien', decision: 'erreur', raison: (e as Error).message, envois: [] })
    }
  }
}

async function derniereSession(ctx: Contexte, eleveId: string, aujourdhui: string): Promise<string | null> {
  const { data, error } = await ctx.supabase
    .from('session')
    .select('date, entrainement!inner(user_id)')
    .eq('entrainement.user_id', eleveId)
    .lte('date', aujourdhui) // date simulée : les sessions postérieures sont ignorées
    .order('date', { ascending: false })
    .limit(1)
  if (error) throw new Error(`sessions illisibles : ${error.message}`)
  return (data?.[0] as { date: string } | undefined)?.date ?? null
}

/** Message parti (ou qui serait parti, en simulation). */
const estParti = (l: LigneRelance) => l.statut === 'envoye' || (l.statut === 'dry_run' && !l.erreur)

/**
 * Index (0, 1, 2) de la version suivante de la dernière reçue ; v1 (0) si aucune. Une version
 * inutilisable pour cet élève est sautée : la v1 sans objectif, la v2 sans session (« ta dernière
 * session date de mardi » serait faux). La v3 (prénom seul) est toujours utilisable.
 */
function versionSuivante(
  lignesRecues: LigneRelance[],
  modeles: readonly string[],
  utilisable: (v: number) => boolean,
): number {
  const derniere = lignesRecues
    .filter((l) => estParti(l) && l.modele && modeles.includes(l.modele))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  let v = derniere ? (modeles.indexOf(derniere.modele!) + 1) % modeles.length : 0
  for (let essais = 0; essais < modeles.length && !utilisable(v); essais++) v = (v + 1) % modeles.length
  return v
}

/** Lignes « référent » reçues par ce référent, tous élèves confondus (rotation par personne). */
async function lignesReferent(ctx: Contexte, referentId: string): Promise<LigneRelance[]> {
  let q = ctx.supabase
    .from('relance')
    .select('type, referent_id, statut, erreur, modele, created_at')
    .eq('referent_id', referentId)
    .eq('type', 'alerte_parents')
    .not('modele', 'is', null)
  if (!ctx.dryRun) q = q.neq('statut', 'dry_run')
  const { data, error } = await q
  if (error) throw new Error(`relances du référent illisibles : ${error.message}`)
  return (data ?? []) as LigneRelance[]
}

/** Variables du modèle de version `v` (0 = v1, 1 = v2, 2 = v3). */
function variablesVersion(v: number, prenom: string, objectif: string | null, jourSession: string): Record<string, string> {
  if (v === 0) return { '1': prenom, '2': objectif ?? '' }
  if (v === 1) return { '1': prenom, '2': jourSession }
  return { '1': prenom }
}

async function verifierEleve(
  ctx: Contexte,
  p: Profil,
  aujourdhui: string,
  objectif: string | null,
  tousSuiveurs: Suiveur[],
) {
  const etape = 'quotidien' as const
  const base = { eleveId: p.id, eleve: nomEleve(p), etape }
  const session = await derniereSession(ctx, p.id, aujourdhui)
  const inscription = p.created_at ? maintenantParis(new Date(p.created_at)).date : null
  const episode = session ?? inscription
  if (!episode) {
    noter(ctx, { ...base, decision: 'rien', raison: "ni session ni date d'inscription", envois: [] })
    return
  }
  if (episode > aujourdhui) {
    noter(ctx, { ...base, decision: 'rien', raison: 'inscrit après la date simulée', envois: [] })
    return
  }
  const j = joursEntre(episode, aujourdhui)
  const origine = session ? `dernière session le ${episode}` : `aucune session, inscrit le ${episode}`
  if (j !== 2 && j !== 3) {
    noter(ctx, { ...base, decision: 'rien', raison: `J=${j} (${origine})`, envois: [] })
    return
  }

  // ── Profil : qui doit recevoir un message ? ──
  // Référents : liens actifs, jamais l'élève lui-même
  const referents = tousSuiveurs.filter((s) => s.actif && !estEleveLuiMeme(p, s))
  // Élève : son numéro, sinon celui de son référent « moi » (actif d'abord)
  const moi = tousSuiveurs
    .filter((s) => s.relation === 'moi' && normaliserTelephone(s.telephone ?? '').ok)
    .sort((a, b) => Number(b.actif) - Number(a.actif))[0]
  const destEleve: Destinataire | null = normaliserTelephone(p.telephone ?? '').ok
    ? { referentId: null, nom: 'élève', telephone: p.telephone }
    : moi
      ? { referentId: null, nom: 'élève (numéro « moi »)', telephone: moi.telephone, mode: moi.mode }
      : null
  // Numéro de l'élève identique à celui d'un de ses référents : le message arriverait chez le parent
  const telEleve = destEleve ? normaliserTelephone(destEleve.telephone ?? '') : null
  const numeroParent =
    !!telEleve?.ok &&
    tousSuiveurs.some((s) => !estEleveLuiMeme(p, s) && normaliserTelTwilio(s.telephone ?? '') === telEleve.numero)
  const motifEleve: StatutIgnore | undefined =
    p.rappels_eleve_actifs === false
      ? 'ignore_desactive_par_eleve'
      : !destEleve
        ? 'ignore_sans_telephone'
        : destEleve.mode === 'sms'
          ? 'ignore_mode_sms'
          : numeroParent
            ? 'ignore_numero_parent'
            : undefined
  const motifReferent = (s: Suiveur): StatutIgnore | undefined =>
    s.mode === 'sms' ? 'ignore_mode_sms' : !normaliserTelephone(s.telephone ?? '').ok ? 'ignore_sans_telephone' : undefined
  // Messages prévus : ceux qu'aucune vérification technique n'empêche de partir
  const elevePrevu = motifEleve === undefined
  const referentsPrevus = referents.filter((s) => motifReferent(s) === undefined)

  // ── 1. Boucle complète cette semaine (lundi–dimanche, Paris) → rien ──
  // Le référent non prévenu un samedi ou un dimanche compte comme prévenu. Cela ne demande aucune
  // ligne : ce jour-là, J=3 pour l'épisode en cours, et aucun autre message ne peut partir dans le
  // reste de la semaine (le dimanche suivant, J=4, ou un nouvel épisode trop récent).
  const lundi = decalerJours(aujourdhui, -((jourSemaine(aujourdhui) + 6) % 7))
  const lignes = await lignesRelance(ctx, p.id, ['relance_eleve', 'alerte_parents'])
  const cetteSemaine = (l: LigneRelance) => {
    const jour = maintenantParis(new Date(l.created_at)).date
    return jour >= lundi && jour <= aujourdhui
  }
  const partiesSemaine = lignes.filter((l) => estParti(l) && cetteSemaine(l))
  const elevePrevenu = partiesSemaine.some((l) => l.type === 'relance_eleve')
  const referentPrevenu = (s: Suiveur) => partiesSemaine.some((l) => l.type === 'alerte_parents' && l.referent_id === s.id)
  const boucleComplete =
    (elevePrevu || referentsPrevus.length > 0) &&
    (!elevePrevu || elevePrevenu) &&
    referentsPrevus.every(referentPrevenu)
  if (boucleComplete) {
    noter(ctx, { ...base, decision: 'rien', raison: `J=${j}, boucle complète cette semaine (depuis le ${lundi})`, envois: [] })
    return
  }

  const prenom = prenomEleve(p, 'votre enfant')
  const jourSession = nomJour(episode)
  const utilisable = (v: number) => (v === 0 ? !!objectif : v === 1 ? !!session : true)

  // ── 2. J = 2 : message à l'élève ──
  if (j === 2) {
    // Boucle déjà ouverte cette semaine : l'élève a eu son message, pas de second (règle 1)
    if (elevePrevenu) {
      const motif = 'boucle déjà ouverte cette semaine'
      const envoi = await traiterEnvoi(ctx, {
        eleveId: p.id,
        type: 'relance_eleve',
        episode,
        dest: destEleve ?? { referentId: null, nom: 'élève', telephone: null },
        modele: '',
        variables: {},
        saut: motif,
      })
      noter(ctx, { ...base, decision: 'rien', raison: `J=2, ${motif} (${origine})`, envois: [envoi] })
      return
    }
    const v = versionSuivante(
      lignes.filter((l) => l.type === 'relance_eleve'),
      MODELES_ELEVE,
      utilisable,
    )
    const envoi = await traiterEnvoi(ctx, {
      eleveId: p.id,
      type: 'relance_eleve',
      episode,
      dest: destEleve ?? { referentId: null, nom: 'élève', telephone: null },
      modele: MODELES_ELEVE[v],
      variables: variablesVersion(v, prenomEleve(p, ''), objectif, jourSession),
      ignore: motifEleve,
    })
    noter(ctx, { ...base, decision: `message élève v${v + 1}`, raison: `J=2 (${origine})`, envois: [envoi] })
    return
  }

  // ── 3. J = 3 : message aux référents, jamais le week-end (pas de report) ──
  if (estWeekEnd(aujourdhui)) {
    noter(ctx, { ...base, decision: 'rien', raison: `J=3, week-end : pas de message au référent (${origine})`, envois: [] })
    return
  }
  const envois: ResultatEnvoi[] = []
  if (referents.length === 0) {
    envois.push(
      await traiterEnvoi(ctx, {
        eleveId: p.id,
        type: 'alerte_parents',
        episode,
        dest: { referentId: null, nom: 'aucun référent', telephone: null },
        modele: MODELES_REFERENT[0],
        variables: {},
        ignore: 'ignore_sans_referent',
      }),
    )
  }
  for (const s of referents) {
    const v = versionSuivante(await lignesReferent(ctx, s.id), MODELES_REFERENT, utilisable)
    envois.push(
      await traiterEnvoi(ctx, {
        eleveId: p.id,
        type: 'alerte_parents',
        episode,
        dest: { referentId: s.id, nom: s.nom, telephone: s.telephone, mode: s.mode },
        modele: MODELES_REFERENT[v],
        variables: variablesVersion(v, prenom, objectif, jourSession),
        ignore: motifReferent(s),
      }),
    )
  }
  noter(ctx, { ...base, decision: 'message référents', raison: `J=3 (${origine})`, envois })
}

/** Jour de la semaine (0 = dimanche … 6 = samedi) d'une date 'YYYY-MM-DD'. */
function jourSemaine(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Samedi ou dimanche (date 'YYYY-MM-DD'). */
function estWeekEnd(iso: string): boolean {
  const jour = jourSemaine(iso)
  return jour === 0 || jour === 6
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** « mardi » : jour de la semaine d'une date 'YYYY-MM-DD', en toutes lettres et en minuscules. */
function nomJour(iso: string): string {
  return JOURS[jourSemaine(iso)]
}
