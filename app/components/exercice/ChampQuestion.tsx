'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import MathText from '../MathText'
import { poserQuestionProbleme, type FilQuestions } from '../../forum/FilQuestions'
import { ApercuPhotos } from '../../forum/PhotosMessage'
import type { ExerciceAffiche } from './donnees'

// Champ de question de l'écran Exercice, façon Claude : boîte blanche
// (rayon 20, bordure #ECECEF), texte en haut, + en bas à gauche, envoi à
// droite. Port de monstro-expo components/exercice/BarreQuestion.tsx
// (disposition 'boite').
// Répond dans la question de l'élève sur cet exercice s'il y en a une, sinon
// en pose une nouvelle (poserQuestionProbleme : sujet Problème, feuille +
// numéro automatiques). Pas de fermeture ni de limite de questions.
// + : gris sans session, violet dès qu'une session existe ; onPlus absent
// (mode lecture) : pas de +. Ordinateur : Entrée envoie, Maj+Entrée va à la
// ligne ; écran tactile : envoi par le bouton.
// Photos : choisies depuis le menu du + (« Envoyer une photo »), tenues par
// l'écran (images / onImages) ; aperçu dans la boîte, envoyées avec le texte.
// envoyerMessage (Conversations, drapeau CONVERSATIONS) : envoi par le nouveau
// fil à la place des tickets du forum. Le champ est vidé même en cas d'échec :
// le message reste dans la conversation, « Non envoyé · Réessayer » (même
// client_id, pas de doublon). exercice et fil ne servent qu'à l'ancien
// système : facultatifs avec envoyerMessage (page Conversations).
// compact : zone de réponse d'un bloc, sur une ligne (+, champ, envoi), bordure
// fine, sans ombre ; le champ grandit avec le texte.

const HAUTEUR_MAX_PX = 200

export default function ChampQuestion({
  exercice,
  userId,
  fil,
  onPlus,
  plusRef,
  images = [],
  onImages,
  placeholder = 'Pose ta question à Vincent…',
  envoyerMessage,
  compact = false,
  ariaPlus,
}: {
  exercice?: ExerciceAffiche
  userId: string
  fil?: FilQuestions
  onPlus?: () => void
  // Le + (le menu de suivi s'ancre au-dessus et l'ignore au clic extérieur).
  plusRef?: React.RefObject<HTMLButtonElement>
  images?: File[]
  onImages?: (images: File[]) => void
  placeholder?: string
  envoyerMessage?: (texte: string, images: File[]) => Promise<string | null>
  compact?: boolean
  // Libellé du + (sinon d'après l'exercice : suivi ou choix).
  ariaPlus?: string
}) {
  const [texte, setTexte] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const champ = useRef<HTMLTextAreaElement>(null)
  // Photo ajoutée : retour au champ.
  const nbPhotos = useRef(images.length)
  useEffect(() => {
    if (images.length > nbPhotos.current) requestAnimationFrame(() => champ.current?.focus())
    nbPhotos.current = images.length
  }, [images])

  // Le champ grandit avec le texte jusqu'à HAUTEUR_MAX_PX, puis défile.
  useLayoutEffect(() => {
    const el = champ.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, HAUTEUR_MAX_PX)}px`
    el.style.overflowY = el.scrollHeight > HAUTEUR_MAX_PX ? 'auto' : 'hidden'
  }, [texte])

  // Une conversation par élève et par exercice : sa question la plus récente.
  const maQuestion = fil?.tickets.find((t) => t.user_id === userId) ?? null
  const avecSession = (exercice?.entrainement?.sessions.length ?? 0) > 0

  async function envoyer() {
    const t = texte.trim()
    if (!t || envoi) return
    if (envoyerMessage) {
      setEnvoi(true)
      setErreur(null)
      // Message affiché tout de suite dans la conversation : champ vidé.
      const promesse = envoyerMessage(t, images)
      setTexte('')
      onImages?.([])
      await promesse
      setEnvoi(false)
      requestAnimationFrame(() => champ.current?.focus())
      return
    }
    if (!fil || !exercice || fil.loading) return
    setEnvoi(true)
    setErreur(null)
    const err = maQuestion
      ? await fil.repondre(maQuestion.id, t, images)
      : await poserQuestionProbleme(
          fil,
          { feuilleId: exercice.feuilleId, feuilleTitre: exercice.titreFeuille, numero: exercice.exo, userId },
          t,
          images,
        )
    setEnvoi(false)
    setErreur(err)
    if (err === null) {
      setTexte('')
      onImages?.([])
      requestAnimationFrame(() => champ.current?.focus())
    }
  }

  function touche(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    e.preventDefault()
    envoyer()
  }

  function zoneTexte(classes: string) {
    return (
      <textarea
        ref={champ}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        onKeyDown={touche}
        disabled={envoi}
        rows={1}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`block resize-none overflow-y-hidden bg-transparent px-1 text-[15px] leading-[22px] text-[#1E2233] placeholder:text-[#8A8B9B] focus:outline-none disabled:opacity-50 ${classes}`}
      />
    )
  }

  // normal : 34 px ; petit : 32 px (zone compacte d'un bloc).
  function boutonPlus(taille: 'normal' | 'petit') {
    return (
      <button
        ref={plusRef}
        type="button"
        onClick={onPlus}
        aria-label={ariaPlus ?? (exercice?.entrainement ? 'Suivi de l’entraînement' : 'Choisir l’exercice')}
        className={`flex shrink-0 items-center justify-center ${
          taille === 'petit' ? 'h-8 w-8 rounded-lg' : 'h-[34px] w-[34px] rounded-[10px]'
        } ${avecSession ? 'bg-[#6D28D9] text-white' : 'bg-[#EEEEF1] text-[#1E2233] hover:bg-[#E4E4E9]'}`}
      >
        <svg width={taille === 'petit' ? 18 : 20} height={taille === 'petit' ? 18 : 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    )
  }

  function boutonEnvoyer(taille: 'normal' | 'petit') {
    return (
      <button
        type="button"
        onClick={envoyer}
        disabled={envoi || !texte.trim()}
        aria-label="Envoyer"
        className={`flex shrink-0 items-center justify-center rounded-full bg-[#6D28D9] text-white transition-opacity hover:opacity-90 disabled:opacity-30 ${
          taille === 'petit' ? 'h-8 w-8' : 'h-[34px] w-[34px]'
        }`}
      >
        {envoi ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
        ) : (
          <svg width={taille === 'petit' ? 16 : 18} height={taille === 'petit' ? 16 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        )}
      </button>
    )
  }

  return (
    <div>
      {texte.includes('$') && (
        <div className="mb-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-white px-3 py-1.5 text-sm text-[#1E2233] shadow-[0_0_0_1px_#ECECEF]">
          <MathText text={texte} />
        </div>
      )}
      {erreur && <p className="mb-2 text-xs text-danger">{erreur}</p>}
      {compact ? (
        // Une ligne : + à gauche, champ au milieu (il grandit avec le texte),
        // envoi à droite ; photos jointes au-dessus, dans la même bordure.
        <div
          className="cursor-text rounded-xl border border-[#ECECEF] bg-white px-1.5 py-1 focus-within:border-[#D9D2F0]"
          onClick={(e) => {
            if (e.target === e.currentTarget) champ.current?.focus()
          }}
        >
          <ApercuPhotos
            fichiers={images}
            onRetirer={(i) => onImages?.(images.filter((_, j) => j !== i))}
            disabled={envoi}
            className="mb-1.5 ml-1 pr-2 pt-2"
          />
          <div className="flex items-end gap-1.5">
            {onPlus && boutonPlus('petit')}
            {zoneTexte('min-w-0 flex-1 py-[5px]')}
            {boutonEnvoyer('petit')}
          </div>
        </div>
      ) : (
        <div
          className="cursor-text rounded-[20px] border border-[#ECECEF] bg-white px-3 pb-2.5 pt-3 shadow-[0_2px_12px_rgba(30,34,51,0.06)] focus-within:border-[#D9D2F0]"
          onClick={(e) => {
            if (e.target === e.currentTarget) champ.current?.focus()
          }}
        >
          <ApercuPhotos
            fichiers={images}
            onRetirer={(i) => onImages?.(images.filter((_, j) => j !== i))}
            disabled={envoi}
            className="mb-2 ml-1 pr-2 pt-2"
          />
          {zoneTexte('w-full')}
          <div className="mt-2 flex items-center justify-between">
            {onPlus ? boutonPlus('normal') : <span />}
            {boutonEnvoyer('normal')}
          </div>
        </div>
      )}
    </div>
  )
}
