// Règles du forum partagées par la liste de /forum (ListeQuestions) et le
// compteur du bouton « Forum » de l'en-tête admin (compteurs.ts).
//
// « Sans réponse » (vue élève) : aucun message écrit par un autre que
// l'auteur, quel que soit le statut.
// « À répondre » (vue admin) : question non résolue dont le dernier message
// vient de son auteur (l'élève attend), qu'elle ait déjà reçu une réponse ou
// non. Une relance de l'élève après une réponse la fait donc réapparaître.
// Une question posée par un admin n'attend jamais de réponse.

type Question = { id: string; user_id: string }
type Message = { ticket_id: string; user_id: string }
type QuestionDatee = Question & { statut: string | null; created_at: string }
type MessageDate = Message & { created_at: string }

// Réponses : messages de la question écrits par un autre que son auteur.
export function nbReponses(question: Question, messages: Message[]): number {
  return messages.filter((m) => m.ticket_id === question.id && m.user_id !== question.user_id).length
}

export function estSansReponse(question: Question, messages: Message[]): boolean {
  return nbReponses(question, messages) === 0
}

export function dernierMessage<M extends MessageDate>(question: Question, messages: M[]): M | undefined {
  let dernier: M | undefined
  for (const m of messages) {
    if (m.ticket_id === question.id && (!dernier || m.created_at > dernier.created_at)) dernier = m
  }
  return dernier
}

export function estARepondre(question: QuestionDatee, messages: MessageDate[], admins: Set<string>): boolean {
  if (question.statut === 'ferme' || admins.has(question.user_id)) return false
  const dernier = dernierMessage(question, messages)
  return !dernier || dernier.user_id === question.user_id
}

// Depuis quand l'élève attend : son dernier message (à défaut, la question).
export function attenteDepuis(question: QuestionDatee, messages: MessageDate[]): string {
  return dernierMessage(question, messages)?.created_at ?? question.created_at
}
