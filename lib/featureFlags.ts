// Fonctions en test, visibles seulement pour certains comptes. Même liste
// que l'app mobile (monstro-expo, lib/featureFlags.ts). Le rôle admin est lu
// à part (user_profile.role) : ce drapeau ne donne aucun droit.

// Comptes qui voient le nouvel écran Exercice (barre latérale, « / »).
const COMPTES_NOUVEL_ECRAN_EXERCICE = new Set(['1ce5a258-ad0c-42db-8cbd-074040af1fcf'])

export function voitNouvelEcranExercice(userId?: string | null): boolean {
  return !!userId && COMPTES_NOUVEL_ECRAN_EXERCICE.has(userId)
}
