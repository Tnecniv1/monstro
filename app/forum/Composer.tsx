'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import MathText from '../components/MathText'

interface Props {
  sending: boolean
  error: string | null
  // Renvoie true si l'envoi a réussi (le champ est alors vidé).
  onSend: (texte: string, image: File | null) => Promise<boolean>
  placeholder?: string
  // 'barre' : barre fixée en bas d'une conversation (par défaut) ;
  // 'fil' : champ sous une question du fil (hauteur 44 px, rayon 10 px).
  variante?: 'barre' | 'fil'
  // Bouton d'envoi en texte (ex. « Envoyer ») au lieu de l'icône.
  texteEnvoi?: string
}

// Hauteur max du champ (~5 lignes), au-delà il défile.
const HAUTEUR_MAX_PX = 120

// Barre de saisie fixée en bas de la conversation.
export default function Composer({
  sending,
  error,
  onSend,
  placeholder = 'Écris ta réponse… ($...$ pour les maths)',
  variante = 'barre',
  texteEnvoi,
}: Props) {
  const fil = variante === 'fil'
  const [input, setInput] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Le champ s'agrandit avec le texte, jusqu'à HAUTEUR_MAX_PX. En dessous,
  // overflow-y caché (aucune barre ni flèche) ; au-delà, défilement.
  // scrollHeight exclut les bordures alors que la hauteur (border-box) les
  // inclut : sans les rajouter, il manque 2 px et une barre apparaît.
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const bordures = el.offsetHeight - el.clientHeight
    const contenu = el.scrollHeight
    el.style.height = `${Math.min(contenu + bordures, HAUTEUR_MAX_PX)}px`
    el.style.overflowY = contenu + bordures > HAUTEUR_MAX_PX ? 'auto' : 'hidden'
  }, [input])

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    setImageFile(file)
    setImagePreviewUrl(file ? URL.createObjectURL(file) : null)
  }

  function clearImage() {
    setImageFile(null)
    setImagePreviewUrl(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function envoyer() {
    const texte = input.trim()
    if (!texte || sending) return
    const ok = await onSend(texte, imageFile)
    if (ok) {
      setInput('')
      clearImage()
      // Après le rendu qui réactive le champ (désactivé pendant l'envoi).
      requestAnimationFrame(() => textareaRef.current?.focus())
    }
  }

  // Ordinateur (pointeur précis) : Entrée envoie, Maj+Entrée va à la ligne.
  // Écran tactile : Entrée va toujours à la ligne (envoi par le bouton).
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    e.preventDefault()
    envoyer()
  }

  return (
    <div className={fil ? 'min-w-0 flex-1' : 'shrink-0 border-t border-border bg-surface px-3 py-2.5 sm:px-4'}>
      {input.includes('$') && (
        <div className="mb-2 max-h-24 overflow-y-auto rounded-xl bg-surface-2 px-3 py-1.5 text-sm text-text-primary whitespace-pre-wrap break-words">
          <MathText text={input} />
        </div>
      )}

      {imagePreviewUrl && (
        <div className="relative mb-2 inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imagePreviewUrl} alt="" className="max-h-24 rounded-lg border border-border" />
          <button
            type="button"
            onClick={clearImage}
            aria-label="Retirer l'image"
            className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface text-xs text-text-muted hover:text-text-secondary transition-colors"
          >
            ×
          </button>
        </div>
      )}

      {error && <p className="mb-2 text-xs text-danger">{error}</p>}

      <div className="flex items-end gap-2">
        <label
          className={`flex shrink-0 cursor-pointer items-center justify-center text-text-muted hover:bg-surface-2 hover:text-text-secondary transition-colors ${
            fil ? 'h-11 w-11 rounded-[10px] border border-border' : 'h-10 w-10 rounded-full'
          }`}
          aria-label="Ajouter une image"
          title="Ajouter une image"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageChange}
            disabled={sending}
            className="hidden"
          />
        </label>

        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={sending}
          rows={1}
          placeholder={placeholder}
          className={`flex-1 resize-none overflow-y-hidden border border-border px-4 text-sm leading-5 text-text-primary focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50 ${
            fil ? 'min-h-[44px] rounded-[10px] bg-surface py-3' : 'min-h-[40px] rounded-[20px] bg-surface-2 py-2.5'
          }`}
        />

        <button
          type="button"
          onClick={envoyer}
          disabled={sending || !input.trim()}
          aria-label="Envoyer"
          title="Envoyer"
          className={`flex shrink-0 items-center justify-center bg-accent text-white hover:opacity-90 disabled:opacity-40 transition-opacity ${
            texteEnvoi ? 'h-11 rounded-[10px] px-4 text-sm font-bold' : fil ? 'h-11 w-11 rounded-[10px]' : 'h-10 w-10 rounded-full'
          }`}
        >
          {sending ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : texteEnvoi ? (
            texteEnvoi
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          )}
        </button>
      </div>
    </div>
  )
}
