'use client'

import { useEffect, useRef, useState } from 'react'
import { DELAI_PASSER_MS, ORIGINE_YOUTUBE, TEXTES_VIDEO_METHODE as T, urlVideoMethode } from '@/lib/videoMethode'
import FenetreBas, { useLargeurMin, type FenetreBasRef } from './FenetreBas'

// Feuille « Ta méthode » : vidéo « La structure d'un entraînement » (short
// YouTube intégré, 9:16), centrée sous le titre. Moins de 640 px : feuille du
// bas ; au-delà : fenêtre centrée de 440 px ; 90 % de la hauteur d'écran au
// plus. Fermeture (« J'ai compris », « Passer », et si elle est libre :
// glissement de la poignée, fond touché, Échap) : animation de sortie, puis
// onFermee (le parent la démonte, ce qui démonte l'iframe et arrête la vidéo).
//
// Vidéo à regarder jusqu'au bout : tant qu'elle n'est pas finie (finie :
// video_methode_finie_at déjà renseigné, ou fin signalée par le lecteur),
// « J'ai compris » est désactivé et la feuille ne se ferme ni par le fond, ni
// par Échap, ni par glissement ; « Passer » apparaît après 90 s (garde-fou
// si le lecteur n'envoie rien) et ferme sans marquer la vidéo finie.
// Fin : API IFrame de YouTube par postMessage (enablejsapi=1), sans
// bibliothèque : « listening » envoyé au lecteur, puis état 0 (ENDED) dans
// onStateChange ou infoDelivery → onFinie (le parent écrit
// video_methode_finie_at).
//
// Vidéo indisponible : bloc à la place de l'iframe si onError ou si le
// navigateur est hors ligne.

const VIOLET = '#6D28D9'
const VIOLET_FOND = '#F3EEFD'
const GRIS = '#5A6070'
const GRIS_INACTIF = '#8A8D9C'

// Largeur de la vidéo : 62 % de la feuille, 240 px au plus, et assez petite
// pour que la feuille tienne dans 90 % de la hauteur d'écran (≈ 260 px pour
// la poignée, les textes et le bouton).
const LARGEUR_VIDEO = 'min(62%, 240px, calc((90dvh - 260px) * 9 / 16))'

export default function FeuilleMethode({
  finie,
  onFinie,
  onFermee,
}: {
  // Vidéo déjà regardée jusqu'au bout : fermeture libre.
  finie: boolean
  onFinie: () => void
  onFermee: () => void
}) {
  const fenetreRef = useRef<FenetreBasRef>(null)
  const grand = useLargeurMin(640)
  const enFermeture = useRef(false)
  const [passerVisible, setPasserVisible] = useState(false)

  useEffect(() => {
    const minuteur = window.setTimeout(() => setPasserVisible(true), DELAI_PASSER_MS)
    return () => window.clearTimeout(minuteur)
  }, [])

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
      bloquee={!finie}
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
          <Video onFin={onFinie} />
        </div>

        <button
          type="button"
          onClick={fermer}
          disabled={!finie}
          className="mt-5 h-[50px] w-full rounded-[14px] text-base font-bold enabled:hover:opacity-90"
          style={finie ? { background: VIOLET, color: '#FFFFFF' } : { background: '#E4E4EA', color: GRIS_INACTIF }}
        >
          {finie ? T.bouton : T.boutonBloque}
        </button>
        {!finie && passerVisible && (
          <button
            type="button"
            onClick={fermer}
            className="mt-3 inline-flex min-h-[32px] items-center text-[13px] underline underline-offset-2"
            style={{ color: GRIS_INACTIF }}
          >
            {T.passer}
          </button>
        )}
      </div>
    </FenetreBas>
  )
}

// Message du lecteur : fin de la vidéo (état 0, ENDED) ?
function estFin(data: unknown): boolean {
  let d = data
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d)
    } catch {
      return false
    }
  }
  if (!d || typeof d !== 'object') return false
  const { event, info } = d as { event?: unknown; info?: unknown }
  if (event === 'onStateChange') return info === 0
  if (event === 'infoDelivery' || event === 'initialDelivery') {
    return !!info && typeof info === 'object' && (info as { playerState?: unknown }).playerState === 0
  }
  return false
}

// « listening » envoyé dès le montage et à nouveau au chargement de l'iframe,
// puis renvoyé toutes les 500 ms (30 s au plus) tant que le lecteur n'a rien
// envoyé : il ignore les messages reçus avant d'être prêt (et onLoad n'est
// pas toujours reçu à temps).
const INTERVALLE_ECOUTE_MS = 500
const ENVOIS_MAX = 60

function Video({ onFin }: { onFin: () => void }) {
  const [indisponible, setIndisponible] = useState(false)
  // Rendu seulement dans le navigateur (FeuilleMethode chargée sans SSR).
  const [src] = useState(() => urlVideoMethode(window.location.origin))
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const onFinRef = useRef(onFin)
  onFinRef.current = onFin
  const recu = useRef(false)
  const minuteur = useRef<number | null>(null)

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) setIndisponible(true)
    function message(e: MessageEvent) {
      if (e.origin !== ORIGINE_YOUTUBE || !iframeRef.current || e.source !== iframeRef.current.contentWindow) return
      recu.current = true
      if (estFin(e.data)) onFinRef.current()
    }
    window.addEventListener('message', message)
    ecouter()
    return () => {
      window.removeEventListener('message', message)
      if (minuteur.current !== null) window.clearInterval(minuteur.current)
    }
  }, [])

  function ecouter() {
    const envoyer = () =>
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening', id: 'video-methode', channel: 'widget' }),
        ORIGINE_YOUTUBE,
      )
    recu.current = false
    envoyer()
    if (minuteur.current !== null) window.clearInterval(minuteur.current)
    let envois = 1
    minuteur.current = window.setInterval(() => {
      if (recu.current || envois >= ENVOIS_MAX) {
        if (minuteur.current !== null) window.clearInterval(minuteur.current)
        minuteur.current = null
        return
      }
      envois++
      envoyer()
    }, INTERVALLE_ECOUTE_MS)
  }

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
      ref={iframeRef}
      src={src}
      title={T.titre}
      className="h-full w-full border-0 bg-[#1E2233]"
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      onLoad={ecouter}
      onError={() => setIndisponible(true)}
    />
  )
}
