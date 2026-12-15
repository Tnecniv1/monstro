import type { createClient } from '@/lib/supabase/client'
import type { ParcoursAccueil } from '@/lib/parcours/charger'
import { joursRestants, plageEtape } from '@/lib/parcours/progression'
import { CLES_ERREURS, type CompteursErreurs } from '@/lib/erreurs'

type Client = ReturnType<typeof createClient>

// Données de l'écran Exercice et de sa barre latérale (en test,
// lib/featureFlags.ts). Port de monstro-expo components/exercice/donnees.ts :
// mêmes requêtes, mêmes règles (titres, groupes, pastilles). Sans
// dépendance au client navigateur : aussi utilisé côté serveur (chargement.ts).

export type SessionCourte = { temps_min: number; date: string }

// Exercice affiché par l'écran : PDF (bucket pdfs) et texte (feuille publiée,
// HTML de lib/exerciceTexte.ts).
export type ExerciceAffiche = {
  feuilleId: string
  exo: number
  titreFeuille: string
  enonceUrl: string | null
  correctionUrl: string | null
  enonceHtml: string | null
  correctionHtml: string | null
  // null : prochaine action (pas encore commencée).
  entrainement: { id: string; sessions: SessionCourte[]; erreurs: number } | null
}

// Statut affiché par la pastille d'une ligne.
export type EtatLigne = 'en_cours' | 'reussi' | 'echoue' | 'neutre'

export type LigneHistorique = {
  id: string
  feuilleId: string
  exo: number
  titreFeuille: string
  etat: EtatLigne
  // Somme des session.temps_min ; null sans session.
  minutes: number | null
  // Total de la ligne erreur ; null sans ligne.
  erreurs: number | null
  // Date de fin (ISO) : observation.updated_at, sinon dernière session,
  // sinon date_creation. Sert aux groupes et au tri.
  dateFin: string
  dateCreation: string
}

type Observation = { etat: string | null; updated_at: string | null }

export type LigneLue = {
  id: string
  feuille_id: string
  ref_exo: number
  statut: string
  date_creation: string
  feuille_entrainement: { titre: string } | null
  observation: Observation | Observation[] | null
  session: SessionCourte[] | null
  erreur: CompteursErreurs | CompteursErreurs[] | null
}

export const COLONNES_HISTORIQUE = `id, feuille_id, ref_exo, statut, date_creation,
  feuille_entrainement ( titre ),
  observation ( etat, updated_at ),
  session ( temps_min, date ),
  erreur ( ${CLES_ERREURS.join(', ')} )`

export function totalErreurs(ligne: CompteursErreurs): number {
  return CLES_ERREURS.reduce((somme, k) => somme + (ligne[k] ?? 0), 0)
}

export function versLigne(e: LigneLue): LigneHistorique {
  const obs = Array.isArray(e.observation) ? e.observation[0] ?? null : e.observation
  const sessions = e.session ?? []
  const ligneErreur = Array.isArray(e.erreur) ? e.erreur[0] ?? null : e.erreur
  const derniereSession = sessions.map((s) => s.date).sort().reverse()[0] ?? null
  const etat: EtatLigne =
    e.statut === 'en_cours'
      ? 'en_cours'
      : obs?.etat === 'succes' || obs?.etat === 'corrige'
        ? 'reussi'
        : obs?.etat === 'echec'
          ? 'echoue'
          : 'neutre'
  return {
    id: e.id,
    feuilleId: e.feuille_id,
    exo: e.ref_exo,
    titreFeuille: e.feuille_entrainement?.titre ?? 'Feuille',
    etat,
    minutes: sessions.length ? sessions.reduce((s, x) => s + x.temps_min, 0) : null,
    erreurs: ligneErreur ? totalErreurs(ligneErreur) : null,
    dateFin: obs?.updated_at ?? derniereSession ?? e.date_creation,
    dateCreation: e.date_creation,
  }
}

// Une page de l'historique, par date_creation décroissante (pagination).
export async function chargerHistorique(
  supabase: Client,
  userId: string,
  depuis: number,
  nombre: number,
): Promise<LigneHistorique[]> {
  const { data, error } = await supabase
    .from('entrainement')
    .select(COLONNES_HISTORIQUE)
    .eq('user_id', userId)
    .order('date_creation', { ascending: false })
    .range(depuis, depuis + nombre - 1)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as LigneLue[]).map(versLigne)
}

// Titre de l'exercice d'après sa place dans le parcours : problème
// chaotique, sujet d'examen, exercice d'une étape, ou hors parcours.
export function categorieExercice(
  parcours: ParcoursAccueil | null,
  feuilleId: string,
  exo: number,
): { titre: string; chaotique: boolean } {
  if (parcours?.chaotiques.some((c) => c.feuille_id === feuilleId)) return { titre: `Problème ${exo}`, chaotique: true }
  const etape = parcours?.etapes.find((e) => {
    if (e.feuille_id !== feuilleId) return false
    const { debut, fin } = plageEtape(e)
    return exo >= debut && exo <= fin
  })
  if (etape?.type === 'examen') return { titre: `Sujet ${exo}`, chaotique: false }
  return { titre: `Exo ${exo}`, chaotique: false }
}

export function titreExercice(parcours: ParcoursAccueil | null, feuilleId: string, exo: number): string {
  return categorieExercice(parcours, feuilleId, exo).titre
}

// Objectif court, sous le pseudo : « BAC spé maths · J-48 » ; sans date
// objectif, le nom seul ; sans parcours, null.
export function objectifCourt(parcours: ParcoursAccueil | null): string | null {
  if (!parcours) return null
  const jours = parcours.dateObjectif ? joursRestants(parcours.dateObjectif) : null
  const compte = jours === null ? null : jours >= 0 ? `J-${jours}` : `J+${-jours}`
  return compte ? `${parcours.nom} · ${compte}` : parcours.nom
}

// « 25 min », « 1h10 », « 2h ».
export function formatDuree(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

export function libelleErreurs(n: number): string {
  return `${n} erreur${n > 1 ? 's' : ''}`
}

// Lundi 0 h de la semaine en cours, heure locale.
function debutSemaine(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

export type GroupeHistorique = { titre: string; lignes: LigneHistorique[] }

const parDateFin = (a: LigneHistorique, b: LigneHistorique) => b.dateFin.localeCompare(a.dateFin)

// EN COURS, CETTE SEMAINE, PLUS ANCIEN ; chacun trié par date de fin
// décroissante (EN COURS : par date de création). Groupes vides omis.
export function grouperHistorique(lignes: LigneHistorique[]): GroupeHistorique[] {
  const lundi = debutSemaine()
  const enCours = lignes.filter((l) => l.etat === 'en_cours').sort((a, b) => b.dateCreation.localeCompare(a.dateCreation))
  const terminees = lignes.filter((l) => l.etat !== 'en_cours')
  const semaine = terminees.filter((l) => new Date(l.dateFin).getTime() >= lundi).sort(parDateFin)
  const ancien = terminees.filter((l) => new Date(l.dateFin).getTime() < lundi).sort(parDateFin)
  return [
    { titre: 'EN COURS', lignes: enCours },
    { titre: 'CETTE SEMAINE', lignes: semaine },
    { titre: 'PLUS ANCIEN', lignes: ancien },
  ].filter((g) => g.lignes.length > 0)
}

// Adresse qui ouvre un exercice depuis le bandeau « Vincent t'a répondu » ou
// la page Conversations, comme une ligne de l'historique (lignes : plus
// récentes d'abord) : en cours → « / » ; terminé → « /?lecture=<id> » de sa
// ligne la plus récente ; jamais commencé → aperçu « /?choix= », sauf si un
// autre exercice est en cours (l'aperçu serait ignoré) : null.
export function lienExercice(lignes: LigneHistorique[], feuilleId: string, exo: number): string | null {
  const ligne = lignes.find((l) => l.feuilleId === feuilleId && l.exo === exo)
  if (ligne) return ligne.etat === 'en_cours' ? '/' : `/?lecture=${ligne.id}`
  return lignes.some((l) => l.etat === 'en_cours') ? null : `/?choix=${feuilleId}.${exo}`
}
