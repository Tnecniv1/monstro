'use client'

import { useEffect, useRef, useState } from 'react'
import { TEXTES_VIDEO_METHODE as T, VIDEO_METHODE_URL } from '@/lib/videoMethode'
import FenetreBas, { useLargeurMin, type FenetreBasRef } from './FenetreBas'

// Feuille « Ta méthode » : vidéo « La structure d'un entraînement » (short
// YouTube intégré, 9:16), centrée sous le titre. Moins de 640 px : feuille du
// bas ; au-delà : fenêtre centrée de 440 px ; 90 % de la hauteur d'écran au
// plus. « J'ai compris », glissement de la poignée, fond touché ou Échap :
// animation de sortie, puis onFermee (le parent la démonte, ce qui démonte
// l'iframe et arrête la vidéo).
//
// Vidéo indisponible : bloc à la place de l'iframe si onError ou si le
// navigateur est hors ligne. Pas de délai : un chargement lent n'est pas un
// échec (un délai de 10 s affichait le bloc à tort).

const VIOLET = '#6D28D9'
const VIOLET_FOND = '#F3EEFD'
const GRIS = '#5A6070'

// Largeur de la vidéo : 62 % de la feuille, 240 px au plus, et assez petite
// pour que la feuille tienne dans 90 % de la hauteur d'écran (≈ 260 px pour
// la poignée, les textes et le bouton).
const LARGEUR_VIDEO = 'min(62%, 240px, calc((90dvh - 260px) * 9 / 16))'

export default function FeuilleMethode({ onFermee }: { onFermee: () => void }) {
  const fenetreRef = useRef<FenetreBasRef>(null)
  const grand = useLargeurMin(640)
  const enFermeture = useRef(false)

  async function fermer() {
    if (enFermeture.current) return
    enFermeture.current = true
    await fenetreRef.current?.fermer()
    onFermee()
  }

  return (
    <FenetreBas
      ref={fenetreRef}
      centre={grand}
      label={T.titre}
      onDemandeFermeture={fermer}
      aspect={{
        largeurCentre: 440,
        hauteurMax: 90,
        rayon: 22,
        voile: 'rgba(20,22,34,0.45)',
        poignee: { hauteur: 5, couleur: '#D9D9E0' },
      }}
    >
      <div className="overflow-y-auto p-5 text-center">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: VIOLET }}>
          {T.surtitre}
        </p>
        <h2 className="mt-1 text-[18px] font-extrabold leading-tight text-[#1E2233]">{T.titre}</h2>
        <p className="mx-auto mt-1.5 max-w-[320px] text-[13px] leading-snug" style={{ color: GRIS }}>
          {T.sousTitre}
        </p>

        <div className="mx-auto mt-4 aspect-[9/16] overflow-hidden rounded-[16px]" style={{ width: LARGEUR_VIDEO }}>
          <Video />
        </div>

        <button
          type="button"
          onClick={fermer}
          className="mt-5 h-[50px] w-full rounded-[14px] text-base font-bold text-white hover:opacity-90"
          style={{ background: VIOLET }}
        >
          {T.bouton}
        </button>
      </div>
    </FenetreBas>
  )
}

function Video() {
  const [indisponible, setIndisponible] = useState(false)

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setIndisponible(true)
  }, [])

  if (indisponible) {
    return (
      <div className="flex h-full w-full items-center justify-center p-3" style={{ background: VIOLET_FOND }}>
        <p className="text-[13px] font-bold" style={{ color: VIOLET }}>
          {T.indisponible}
        </p>
      </div>
    )
  }

  return (
    <iframe
      src={VIDEO_METHODE_URL}
      title={T.titre}
      className="h-full w-full border-0 bg-[#1E2233]"
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      onError={() => setIndisponible(true)}
    />
  )
}
