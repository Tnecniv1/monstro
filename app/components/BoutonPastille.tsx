import Link from 'next/link'

// Lien-bouton entre /suivi et /forum (« Forum », « Suivi ») : blanc, bordure
// #ECECEF, rayon 10 px, avec une pastille violette en haut à droite (rien à 0).
export default function BoutonPastille({
  href,
  libelle,
  count,
  sensPastille,
}: {
  href: string
  libelle: string
  count: number
  // Lu par les lecteurs d'écran après le nombre (« sans réponse », « non lus »).
  sensPastille: string
}) {
  return (
    <Link
      href={href}
      className="relative inline-flex shrink-0 items-center rounded-[10px] border border-[#ECECEF] bg-white px-[14px] py-1.5 text-sm font-bold text-[#1E2233] transition-colors hover:bg-[#FAFAFA]"
    >
      {libelle}
      {count > 0 && (
        <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#6D28D9] px-1.5 text-xs font-bold leading-none text-white">
          {count > 99 ? '99+' : count}
          <span className="sr-only"> {sensPastille}</span>
        </span>
      )}
    </Link>
  )
}
