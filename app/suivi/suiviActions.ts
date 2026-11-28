'use server'

// Élèves suivis par le suiveur de chaque numéro, avec l'initiale du nom
// (« Nathan B. »), pour le sous-titre « Mère de Nathan B. » de /suivi.
// chargerConversationsAction (app/forum/suivi) ne lit que le prénom : cette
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
