// Fonctions en test, visibles seulement pour certains comptes. Même liste
// que l'app mobile (monstro-expo, lib/featureFlags.ts). Le rôle admin est lu
// à part (user_profile.role) : ce drapeau ne donne aucun droit.

// Comptes qui voient le nouvel écran Exercice (barre latérale, « / »).
const COMPTES_NOUVEL_ECRAN_EXERCICE = new Set([
  '1ce5a258-ad0c-42db-8cbd-074040af1fcf', // compte de test admin
  'c11ba324-5c45-407b-b1c7-6a8be0363a24', // Guillaume
  '81852af4-7af8-41e2-8367-223d0285fbee', // Nicolas
  '627954a2-4abb-403d-b1c2-14e9e0054575', // compte de test
  '7c17efa9-1b61-4bb0-b0a6-f53432596656', // revue Apple (apple-review@monstro.fr)
])

// Nouvel écran Exercice ouvert à tous les comptes connectés (les visiteurs
// gardent la page d'accueil et le bandeau). Mettre à false pour revenir à la
// liste de comptes ci-dessus.
const NOUVEL_ECRAN_EXERCICE_POUR_TOUS = true

export function voitNouvelEcranExercice(userId?: string | null): boolean {
  if (NOUVEL_ECRAN_EXERCICE_POUR_TOUS) return !!userId
  return !!userId && COMPTES_NOUVEL_ECRAN_EXERCICE.has(userId)
}

// Conversations élève ↔ Vincent (ACT-127, fil_message) : nouveau système
// construit derrière ce drapeau, réservé à l'admin et aux comptes de test
// pendant la construction. À la bascule (web + mobile le même jour) :
// CONVERSATIONS_POUR_TOUS = true.
const CONVERSATIONS_POUR_TOUS = false

const COMPTES_CONVERSATIONS = new Set([
  '627954a2-4abb-403d-b1c2-14e9e0054575', // compte de test (joue l'élève)
])

export function voitConversations(userId?: string | null, role?: string | null): boolean {
  if (!userId) return false
  if (CONVERSATIONS_POUR_TOUS) return true
  return role === 'admin' || COMPTES_CONVERSATIONS.has(userId)
}
