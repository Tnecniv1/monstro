import { getLevelInfo } from '@/lib/pixels'

// Compteur de pixels de l'en-tête de l'écran Exercice : anneau de 46 px,
// nombre de pixels au centre, arc violet = progression dans le niveau en
// cours (départ en haut, sens horaire). Port de monstro-expo
// components/exercice/CompteurPixels.tsx. Un clic ouvre la grille
// (GrillePixels), qui grandit depuis cet anneau : boutonRef sert à mesurer
// sa position, aussi pour la célébration après un Succès.

export const TAILLE_ANNEAU = 46
const EPAISSEUR = 4
const RAYON = (TAILLE_ANNEAU - EPAISSEUR) / 2
const CIRCONFERENCE = 2 * Math.PI * RAYON

export default function AnneauPixels({
  pixels,
  boutonRef,
  onOuvrir,
}: {
  pixels: number
  boutonRef: React.RefObject<HTMLButtonElement>
  onOuvrir: () => void
}) {
  const { levelIdx, scoreInLevel, capacity } = getLevelInfo(pixels)
  const progression = capacity > 0 ? Math.min(1, scoreInLevel / capacity) : 0
  const texte = pixels >= 1000 ? `${Math.floor(pixels / 100) / 10}k` : String(pixels)
  const centre = TAILLE_ANNEAU / 2

  return (
    <button
      ref={boutonRef}
      type="button"
      onClick={onOuvrir}
      aria-label={`${pixels} pixels, niveau ${levelIdx + 1} sur 12. Ouvrir la grille`}
      className="relative flex shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-80 active:opacity-70"
      style={{ width: TAILLE_ANNEAU, height: TAILLE_ANNEAU }}
    >
      <svg width={TAILLE_ANNEAU} height={TAILLE_ANNEAU} className="absolute inset-0" aria-hidden>
        <circle cx={centre} cy={centre} r={RAYON} stroke="#EEEEF1" strokeWidth={EPAISSEUR} fill="none" />
        {progression > 0 && (
          <circle
            cx={centre}
            cy={centre}
            r={RAYON}
            stroke="#6D28D9"
            strokeWidth={EPAISSEUR}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${CIRCONFERENCE} ${CIRCONFERENCE}`}
            strokeDashoffset={CIRCONFERENCE * (1 - progression)}
            transform={`rotate(-90 ${centre} ${centre})`}
          />
        )}
      </svg>
      <span className="relative text-[13px] font-extrabold tabular-nums text-[#1E2233]">{texte}</span>
    </button>
  )
}
