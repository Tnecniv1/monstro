'use client'

import { useCallback, useEffect, useState } from 'react'
import { PagesDefilantes, useDocumentPdf } from '../enonce/DocumentPdf'

// Feuille PDF en plein écran, au-dessus de l'écran Exercice (chargé à la
// demande par EnonceExercice) : le lecteur existant (DocumentPdf, pdf.js),
// sous un en-tête toujours visible (« ‹ Retour » et le titre de la feuille).
// Fermeture : Retour ou Échap. La page derrière ne défile pas.
export default function LecteurPdf({ chemin, titre, onFermer }: { chemin: string; titre: string; onFermer: () => void }) {
  const { doc, erreur, reessayer } = useDocumentPdf(chemin)
  const [page, setPage] = useState(1)
  const surPageVisible = useCallback((p: number) => setPage(p), [])

  useEffect(() => {
    const avant = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape') onFermer()
    }
    window.addEventListener('keydown', touche)
    return () => {
      document.body.style.overflow = avant
      window.removeEventListener('keydown', touche)
    }
  }, [onFermer])

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={titre}>
      <div
        className="flex shrink-0 items-center gap-1 border-b border-[#ECECEF] bg-white pl-2 pr-5"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <button
          type="button"
          onClick={onFermer}
          autoFocus
          className="flex min-h-[52px] min-w-[44px] items-center px-2 text-base font-semibold text-[#1E2233] hover:opacity-70"
        >
          ‹ Retour
        </button>
        <p className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-[#1E2233]">{titre}</p>
        {doc && <span className="shrink-0 text-xs tabular-nums text-[#6B6D80]">page {page} / {doc.numPages}</span>}
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto bg-[#F4F4F6] px-3 py-3"
        style={{ touchAction: 'pan-x pan-y pinch-zoom', paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto max-w-[900px]">
          {doc ? (
            <PagesDefilantes key={chemin} doc={doc} onPageVisible={surPageVisible} />
          ) : erreur ? (
            <div className="space-y-3 py-10 text-center">
              <p className="text-sm text-danger">{erreur}</p>
              <button
                type="button"
                onClick={reessayer}
                className="rounded-lg border border-[#ECECEF] bg-white px-3 py-1.5 text-sm font-semibold text-[#1E2233]"
              >
                Réessayer
              </button>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-[#6B6D80]">Chargement du document…</p>
          )}
        </div>
      </div>
    </div>
  )
}
