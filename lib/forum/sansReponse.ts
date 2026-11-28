// Règle unique « sans réponse » du forum, partagée par le filtre de /forum
// (ListeQuestions) et le compteur du bouton « Forum » de /suivi : une
// question (sans topic) est sans réponse tant qu'aucun message n'a été écrit
// par un autre que son auteur, quel que soit son statut.

type Question = { id: string; user_id: string }
type Message = { ticket_id: string; user_id: string }

// Réponses : messages de la question écrits par un autre que son auteur.
export function nbReponses(question: Question, messages: Message[]): number {
  return messages.filter((m) => m.ticket_id === question.id && m.user_id !== question.user_id).length
}

export function estSansReponse(question: Question, messages: Message[]): boolean {
  return nbReponses(question, messages) === 0
}
