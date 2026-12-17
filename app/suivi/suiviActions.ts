'use server'

// Élèves suivis par le suiveur de chaque numéro, avec l'initiale du nom
// (« Nathan B. »), pour le sous-titre « Mère de Nathan B. » de /suivi.
// chargerConversationsAction (lib/whatsapp) ne lit que le prénom : cette
// action complète sans la modifier, avec la même règle de rattachement :
// suiveur du dernier message du fil (fil du numéro, sans eleve_id) qui porte
// un referent_id, sinon premier suiveur ayant ce numéro une fois normalisé.
import { requireAdmin } from '@/lib/admin/requireAdmin'
import { createClient } from '@/lib/supabase/server'
import { normaliserTelephone } from '@/lib/twilio/telephone'

const PAGE = 1000

type LigneSuiveur = {
  id: string
  telephone: string | null
  referent_eleve: { actif: boolean; eleve: { prenom: string | null; nom: string | null; pseudo: string | null } | null }[]
}

// « Nathan B. » ; sans prénom, le pseudo ; sinon rien.
function nomCourt(e: { prenom: string | null; nom: string | null; pseudo: string | null }): string {
  const prenom = e.prenom?.trim()
  const nom = e.nom?.trim()
  if (prenom) return nom ? `${prenom} ${nom[0].toUpperCase()}.` : prenom
  return e.pseudo?.trim() ?? ''
}

/** Numéro (33612345678) → élèves suivis par son suiveur (« Nathan B. »). */
export async function chargerElevesSuivisAction(): Promise<{ parTelephone: Record<string, string[]>; erreur: string | null }> {
  await requireAdmin()
  const supabase = createClient()

  const { data: suiveursData, error: errSuiveurs } = await supabase
    .from('referent')
    .select('id, telephone, referent_eleve(actif, eleve:user_profile(prenom, nom, pseudo))')
  if (errSuiveurs) return { parTelephone: {}, erreur: errSuiveurs.message }
  const suiveurs = (suiveursData ?? []) as unknown as LigneSuiveur[]
  const suiveurParId = new Map(suiveurs.map((s) => [s.id, s]))
  const suiveurParTelephone = new Map<string, LigneSuiveur>()
  for (const s of suiveurs) {
    const tel = normaliserTelephone(s.telephone ?? '')
    if (tel && !suiveurParTelephone.has(tel)) suiveurParTelephone.set(tel, s)
  }

  // Dernier referent_id de chaque fil de numéro (ordre chronologique).
  const dernierSuiveur = new Map<string, string>()
  const telephones = new Set<string>()
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await supabase
      .from('whatsapp_message')
      .select('telephone, referent_id')
      .is('eleve_id', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(debut, debut + PAGE - 1)
    if (error) return { parTelephone: {}, erreur: error.message }
    for (const l of (data ?? []) as { telephone: string; referent_id: string | null }[]) {
      telephones.add(l.telephone)
      if (l.referent_id) dernierSuiveur.set(l.telephone, l.referent_id)
    }
    if ((data?.length ?? 0) < PAGE) break
  }

  const parTelephone: Record<string, string[]> = {}
  for (const tel of Array.from(telephones)) {
    const id = dernierSuiveur.get(tel)
    const s = (id ? suiveurParId.get(id) : undefined) ?? suiveurParTelephone.get(tel)
    if (!s) continue
    parTelephone[tel] = s.referent_eleve
      .filter((l) => l.actif && l.eleve)
      .map((l) => (l.eleve ? nomCourt(l.eleve) : ''))
      .filter(Boolean)
  }
  return { parTelephone, erreur: null }
}

// ---------------------------------------------------------------------------
// Vue Situation : régularité des élèves (plan abonne, essai ou classe, rôle
// etudiant, hors comptes fake_%@%.internal de get_fake_user_ids()).
// Jour actif = au moins une session ce jour-là (session.date, déjà un jour
// civil ; « aujourd'hui » pris à l'heure de Paris). Score = jours actifs
// distincts sur les 10 derniers jours, aujourd'hui inclus ; Gagnant si ≥ 5.
// Sessions reliées à l'élève par entrainement.user_id.

const FUSEAU = 'Europe/Paris'
const JOURS_GRILLE = 14
const JOURS_SCORE = 10
const SEUIL_GAGNANT = 5

export type EleveSituation = {
  id: string
  // « Nathan B. »
  nom: string
  // 14 derniers jours, du plus ancien à aujourd'hui : jour actif ou non
  actifs: boolean[]
  score: number
  // Score ≥ 5
  gagnant: boolean
  // Dernière session (AAAA-MM-JJ), toutes dates confondues ; null : aucune
  derniere: string | null
}

export type Situation = {
  // 14 derniers jours (AAAA-MM-JJ), du plus ancien à aujourd'hui
  jours: string[]
  eleves: EleveSituation[]
  erreur: string | null
}

// Aujourd'hui à Paris, puis décalage en jours (calcul en UTC sur la date seule).
function jourParis(): string {
  return new Date().toLocaleDateString('fr-CA', { timeZone: FUSEAU })
}
function decaler(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

type LigneSession = { date: string; entrainement: { user_id: string } | null }

export async function chargerSituationAction(): Promise<Situation> {
  await requireAdmin()
  const supabase = createClient()
  const aujourdhui = jourParis()
  const jours = Array.from({ length: JOURS_GRILLE }, (_, i) => decaler(aujourdhui, i - (JOURS_GRILLE - 1)))
  const debut = jours[0]
  const debutScore = jours[JOURS_GRILLE - JOURS_SCORE]

  const [profilsRes, fakesRes] = await Promise.all([
    supabase
      .from('user_profile')
      .select('id, prenom, nom, pseudo')
      .eq('role', 'etudiant')
      .in('plan', ['abonne', 'essai', 'classe']),
    supabase.rpc('get_fake_user_ids'),
  ])
  if (profilsRes.error) return { jours, eleves: [], erreur: profilsRes.error.message }
  if (fakesRes.error) return { jours, eleves: [], erreur: fakesRes.error.message }
  const fakes = new Set(((fakesRes.data ?? []) as { user_id: string }[]).map((f) => f.user_id))
  const profils = ((profilsRes.data ?? []) as { id: string; prenom: string | null; nom: string | null; pseudo: string | null }[]).filter(
    (p) => !fakes.has(p.id),
  )
  const ids = profils.map((p) => p.id)
  if (ids.length === 0) return { jours, eleves: [], erreur: null }

  // 1. Sessions des 14 derniers jours (par pages de 1 000).
  const joursActifs = new Map<string, Set<string>>()
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await supabase
      .from('session')
      .select('date, entrainement!inner(user_id)')
      .gte('date', debut)
      .lte('date', aujourdhui)
      .in('entrainement.user_id', ids)
      .order('id')
      .range(de, de + PAGE - 1)
    if (error) return { jours, eleves: [], erreur: error.message }
    for (const s of (data ?? []) as unknown as LigneSession[]) {
      const id = s.entrainement?.user_id
      if (!id) continue
      const set = joursActifs.get(id) ?? new Set<string>()
      set.add(s.date)
      joursActifs.set(id, set)
    }
    if ((data?.length ?? 0) < PAGE) break
  }

  // 2. Dernière session des élèves sans session sur ces 14 jours : sessions
  //    antérieures, de la plus récente à la plus ancienne (la première vue
  //    par élève est la dernière).
  const derniere = new Map<string, string>()
  for (const [id, set] of Array.from(joursActifs)) derniere.set(id, Array.from(set).sort().pop()!)
  const sansRecent = ids.filter((id) => !joursActifs.has(id))
  if (sansRecent.length > 0) {
    for (let de = 0; ; de += PAGE) {
      const { data, error } = await supabase
        .from('session')
        .select('date, entrainement!inner(user_id)')
        .lt('date', debut)
        .in('entrainement.user_id', sansRecent)
        .order('date', { ascending: false })
        .order('id')
        .range(de, de + PAGE - 1)
      if (error) return { jours, eleves: [], erreur: error.message }
      for (const s of (data ?? []) as unknown as LigneSession[]) {
        const id = s.entrainement?.user_id
        if (id && !derniere.has(id)) derniere.set(id, s.date)
      }
      if ((data?.length ?? 0) < PAGE) break
    }
  }

  const eleves = profils.map((p): EleveSituation => {
    const set = joursActifs.get(p.id) ?? new Set<string>()
    const score = jours.filter((j) => j >= debutScore && set.has(j)).length
    const prenom = p.prenom?.trim()
    const nom = p.nom?.trim()
    return {
      id: p.id,
      nom: prenom ? (nom ? `${prenom} ${nom[0].toUpperCase()}.` : prenom) : p.pseudo?.trim() || 'Élève',
      actifs: jours.map((j) => set.has(j)),
      score,
      gagnant: score >= SEUIL_GAGNANT,
      derniere: derniere.get(p.id) ?? null,
    }
  })
  // Score décroissant, puis dernière activité la plus récente (aucune en dernier).
  eleves.sort((a, b) => b.score - a.score || (b.derniere ?? '').localeCompare(a.derniere ?? '') || a.nom.localeCompare(b.nom, 'fr'))
  return { jours, eleves, erreur: null }
}

// ---------------------------------------------------------------------------
// Vue Position : avancée des élèves dans les 9 premières étapes (rôle
// etudiant, parcours_legacy non vrai, hors comptes fake, plan autre que
// 'gratuit', inscrits depuis la mise en ligne du nouvel onboarding).
// Chaque étape est évaluée seule ; date de franchissement :
// 0. Moment fixé (ACT-128) : user_profile.premiere_session_at, moment de la
//    première séance fixé par le client (souvent dans le futur) ;
// 1. Objectif : parcours_eleve.created_at (la plus ancienne) ;
// 2. QCM de positionnement : parcours_eleve.positionnement_at ;
// 3. Référent : user_profile.agora_valide_at, sinon création du plus ancien
//    référent lié (anciens élèves, passés avant l'étape Agora), hors relation
//    'moi' (l'élève lui-même, ajouté automatiquement) ;
// 4. Script #1 : user_profile.script1_ouvert_at ;
// 5. 1er entraînement : min(entrainement.date_creation) ;
// 6. 1re session : min(session.date) ;
// 6 bis. Séance au moment fixé (ACT-128) : une session dont la date est le
//    jour (Paris) de premiere_session_at ;
// 7. 1er entraînement validé : min(entrainement.termine_at), quel que soit
//    le résultat (succès, échec ou corrigé).
// Affichés : dernière étape (1er entraînement validé) non franchie, ou franchie il y a 7 jours ou moins.
// Tables lues en entier (droits admin) puis filtrées ici : pas de liste
// d'identifiants dans l'adresse des requêtes.

const ETAPES = 9
const JOURS_TERMINE_VISIBLE = 7
// Mise en ligne du nouvel onboarding : 06/11/2026 à 00:00, heure de Paris
// (UTC+1 en novembre). Les inscrits d'avant n'y sont jamais passés.
const POSITION_DEBUT_ONBOARDING = '2026-11-06T00:00:00+01:00'

export type ElevePosition = {
  id: string
  nom: string
  plan: string
  inscritLe: string
  // 9 dates de franchissement (ISO, ou AAAA-MM-JJ pour les sessions) ; null : non faite.
  // Ordre : moment fixé (ACT-128, date de la séance prévue, souvent future), objectif, QCM,
  // référent, script #1, 1er entraînement, 1re session, séance au moment fixé, 1er entraînement validé.
  etapes: (string | null)[]
  // Jours depuis la plus récente date de franchissement (ou l'inscription), moment fixé exclu
  bloqueDepuis: number
  termine: boolean
}

// Taux de passage : population = mêmes filtres que la vue, sans celui de
// la dernière étape ancienne. franchis[i] :
// élèves ayant franchi l'étape i.
export type TauxPassage = { inscrits: number; franchis: number[] }

export type Position = { eleves: ElevePosition[]; taux: TauxPassage; erreur: string | null }

// Lecture complète par pages de 1 000.
async function toutLire<T>(
  lire: (de: number, a: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const lignes: T[] = []
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await lire(de, de + PAGE - 1)
    if (error) throw new Error(error.message)
    lignes.push(...((data ?? []) as T[]))
    if ((data?.length ?? 0) < PAGE) return lignes
  }
}

// Jour civil à Paris d'un horodatage (une date seule est déjà un jour).
function jourDe(valeur: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return valeur
  return new Date(valeur).toLocaleDateString('fr-CA', { timeZone: FUSEAU })
}

function joursEntre(debut: string, fin: string): number {
  return Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000)
}

// Plus petite valeur (même format : comparaison de chaînes ISO).
function plusTot(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null
  if (!b) return a
  return a < b ? a : b
}

type ProfilPosition = {
  id: string
  prenom: string | null
  nom: string | null
  pseudo: string | null
  plan: string | null
  created_at: string | null
  agora_valide_at: string | null
  script1_ouvert_at: string | null
  premiere_session_at: string | null
}

export async function chargerPositionAction(): Promise<Position> {
  await requireAdmin()
  const supabase = createClient()
  const aujourdhui = jourParis()
  const taux: TauxPassage = { inscrits: 0, franchis: Array(ETAPES).fill(0) }

  try {
    const [profils, fakesRes, parcours, entrainements, sessions, liens] = await Promise.all([
      toutLire<ProfilPosition>((de, a) =>
        supabase
          .from('user_profile')
          .select('id, prenom, nom, pseudo, plan, created_at, agora_valide_at, script1_ouvert_at, premiere_session_at')
          .eq('role', 'etudiant')
          .or('parcours_legacy.is.null,parcours_legacy.eq.false')
          .order('id')
          .range(de, a),
      ),
      supabase.rpc('get_fake_user_ids'),
      toutLire<{ user_id: string; created_at: string | null; positionnement_at: string | null }>((de, a) =>
        supabase.from('parcours_eleve').select('user_id, created_at, positionnement_at').order('user_id').range(de, a),
      ),
      toutLire<{ user_id: string; date_creation: string | null; termine_at: string | null }>((de, a) =>
        supabase.from('entrainement').select('user_id, date_creation, termine_at').order('id').range(de, a),
      ),
      toutLire<{ date: string; entrainement: { user_id: string } | null }>((de, a) =>
        supabase.from('session').select('date, entrainement!inner(user_id)').order('id').range(de, a),
      ),
      toutLire<{ eleve_id: string; referent: { created_at: string | null; relation: string | null } | null }>((de, a) =>
        supabase.from('referent_eleve').select('eleve_id, referent ( created_at, relation )').order('id').range(de, a),
      ),
    ])
    if (fakesRes.error) throw new Error(fakesRes.error.message)
    const fakes = new Set(((fakesRes.data ?? []) as { user_id: string }[]).map((f) => f.user_id))

    const objectif = new Map<string, string | null>()
    const qcm = new Map<string, string | null>()
    for (const p of parcours) {
      objectif.set(p.user_id, plusTot(objectif.get(p.user_id), p.created_at))
      qcm.set(p.user_id, plusTot(qcm.get(p.user_id), p.positionnement_at))
    }
    const referent = new Map<string, string | null>()
    for (const l of liens) {
      if (!l.referent || l.referent.relation === 'moi') continue
      referent.set(l.eleve_id, plusTot(referent.get(l.eleve_id), l.referent.created_at))
    }
    const premierEnt = new Map<string, string | null>()
    const premierTermine = new Map<string, string | null>()
    for (const e of entrainements) {
      premierEnt.set(e.user_id, plusTot(premierEnt.get(e.user_id), e.date_creation))
      premierTermine.set(e.user_id, plusTot(premierTermine.get(e.user_id), e.termine_at))
    }
    const premiereSession = new Map<string, string | null>()
    const joursSession = new Map<string, Set<string>>()
    for (const s of sessions) {
      const id = s.entrainement?.user_id
      if (!id) continue
      premiereSession.set(id, plusTot(premiereSession.get(id), s.date))
      if (!joursSession.has(id)) joursSession.set(id, new Set())
      joursSession.get(id)!.add(s.date)
    }

    const debutOnboarding = Date.parse(POSITION_DEBUT_ONBOARDING)
    const eleves: ElevePosition[] = []
    for (const p of profils) {
      if (fakes.has(p.id)) continue
      // Hors nouvel onboarding : comptes gratuits (ou sans plan) et inscrits d'avant sa mise en ligne.
      if (!p.plan || p.plan === 'gratuit') continue
      if (!p.created_at || Date.parse(p.created_at) < debutOnboarding) continue
      // Séance au moment fixé : une session déclarée le jour (Paris) de premiere_session_at
      const jourFixe = p.premiere_session_at ? jourDe(p.premiere_session_at) : null
      const etapes = [
        p.premiere_session_at,
        objectif.get(p.id) ?? null,
        qcm.get(p.id) ?? null,
        p.agora_valide_at ?? referent.get(p.id) ?? null,
        p.script1_ouvert_at,
        premierEnt.get(p.id) ?? null,
        premiereSession.get(p.id) ?? null,
        jourFixe && joursSession.get(p.id)?.has(jourFixe) ? jourFixe : null,
        premierTermine.get(p.id) ?? null,
      ]
      // Taux de passage : avant le filtre de la dernière étape (population entière).
      taux.inscrits++
      etapes.forEach((d, i) => {
        if (d) taux.franchis[i]++
      })
      const fin = etapes[ETAPES - 1]
      if (fin && joursEntre(jourDe(fin), aujourdhui) > JOURS_TERMINE_VISIBLE) continue
      // Moment fixé exclu : date de la séance prévue, souvent future
      const jours = etapes.slice(1).filter((d): d is string => !!d).map(jourDe)
      const reference = jours.length ? jours.sort().pop()! : p.created_at ? jourDe(p.created_at) : aujourdhui
      const prenom = p.prenom?.trim()
      const nom = p.nom?.trim()
      eleves.push({
        id: p.id,
        nom: prenom ? (nom ? `${prenom} ${nom[0].toUpperCase()}.` : prenom) : p.pseudo?.trim() || 'Élève',
        plan: p.plan ?? 'gratuit',
        inscritLe: p.created_at ?? '',
        etapes,
        bloqueDepuis: Math.max(0, joursEntre(reference, aujourdhui)),
        termine: !!fin,
      })
    }
    // Inscription la plus récente en haut.
    eleves.sort((a, b) => b.inscritLe.localeCompare(a.inscritLe))
    return { eleves, taux, erreur: null }
  } catch (e) {
    return { eleves: [], taux, erreur: (e as Error).message }
  }
}
