'use client'

import { useEffect, useState } from 'react'
import MathText from '../MathText'
import { FilQuestion, type FilQuestions } from '../../forum/FilQuestions'
import type { ForumMessage, ForumTicket } from '../../forum/types'

// Questions posées sur l'exercice (sujet Problème, feuille + numéro), sous
// l'énoncé. Port de monstro-expo components/exercice/QuestionsExercice.tsx
// et QuestionsAutres.tsx :
// - « TES QUESTIONS » : celles de l'élève (FilQuestion : question, réponses,
//   « Répondre… », ✓ Résolu ; réponse d'un admin signée « Vincent · prof ») ;
//   affiché s'il y en a (mode lecture : toujours, avec un message sinon) ;
// - dessous, repliées : celles des autres élèves, en lecture seule.
// Les questions chargées sont marquées lues par useFilQuestions.

const PAR_PAGE = 5
const VERT = '#16784C'
const VERT_FOND = '#E7F6EE'

export default function QuestionsExercice({
  fil,
  userId,
  isAdmin,
  lecture = false,
}: {
  fil: FilQuestions
  userId: string
  isAdmin: boolean
  lecture?: boolean
}) {
  if (fil.loading) {
    return (
      <div className="flex justify-center py-4" aria-label="Chargement des questions">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
      </div>
    )
  }

  const miennes = fil.tickets.filter((t) => t.user_id === userId)

  return (
    <div className="space-y-4">
      {(miennes.length > 0 || lecture) && (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-[0.05em] text-[#6B6D80]">Tes questions</h2>
          {miennes.length === 0 ? (
            <p className="text-sm text-[#6B6D80]">Tu n’as pas posé de question sur cet exercice.</p>
          ) : (
            miennes.map((t) => <FilQuestion key={t.id} ticket={t} fil={fil} userId={userId} isAdmin={isAdmin} nomProf />)
          )}
        </section>
      )}
      <QuestionsAutres fil={fil} userId={userId} />
    </div>
  )
}

function initiales(pseudo: string | null | undefined): string {
  return (pseudo || '?').slice(0, 2).toUpperCase()
}

// Repliée : une ligne (filet en haut, 2-3 avatars superposés, « N questions
// d'autres élèves », chevron) ; absente si N = 0. Dépliée : résolues
// d'abord, puis les plus récentes ; 5 à la fois, « Voir plus » au-delà.
function QuestionsAutres({ fil, userId }: { fil: FilQuestions; userId: string }) {
  const [ouverte, setOuverte] = useState(false)
  const [nombre, setNombre] = useState(PAR_PAGE)

  const autres = fil.tickets
    .filter((t) => t.user_id !== userId)
    .sort((a, b) => {
      const ra = a.statut === 'ferme' ? 0 : 1
      const rb = b.statut === 'ferme' ? 0 : 1
      if (ra !== rb) return ra - rb
      return b.created_at.localeCompare(a.created_at)
    })

  // Autre exercice : repliée.
  const cle = autres.map((t) => t.id).join(',')
  useEffect(() => {
    setOuverte(false)
    setNombre(PAR_PAGE)
  }, [cle])

  if (autres.length === 0) return null

  const n = autres.length
  const pseudo = (id: string) => fil.auteurs.get(id)?.pseudo ?? null
  const auteursDistincts = Array.from(new Set(autres.map((t) => t.user_id))).slice(0, 3)

  return (
    <section className="space-y-1">
      <button
        type="button"
        onClick={() => setOuverte((o) => !o)}
        aria-expanded={ouverte}
        className="flex min-h-[52px] w-full items-center gap-2.5 border-t border-[#ECECEF] text-left"
      >
        <span className="flex">
          {auteursDistincts.map((id, i) => (
            <span
              key={id}
              aria-hidden
              className={`flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-[#FAFAFA] bg-[#F3EEFD] text-[9px] font-extrabold text-[#6D28D9] ${
                i > 0 ? '-ml-2' : ''
              }`}
            >
              {initiales(pseudo(id))}
            </span>
          ))}
        </span>
        <span className="flex-1 text-sm font-bold text-[#1E2233]">
          {n === 1 ? '1 question d’un autre élève' : `${n} questions d’autres élèves`}
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={ouverte ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
        </svg>
      </button>

      {ouverte && (
        <div className="space-y-5 pt-2">
          {autres.slice(0, nombre).map((t) => (
            <QuestionAutre key={t.id} ticket={t} fil={fil} userId={userId} />
          ))}
          {n > nombre && (
            <button
              type="button"
              onClick={() => setNombre((x) => x + PAR_PAGE)}
              className="inline-flex min-h-[44px] items-center text-sm font-bold text-[#6D28D9]"
            >
              Voir plus
            </button>
          )}
        </div>
      )}
    </section>
  )
}

// Avatar, pseudo (jamais de nom), statut, texte, puis les réponses en retrait
// avec un filet violet clair : « Toi », « Vincent · prof » pour un admin,
// sinon le pseudo.
function QuestionAutre({ ticket, fil, userId }: { ticket: ForumTicket; fil: FilQuestions; userId: string }) {
  const [question, ...reponses] = fil.messages.filter((m) => m.ticket_id === ticket.id)
  const auteur = fil.auteurs.get(ticket.user_id)
  const resolue = ticket.statut === 'ferme'

  return (
    <article className="space-y-2">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F3EEFD] text-[11px] font-extrabold text-[#6D28D9]"
        >
          {initiales(auteur?.pseudo)}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#1E2233]">{auteur?.pseudo || '—'}</span>
        <span
          className="shrink-0 rounded-lg px-2 py-[3px] text-xs font-bold"
          style={resolue ? { background: VERT_FOND, color: VERT } : { background: '#EEEEF1', color: '#6B6D80' }}
        >
          {resolue ? 'Résolue' : 'En attente'}
        </span>
      </div>

      {question ? <Message message={question} /> : <p className="text-[15px] leading-[22px] text-[#1E2233]">{ticket.titre}</p>}

      {reponses.length > 0 && (
        <div className="ml-3 space-y-3 border-l-2 border-[#F3EEFD] pl-3">
          {reponses.map((m) => {
            const a = fil.auteurs.get(m.user_id)
            return (
              <div key={m.id} className="space-y-1">
                <p className="text-[13px] font-bold text-[#1E2233]">
                  {m.user_id === userId ? (
                    'Toi'
                  ) : a?.role === 'admin' ? (
                    <>
                      Vincent <span className="text-xs font-semibold text-[#6B6D80]">· prof</span>
                    </>
                  ) : (
                    a?.pseudo || '—'
                  )}
                </p>
                <Message message={m} />
              </div>
            )
          })}
        </div>
      )}
    </article>
  )
}

function Message({ message }: { message: ForumMessage }) {
  return (
    <div className="space-y-2">
      <div className="whitespace-pre-wrap break-words text-[15px] leading-[22px] text-[#1E2233]">
        <MathText text={message.contenu} />
      </div>
      {message.image_url && (
        <a href={message.image_url} target="_blank" rel="noopener noreferrer" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={message.image_url} alt="" className="max-h-72 rounded-[10px] bg-[#EEEEF1] object-contain" />
        </a>
      )}
    </div>
  )
}
