// Relances WhatsApp automatiques : bienvenue des nouveaux abonnés, puis suivi des absences
// (relance élève à J+2, alerte parents à J+3, message de reprise au retour de l'élève).
// Appelé par le cron app/api/cron/relances. Serveur uniquement : `supabase` doit être le client
// service role. Tous les calculs de date se font à l'heure de Paris.
//
// Épisode d'absence = date de la dernière session (ou de l'inscription). Une nouvelle session
// ouvre un nouvel épisode : les compteurs repartent d'eux-mêmes. Chaque décision est enregistrée
// dans `relance`, dont les index uniques empêchent tout doublon : le job peut tourner plusieurs
// fois le même jour sans rien renvoyer.
//
// Règle de démarrage (RELANCES_ABSENCES_DEPUIS) : les jours d'absence sont comptés à partir de
// max(derniere_session, mise en service). Une absence commencée avant la mise en service est donc
// relancée normalement, comme si elle avait commencé ce jour-là.
//
// Garde-fous contre la sur-sollicitation :
// - délai de grâce : rien dans les 3 jours qui suivent le début de l'abonnement ;
// - au plus une alerte parents par période glissante de 7 jours pour un même élève ;
// - pas d'alerte parents le samedi ni le dimanche (rapport du dimanche) : elle part le lundi ;
// - jamais d'alerte ni de reprise vers l'élève lui-même s'il est son propre suiveur (relation
//   « moi », ou même numéro et même prénom : lib/relances/eleveLuiMeme.ts) ;
// - l'élève peut couper ses propres rappels (profil) : ses parents restent prévenus.
import type { SupabaseClient } from '@supabase/supabase-js'
import { chargerEligibiliteAgora } from '@/lib/agora/eligibilite'
import { decalerJours, maintenantParis } from '@/lib/agora/planning'
import { estEleveLuiMeme } from '@/lib/relances/eleveLuiMeme'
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
export type StatutRelance = 'envoye' | 'erreur' | 'dry_run' | StatutIgnore

type LigneRelance = {
  type: TypeRelance
  referent_id: string | null
  episode_debut: string | null
  statut: StatutRelance
  erreur: string | null
  created_at: string
}

export type ResultatEnvoi = { destinataire: string; statut: StatutRelance | 'deja_traite'; detail?: string }

export type Decision = {
  eleveId: string
  eleve: string
  etape: 'bienvenue' | 'reprise' | 'quotidien'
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
  dryRun: boolean
  /** Lancer aussi la vérification quotidienne des absences (sinon : bienvenue seulement). */
  verificationQuotidienne: boolean
  /** Restreindre le traitement à un seul élève (tests). */
  eleveId?: string
  /**
   * Mise en service des relances d'absence (RELANCES_ABSENCES_DEPUIS, 'YYYY-MM-DD') : les jours
   * d'absence sont comptés à partir de max(derniere_session, cette date). null = pas de règle de
   * démarrage (simulation seulement : la route refuse le mode réel sans cette date).
   */
  absencesDepuis: string | null
}

// ContentSid de chaque modèle WhatsApp validé
export const VARIABLES_MODELES: Record<TypeRelance, string> = {
  bienvenue: 'TWILIO_TPL_BIENVENUE',
  relance_eleve: 'TWILIO_TPL_RELANCE_ELEVE',
  alerte_parents: 'TWILIO_TPL_ALERTE_PARENTS',
  reprise_parents: 'TWILIO_TPL_REPRISE_PARENTS',
}

const PAUSE_ENTRE_ENVOIS_MS = 300
const MARQUE_ENVOI_EN_COURS = 'Envoi en cours : interrompu avant la réponse de Twilio ?'

// Un seul traitement à la fois dans ce process : deux appels qui se chevauchent pourraient
// prendre les mêmes décisions (les index uniques bloqueraient de toute façon le second envoi).
let enCours = false

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Variables d'environnement manquantes pour un envoi réel (vide = configuration complète). */
export function configurationManquante(): string[] {
  const requises = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_WHATSAPP_FROM', ...Object.values(VARIABLES_MODELES)]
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
    variables: Record<string, string>
    /** Motif de ne pas envoyer, déjà connu (ex. pas de parcours). */
    ignore?: StatutIgnore
  },
): Promise<ResultatEnvoi> {
  const { supabase } = ctx
  const tel = normaliserTelephone(m.dest.telephone ?? '')
  const ignore: StatutIgnore | undefined =
    m.ignore ?? (m.dest.mode === 'sms' ? 'ignore_mode_sms' : !tel.ok ? 'ignore_sans_telephone' : undefined)

  // En simulation, tout est enregistré en « dry_run » (motif d'ignorance dans `erreur`) : ces
  // lignes ne bloquent jamais les vrais envois une fois le mode simulation désactivé.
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
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') return { destinataire: m.dest.nom, statut: 'deja_traite' }
    throw new Error(`relance non enregistrée : ${error.message}`)
  }

  if (ctx.dryRun) {
    return { destinataire: m.dest.nom, statut: 'dry_run', detail: ignore ?? 'serait envoyé' }
  }
  if (ignore || !tel.ok) return { destinataire: m.dest.nom, statut: ignore ?? 'ignore_sans_telephone' }

  if (ctx.dernierEnvoiReel) await pause(PAUSE_ENTRE_ENVOIS_MS)
  ctx.dernierEnvoiReel = true
  const res = await envoyerModeleWhatsApp({
    numero: tel.numero,
    contentSid: process.env[VARIABLES_MODELES[m.type]] ?? '',
    variables: m.variables,
  })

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
  /** Réglage du profil : l'élève reçoit-il ses propres rappels (relance J+2) ? */
  rappels_eleve_actifs: boolean
}

/** Délai de grâce après le début de l'abonnement, pendant lequel rien ne part. */
const JOURS_DE_GRACE = 3
/** Message « X a repris l'entraînement » aux parents : désactivé à la demande de Vincent. */
const REPRISE_ACTIVE = false
/** Intervalle minimal entre deux alertes parents pour un même élève. */
const JOURS_ENTRE_ALERTES = 7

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

  await traiterBienvenues(ctx, profils)
  if (opts.verificationQuotidienne) await verifierAbsences(ctx, profils, opts.aujourdhui, opts.absencesDepuis)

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
    .select('type, referent_id, episode_debut, statut, erreur, created_at')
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

  for (const p of abonnes.filter((x) => nouveaux.has(x.id))) {
    const deja = await lignesRelance(ctx, p.id, ['bienvenue'])
    if (deja.length > 0) continue // déjà accueilli : silencieux, ce cas revient à chaque appel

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

async function verifierAbsences(ctx: Contexte, profils: Profil[], aujourdhui: string, absencesDepuis: string | null) {
  const { supabase } = ctx
  const motifBlocage = await chargerEligibiliteAgora(supabase)
  // Exclus manuellement : ni relance J+2, ni alerte J+3, ni reprise (rien n'est enregistré)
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

  const [
    { data: parcours, error: errParcours },
    { data: liens, error: errLiens },
    { data: abonnements, error: errAbos },
  ] = await Promise.all([
    supabase.from('parcours_eleve').select('user_id, parcours(nom)').in('user_id', ids),
    supabase.from('referent_eleve').select('eleve_id, actif, referent(id, prenom, nom, telephone, mode, relation)').in('eleve_id', ids),
    supabase.from('abonnement').select('user_id, created_at').in('user_id', ids),
  ])
  if (errParcours) throw new Error(`parcours illisibles : ${errParcours.message}`)
  if (errLiens) throw new Error(`suiveurs illisibles : ${errLiens.message}`)
  if (errAbos) throw new Error(`abonnements illisibles : ${errAbos.message}`)

  // Début de l'accès (Paris) : abonnement le plus récent, à défaut l'inscription
  const debutAboDe = new Map<string, string>()
  for (const a of (abonnements ?? []) as { user_id: string; created_at: string }[]) {
    const jour = maintenantParis(new Date(a.created_at)).date
    const prec = debutAboDe.get(a.user_id)
    if (!prec || jour > prec) debutAboDe.set(a.user_id, jour)
  }

  const parcoursDe = new Map<string, string>()
  for (const l of (parcours ?? []) as { user_id: string; parcours: unknown }[]) {
    const pc = (Array.isArray(l.parcours) ? l.parcours[0] : l.parcours) as { nom: string } | null
    if (pc?.nom) parcoursDe.set(l.user_id, pc.nom)
  }
  // Tous les suiveurs rattachés, actifs ou non : la reprise va à ceux qui ont reçu l'alerte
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
      const inscription = p.created_at ? maintenantParis(new Date(p.created_at)).date : null
      const debutAcces = debutAboDe.get(p.id) ?? inscription
      await verifierEleve(ctx, p, aujourdhui, absencesDepuis, debutAcces, parcoursDe.get(p.id) ?? null, suiveursDe.get(p.id) ?? [])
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

async function verifierEleve(
  ctx: Contexte,
  p: Profil,
  aujourdhui: string,
  absencesDepuis: string | null,
  debutAcces: string | null,
  nomParcours: string | null,
  tousSuiveurs: Suiveur[],
) {
  // L'élève lui-même, s'il est son propre suiveur (pour son rapport du dimanche), ne reçoit jamais
  // ce qui est destiné aux parents.
  const lui = (s: Suiveur) => estEleveLuiMeme(p, s)
  const suiveurs = tousSuiveurs.filter((s) => !lui(s))
  const base = { eleveId: p.id, eleve: nomEleve(p) }
  const session = await derniereSession(ctx, p.id, aujourdhui)
  const inscription = p.created_at ? maintenantParis(new Date(p.created_at)).date : null
  const episode = session ?? inscription
  if (!episode) {
    noter(ctx, { ...base, etape: 'quotidien', decision: 'rien', raison: "ni session ni date d'inscription", envois: [] })
    return
  }
  if (episode > aujourdhui) {
    noter(ctx, { ...base, etape: 'quotidien', decision: 'rien', raison: 'inscrit après la date simulée', envois: [] })
    return
  }
  const origine = session ? `dernière session le ${episode}` : `aucune session, inscrit le ${episode}`
  const lignes = await lignesRelance(ctx, p.id, ['relance_eleve', 'alerte_parents', 'reprise_parents'])
  const prenom = prenomEleve(p, 'votre enfant')

  // 1. Reprise : désactivée (trop de messages pour les parents). Le code reste en place, on la
  //    réactive en passant REPRISE_ACTIVE à true.
  // Reprise : alerte reçue par les parents lors d'un épisode antérieur, sans reprise depuis
  const recue = (l: LigneRelance) => l.statut === 'envoye' || (l.statut === 'dry_run' && !l.erreur)
  const alertesRecues = lignes.filter(
    (l) => l.type === 'alerte_parents' && l.referent_id && l.episode_debut && l.episode_debut < episode && recue(l),
  )
  const episodeAlerte = alertesRecues.map((l) => l.episode_debut!).sort().pop()
  if (REPRISE_ACTIVE && episodeAlerte && !lignes.some((l) => l.type === 'reprise_parents' && l.episode_debut === episodeAlerte)) {
    const destinataires = alertesRecues.filter((l) => l.episode_debut === episodeAlerte).map((l) => l.referent_id!)
    const envois: ResultatEnvoi[] = []
    for (const refId of destinataires) {
      const s = suiveurs.find((x) => x.id === refId)
      if (!s) {
        if (tousSuiveurs.some((x) => x.id === refId)) continue // l'élève lui-même : rien
        envois.push({ destinataire: refId.slice(0, 8), statut: 'deja_traite', detail: "suiveur détaché de l'élève : ignoré" })
        continue
      }
      envois.push(
        await traiterEnvoi(ctx, {
          eleveId: p.id,
          type: 'reprise_parents',
          episode: episodeAlerte,
          dest: { referentId: s.id, nom: s.nom, telephone: s.telephone, mode: s.mode },
          variables: { '1': prenom },
        }),
      )
    }
    noter(ctx, {
      ...base,
      etape: 'reprise',
      decision: 'reprise parents',
      raison: `parents alertés pour l'épisode du ${episodeAlerte}, ${origine}`,
      envois,
    })
  }

  // 2 à 4. Un seul palier par jour pour l'épisode en cours
  const etape = 'quotidien' as const
  const relanceEleve = lignes.some((l) => l.type === 'relance_eleve' && l.episode_debut === episode)
  const alerte = lignes.some((l) => l.type === 'alerte_parents' && l.episode_debut === episode)

  // Règle de démarrage (RELANCES_ABSENCES_DEPUIS) : décompte à partir de
  // max(derniere_session, mise en service), pour tous les élèves. Aucun épisode n'est ignoré ;
  // l'épisode reste identifié par la date de sa dernière session (ou de l'inscription).
  const anterieur = absencesDepuis !== null && episode < absencesDepuis
  // Délai de grâce : le décompte ne part qu'à J+1 du début de l'abonnement, donc aucune relance
  // avant le 3e jour plein après l'abonnement.
  const finGrace = debutAcces ? decalerJours(debutAcces, JOURS_DE_GRACE - 2) : null
  let depart = anterieur ? absencesDepuis! : episode
  let contexte = anterieur ? `${origine}, décompte depuis la mise en service le ${absencesDepuis}` : origine
  if (finGrace && finGrace > depart) {
    depart = finGrace
    contexte = `${origine}, délai de grâce après l'abonnement du ${debutAcces}`
  }
  const jours = joursEntre(depart, aujourdhui)

  if (jours < 0) {
    noter(ctx, { ...base, etape, decision: 'rien', raison: `date simulée antérieure à la mise en service (${contexte})`, envois: [] })
  } else if (jours < 2) {
    noter(ctx, { ...base, etape, decision: 'rien', raison: `J+${jours} (${contexte})`, envois: [] })
  } else if (!relanceEleve) {
    // Numéro de l'élève identique à celui d'un de ses suiveurs : la relance « élève » arriverait chez
    // le parent. Pas de relance J+2 ; l'alerte parents J+3 partira normalement.
    const telEleve = normaliserTelephone(p.telephone ?? '')
    const numeroParent =
      telEleve.ok && suiveurs.some((s) => normaliserTelTwilio(s.telephone ?? '') === telEleve.numero)
    const rappelsCoupes = p.rappels_eleve_actifs === false
    const envoi = await traiterEnvoi(ctx, {
      eleveId: p.id,
      type: 'relance_eleve',
      episode,
      dest: { referentId: null, nom: 'élève', telephone: p.telephone },
      variables: { '1': prenomEleve(p, ''), '2': nomParcours ?? '' },
      ignore: rappelsCoupes
        ? 'ignore_desactive_par_eleve'
        : !telEleve.ok
        ? 'ignore_sans_telephone'
        : numeroParent
          ? 'ignore_numero_parent'
          : !nomParcours
            ? 'ignore_sans_parcours'
            : undefined,
    })
    noter(ctx, { ...base, etape, decision: 'relance élève (J+2)', raison: `J+${jours} (${contexte})`, envois: [envoi] })
  } else if (jours < 3) {
    noter(ctx, { ...base, etape, decision: 'rien', raison: `J+${jours}, élève déjà relancé (${contexte})`, envois: [] })
  } else if (!alerte && estWeekEnd(aujourdhui)) {
    noter(ctx, { ...base, etape, decision: 'rien', raison: `J+${jours}, alerte parents reportée au lundi (week-end)`, envois: [] })
  } else if (!alerte && alerteRecente(lignes, aujourdhui) !== null) {
    const il = alerteRecente(lignes, aujourdhui)
    noter(ctx, {
      ...base,
      etape,
      decision: 'rien',
      raison: `J+${jours}, parents déjà alertés il y a ${il} jour(s) : une alerte au plus tous les ${JOURS_ENTRE_ALERTES} jours`,
      envois: [],
    })
  } else if (!alerte) {
    const actifs = suiveurs.filter((s) => s.actif)
    const envois: ResultatEnvoi[] = []
    if (actifs.length === 0) {
      envois.push(
        await traiterEnvoi(ctx, {
          eleveId: p.id,
          type: 'alerte_parents',
          episode,
          dest: { referentId: null, nom: 'aucun suiveur', telephone: null },
          variables: {},
          ignore: 'ignore_sans_referent',
        }),
      )
    }
    for (const s of actifs) {
      envois.push(
        await traiterEnvoi(ctx, {
          eleveId: p.id,
          type: 'alerte_parents',
          episode,
          dest: { referentId: s.id, nom: s.nom, telephone: s.telephone, mode: s.mode },
          variables: { '1': prenom },
        }),
      )
    }
    noter(ctx, { ...base, etape, decision: 'alerte parents (J+3)', raison: `J+${jours} (${contexte})`, envois })
  } else {
    noter(ctx, { ...base, etape, decision: 'rien', raison: `J+${jours}, parents déjà prévenus pour cet épisode`, envois: [] })
  }
}

/** Samedi ou dimanche (date 'YYYY-MM-DD') : pas d'alerte parents, le rapport du dimanche suffit. */
function estWeekEnd(iso: string): boolean {
  const [y, m, d] = iso.split('-').map(Number)
  const jour = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return jour === 0 || jour === 6
}

/** Jours écoulés depuis la dernière alerte parents reçue, si elle date de moins de 7 jours. */
function alerteRecente(lignes: LigneRelance[], aujourdhui: string): number | null {
  let plusRecente: number | null = null
  for (const l of lignes) {
    if (l.type !== 'alerte_parents' || !l.referent_id) continue
    if (!(l.statut === 'envoye' || (l.statut === 'dry_run' && !l.erreur))) continue
    const il = joursEntre(maintenantParis(new Date(l.created_at)).date, aujourdhui)
    if (il >= 0 && il < JOURS_ENTRE_ALERTES && (plusRecente === null || il < plusRecente)) plusRecente = il
  }
  return plusRecente
}
