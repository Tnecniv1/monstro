import type { StatutEtape } from './frise'

// Couleurs de la frise « Parcours » (bloc et plein écran).
export const VIOLET = '#6D28D9'
export const VIOLET_FOND = '#F3EEFD'
export const GRIS_FRISE = '#D9D9E0'
export const TEXTE = '#1E2233'
export const BORDURE = '#ECECEF'
// Piste « En parallèle » (feuilles chaotiques) : ligne, traits, barres et
// pastille de rythme.
export const SARCELLE = '#0F766E'
export const SARCELLE_FOND = '#E6F4F2'
// Étiquette « Consolidation ».
export const CONSOLIDATION_TEXTE = '#5A5B6B'
export const CONSOLIDATION_FOND = '#F0F0F3'

// Segments et traits : violets pour les étapes terminées et l'étape en
// cours, gris pour les étapes à venir ou en pause. « arrivee » : segment vers l'arrivée,
// violet si tout le parcours est fait.
export function couleurSegment(statut: StatutEtape | 'arrivee', termine = false) {
  if (statut === 'arrivee') return termine ? VIOLET : GRIS_FRISE
  return statut === 'a_venir' || statut === 'en_pause' ? GRIS_FRISE : VIOLET
}
