import Link from 'next/link'

// Bouton de l'en-tête partagé (EnTeteSuivi) : « Suivi », « Forum », « Data ».
// Blanc, bordure #ECECEF, rayon 10 px ; actif (page courante) : fond #F3EEFD,
// texte #6D28D9. Pastille violette en haut à droite (rien à 0 ou sans count).
export default function BoutonPastille({
  href,
  libelle,
  count = 0,
  sensPastille = '',
  actif = false,
}: {
  href: string
  libelle: string
  count?: number
  // Lu par les lecteurs d'écran après le nombre (« sans réponse », « non lus »).
  sensPastille?: string
  actif?: boolean
}) {
  return (
    <Link
      href={href}
      aria-current={actif ? 'page' : undefined}
      className={`relative inline-flex shrink-0 items-center rounded-[10px] border border-[#ECECEF] px-[14px] py-1.5 text-sm font-bold transition-colors ${
        actif ? 'bg-[#F3EEFD] text-[#6D28D9]' : 'bg-white text-[#1E2233] hover:bg-[#FAFAFA]'
      }`}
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
