'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import MathText from '../MathText'
import { poserQuestionProbleme, type FilQuestions } from '../../forum/FilQuestions'
import type { ExerciceAffiche } from './donnees'

// Champ de question de l'écran Exercice, façon Claude : boîte blanche
// (rayon 20, bordure #ECECEF), texte en haut, + en bas à gauche, envoi à
// droite. Port de monstro-expo components/exercice/BarreQuestion.tsx
// (disposition 'boite').
// Répond dans la question ouverte de l'élève sur cet exercice s'il y en a
// une, sinon en pose une nouvelle (poserQuestionProbleme : sujet Problème,
// feuille + numéro automatiques). Question ouverte ailleurs : message de
// blocage (une seule à la fois).
// + : gris sans session, violet dès qu'une session existe ; onPlus absent
// (mode lecture) : pas de +. Ordinateur : Entrée envoie, Maj+Entrée va à la
// ligne ; écran tactile : envoi par le bouton.
// Photo : choisie depuis le menu du + (« Envoyer une photo »), tenue par
// l'écran (image / onImage) ; aperçu dans la boîte, envoyée avec le texte.

const HAUTEUR_MAX_PX = 200

export default function ChampQuestion({
  exercice,
  userId,
  fil,
  onPlus,
  plusRef,
  image = null,
  onImage,
  placeholder = 'Pose ta question à Vincent…',
}: {
  exercice: ExerciceAffiche
  userId: string
  fil: FilQuestions
  onPlus?: () => void
  // Le + (le menu de suivi s'ancre au-dessus et l'ignore au clic extérieur).
  plusRef?: React.RefObject<HTMLButtonElement>
  image?: File | null
  onImage?: (image: File | null) => void
  placeholder?: string
}) {
  const [texte, setTexte] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const champ = useRef<HTMLTextAreaElement>(null)
  const [apercu, setApercu] = useState<string | null>(null)

  // Aperçu de la photo jointe (URL locale libérée au changement).
  useEffect(() => {
    if (!image) {
      setApercu(null)
      return
    }
    const url = URL.createObjectURL(image)
    setApercu(url)
    requestAnimationFrame(() => champ.current?.focus())
    return () => URL.revokeObjectURL(url)
  }, [image])

  // Le champ grandit avec le texte jusqu'à HAUTEUR_MAX_PX, puis défile.
  useLayoutEffect(() => {
    const el = champ.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, HAUTEUR_MAX_PX)}px`
    el.style.overflowY = el.scrollHeight > HAUTEUR_MAX_PX ? 'auto' : 'hidden'
  }, [texte])

  const maQuestion = fil.tickets.find((t) => t.user_id === userId && t.statut !== 'ferme') ?? null
  const ouverteAilleurs =
    fil.questionOuverte && !fil.tickets.some((t) => t.id === fil.questionOuverte!.id) ? fil.questionOuverte : null
  const avecSession = (exercice.entrainement?.sessions.length ?? 0) > 0

  async function envoyer() {
    const t = texte.trim()
    if (!t || envoi) return
    setEnvoi(true)
    setErreur(null)
    const err = maQuestion
      ? await fil.repondre(maQuestion.id, t, image)
      : await poserQuestionProbleme(
          fil,
          { feuilleId: exercice.feuilleId, feuilleTitre: exercice.titreFeuille, numero: exercice.exo, userId },
          t,
          image,
        )
    setEnvoi(false)
    setErreur(err)
    if (err === null) {
      setTexte('')
      onImage?.(null)
      requestAnimationFrame(() => champ.current?.focus())
    }
  }

  function touche(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    if (!window.matchMedia('(pointer: fine)').matches) return
    e.preventDefault()
    envoyer()
  }

  if (ouverteAilleurs) {
    return (
      <div className="space-y-1 rounded-xl bg-[#F3EEFD] p-3">
        <p className="text-[13px] leading-[18px] text-[#1E2233]">
          Tu as déjà une question ouverte. Marque-la résolue pour en poser une nouvelle.
        </p>
        <Link href={`/forum/question/${ouverteAilleurs.id}`} className="text-[13px] font-bold text-[#6D28D9] hover:underline">
          Ouvrir ma question
        </Link>
      </div>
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
      <div
        className="cursor-text rounded-[20px] border border-[#ECECEF] bg-white px-3 pb-2.5 pt-3 shadow-[0_2px_12px_rgba(30,34,51,0.06)] focus-within:border-[#D9D2F0]"
        onClick={(e) => {
          if (e.target === e.currentTarget) champ.current?.focus()
        }}
      >
        {apercu && (
          <div className="relative mb-2 ml-1 inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={apercu} alt="Photo jointe" className="max-h-24 rounded-[10px] border border-[#ECECEF]" />
            <button
              type="button"
              onClick={() => onImage?.(null)}
              disabled={envoi}
              aria-label="Retirer la photo"
              className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-[#ECECEF] bg-white text-xs text-[#6B6D80] hover:text-[#1E2233]"
            >
              ×
            </button>
          </div>
        )}
        <textarea
          ref={champ}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={touche}
          disabled={envoi}
          rows={1}
          placeholder={placeholder}
          aria-label={placeholder}
          className="block w-full resize-none overflow-y-hidden bg-transparent px-1 text-[15px] leading-[22px] text-[#1E2233] placeholder:text-[#8A8B9B] focus:outline-none disabled:opacity-50"
        />
        <div className="mt-2 flex items-center justify-between">
          {onPlus ? (
            <button
              ref={plusRef}
              type="button"
              onClick={onPlus}
              aria-label={exercice.entrainement ? 'Suivi de l’entraînement' : 'Choisir l’exercice'}
              className={`flex h-[34px] w-[34px] items-center justify-center rounded-[10px] ${
                avecSession ? 'bg-[#6D28D9] text-white' : 'bg-[#EEEEF1] text-[#1E2233] hover:bg-[#E4E4E9]'
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={envoyer}
            disabled={envoi || !texte.trim()}
            aria-label="Envoyer"
            className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#6D28D9] text-white transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            {envoi ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
