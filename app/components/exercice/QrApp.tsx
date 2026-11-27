'use client'

import { QRCodeSVG } from 'qrcode.react'

// QR code de l'App Store (fenêtre « Télécharger l'app » de la barre
// latérale), chargé à l'ouverture : la bibliothèque reste hors du
// JavaScript de « / ».
export default function QrApp({ url }: { url: string }) {
  return <QRCodeSVG value={url} size={140} aria-hidden />
}
