'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState, type ReactNode } from 'react'
import TexteExercice from '../enonce/TexteExercice'
import type { ExerciceAffiche } from './donnees'

// pdf.js chargé seulement à l'ouverture d'une feuille.
const LecteurPdf = dynamic(() => import('./LecteurPdf'), { ssr: false })

export type Onglet = 'enonce' | 'correction'

const GRIS_INACTIF = '#8A8B9B'

// Sélecteur discret « Énoncé · Correction », sans fond ni bordure : mot actif
// en #1E2233 graisse 800, l'autre en #8A8B9B graisse 600, zones de 44 px.
// Sans correction : « Énoncé » seul.
export function SelecteurOnglet({
  onglet,
  avecCorrection,
  onChoisir,
}: {
  onglet: Onglet
  avecCorrection: boolean
  onChoisir: (o: Onglet) => void
}) {
  if (!avecCorrection) {
    return <span className="flex min-h-[44px] items-center px-1 text-sm font-extrabold text-[#1E2233]">Énoncé</span>
  }
  return (
    <div role="tablist" className="flex shrink-0 items-center">
      {(['enonce', 'correction'] as const).map((o, i) => {
        const actif = onglet === o
        return (
          <span key={o} className="flex items-center">
            {i > 0 && (
              <span aria-hidden className="text-sm font-semibold" style={{ color: GRIS_INACTIF }}>
                ·
              </span>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={actif}
              onClick={() => onChoisir(o)}
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center px-1 text-sm ${
                actif ? 'font-extrabold text-[#1E2233]' : 'font-semibold hover:text-[#1E2233]'
              }`}
              style={actif ? undefined : { color: GRIS_INACTIF }}
            >
              {o === 'enonce' ? 'Énoncé' : 'Correction'}
            </button>
          </span>
        )
      })}
    </div>
  )
}

// Énoncé (ou correction) de l'écran Exercice, posé sur la page :
// - exercice en texte (feuille publiée) : 17 px / 28 px, petit lien gris
//   « Voir la feuille entière » tout en bas ;
// - sinon une carte « Exo N · Énoncé dans la feuille PDF » et un bouton qui
//   ouvre la feuille dans le lecteur (LecteurPdf).
// Correction : texte s'il y en a, sinon PDF de la correction ; feuille
// entière depuis une correction en texte sans PDF de correction : PDF de
// l'énoncé (règles de PanneauEnonce).
export default function EnonceExercice({
  exercice,
  titre,
  onglet,
}: {
  exercice: ExerciceAffiche
  // « Exo 35 », « Problème 5 »…
  titre: string
  onglet: Onglet
}) {
  const [lecteur, setLecteur] = useState<string | null>(null)

  useEffect(() => {
    setLecteur(null)
  }, [exercice.feuilleId, exercice.exo, onglet])

  const correction = onglet === 'correction'
  const html = correction ? exercice.correctionHtml : exercice.enonceHtml
  const chemin = correction ? exercice.correctionUrl ?? (html !== null ? exercice.enonceUrl : null) : exercice.enonceUrl

  let affichage: ReactNode
  if (html !== null) {
    affichage = (
      <>
        <TexteExercice html={html} taille="ecran" />
        {chemin && (
          <button
            type="button"
            onClick={() => setLecteur(chemin)}
            className="-ml-1 mt-2 inline-flex min-h-[44px] items-center px-1 text-[13px] font-medium text-[#6B6D80] hover:text-[#1E2233] hover:underline"
          >
            Voir la feuille entière
          </button>
        )}
      </>
    )
  } else if (!chemin) {
    affichage = (
      <p className="py-3 text-[15px] text-[#6B6D80]">
        {correction ? 'Pas de correction pour cette feuille.' : 'Pas d’énoncé disponible pour cette feuille.'}
      </p>
    )
  } else {
    affichage = (
      <div className="space-y-3 rounded-[14px] border border-[#ECECEF] bg-white p-4">
        <p className="text-[15px] font-bold text-[#1E2233]">
          {titre} · {correction ? 'Correction dans la feuille PDF' : 'Énoncé dans la feuille PDF'}
        </p>
        <button
          type="button"
          onClick={() => setLecteur(chemin)}
          className="inline-flex min-h-[40px] items-center rounded-[10px] bg-[#6D28D9] px-4 text-sm font-bold text-white hover:opacity-90"
        >
          {correction ? 'Ouvrir la correction' : 'Ouvrir la feuille'}
        </button>
      </div>
    )
  }

  return (
    <div>
      {affichage}
      {lecteur && <LecteurPdf chemin={lecteur} titre={exercice.titreFeuille} onFermer={() => setLecteur(null)} />}
    </div>
  )
}
