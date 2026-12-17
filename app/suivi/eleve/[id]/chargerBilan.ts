// Bilan d'un élève (admin, /suivi/eleve/[id]) sur une période :
// 7 ou 30 derniers jours, ou depuis l'inscription. Le début est ramené à
// l'inscription si l'élève est arrivé après (jours observés = jours réels).
// Jour actif = au moins une session ce jour-là (session.date, jour civil ;
// « aujourd'hui » à l'heure de Paris), plusieurs sessions le même jour
// comptent pour un, comme dans la vue Situation.
// Exercices travaillés = entraînements ayant au moins une session dans la
// période. Temps = somme de session.temps_min dans la période.
// Score = réussis (succes ou corrige) / exercices travaillés ayant un
// résultat (observation.etat non nul).
// Courbe : jours actifs cumulés, jour par jour, face à l'idéal (un par jour).
import { requireAdmin } from '@/lib/admin/requireAdmin'
import { createClient } from '@/lib/supabase/server'

const FUSEAU = 'Europe/Paris'
const PAGE = 1000
const PAQUET_IDS = 150

export type Periode = '7' | '30' | 'tout'

export type Bilan = {
  nom: string
  joursActifs: number
  joursObserves: number
  exercices: number
  minutes: number
  // null : aucun exercice terminé sur la période
  score: number | null
  reussis: number
  termines: number
  // Jours actifs cumulés, un point par jour observé (le dernier = aujourd'hui)
  cumul: number[]
  premierJour: string
  erreur: string | null
}

function jourParis(d: Date = new Date()): string {
  return d.toLocaleDateString('fr-CA', { timeZone: FUSEAU })
}
function decaler(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export async function chargerBilan(id: string, periode: Periode): Promise<Bilan> {
  await requireAdmin()
  const supabase = createClient()
  const aujourdhui = jourParis()
  const vide = (nom: string, erreur: string | null): Bilan => ({
    nom,
    joursActifs: 0,
    joursObserves: 0,
    exercices: 0,
    minutes: 0,
    score: null,
    reussis: 0,
    termines: 0,
    cumul: [],
    premierJour: aujourdhui,
    erreur,
  })

  const { data: profil, error: errProfil } = await supabase
    .from('user_profile')
    .select('prenom, nom, pseudo, created_at')
    .eq('id', id)
    .maybeSingle()
  if (errProfil) return vide('Élève', errProfil.message)
  if (!profil) return vide('Élève', 'Élève introuvable.')
  const p = profil as { prenom: string | null; nom: string | null; pseudo: string | null; created_at: string | null }
  const nom = [p.prenom?.trim(), p.nom?.trim()].filter(Boolean).join(' ') || p.pseudo?.trim() || 'Élève'

  const inscription = p.created_at ? jourParis(new Date(p.created_at)) : aujourdhui
  let debut = periode === 'tout' ? inscription : decaler(aujourdhui, -(Number(periode) - 1))
  if (debut < inscription) debut = inscription
  if (debut > aujourdhui) debut = aujourdhui

  const jours: string[] = []
  for (let j = debut; j <= aujourdhui; j = decaler(j, 1)) jours.push(j)

  // Sessions de la période.
  const joursActifs = new Set<string>()
  const entTravailles = new Set<string>()
  let minutes = 0
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await supabase
      .from('session')
      .select('date, temps_min, entrainement_id, entrainement!inner(user_id)')
      .eq('entrainement.user_id', id)
      .gte('date', debut)
      .lte('date', aujourdhui)
      .order('id')
      .range(de, de + PAGE - 1)
    if (error) return vide(nom, error.message)
    for (const s of (data ?? []) as unknown as { date: string; temps_min: number | null; entrainement_id: string }[]) {
      joursActifs.add(s.date)
      entTravailles.add(s.entrainement_id)
      minutes += s.temps_min ?? 0
    }
    if ((data?.length ?? 0) < PAGE) break
  }

  // Résultats des exercices travaillés.
  let reussis = 0
  let termines = 0
  const ids = Array.from(entTravailles)
  for (let i = 0; i < ids.length; i += PAQUET_IDS) {
    const { data, error } = await supabase
      .from('observation')
      .select('etat')
      .in('entrainement_id', ids.slice(i, i + PAQUET_IDS))
    if (error) return vide(nom, error.message)
    for (const o of (data ?? []) as { etat: string | null }[]) {
      if (!o.etat) continue
      termines++
      if (o.etat === 'succes' || o.etat === 'corrige') reussis++
    }
  }

  let c = 0
  const cumul = jours.map((j) => (c += joursActifs.has(j) ? 1 : 0))

  return {
    nom,
    joursActifs: joursActifs.size,
    joursObserves: jours.length,
    exercices: entTravailles.size,
    minutes,
    score: termines > 0 ? Math.round((reussis / termines) * 100) : null,
    reussis,
    termines,
    cumul,
    premierJour: debut,
    erreur: null,
  }
}
