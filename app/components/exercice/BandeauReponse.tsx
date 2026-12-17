'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { cleBloc, dernierNonLu, estNonLu } from '@/lib/fil/regles'
import { useTitresFeuilles } from '@/lib/fil/useTitresFeuilles'
import { useFilContexte } from '../FilProvider'
import { useBarreExercice } from './BarreExerciceProvider'
import { lienExercice, titreExercice } from './donnees'

// Bandeau fin en haut de l'écran Exercice (drapeau CONVERSATIONS) :
// « Vincent t'a répondu · Exo n · <feuille> » … « Voir ». Il signale la
// réponse non lue la plus récente sur un AUTRE exercice que celui affiché
// (celle de l'exercice affiché est juste en dessous) ; absent sans réponse
// non lue ; disparaît dès qu'elle est lue (FilProvider, temps réel).
// Clic : l'exercice (lienExercice, donnees.ts), à défaut /conversations.
// Réponse dans Général : /conversations. Réponses non lues sur d'autres exercices encore :
// « et n autres » → /conversations.

export default function BandeauReponse({ affiche }: { affiche: { feuilleId: string; exo: number } | null }) {
  const fil = useFilContexte()
  const { lignes, parcours } = useBarreExercice()
  const moiId = fil.actif ? fil.eleveId : null
  const cleAffichee = affiche ? cleBloc(affiche.feuilleId, affiche.exo) : null

  const { dernier, autres } = useMemo(() => {
    if (!moiId) return { dernier: null, autres: 0 }
    const candidats = fil.messages.filter((m) => estNonLu(m, moiId) && cleBloc(m.feuilleId, m.numero) !== cleAffichee)
    const d = dernierNonLu(candidats, moiId)
    const blocs = new Set(candidats.map((m) => cleBloc(m.feuilleId, m.numero)))
    return { dernier: d, autres: d ? blocs.size - 1 : 0 }
  }, [fil.messages, moiId, cleAffichee])

  const feuilleId = dernier?.feuilleId ?? null
  const numero = dernier?.numero ?? null
  const titresFeuilles = useTitresFeuilles([feuilleId])

  if (!dernier) return null

  let texte: string
  let href: string
  if (feuilleId && numero != null) {
    texte = [titreExercice(parcours, feuilleId, numero), titresFeuilles.get(feuilleId)].filter(Boolean).join(' · ')
    href = lienExercice(lignes, feuilleId, numero) ?? '/conversations'
  } else {
    texte = 'Général'
    href = '/conversations'
  }

  return (
    <div className="mb-5 flex min-h-[40px] items-center gap-3 rounded-xl bg-[#F3EEFD] px-4 py-1.5 text-[#6D28D9]">
      <Link href={href} className="min-w-0 flex-1 truncate text-sm">
        <span className="font-bold">Vincent t’a répondu</span> · {texte}
      </Link>
      {autres > 0 && (
        <Link href="/conversations" className="shrink-0 text-[13px] font-semibold underline-offset-2 hover:underline">
          et {autres} autre{autres > 1 ? 's' : ''}
        </Link>
      )}
      <Link href={href} className="shrink-0 text-sm font-bold underline-offset-2 hover:underline">
        Voir
      </Link>
    </div>
  )
}
