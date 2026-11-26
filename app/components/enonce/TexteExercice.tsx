// Exercice en texte : HTML rendu côté serveur depuis la table exercice
// (lib/exerciceTexte.ts, HTML brut du Markdown ignoré). Formules centrées
// trop larges : défilement horizontal.
// Partagé par le panneau de l'énoncé flottant (taille 'panneau', ou
// 'plein-ecran') et l'écran Exercice ('ecran' : 17 px, interligne 28 px,
// posé sur la page).
export default function TexteExercice({
  html,
  taille = 'panneau',
}: {
  html: string
  taille?: 'panneau' | 'plein-ecran' | 'ecran'
}) {
  const tailles = {
    panneau: 'prose-sm sm:prose-base',
    'plein-ecran': 'prose-lg',
    ecran: 'text-[17px] leading-[28px]',
  }
  return (
    <div
      className={`prose max-w-none text-text-primary prose-p:text-text-primary prose-strong:text-text-primary prose-pre:text-sm [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden ${tailles[taille]}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
