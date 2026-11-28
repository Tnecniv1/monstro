// Suiveurs de l'Agora : relations proposées, libellés, et vérification d'une
// personne saisie à l'étape « Ton Agora » de l'onboarding. Partagé par la page
// /agora (AgoraPersonalView) et /bienvenue. Copie à l'identique dans l'app
// mobile (monstro-expo, lib/agora/suiveur.ts).
import { normaliserTelephone } from '@/lib/telephone'

export type Relation =
  | 'moi'
  | 'pere'
  | 'mere'
  | 'frere'
  | 'soeur'
  | 'parrain'
  | 'marraine'
  | 'ami'
  | 'oncle'
  | 'tante'
  | 'coach_sport'

export const RELATION_OPTIONS: { value: Relation; label: string }[] = [
  { value: 'moi', label: 'Moi' }, // l'élève reçoit lui-même son rapport hebdomadaire
  { value: 'pere', label: 'Père' },
  { value: 'mere', label: 'Mère' },
  { value: 'frere', label: 'Frère' },
  { value: 'soeur', label: 'Sœur' },
  { value: 'parrain', label: 'Parrain' },
  { value: 'marraine', label: 'Marraine' },
  { value: 'ami', label: 'Ami' },
  { value: 'oncle', label: 'Oncle' },
  { value: 'tante', label: 'Tante' },
  { value: 'coach_sport', label: 'Coach de sport' },
]

// Une autre personne que l'élève (onboarding) : tout sauf « Moi ».
export const RELATION_OPTIONS_PERSONNE = RELATION_OPTIONS.filter((o) => o.value !== 'moi')

// Anciennes valeurs encore présentes en base (formulaire pré-refonte) — gardées
// uniquement pour l'affichage, retirées des listes pour les nouveaux ajouts.
const RELATION_LABELS_LEGACY: Record<string, string> = {
  parent: 'Parent',
  prof: 'Professeur',
  autre: 'Autre',
}

export const RELATION_LABELS: Record<string, string> = {
  ...RELATION_LABELS_LEGACY,
  ...Object.fromEntries(RELATION_OPTIONS.map((o) => [o.value, o.label])),
}

// Saisie d'un suiveur (relation vide : pas encore choisie).
export type SuiveurSaisi = { prenom: string; nom: string; relation: Relation | ''; telephone: string }

export const SUIVEUR_VIDE: SuiveurSaisi = { prenom: '', nom: '', relation: '', telephone: '' }

export const MESSAGE_NUMERO_ELEVE = 'C’est ton numéro : ajoute celui d’une autre personne.'
export const MESSAGE_NUMERO_EN_DOUBLE = 'Ce numéro est déjà dans la liste.'

// Mêmes 9 derniers chiffres : les anciens suiveurs ne sont pas tous au format
// 33 + 9 chiffres.
export function neufChiffres(tel: string | null | undefined): string {
  return (tel ?? '').replace(/\D/g, '').slice(-9)
}

export function memeNumero(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = neufChiffres(a)
  return x.length === 9 && x === neufChiffres(b)
}

export function estVide(s: SuiveurSaisi): boolean {
  return !s.prenom.trim() && !s.nom.trim() && !s.relation && !s.telephone.trim()
}

export type Verification =
  | { etat: 'vide' }
  // Champ manquant : pas de message, le bouton reste inactif.
  | { etat: 'incomplet' }
  | { etat: 'erreur'; message: string }
  | { etat: 'ok'; numero: string }

// Personne saisie à l'onboarding : prénom, nom, relation et téléphone
// obligatoires ; numéro différent de celui de l'élève et des autres numéros
// de la liste (9 derniers chiffres).
export function verifierPersonne(
  s: SuiveurSaisi,
  { telEleve, autres }: { telEleve: string | null; autres: string[] },
): Verification {
  if (estVide(s)) return { etat: 'vide' }
  // Moins de 10 chiffres : numéro en cours de saisie, pas encore d'erreur.
  if (s.telephone.replace(/\D/g, '').length >= 10) {
    const tel = normaliserTelephone(s.telephone)
    if (!tel.ok) return { etat: 'erreur', message: tel.erreur }
    if (telEleve && memeNumero(tel.numero, telEleve)) return { etat: 'erreur', message: MESSAGE_NUMERO_ELEVE }
    if (autres.some((a) => memeNumero(tel.numero, a))) return { etat: 'erreur', message: MESSAGE_NUMERO_EN_DOUBLE }
    if (!s.prenom.trim() || !s.nom.trim() || !s.relation) return { etat: 'incomplet' }
    return { etat: 'ok', numero: tel.numero }
  }
  return { etat: 'incomplet' }
}
