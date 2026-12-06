'use client'

import { useEffect, useState } from 'react'
import type { ForumMessage } from './types'

// Photos d'un message du forum. forum_messages garde image_url (app mobile
// 3.2.0, une seule photo) à côté de image_urls (plusieurs photos) :
// - lecture : image_urls s'il n'est pas vide, sinon [image_url] s'il existe ;
// - écriture : image_urls = toutes les URLs, image_url = la première (ou null).

export const MAX_PHOTOS = 6

export function photosMessage(m: Pick<ForumMessage, 'image_url' | 'image_urls'>): string[] {
  if (m.image_urls && m.image_urls.length > 0) return m.image_urls
  return m.image_url ? [m.image_url] : []
}

export function colonnesPhotos(urls: string[]): { image_urls: string[]; image_url: string | null } {
  return { image_urls: urls, image_url: urls[0] ?? null }
}

// Ajoute les fichiers choisis (images seulement) à ceux déjà joints, sans
// dépasser MAX_PHOTOS. erreur : message à afficher si des fichiers ont été
// écartés.
export function ajouterPhotos(
  existantes: File[],
  choisies: FileList | File[] | null
): { photos: File[]; erreur: string | null } {
  const fichiers = Array.from(choisies ?? [])
  const images = fichiers.filter((f) => f.type.startsWith('image/'))
  const place = Math.max(0, MAX_PHOTOS - existantes.length)
  const photos = [...existantes, ...images.slice(0, place)]
  const erreur =
    images.length > place
      ? `${MAX_PHOTOS} photos maximum.`
      : images.length < fichiers.length
        ? 'Choisis une image.'
        : null
  return { photos, erreur }
}

// Affichage dans un message. Une photo : comme avant (image unique, classes
// propres à chaque écran). Plusieurs : grille de miniatures, 2 par ligne.
// Clic : onAgrandir s'il est fourni (visionneuse), sinon nouvel onglet.
export function PhotosMessage({
  urls,
  className = '',
  imageClassName,
  onAgrandir,
}: {
  urls: string[]
  // Marges autour du bloc (ex. « mt-2 »).
  className?: string
  // Classes de l'image quand il n'y en a qu'une.
  imageClassName: string
  onAgrandir?: (url: string) => void
}) {
  if (urls.length === 0) return null

  function lien(url: string, enfant: React.ReactNode, classe: string) {
    return onAgrandir ? (
      <button key={url} type="button" onClick={() => onAgrandir(url)} aria-label="Agrandir l'image" className={classe}>
        {enfant}
      </button>
    ) : (
      <a key={url} href={url} target="_blank" rel="noopener noreferrer" className={classe}>
        {enfant}
      </a>
    )
  }

  if (urls.length === 1) {
    // eslint-disable-next-line @next/next/no-img-element
    return lien(urls[0], <img src={urls[0]} alt="" className={imageClassName} />, `${className} block`)
  }

  return (
    <div className={`${className} grid max-w-sm grid-cols-2 gap-1.5`}>
      {urls.map((url) =>
        lien(
          url,
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="aspect-square w-full rounded-lg bg-black/5 object-cover" />,
          'block'
        )
      )}
    </div>
  )
}

// Aperçu des photos jointes avant envoi : miniatures, un × sur chacune.
export function ApercuPhotos({
  fichiers,
  onRetirer,
  disabled = false,
  className = '',
}: {
  fichiers: File[]
  onRetirer: (index: number) => void
  disabled?: boolean
  className?: string
}) {
  const [urls, setUrls] = useState<string[]>([])

  // URLs locales libérées au changement.
  useEffect(() => {
    const u = fichiers.map((f) => URL.createObjectURL(f))
    setUrls(u)
    return () => u.forEach((x) => URL.revokeObjectURL(x))
  }, [fichiers])

  if (fichiers.length === 0) return null

  return (
    <div className={`flex flex-wrap gap-2.5 ${className}`}>
      {urls.map((url, i) => (
        <div key={url} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Photo jointe" className="h-16 w-16 rounded-lg border border-border object-cover" />
          <button
            type="button"
            onClick={() => onRetirer(i)}
            disabled={disabled}
            aria-label="Retirer la photo"
            className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface text-xs text-text-muted transition-colors hover:text-text-secondary"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
