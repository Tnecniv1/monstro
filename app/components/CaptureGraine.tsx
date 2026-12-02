'use client'

import { useEffect } from 'react'

// Graine du lead Sauron, reçue dans le lien d'inscription envoyé au parent
// (monstro.fr/?g=<graine>). Captée sur n'importe quelle page et gardée dans le
// navigateur jusqu'au clic sur « abonnement » (AbonnementCard), qui la
// transmet à la fonction abonnement-checkout, puis à Stripe.

export const CLE_GRAINE = 'monstro_graine'
const FORMAT_GRAINE = /^[0-9a-f]{8}$/

export function lireGraine(): string | null {
  try {
    const g = localStorage.getItem(CLE_GRAINE)
    return g && FORMAT_GRAINE.test(g) ? g : null
  } catch {
    return null
  }
}

export default function CaptureGraine() {
  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get('g')?.trim().toLowerCase()
    if (!g || !FORMAT_GRAINE.test(g)) return
    try {
      localStorage.setItem(CLE_GRAINE, g)
    } catch {
      // Stockage indisponible (navigation privée stricte) : rattachement manuel.
    }
  }, [])
  return null
}
