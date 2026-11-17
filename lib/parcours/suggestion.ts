import type { createClient } from '@/lib/supabase/server'
import { chargerParcoursEleve, type ParcoursAccueil } from './charger'
import { calculerProgression, type Progression } from './progression'
import { choisirProchaineAction, type ActionChoisie } from './accompagnement'

type Client = ReturnType<typeof createClient>

// Progression et prochaine action d'un parcours chargé (même chaîne que
// l'accueil) : utilisé par app/page.tsx et calculerSuggestion.
export function evaluerParcours(parcours: ParcoursAccueil): { progression: Progression; action: ActionChoisie } {
  const progression = calculerProgression(parcours.etapes, parcours.exercices, parcours.etapeDepartId)
  const action = choisirProchaineAction({
    etapes: parcours.etapes,
    progression,
    chaotiques: parcours.chaotiques,
    exercices: parcours.exercices,
    faitsDates: parcours.faitsDates,
    assigneLe: parcours.assigneLe,
    activiteEnCours: parcours.activiteEnCours,
  })
  return { progression, action }
}

// Prochain exercice proposé à l'élève (bouton ✦ de /entrainement), ou null :
// pas de parcours, parcours terminé, rien à proposer, activité en cours.
export async function calculerSuggestion(
  supabase: Client,
  userId: string
): Promise<{ feuilleId: string; exo: number } | null> {
  const parcours = await chargerParcoursEleve(supabase, userId)
  if (!parcours) return null
  const { action } = evaluerParcours(parcours)
  if (action?.type !== 'commencer') return null
  return { feuilleId: action.feuilleId, exo: action.exo }
}
