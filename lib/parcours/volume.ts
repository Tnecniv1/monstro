// Volume et difficulté des étapes d'un parcours, pour l'onboarding (écrans
// Présentation et Positionnement de /bienvenue). Fonctions pures.

// Nombre de problèmes d'une étape : plage exo_debut–exo_fin si les deux
// bornes sont renseignées, sinon tout le volume de la feuille.
export function nombreProblemes(e: { exo_debut: number | null; exo_fin: number | null; volume: number | null }): number {
  if (e.exo_debut != null && e.exo_fin != null) return Math.max(0, e.exo_fin - e.exo_debut + 1)
  return e.volume ?? 0
}

// Difficulté (1 à 5) d'une étape, selon sa seule position dans le parcours :
// index i (0-based) sur n étapes.
export function difficulte(i: number, n: number): number {
  return n === 1 ? 1 : Math.round(1 + (4 * i) / (n - 1))
}

// Titre court d'un examen : « Exam - Type bac spé math première 2026 » →
// « Bac spé math première ». Retire le préfixe « Exam - », « Type » et
// l'année finale ; renvoie le titre d'origine si rien ne reste.
export function titreCourtExamen(titre: string): string {
  const court = titre
    .replace(/^exam(en)?\s*[-–—:]\s*/i, '')
    .replace(/^type\s+/i, '')
    .replace(/\s+(19|20)\d{2}$/, '')
    .trim()
  if (court === '') return titre
  return court.charAt(0).toUpperCase() + court.slice(1)
}
