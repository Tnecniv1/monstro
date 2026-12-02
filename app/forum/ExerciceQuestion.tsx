'use client'

import { useEffect, useState } from 'react'
import EnonceExercice, { SelecteurOnglet, type Onglet } from '../components/exercice/EnonceExercice'
import type { ExerciceAffiche } from '../components/exercice/donnees'
import { chargerExerciceQuestionAction } from './exerciceActions'

// Exercice dont parle une question, en tête du fil déplié : énoncé en texte
// s'il est transcrit, sinon « Exo n · Énoncé dans la feuille PDF » et le
// bouton qui ouvre la feuille (EnonceExercice, comme l'écran Exercice).
// Correction (admin seulement, chargerExerciceQuestionAction) : onglet
// « Énoncé · Correction », Énoncé par défaut. Chargé à la première ouverture.
export default function ExerciceQuestion({ feuilleId, numero }: { feuilleId: string; numero: number }) {
  const [exercice, setExercice] = useState<ExerciceAffiche | null | undefined>(undefined)
  const [erreur, setErreur] = useState(false)
  const [onglet, setOnglet] = useState<Onglet>('enonce')

  useEffect(() => {
    let annule = false
    chargerExerciceQuestionAction(feuilleId, numero)
      .then((e) => !annule && setExercice(e))
      .catch(() => !annule && setErreur(true))
    return () => {
      annule = true
    }
  }, [feuilleId, numero])

  if (erreur) return <p className="text-sm text-[#5B5D6E]">Exercice indisponible.</p>
  if (exercice === undefined) return <p className="text-sm text-[#5B5D6E]">Chargement de l’exercice…</p>
  if (exercice === null) return null

  const avecCorrection = exercice.correctionHtml !== null || exercice.correctionUrl !== null

  return (
    <div className="rounded-[14px] border border-[#ECECEF] bg-[#FAFAFA] px-4 pb-3 pt-1">
      <div className="flex items-center justify-between gap-3">
        <SelecteurOnglet onglet={onglet} avecCorrection={avecCorrection} onChoisir={setOnglet} />
        <span className="min-w-0 truncate text-xs font-bold text-[#6D28D9]">
          {exercice.titreFeuille} · Exo {numero}
        </span>
      </div>
      <EnonceExercice exercice={exercice} titre={`Exo ${numero}`} onglet={onglet} />
    </div>
  )
}
