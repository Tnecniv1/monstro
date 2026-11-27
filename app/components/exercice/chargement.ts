import type { createClient } from '@/lib/supabase/server'
import { chargerExerciceTexte } from '@/lib/exerciceTexte'
import { chargerParcoursEleve } from '@/lib/parcours/charger'
import { evaluerParcours } from '@/lib/parcours/suggestion'
import { CLES_ERREURS, type CompteursErreurs } from '@/lib/erreurs'
import {
  COLONNES_HISTORIQUE,
  categorieExercice,
  totalErreurs,
  versLigne,
  type ExerciceAffiche,
  type LigneHistorique,
  type LigneLue,
  type SessionCourte,
} from './donnees'

type Client = ReturnType<typeof createClient>

// Chargement serveur de l'écran Exercice (en test, lib/featureFlags.ts),
// appelé par app/page.tsx. Mêmes règles que monstro-expo
// (components/exercice/donnees.ts, ExerciceScreen) :
// - exercice en cours : seulement un entraînement au statut en_cours (une
//   correction_tentative est ignorée, contrairement à lib/exerciceEnCours.ts) ;
// - sinon, la prochaine action du parcours (pas encore commencée) ;
// - ?lecture=<id> : un entraînement passé, avec son bilan.

type Correction = { pdf_url: string | null }
type FeuilleLue = { titre: string; pdf_url: string | null; correction: Correction | Correction[] | null }

function premiereCorrection(f: FeuilleLue | null): Correction | null {
  if (!f) return null
  return Array.isArray(f.correction) ? f.correction[0] ?? null : f.correction ?? null
}

async function chargerEntrainementEnCours(supabase: Client, userId: string): Promise<ExerciceAffiche | null> {
  const { data, error } = await supabase
    .from('entrainement')
    .select(
      `id, feuille_id, ref_exo, date_creation,
       feuille_entrainement ( titre, pdf_url, correction ( pdf_url ) ),
       session ( temps_min, date ),
       erreur ( ${CLES_ERREURS.join(', ')} )`,
    )
    .eq('user_id', userId)
    .eq('statut', 'en_cours')
    .order('date_creation', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const e = data as unknown as {
    id: string
    feuille_id: string
    ref_exo: number
    feuille_entrainement: FeuilleLue | null
    session: SessionCourte[] | null
    erreur: CompteursErreurs | CompteursErreurs[] | null
  }
  const texte = await chargerExerciceTexte(supabase, e.feuille_id, e.ref_exo)
  const f = e.feuille_entrainement
  const ligneErreur = Array.isArray(e.erreur) ? e.erreur[0] ?? null : e.erreur
  return {
    feuilleId: e.feuille_id,
    exo: e.ref_exo,
    titreFeuille: f?.titre ?? 'Feuille',
    enonceUrl: f?.pdf_url ?? null,
    correctionUrl: premiereCorrection(f)?.pdf_url ?? null,
    enonceHtml: texte?.enonceHtml ?? null,
    correctionHtml: texte?.correctionHtml ?? null,
    entrainement: {
      id: e.id,
      sessions: [...(e.session ?? [])].sort((a, b) => a.date.localeCompare(b.date)),
      erreurs: ligneErreur ? totalErreurs(ligneErreur) : 0,
    },
  }
}

async function chargerExercice(supabase: Client, feuilleId: string, exo: number): Promise<ExerciceAffiche | null> {
  const [{ data, error }, texte] = await Promise.all([
    supabase.from('feuille_entrainement').select('titre, pdf_url, correction ( pdf_url )').eq('id', feuilleId).maybeSingle(),
    chargerExerciceTexte(supabase, feuilleId, exo),
  ])
  if (error) throw new Error(error.message)
  if (!data) return null
  const f = data as unknown as FeuilleLue
  return {
    feuilleId,
    exo,
    titreFeuille: f.titre ?? 'Feuille',
    enonceUrl: f.pdf_url ?? null,
    correctionUrl: premiereCorrection(f)?.pdf_url ?? null,
    enonceHtml: texte?.enonceHtml ?? null,
    correctionHtml: texte?.correctionHtml ?? null,
    entrainement: null,
  }
}

// Entraînement ouvert en lecture (?lecture=) : l'exercice et son bilan ;
// null s'il n'existe pas ou n'est pas lisible (RLS : celui d'un autre compte).
async function chargerEntrainementLu(
  supabase: Client,
  entrainementId: string,
): Promise<{ exercice: ExerciceAffiche; bilan: LigneHistorique } | null> {
  const { data, error } = await supabase
    .from('entrainement')
    .select(COLONNES_HISTORIQUE)
    .eq('id', entrainementId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const bilan = versLigne(data as unknown as LigneLue)
  const exercice = await chargerExercice(supabase, bilan.feuilleId, bilan.exo)
  return exercice ? { exercice, bilan } : null
}

// Pixels : observations succès ou corrigé des entraînements de l'élève
// (même calcul que l'accueil).
async function compterPixels(supabase: Client, userId: string): Promise<number> {
  const { data: ids } = await supabase.from('entrainement').select('id').eq('user_id', userId)
  const liste = (ids ?? []).map((e: { id: string }) => e.id)
  if (liste.length === 0) return 0
  const { count } = await supabase
    .from('observation')
    .select('id', { count: 'exact', head: true })
    .in('etat', ['succes', 'corrige'])
    .in('entrainement_id', liste)
  return count ?? 0
}

export type Categorie = { titre: string; chaotique: boolean }

// Exercice proposé par Suggestion (carte « Exercice suivant »).
export type ChoixExercice = { feuilleId: string; exo: number; titreFeuille?: string }

export type DonneesEcran = {
  pixels: number
  // Exercice du jour : en cours, sinon l'aperçu choisi dans Suggestion
  // (?choix=), sinon la prochaine action ; null : rien de tout ça.
  exercice: ExerciceAffiche | null
  // Prochaine action du parcours (carte de Suggestion) ; null sans parcours
  // ou parcours terminé.
  suggere: ChoixExercice | null
  categorie: Categorie | null
  // ?lecture= : l'entraînement passé ; 'introuvable' si l'id ne donne rien.
  lecture: { exercice: ExerciceAffiche; bilan: LigneHistorique; categorie: Categorie } | 'introuvable' | null
  erreur: string | null
}

export async function chargerEcranExercice(
  supabase: Client,
  userId: string,
  lectureId: string | null,
  choix: { feuilleId: string; exo: number } | null = null,
): Promise<DonneesEcran> {
  const [pixels, parcours, enCours, lu] = await Promise.all([
    compterPixels(supabase, userId).catch((e: Error) => {
      console.error('[écran exercice] pixels', e.message)
      return 0
    }),
    chargerParcoursEleve(supabase, userId).catch((e: Error) => {
      console.error('[écran exercice] parcours', e.message)
      return null
    }),
    chargerEntrainementEnCours(supabase, userId).catch((e: Error) => {
      console.error('[écran exercice] en cours', e.message)
      return undefined
    }),
    lectureId
      ? chargerEntrainementLu(supabase, lectureId).catch((e: Error) => {
          console.error('[écran exercice] lecture', e.message)
          return null
        })
      : Promise.resolve(null),
  ])

  // Prochaine action du parcours. Sans entraînement en cours, une activité en
  // cours ne peut être qu'une correction (ouverte depuis /entrainement) :
  // elle ne bloque pas la proposition, calculée comme si elle n'existait pas.
  let suggere: ChoixExercice | null = null
  if (parcours && enCours !== undefined) {
    const action = evaluerParcours(enCours ? parcours : { ...parcours, activiteEnCours: false }).action
    if (action?.type === 'commencer') suggere = { feuilleId: action.feuilleId, exo: action.exo }
  }

  let exercice = enCours ?? null
  let erreur = enCours === undefined ? 'Impossible de charger l’exercice.' : null
  // Aperçu (choisi dans Suggestion), sinon la prochaine action.
  const aCharger = !exercice && enCours !== undefined ? choix ?? suggere : null
  if (aCharger) {
    exercice = await chargerExercice(supabase, aCharger.feuilleId, aCharger.exo).catch((e: Error) => {
      console.error('[écran exercice] exercice à commencer', e.message)
      erreur = 'Impossible de charger l’exercice.'
      return null
    })
  }
  if (suggere && exercice?.feuilleId === suggere.feuilleId) suggere = { ...suggere, titreFeuille: exercice.titreFeuille }

  return {
    pixels,
    exercice,
    suggere,
    categorie: exercice ? categorieExercice(parcours, exercice.feuilleId, exercice.exo) : null,
    lecture: !lectureId
      ? null
      : lu
        ? { ...lu, categorie: categorieExercice(parcours, lu.bilan.feuilleId, lu.bilan.exo) }
        : 'introuvable',
    erreur,
  }
}
