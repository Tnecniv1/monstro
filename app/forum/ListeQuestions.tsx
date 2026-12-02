'use client'

import { useMemo, useState } from 'react'
import { estSansReponse, nbReponses } from '@/lib/forum/sansReponse'
import MathText from '../components/MathText'
import Composer from './Composer'
import ExerciceQuestion from './ExerciceQuestion'
import { useFilQuestions, type FilQuestions } from './FilQuestions'
import KebabMenu, { type KebabItem } from './KebabMenu'
import { formatRelative } from './relativeTime'
import { SUJET_LABEL, TICKET_COLUMNS } from './types'
import type { Feuille, ForumMessage, ForumTicket } from './types'

// Liste compacte des questions du forum (page /forum) : une carte, une ligne
// par question : nombre de réponses (corail à 0, vert sinon), question sur
// une ligne, référence, auteur, date, épingle ; menu ⋮ (résoudre, épingler,
// supprimer) pour l'auteur et l'admin. Un clic déplie la ligne sur place (une
// seule à la fois) : question complète, réponses, champ « Répondre… » (tout
// utilisateur connecté, comme le permet la base). Données et actions :
// useFilQuestions (ouvrir la page marque les questions comme lues).
// Réponses et « sans réponse » : lib/forum/sansReponse.ts (même règle que le
// compteur du bouton « Forum » de /suivi).
// Épinglées en tête, puis de la plus récente à la plus ancienne. Une question
// à laquelle on vient de répondre reste affichée sous « Sans réponse »
// jusqu'au prochain chargement.

export type FiltreListe = 'sans-reponse' | 'toutes'

type Auteur = { id: string; pseudo: string | null; role: string | null }

// « Feuille · Exo 3 », le titre seul sans numéro, sinon le sujet.
function reference(ticket: ForumTicket, feuilleById: Map<string, Feuille>): string | null {
  const titre = ticket.feuille_id ? feuilleById.get(ticket.feuille_id)?.titre : undefined
  if (titre) return ticket.numero_exercice != null ? `${titre} · Exo ${ticket.numero_exercice}` : titre
  return ticket.sujet ? SUJET_LABEL[ticket.sujet] : null
}

export default function ListeQuestions({
  filtre,
  feuilles,
  userId,
  isAdmin,
}: {
  filtre: FiltreListe
  feuilles: Feuille[]
  userId: string
  isAdmin: boolean
}) {
  const fil = useFilQuestions({
    userId,
    isAdmin,
    cle: 'forum',
    chargerTickets: (supabase) => supabase.from('forum_tickets').select(TICKET_COLUMNS).is('topic_id', null),
  })
  const [repondues, setRepondues] = useState<Set<string>>(() => new Set())
  const [ouverte, setOuverte] = useState<string | null>(null)
  const feuilleById = useMemo(() => new Map(feuilles.map((f) => [f.id, f])), [feuilles])

  const affichees = useMemo(
    () =>
      fil.tickets
        .filter((t) => filtre === 'toutes' || estSansReponse(t, fil.messages) || repondues.has(t.id))
        .sort((a, b) => Number(b.epingle) - Number(a.epingle) || b.created_at.localeCompare(a.created_at)),
    [fil.tickets, fil.messages, filtre, repondues],
  )

  if (fil.loading) return <p className="py-10 text-center text-sm text-[#5B5D6E]">Chargement…</p>

  return (
    <div className="overflow-hidden rounded-[14px] border border-[#ECECEF] bg-white">
      {affichees.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-[#5B5D6E]">
          {filtre === 'toutes' ? 'Aucune question pour l’instant.' : 'Aucune question sans réponse.'}
        </p>
      ) : (
        <ul>
          {affichees.map((t) => (
            <LigneQuestion
              key={t.id}
              ticket={t}
              fil={fil}
              reference={reference(t, feuilleById)}
              userId={userId}
              isAdmin={isAdmin}
              ouverte={ouverte === t.id}
              onBasculer={() => setOuverte((id) => (id === t.id ? null : t.id))}
              onRepondu={() => setRepondues((prev) => new Set(prev).add(t.id))}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function NomAuteur({ auteur }: { auteur: Auteur | undefined }) {
  return (
    <span className={`font-bold ${auteur?.role === 'admin' ? 'text-[#6D28D9]' : 'text-[#1E2233]'}`}>
      {auteur?.pseudo?.trim() || '—'}
    </span>
  )
}

function Contenu({ message }: { message: ForumMessage }) {
  return (
    <>
      <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#1E2233]">
        <MathText text={message.contenu} />
      </div>
      {message.image_url && (
        <a href={message.image_url} target="_blank" rel="noopener noreferrer" className="mt-2 block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={message.image_url} alt="" className="max-h-72 rounded-lg border border-[#ECECEF] object-contain" />
        </a>
      )}
    </>
  )
}

function IconeEpingle() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Épinglée" className="shrink-0 text-[#6D28D9]">
      <path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z" />
    </svg>
  )
}

function LigneQuestion({
  ticket,
  fil,
  reference,
  userId,
  isAdmin,
  ouverte,
  onBasculer,
  onRepondu,
}: {
  ticket: ForumTicket
  fil: FilQuestions
  reference: string | null
  userId: string
  isAdmin: boolean
  ouverte: boolean
  onBasculer: () => void
  onRepondu: () => void
}) {
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [question, ...reponses] = fil.messages.filter((m) => m.ticket_id === ticket.id)
  const n = nbReponses(ticket, fil.messages)
  const estAuteur = ticket.user_id === userId
  const zoneId = `question-${ticket.id}`

  async function envoyer(texte: string, image: File | null): Promise<boolean> {
    setEnvoi(true)
    setErreur(null)
    const err = await fil.repondre(ticket.id, texte, image)
    setEnvoi(false)
    setErreur(err)
    if (err === null) onRepondu()
    return err === null
  }

  async function resoudre() {
    setErreur(null)
    const err = await fil.resoudre(ticket.id)
    if (err) setErreur(err)
  }

  const actions: KebabItem[] = [
    ...(ticket.statut !== 'ferme' ? [{ label: 'Marquer comme résolue', onClick: resoudre }] : []),
    ...(isAdmin ? [{ label: ticket.epingle ? 'Désépingler' : 'Épingler', onClick: () => fil.basculerEpingle(ticket) }] : []),
    { label: 'Supprimer la question', danger: true, onClick: () => void fil.supprimerQuestion(ticket.id) },
  ]

  return (
    <li className="border-b border-[#F3F3F5] last:border-b-0">
      <div className="flex items-center gap-2 pr-3 transition-colors hover:bg-[#FAFAFA]">
        <button
          type="button"
          onClick={onBasculer}
          aria-expanded={ouverte}
          aria-controls={zoneId}
          className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left"
        >
          <span
            className={`flex w-14 shrink-0 flex-col items-center rounded-[10px] py-1.5 ${
              n === 0 ? 'bg-[#FDEEE9] text-[#B8472A]' : 'bg-[#E7F6EE] text-[#16784C]'
            }`}
          >
            <span className="text-base font-extrabold leading-5">{n}</span>
            <span className="text-[11px] leading-4">rép.</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-[#1E2233]">
              {question ? <MathText text={question.contenu} /> : ticket.titre}
            </span>
            <span className="mt-1 flex min-w-0 items-center gap-2 text-xs text-[#5B5D6E]">
              {reference && (
                <span className="min-w-0 truncate rounded-full bg-[#F3EEFD] px-2 py-0.5 font-bold text-[#6D28D9]">{reference}</span>
              )}
              <span className="shrink-0">
                <NomAuteur auteur={fil.auteurs.get(ticket.user_id)} />
              </span>
              <span className="shrink-0">{formatRelative(ticket.created_at)}</span>
              {ticket.epingle && <IconeEpingle />}
            </span>
          </span>
        </button>
        {(estAuteur || isAdmin) && <KebabMenu label="Actions de la question" items={actions} />}
      </div>

      {ouverte && (
        <div id={zoneId} className="space-y-4 px-4 pb-4 pt-1 sm:pl-[88px]">
          {ticket.feuille_id && ticket.numero_exercice != null && (
            <ExerciceQuestion feuilleId={ticket.feuille_id} numero={ticket.numero_exercice} />
          )}
          {question && <Contenu message={question} />}

          {reponses.length > 0 && (
            <div className="space-y-2">
              {reponses.map((m) => (
                <div key={m.id} className="ml-6 space-y-1.5 rounded-xl bg-[#FAFAFA] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-sm">
                      <NomAuteur auteur={fil.auteurs.get(m.user_id)} />
                      <span className="text-xs text-[#5B5D6E]">{formatRelative(m.created_at)}</span>
                    </p>
                    {(m.user_id === userId || isAdmin) && (
                      <KebabMenu
                        label="Actions de la réponse"
                        items={[{ label: 'Supprimer la réponse', danger: true, onClick: () => fil.supprimerMessage(m.id) }]}
                      />
                    )}
                  </div>
                  <Contenu message={m} />
                </div>
              ))}
            </div>
          )}

          <Composer
            sending={envoi}
            error={erreur}
            onSend={envoyer}
            placeholder="Répondre…"
            variante="fil"
            texteEnvoi="Envoyer"
          />
        </div>
      )}
    </li>
  )
}
