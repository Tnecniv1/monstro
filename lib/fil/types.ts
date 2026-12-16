// Conversations élève ↔ Vincent (ACT-127) : un fil privé par élève, table
// fil_message (supabase/migrations/20261214_fil_message.sql). Chaque message
// est rattaché à un exercice (feuille + numéro) ou au bloc « Général »
// (feuille et numéro tous deux null).
// Auteur : l'élève (auteur_id = eleve_id) ou Vincent (tout autre auteur, un
// admin) ; lu_at : vu par le destinataire ; publie_at : publié sous l'énoncé ;
// traite_at : message de l'élève marqué « Vu » par l'admin (fil_marquer_vu),
// qui n'attend plus de réponse.

// Ligne telle que lue en base.
export type LigneFil = {
  id: string
  eleve_id: string
  auteur_id: string
  feuille_id: string | null
  numero_exercice: number | null
  contenu: string
  image_urls: string[] | null
  client_id: string
  lu_at: string | null
  publie_at: string | null
  traite_at: string | null
  created_at: string
}

export const COLONNES_FIL =
  'id, eleve_id, auteur_id, feuille_id, numero_exercice, contenu, image_urls, client_id, lu_at, publie_at, traite_at, created_at'

// envoye : ligne du serveur ; en_cours / erreur : message affiché tout de
// suite, avant la confirmation du serveur (remplacé par la ligne du serveur,
// reconnue à son client_id).
export type EtatEnvoi = 'envoye' | 'en_cours' | 'erreur'

export type MessageFil = {
  // Id du serveur ; message pas encore confirmé : « local:<clientId> ».
  id: string
  clientId: string
  eleveId: string
  auteurId: string
  feuilleId: string | null
  numero: number | null
  contenu: string
  imageUrls: string[]
  luAt: string | null
  publieAt: string | null
  traiteAt: string | null
  createdAt: string
  envoi: EtatEnvoi
  // Message de l'erreur d'envoi (envoi = 'erreur').
  erreur?: string
  // Photos jointes à un message pas encore confirmé (nombre).
  nbPhotosEnAttente?: number
}

// Clé d'un bloc : « <feuilleId>:<numero> », ou 'general'.
export type CleBloc = string

export type BlocFil = {
  cle: CleBloc
  feuilleId: string | null
  numero: number | null
  // Du plus ancien au plus récent.
  messages: MessageFil[]
  // Messages des autres, confirmés, pas encore vus par moi.
  nonLus: number
  // Dernier message du bloc écrit par l'élève et pas marqué « Vu » : Vincent
  // doit répondre.
  attendVincent: boolean
  // Date du dernier message (tri des blocs).
  dernierAt: string
}

// Échange publié sous un énoncé : une question de l'élève et la réponse de
// Vincent (« n questions publiées » compte les échanges).
export type MessagePublie = MessageFil & { nom: string; deVincent: boolean }

export type EchangePublie = {
  // Id du premier message de l'échange.
  id: string
  eleveId: string
  // Pseudo de l'élève, « Un élève » s'il est confidentiel.
  nomEleve: string
  messages: MessagePublie[]
}

// Ce qu'il faut pour envoyer un message ; clientId fixé une fois pour toutes
// (préparé par preparerEnvoi), réutilisé à chaque nouvelle tentative.
export type EnvoiFil = {
  clientId: string
  eleveId: string
  auteurId: string
  feuilleId: string | null
  numero: number | null
  contenu: string
  fichiers: File[]
  // Heure affichée du message en attente.
  creeLe: string
}

// Résumé d'un fil (vue fil_resume) : une ligne par élève, pour la liste de
// l'admin. attendReponse : dernier message de l'élève.
export type ResumeFil = {
  eleveId: string
  dernierAuteurId: string
  dernierFeuilleId: string | null
  dernierNumero: number | null
  dernierContenu: string
  dernierAPhoto: boolean
  dernierAt: string
  attendReponse: boolean
  nonLusAdmin: number
}
