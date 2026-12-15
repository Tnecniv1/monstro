'use client'

import { useRef, useState } from 'react'
import { ajouterPhotos } from '../../forum/PhotosMessage'
import ChampQuestion from '../exercice/ChampQuestion'

// Zone d'écriture des Conversations, hors écran Exercice : ChampQuestion (même
// boîte, Entrée envoie sur ordinateur), le + ouvre directement le choix de
// photos (6 au plus) ; envoyer : useFil().envoyer, rattaché par l'appelant.
// compact : petite zone de réponse sous un bloc ; sinon zone du bas de page.

export default function ZoneReponse({
  userId,
  placeholder,
  envoyer,
  compact = false,
}: {
  userId: string
  placeholder: string
  envoyer: (texte: string, images: File[]) => Promise<string | null>
  compact?: boolean
}) {
  const fichierRef = useRef<HTMLInputElement>(null)
  const [photos, setPhotos] = useState<File[]>([])
  const [erreurPhoto, setErreurPhoto] = useState<string | null>(null)

  return (
    <div>
      {erreurPhoto && <p className="mb-2 text-xs text-danger">{erreurPhoto}</p>}
      <ChampQuestion
        userId={userId}
        placeholder={placeholder}
        compact={compact}
        images={photos}
        onImages={(p) => {
          setPhotos(p)
          setErreurPhoto(null)
        }}
        ariaPlus="Ajouter une photo"
        onPlus={() => {
          setErreurPhoto(null)
          fichierRef.current?.click()
        }}
        envoyerMessage={envoyer}
      />
      <input
        ref={fichierRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          const { photos: suivantes, erreur } = ajouterPhotos(photos, e.target.files)
          e.target.value = ''
          setPhotos(suivantes)
          setErreurPhoto(erreur)
        }}
        className="hidden"
      />
    </div>
  )
}
