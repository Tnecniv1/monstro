// Un élève peut s'ajouter lui-même comme suiveur dans l'Agora, pour recevoir son propre rapport du
// dimanche. Ce suiveur ne doit jamais recevoir ce qui est destiné aux parents (alerte J+3, reprise).
//
// Reconnu d'abord à sa relation « moi » (choisie dans l'Agora, ou auto-référent créé par
// assurer_referent_moi à l'onboarding) : elle suffit, même si l'élève a changé depuis de numéro ou
// de prénom dans son profil.
// Sinon (suiveurs saisis avant « moi », relation parent/autre…), à deux signes réunis : même
// numéro (9 derniers chiffres) ET prénom qui correspond.
// Le seul numéro ne suffit pas : un élève qui utilise le téléphone de sa mère partage son numéro
// avec elle, et c'est bien elle qui doit recevoir l'alerte.

const chiffres = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').slice(-9)

const lettres = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')

export function memeNumero(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = chiffres(a)
  return x.length === 9 && x === chiffres(b)
}

export function estEleveLuiMeme(
  eleve: { telephone: string | null; prenom: string | null; pseudo?: string | null },
  suiveur: { telephone: string | null; nom: string; relation?: string | null },
): boolean {
  if (suiveur.relation === 'moi') return true
  if (!memeNumero(eleve.telephone, suiveur.telephone)) return false
  // Les 3 premières lettres du prénom suffisent (fautes de frappe : « Tittouan », « Medhdi »)
  const debut = lettres(eleve.prenom || eleve.pseudo).slice(0, 3)
  if (debut.length < 2) return false
  return suiveur.nom
    .split(/\s+/)
    .map(lettres)
    .some((mot) => mot.startsWith(debut))
}
