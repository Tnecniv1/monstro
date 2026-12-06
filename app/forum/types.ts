export type ForumScriptEtape = {
  titre: string
  description: string
}

// pdf_url/contenu existent toujours en base mais ne sont plus lus/affichés
// pour les scripts — remplacés par citation + etapes (ScriptTextModal).
export type ForumScript = {
  id: string
  titre: string
  description: string
  citation: string | null
  etapes: ForumScriptEtape[]
  cover_url: string | null
  // Vidéo affichée en haut du script (lib/video.ts) ; null : pas de vidéo.
  video_url: string | null
  ordre: number
}

// Fiche "Ressources" — table forum_resources, affichée dans le topic
// "Ressources" (forum_topics.display_mode === 'resources') à la place des
// tickets. Reste un PDF, pas de citation/etapes.
export type ForumResource = {
  id: string
  titre: string
  description: string | null
  cover_url: string | null
  pdf_url: string
  ordre: number
}

// Feuille d'entraînement — sert au formulaire de question et à la référence
// d'une question.
export type Feuille = {
  id: string
  titre: string
  volume: number | null
}

// Page d'un problème (feuille + numéro) : énoncé, question, fil.
export function problemeHref(feuilleId: string, numero: number): string {
  return `/forum/probleme/${feuilleId}/${numero}`
}

// FAQ (/forum/faq) : toutes les questions hors problèmes numérotés,
// c'est-à-dire Méthode, Application et questions Problème sans numéro.
export function estQuestionFaq(t: Pick<ForumTicket, 'sujet' | 'feuille_id' | 'numero_exercice'>): boolean {
  return !(t.sujet === 'probleme' && t.feuille_id && t.numero_exercice != null)
}

// Titre donné automatiquement à une question posée depuis la page d'un problème.
export function titreQuestionProbleme(feuilleTitre: string, numero: number): string {
  return `${feuilleTitre} · n° ${numero}`
}

// Le panneau actif dans l'UI : un topic de sens (tickets topic_id renseigné)
// ou la liste unique des questions (topic_id null, sujet renseigné).
// displayMode n'existe que pour 'sens' (seule table qui porte la colonne).
export type ActiveTopic =
  | { kind: 'sens'; id: string; nom: string; displayMode: 'tickets' | 'resources' }
  | { kind: 'questions' }

// Sujet d'une question — null pour un ticket de topic de sens.
// probleme : feuille_id obligatoire (+ numero_exercice à la création).
// methode : script_id optionnel. application : ni feuille ni script.
export type QuestionSujet = 'probleme' | 'methode' | 'application'

export const SUJET_LABEL: Record<QuestionSujet, string> = {
  probleme: 'Problème',
  methode: 'Méthode',
  application: 'Application',
}

export type TicketStatut = 'ouvert' | 'ferme'

export const STATUT_LABEL: Record<TicketStatut, string> = {
  ouvert: 'Ouvert',
  ferme: 'Résolue',
}

export type ForumTicket = {
  id: string
  topic_id: string | null
  feuille_id: string | null
  script_id: string | null
  sujet: QuestionSujet | null
  numero_exercice: number | null
  epingle: boolean
  user_id: string
  titre: string
  statut: TicketStatut | null
  created_at: string
}

// Colonnes lues partout où l'on charge un ForumTicket.
export const TICKET_COLUMNS =
  'id, topic_id, feuille_id, script_id, sujet, numero_exercice, epingle, user_id, titre, statut, created_at'

export type ForumMessage = {
  id: string
  ticket_id: string
  user_id: string
  contenu: string
  // Première photo (seule colonne écrite par l'app mobile 3.2.0).
  image_url: string | null
  // Toutes les photos ; lire via photosMessage (PhotosMessage.tsx).
  image_urls: string[] | null
  created_at: string
}
