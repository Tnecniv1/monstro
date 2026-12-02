'use server'

// Exercice d'une question du forum (forum_tickets.feuille_id +
// numero_exercice), affiché au-dessus du fil quand la question est dépliée.
// Même chargement que l'écran Exercice : texte (table exercice, feuille
// publiée) sinon PDF de la feuille. La correction n'est envoyée qu'à l'admin.
import { chargerExerciceTexte } from '@/lib/exerciceTexte'
import { getUser } from '@/lib/supabase/getUser'
import { createClient } from '@/lib/supabase/server'
import type { ExerciceAffiche } from '../components/exercice/donnees'
import { isForumAdmin } from './adminGate'

type Correction = { pdf_url: string | null }
type FeuilleLue = { titre: string | null; pdf_url: string | null; correction: Correction | Correction[] | null }

export async function chargerExerciceQuestionAction(feuilleId: string, numero: number): Promise<ExerciceAffiche | null> {
  const { profile } = await getUser()
  const admin = isForumAdmin(profile?.role)
  const supabase = createClient()

  const [{ data, error }, texte] = await Promise.all([
    supabase.from('feuille_entrainement').select('titre, pdf_url, correction ( pdf_url )').eq('id', feuilleId).maybeSingle(),
    chargerExerciceTexte(supabase, feuilleId, numero),
  ])
  if (error) throw new Error(error.message)
  if (!data) return null
  const f = data as unknown as FeuilleLue
  const correction = Array.isArray(f.correction) ? f.correction[0] ?? null : f.correction

  return {
    feuilleId,
    exo: numero,
    titreFeuille: f.titre ?? 'Feuille',
    enonceUrl: f.pdf_url ?? null,
    correctionUrl: admin ? correction?.pdf_url ?? null : null,
    enonceHtml: texte?.enonceHtml ?? null,
    correctionHtml: admin ? texte?.correctionHtml ?? null : null,
    entrainement: null,
  }
}
