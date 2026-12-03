'use client'

import { useMemo, useState } from 'react'
import { attenteDepuis, dernierMessage, estARepondre, estSansReponse, nbReponses } from '@/lib/forum/sansReponse'
import MathText from '../components/MathText'
import Composer from './Composer'
import ExerciceQuestion from './ExerciceQuestion'
import { useFilQuestions, type FilQuestions } from './FilQuestions'
import KebabMenu, { type KebabItem } from './KebabMenu'
import { attenteLongue, formatAttente, formatHeure, formatRelative, jourParis, libelleJour } from './relativeTime'
import { SUJET_LABEL, TICKET_COLUMNS } from './types'
import type { Feuille, ForumMessage, ForumTicket } from './types'

// Liste compacte des questions du forum (page /forum) : une carte, une ligne
// par question : nombre de réponses (corail à 0, vert sinon), question sur
// une ligne, référence, auteur, date, épingle ; menu ⋮ (épingler,
// supprimer) pour l'auteur et l'admin. Un clic déplie la ligne sur place (une
// seule à la fois) : question complète, réponses, champ « Répondre… » (tout
// utilisateur connecté, comme le permet la base). Données et actions :
// useFilQuestions (ouvrir la page marque les questions comme lues).
// Règles « sans réponse » (élève) et « à répondre » (admin) :
// lib/forum/sansReponse.ts (la seconde est aussi celle du compteur du bouton
// « Forum » de l'en-tête admin).
// Admin, filtre « À répondre » : la plus longue attente en tête, avec
// « attend depuis … » et l'aperçu du dernier message de l'élève. Sinon :
// épinglées en tête, puis de la plus récente à la plus ancienne. Une question
// à laquelle on vient de répondre reste affichée jusqu'au prochain chargement.
// Dépliée, la question s'affiche en bulles façon messagerie : l'auteur à
// gauche, les réponses à droite, séparateurs de jour.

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

  const parAttente = isAdmin && filtre !== 'toutes'
  const admins = useMemo(
    () => new Set(Array.from(fil.auteurs.values()).filter((a) => a.role === 'admin').map((a) => a.id)),
    [fil.auteurs],
  )
  const affichees = useMemo(() => {
    const enAttente = (t: ForumTicket) =>
      isAdmin ? estARepondre(t, fil.messages, admins) : estSansReponse(t, fil.messages)
    const liste = fil.tickets.filter((t) => filtre === 'toutes' || enAttente(t) || repondues.has(t.id))
    return parAttente
      ? liste.sort((a, b) => attenteDepuis(a, fil.messages).localeCompare(attenteDepuis(b, fil.messages)))
      : liste.sort((a, b) => Number(b.epingle) - Number(a.epingle) || b.created_at.localeCompare(a.created_at))
  }, [fil.tickets, fil.messages, filtre, repondues, isAdmin, parAttente, admins])

  if (fil.loading) return <p className="py-10 text-center text-sm text-[#5B5D6E]">Chargement…</p>

  return (
    <div className="overflow-hidden rounded-[14px] border border-[#ECECEF] bg-white">
      {affichees.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-[#5B5D6E]">
          {filtre === 'toutes'
            ? 'Aucune question pour l’instant.'
            : isAdmin
              ? 'Aucune question en attente de réponse.'
              : 'Aucune question sans réponse.'}
        </p>
      ) : (
        <ul>
          {affichees.map((t) => (
            <LigneQuestion
              key={t.id}
              ticket={t}
              fil={fil}
              admins={admins}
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
  admins,
  reference,
  userId,
  isAdmin,
  ouverte,
  onBasculer,
  onRepondu,
}: {
  ticket: ForumTicket
  fil: FilQuestions
  admins: Set<string>
  reference: string | null
  userId: string
  isAdmin: boolean
  ouverte: boolean
  onBasculer: () => void
  onRepondu: () => void
}) {
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const messages = fil.messages.filter((m) => m.ticket_id === ticket.id)
  const question = messages[0]
  const n = nbReponses(ticket, fil.messages)
  // Admin : l'élève attend une réponse ; aperçu de son dernier message.
  const aRepondre = isAdmin && estARepondre(ticket, fil.messages, admins)
  const depuis = attenteDepuis(ticket, fil.messages)
  const apercu = aRepondre ? dernierMessage(ticket, fil.messages) ?? question : question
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

  const actions: KebabItem[] = [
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
              {apercu ? <MathText text={apercu.contenu} /> : ticket.titre}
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
              {aRepondre && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-bold ${
                    attenteLongue(depuis) ? 'bg-[#FDEEE9] text-[#B8472A]' : 'bg-[#F3EEFD] text-[#6D28D9]'
                  }`}
                >
                  attend depuis {formatAttente(depuis)}
                </span>
              )}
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
          {messages.length > 0 && (
            <div className="flex flex-col gap-2">
              {messages.map((m, i) => {
                const jour = jourParis(m.created_at)
                const nouveauJour = i === 0 || jourParis(messages[i - 1].created_at) !== jour
                const deLAuteur = m.user_id === ticket.user_id
                return (
                  <div key={m.id} className="flex flex-col gap-2">
                    {nouveauJour && (
                      <span className="self-center rounded-lg bg-[#EEEEF1] px-2.5 py-1 text-[11px] font-bold uppercase text-[#5B5D6E]">
                        {libelleJour(jour)}
                      </span>
                    )}
                    <div
                      className={`flex max-w-[85%] items-start gap-1 sm:max-w-[75%] ${
                        deLAuteur ? 'self-start' : 'flex-row-reverse self-end'
                      }`}
                    >
                      <div
                        className={`min-w-0 space-y-1 px-3 py-2 ${
                          deLAuteur
                            ? 'rounded-[14px] rounded-bl-[4px] border border-[#ECECEF] bg-white'
                            : 'rounded-[14px] rounded-br-[4px] bg-[#F3EEFD]'
                        }`}
                      >
                        {!deLAuteur && m.user_id !== userId && (
                          <p className="text-xs">
                            <NomAuteur auteur={fil.auteurs.get(m.user_id)} />
                          </p>
                        )}
                        <Contenu message={m} />
                        <p className="text-right text-[11px] font-semibold text-[#5B5D6E]">{formatHeure(m.created_at)}</p>
                      </div>
                      {i > 0 && (m.user_id === userId || isAdmin) && (
                        <KebabMenu
                          label="Actions de la réponse"
                          items={[{ label: 'Supprimer la réponse', danger: true, onClick: () => fil.supprimerMessage(m.id) }]}
                        />
                      )}
                    </div>
                  </div>
                )
              })}
              {aRepondre && (
                <span
                  className={`self-center rounded-lg px-3 py-1.5 text-xs font-bold ${
                    attenteLongue(depuis) ? 'bg-[#FDEEE9] text-[#B8472A]' : 'bg-[#F3EEFD] text-[#6D28D9]'
                  }`}
                >
                  {fil.auteurs.get(ticket.user_id)?.pseudo?.trim() || 'L’élève'} attend votre réponse depuis {formatAttente(depuis)}
                </span>
              )}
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
