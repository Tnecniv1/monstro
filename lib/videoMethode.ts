// Vidéo « La structure d'un entraînement » (ACT-128), montrée à l'élève
// avant son tout premier entraînement, sur l'écran Exercice (« / »).
// Règles : app/components/exercice/EcranExercice.tsx ; feuille :
// app/components/exercice/FeuilleMethode.tsx.

// Short YouTube https://youtube.com/shorts/o8QlIXpcR-I (9:16).
export const VIDEO_METHODE_ID = 'o8QlIXpcR-I'
export const ORIGINE_YOUTUBE = 'https://www.youtube.com'

// Adresse intégrée avec l'API IFrame (enablejsapi, origin de la page) : le
// lecteur envoie ses changements d'état par postMessage.
export function urlVideoMethode(origine: string): string {
  return `${ORIGINE_YOUTUBE}/embed/${VIDEO_METHODE_ID}?playsinline=1&enablejsapi=1&origin=${encodeURIComponent(origine)}`
}

// « Passer » apparaît après ce délai, si la vidéo n'est pas finie.
export const DELAI_PASSER_MS = 90_000

// Pastille masquée sur cet appareil (✕).
export function cleVideoMethodeMasquee(userId: string): string {
  return `videoMethodeMasquee:${userId}`
}

export const TEXTES_VIDEO_METHODE = {
  surtitre: 'Ta méthode',
  titre: 'La structure d’un entraînement',
  sousTitre: 'Avant ton tout premier entraînement : 1 minute pour savoir comment travailler.',
  bouton: 'J’ai compris',
  boutonBloque: 'Regarde la vidéo jusqu’au bout',
  passer: 'Passer',
  pastille: 'Comment s’entraîner · 1 min',
  masquer: 'Masquer',
  indisponible: 'Vidéo indisponible',
} as const
