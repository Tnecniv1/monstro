// Onboarding v2 (/bienvenue, ACT-128) : Objectif → Présentation du parcours →
// Test de positionnement → Positionnement (résultat). Pur TypeScript, sans
// import : utilisable dans le middleware (edge) comme dans la page.
//
// Concerne un élève (rôle etudiant) avec l'accès complet. Il reprend à la
// première étape non faite :
// - user_profile.onboarding_termine_at rempli → aucune (posé par « C'est
//   parti » ; rempli aussi pour les élèves qui ont fini l'ancien onboarding) ;
// 1. objectif : pas de ligne parcours_eleve ;
// 2. test : parcours_eleve.positionnement_at null (l'écran Présentation
//    s'affiche d'abord, puis « Faire le test » ouvre le test) ;
// 3. positionnement : sinon (écran de résultat, jusqu'à « C'est parti »).
// L'Agora et le Script #1 ne font plus partie de l'onboarding.

export const ROUTE_ONBOARDING = '/bienvenue'

export type EtapeOnboarding = 'objectif' | 'test' | 'positionnement'

// Segments de la barre de progression : l'étape « test » en couvre deux
// (Présentation, puis Test).
export type SegmentOnboarding = 'objectif' | 'presentation' | 'test' | 'positionnement'

export const SEGMENTS_ONBOARDING: SegmentOnboarding[] = ['objectif', 'presentation', 'test', 'positionnement']

// Même règle que hasAppAccess (lib/access.ts), recopiée pour garder ce
// fichier sans import.
function accesComplet(plan: string | null | undefined): boolean {
  return plan === 'classe' || plan === 'abonne' || plan === 'essai'
}

export function etapeOnboarding(p: {
  role: string | null | undefined
  plan: string | null | undefined
  onboardingTermineAt: string | null | undefined
  // null : pas de ligne parcours_eleve.
  assignation: { positionnement_at: string | null } | null
}): EtapeOnboarding | null {
  if (p.role !== 'etudiant' || !accesComplet(p.plan)) return null
  if (p.onboardingTermineAt) return null
  if (!p.assignation) return 'objectif'
  if (!p.assignation.positionnement_at) return 'test'
  return 'positionnement'
}

// Relation un-à-un user_profile → parcours_eleve : Supabase renvoie un objet
// ou null (tableau par prudence).
export function premiereAssignation<T>(rel: T | T[] | null | undefined): T | null {
  if (Array.isArray(rel)) return rel[0] ?? null
  return rel ?? null
}
