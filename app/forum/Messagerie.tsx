'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { dernierMessage, estARepondre } from '@/lib/forum/sansReponse'
import MathText from '../components/MathText'
import Composer from './Composer'
import ExerciceQuestion from './ExerciceQuestion'
import { useFilQuestions, type FilQuestions } from './FilQuestions'
import KebabMenu, { type KebabItem } from './KebabMenu'
import { SUJET_LABEL, TICKET_COLUMNS } from './types'
import type { Feuille, ForumMessage, ForumTicket } from './types'

// Forum de l'admin (/forum), même structure que WhatsApp Web et que la vue
// Messages de /suivi :
// - à gauche (360 px) : toutes les questions, épinglées en tête puis par
//   dernier message (le plus récent en haut) : initiales et pseudo de
//   l'élève, heure ou jour, référence (« Feuille · Exo n »), aperçu (« Vous : »
//   si le dernier message est d'un admin), pastille = messages de l'élève
//   depuis la dernière réponse. La pastille reste tant que la question est
//   « à répondre » (lib/forum/sansReponse.ts) : l'ouvrir ne l'efface pas,
//   y répondre si, ou la boucler (bouton « Boucler » de la question
//   ouverte, statut 'ferme') : une question bouclée n'a plus de pastille ;
// - à droite : en-tête (élève, référence, énoncé, menu ⋮), fil sur fond
//   #F4F2F8 avec séparateurs de jour, bulles (élève à gauche en blanc,
//   réponses à droite #E9E0FB), champ de réponse (Composer).
// Données et actions : useFilQuestions, comme la liste élève.
// Moins de 768 px : la liste, puis la question ouverte en plein écran.
// Barres de défilement fines, visibles seulement au survol (defilement-fin).

const FUSEAU = 'Europe/Paris'

type Auteur = { id: string; pseudo: string | null; role: string | null }

function jourParis(d: Date): string {
  return d.toLocaleDateString('fr-CA', { timeZone: FUSEAU })
}

function ecartJours(iso: string): number {
  const a = Date.parse(`${jourParis(new Date())}T00:00:00Z`)
  const b = Date.parse(`${jourParis(new Date(iso))}T00:00:00Z`)
  return Math.round((a - b) / 86_400_000)
}

function heure(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: FUSEAU })
}

function majuscule(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// Liste : heure aujourd'hui, « Hier », jour de la semaine, puis date courte.
function dateListe(iso: string): string {
  const n = ecartJours(iso)
  if (n <= 0) return heure(iso)
  if (n === 1) return 'Hier'
  if (n < 7) return majuscule(new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: FUSEAU }))
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: FUSEAU })
}

// Séparateur du fil : « Aujourd'hui », « Hier », jour de la semaine, puis date.
function dateSeparateur(iso: string): string {
  const n = ecartJours(iso)
  if (n <= 0) return 'Aujourd’hui'
  if (n === 1) return 'Hier'
  if (n < 7) return majuscule(new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: FUSEAU }))
  const memeAnnee = jourParis(new Date(iso)).slice(0, 4) === jourParis(new Date()).slice(0, 4)
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    ...(memeAnnee ? {} : { year: 'numeric' }),
    timeZone: FUSEAU,
  })
}

function initiales(nom: string): string {
  const mots = nom.replace(/^@/, '').split(/\s+/).filter(Boolean)
  return ((mots[0]?.[0] ?? '') + (mots[1]?.[0] ?? '')).toUpperCase() || '?'
}

function pseudo(auteur: Auteur | undefined): string {
  return auteur?.pseudo?.trim() || 'Élève'
}

// « Feuille · Exo 3 », le titre seul sans numéro, sinon le sujet.
function reference(ticket: ForumTicket, feuilleById: Map<string, Feuille>): string | null {
  const titre = ticket.feuille_id ? feuilleById.get(ticket.feuille_id)?.titre : undefined
  if (titre) return ticket.numero_exercice != null ? `${titre} · Exo ${ticket.numero_exercice}` : titre
  return ticket.sujet ? SUJET_LABEL[ticket.sujet] : null
}

// Messages de l'élève depuis la dernière réponse (pastille), 0 si répondu.
function enAttente(ticket: ForumTicket, messages: ForumMessage[], admins: Set<string>): number {
  if (!estARepondre(ticket, messages, admins)) return 0
  const fil = messages.filter((m) => m.ticket_id === ticket.id)
  let n = 0
  for (let i = fil.length - 1; i >= 0 && fil[i].user_id === ticket.user_id; i--) n++
  return Math.max(n, 1)
}

export default function Messagerie({ feuilles, userId }: { feuilles: Feuille[]; userId: string }) {
  const fil = useFilQuestions({
    userId,
    isAdmin: true,
    cle: 'forum-admin',
    chargerTickets: (supabase) => supabase.from('forum_tickets').select(TICKET_COLUMNS).is('topic_id', null),
  })
  const [ouverteId, setOuverteId] = useState<string | null>(null)
  const feuilleById = useMemo(() => new Map(feuilles.map((f) => [f.id, f])), [feuilles])
  const admins = useMemo(
    () => new Set(Array.from(fil.auteurs.values()).filter((a) => a.role === 'admin').map((a) => a.id)),
    [fil.auteurs],
  )

  const questions = useMemo(() => {
    const activite = (t: ForumTicket) => dernierMessage(t, fil.messages)?.created_at ?? t.created_at
    return [...fil.tickets].sort((a, b) => Number(b.epingle) - Number(a.epingle) || activite(b).localeCompare(activite(a)))
  }, [fil.tickets, fil.messages])

  const nbARepondre = questions.filter((t) => enAttente(t, fil.messages, admins) > 0).length
  const ouverte = questions.find((t) => t.id === ouverteId) ?? null

  return (
    <div className="flex h-full">
      {/* Liste des questions */}
      <aside
        className={`h-full w-full shrink-0 flex-col border-r border-[#ECECEF] bg-white md:flex md:w-[360px] ${ouverte ? 'hidden' : 'flex'}`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#ECECEF] px-4">
          <h1 className="text-[17px] font-extrabold text-[#1E2233]">Questions</h1>
          {nbARepondre > 0 && (
            <span className="rounded-full bg-[#F3EEFD] px-2.5 py-1 text-xs font-bold text-[#6D28D9]">
              {nbARepondre} à répondre
            </span>
          )}
        </div>
        <ul className="defilement-fin min-h-0 flex-1 overflow-y-auto">
          {fil.loading && (
            <li className="flex justify-center py-8">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
            </li>
          )}
          {!fil.loading && questions.length === 0 && (
            <li className="px-4 py-6 text-sm text-[#5B5D6E]">Aucune question pour l’instant.</li>
          )}
          {!fil.loading &&
            questions.map((t) => (
              <LigneQuestion
                key={t.id}
                ticket={t}
                fil={fil}
                admins={admins}
                reference={reference(t, feuilleById)}
                active={t.id === ouverteId}
                onOuvrir={() => setOuverteId(t.id)}
              />
            ))}
        </ul>
      </aside>

      {/* Question ouverte */}
      <section className={`h-full min-w-0 flex-1 flex-col ${ouverte ? 'flex' : 'hidden md:flex'}`}>
        {ouverte ? (
          <Conversation
            key={ouverte.id}
            ticket={ouverte}
            fil={fil}
            admins={admins}
            reference={reference(ouverte, feuilleById)}
            userId={userId}
            onRetour={() => setOuverteId(null)}
            onSupprimee={() => setOuverteId(null)}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[#F4F2F8] text-sm font-semibold text-[#5B5D6E]">
            Choisis une question.
          </div>
        )}
      </section>
    </div>
  )
}

function Rond({ nom, taille = 44 }: { nom: string; taille?: number }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-[#F3EEFD] font-extrabold text-[#6D28D9]"
      style={{ width: taille, height: taille, fontSize: taille * 0.34 }}
    >
      {initiales(nom)}
    </span>
  )
}

function LigneQuestion({
  ticket,
  fil,
  admins,
  reference,
  active,
  onOuvrir,
}: {
  ticket: ForumTicket
  fil: FilQuestions
  admins: Set<string>
  reference: string | null
  active: boolean
  onOuvrir: () => void
}) {
  const nom = pseudo(fil.auteurs.get(ticket.user_id))
  const m = dernierMessage(ticket, fil.messages)
  const n = enAttente(ticket, fil.messages, admins)
  const deVous = m && m.user_id !== ticket.user_id
  return (
    <li>
      <button
        type="button"
        onClick={onOuvrir}
        aria-current={active ? 'true' : undefined}
        className={`flex w-full items-center gap-3 border-b border-[#ECECEF] px-3.5 py-3 text-left ${
          active ? 'bg-[#F4F2F8]' : 'hover:bg-[#FAFAFA]'
        }`}
      >
        <Rond nom={nom} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#1E2233]">{nom}</span>
            <span className={`shrink-0 text-xs ${n > 0 ? 'font-bold text-[#6D28D9]' : 'text-[#5B5D6E]'}`}>
              {dateListe(m?.created_at ?? ticket.created_at)}
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            {reference && <span className="min-w-0 truncate text-xs font-bold text-[#6D28D9]">{reference}</span>}
            {ticket.statut === 'ferme' && <IconeBouclee />}
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[13px] text-[#5B5D6E]">
              {m ? `${deVous ? 'Vous : ' : ''}${m.contenu.replace(/\s+/g, ' ')}` : ticket.titre}
            </span>
            {ticket.epingle && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Épinglée" className="shrink-0 text-[#5B5D6E]">
                <path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z" />
              </svg>
            )}
            {n > 0 && (
              <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#6D28D9] px-1.5 text-[11px] font-bold text-white">
                {n}
                <span className="sr-only"> en attente de réponse</span>
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

function IconeBouclee() {
  return (
    <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-bold text-[#16784C]">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12l5 5L20 7" />
      </svg>
      Bouclée
    </span>
  )
}

function Conversation({
  ticket,
  fil,
  admins,
  reference,
  userId,
  onRetour,
  onSupprimee,
}: {
  ticket: ForumTicket
  fil: FilQuestions
  admins: Set<string>
  reference: string | null
  userId: string
  onRetour: () => void
  onSupprimee: () => void
}) {
  const filRef = useRef<HTMLDivElement>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enonce, setEnonce] = useState(false)
  const messages = fil.messages.filter((m) => m.ticket_id === ticket.id)
  const nom = pseudo(fil.auteurs.get(ticket.user_id))
  const avecEnonce = ticket.feuille_id != null && ticket.numero_exercice != null

  // Bas du fil à l'ouverture et à chaque nouveau message.
  useLayoutEffect(() => {
    const el = filRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  async function envoyer(texte: string, image: File | null): Promise<boolean> {
    setEnvoi(true)
    setErreur(null)
    const err = await fil.repondre(ticket.id, texte, image)
    setEnvoi(false)
    setErreur(err)
    return err === null
  }

  const bouclee = ticket.statut === 'ferme'
  const actions: KebabItem[] = [
    { label: ticket.epingle ? 'Désépingler' : 'Épingler', onClick: () => fil.basculerEpingle(ticket) },
    {
      label: 'Supprimer la question',
      danger: true,
      onClick: async () => {
        if (await fil.supprimerQuestion(ticket.id)) onSupprimee()
      },
    },
  ]

  // Messages groupés par jour (Paris).
  const blocs: { jour: string; date: string; messages: ForumMessage[] }[] = []
  for (const m of messages) {
    const jour = jourParis(new Date(m.created_at))
    const bloc = blocs[blocs.length - 1]
    if (bloc && bloc.jour === jour) bloc.messages.push(m)
    else blocs.push({ jour, date: m.created_at, messages: [m] })
  }
  const premier = messages[0]?.id

  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[#ECECEF] bg-white px-4">
        <button
          type="button"
          onClick={onRetour}
          aria-label="Retour aux questions"
          className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#FAFAFA] md:hidden"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <Rond nom={nom} taille={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-[#1E2233]">{nom}</p>
          {reference && <p className="truncate text-[13px] text-[#5B5D6E]">{reference}</p>}
        </div>
        {avecEnonce && (
          <button
            type="button"
            onClick={() => setEnonce((v) => !v)}
            aria-expanded={enonce}
            className={`h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-bold transition-colors ${
              enonce ? 'border-[#F3EEFD] bg-[#F3EEFD] text-[#6D28D9]' : 'border-[#ECECEF] bg-white text-[#1E2233] hover:bg-[#FAFAFA]'
            }`}
          >
            Énoncé
          </button>
        )}
        <button
          type="button"
          onClick={() => fil.basculerBoucle(ticket)}
          className={`h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-bold transition-colors ${
            bouclee
              ? 'border-[#ECECEF] bg-white text-[#1E2233] hover:bg-[#FAFAFA]'
              : 'border-[#E7F6EE] bg-[#E7F6EE] text-[#16784C] hover:opacity-90'
          }`}
        >
          {bouclee ? 'Rouvrir' : 'Boucler'}
        </button>
        <KebabMenu label="Actions de la question" items={actions} />
      </div>

      {enonce && avecEnonce && (
        <div className="defilement-fin max-h-[45%] shrink-0 overflow-y-auto border-b border-[#ECECEF] bg-white p-3">
          <ExerciceQuestion feuilleId={ticket.feuille_id!} numero={ticket.numero_exercice!} />
        </div>
      )}

      <div ref={filRef} className="defilement-fin min-h-0 flex-1 overflow-y-auto bg-[#F4F2F8] px-4 py-3 md:px-[8%]">
        {blocs.map((b) => (
          <div key={b.jour}>
            <div className="my-3 flex justify-center">
              <span className="rounded-full border border-[#ECECEF] bg-white px-3 py-1 text-xs font-semibold text-[#5B5D6E]">
                {dateSeparateur(b.date)}
              </span>
            </div>
            {b.messages.map((m) => (
              <Bulle
                key={m.id}
                message={m}
                deLEleve={m.user_id === ticket.user_id}
                auteur={m.user_id !== ticket.user_id && m.user_id !== userId ? fil.auteurs.get(m.user_id) : undefined}
                supprimable={m.id !== premier}
                onSupprimer={() => fil.supprimerMessage(m.id)}
              />
            ))}
          </div>
        ))}
        {bouclee && (
          <div className="mt-3 flex justify-center">
            <span className="rounded-full bg-[#E7F6EE] px-3 py-1 text-xs font-bold text-[#16784C]">Question bouclée</span>
          </div>
        )}
        {estARepondre(ticket, fil.messages, admins) && messages.length > 0 && (
          <div className="mt-3 flex justify-center">
            <span className="rounded-full bg-[#F3EEFD] px-3 py-1 text-xs font-bold text-[#6D28D9]">{nom} attend ta réponse</span>
          </div>
        )}
      </div>

      <Composer
        sending={envoi}
        error={erreur}
        onSend={envoyer}
        placeholder="Écrire une réponse… ($...$ pour les maths)"
      />
    </>
  )
}

function Bulle({
  message: m,
  deLEleve,
  auteur,
  supprimable,
  onSupprimer,
}: {
  message: ForumMessage
  deLEleve: boolean
  auteur: Auteur | undefined
  supprimable: boolean
  onSupprimer: () => void
}) {
  return (
    <div className={`group mb-1.5 flex items-start gap-1 ${deLEleve ? 'justify-start' : 'flex-row-reverse justify-start'}`}>
      <div
        className={`min-w-0 max-w-[75%] rounded-2xl border px-3 py-2 ${
          deLEleve ? 'rounded-bl-md border-[#ECECEF] bg-white' : 'rounded-br-md border-[#E9E0FB] bg-[#E9E0FB]'
        }`}
      >
        {auteur && <p className="text-xs font-bold text-[#6D28D9]">{pseudo(auteur)}</p>}
        {m.image_url && (
          <a href={m.image_url} target="_blank" rel="noopener noreferrer" className="mb-1 block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.image_url} alt="" className="max-h-72 rounded-xl" />
          </a>
        )}
        <div className="whitespace-pre-wrap break-words text-[15px] leading-[21px] text-[#1E2233]">
          <MathText text={m.contenu} />
        </div>
        <p className="mt-0.5 text-right text-[11px] text-[#5B5D6E]">{heure(m.created_at)}</p>
      </div>
      {supprimable && (
        <KebabMenu
          label="Actions du message"
          items={[{ label: 'Supprimer le message', danger: true, onClick: onSupprimer }]}
        />
      )}
    </div>
  )
}
