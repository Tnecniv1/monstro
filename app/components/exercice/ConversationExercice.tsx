'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { chargerPublies } from '@/lib/fil/donnees'
import { cleBloc, deLEleve, estNonLu } from '@/lib/fil/regles'
import type { EchangePublie } from '@/lib/fil/types'
import { useMarquerLuQuandVisible } from '@/lib/fil/useMarquerLuQuandVisible'
import { useFilContexte } from '../FilProvider'
import { ListeMessagesFil } from '../fil/MessageFil'

// Sous l'énoncé de l'écran Exercice, quand le drapeau CONVERSATIONS est vrai
// (lib/featureFlags.ts ; sinon QuestionsExercice, l'ancien système) :
// - « n questions publiées » (échanges publiés sur l'exercice), repliée en
//   une ligne, absente si n = 0 ; dépliée : les échanges, nom affiché (pseudo,
//   « Un élève » si confidentiel, « Vincent ») ;
// - la conversation de l'élève sur cet exercice : le bloc feuille:numéro de
//   son fil (FilProvider), rien s'il est vide ; réponses de Vincent marquées
//   lues quand elles sont réellement à l'écran (useMarquerLuQuandVisible) ;
// - après un envoi (envoye) : délai de réponse, jusqu'au changement
//   d'exercice (géré par l'écran).

export default function ConversationExercice({
  feuilleId,
  numero,
  moiId,
  envoye,
}: {
  feuilleId: string
  numero: number
  moiId: string
  envoye: boolean
}) {
  const fil = useFilContexte()
  const bloc = useMemo(() => fil.blocs.find((b) => b.cle === cleBloc(feuilleId, numero)) ?? null, [fil.blocs, feuilleId, numero])
  const refLu = useMarquerLuQuandVisible(fil.marquerLus)

  // Après un envoi : la note (sous le dernier message) est amenée à l'écran.
  const noteRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (envoye) noteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [envoye, bloc?.messages.length])

  return (
    <div className="space-y-6">
      <QuestionsPubliees feuilleId={feuilleId} numero={numero} moiId={moiId} />

      {bloc && bloc.messages.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[13px] font-bold text-[#6B6D80]">Ta conversation avec Vincent sur cet exercice</h2>
          <ListeMessagesFil
            messages={bloc.messages}
            moiId={moiId}
            nomDe={(m) => (deLEleve(m) ? undefined : 'Vincent')}
            refLu={(m) => (estNonLu(m, moiId) ? refLu(m.id) : undefined)}
            onReessayer={(m) => fil.reessayer(m.clientId)}
          />
          {envoye && (
            <p ref={noteRef} className="text-[13px] leading-5 text-[#6B6D80]">
              Vincent te répond en général avant demain 17h. Tu peux passer à la suite.
            </p>
          )}
        </section>
      )}
    </div>
  )
}

// « n questions publiées », repliée ; un clic déplie les échanges.
function QuestionsPubliees({ feuilleId, numero, moiId }: { feuilleId: string; numero: number; moiId: string }) {
  const [echanges, setEchanges] = useState<EchangePublie[]>([])
  const [ouverte, setOuverte] = useState(false)

  useEffect(() => {
    let annule = false
    setEchanges([])
    setOuverte(false)
    chargerPublies(createClient(), feuilleId, numero)
      .then((e) => !annule && setEchanges(e))
      // Échec de lecture : la ligne n'apparaît pas.
      .catch(() => {})
    return () => {
      annule = true
    }
  }, [feuilleId, numero])

  const n = echanges.length
  if (n === 0) return null

  return (
    <section>
      <button
        type="button"
        onClick={() => setOuverte((o) => !o)}
        aria-expanded={ouverte}
        className="flex min-h-[52px] w-full items-center gap-2.5 border-t border-[#ECECEF] text-left"
      >
        <span className="flex-1 text-sm font-bold text-[#1E2233]">
          {n === 1 ? '1 question publiée' : `${n} questions publiées`}
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={ouverte ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>
      {ouverte && (
        <div className="space-y-6 pt-2">
          {echanges.map((e) => (
            <ListeMessagesFil
              key={e.id}
              messages={e.messages}
              moiId={moiId}
              nomDe={(m) => e.messages.find((p) => p.id === m.id)?.nom}
            />
          ))}
        </div>
      )}
    </section>
  )
}
