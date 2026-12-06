'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useForumAttente } from '../components/ForumAttenteProvider'
import MathText from '../components/MathText'
import Composer from './Composer'
import KebabMenu from './KebabMenu'
import { formatRelative } from './relativeTime'
import { TICKET_COLUMNS, titreQuestionProbleme } from './types'
import type { ForumMessage, ForumTicket } from './types'
import { friendlyTicketError } from './NouveauTicketModal'
import { colonnesPhotos, photosMessage, PhotosMessage } from './PhotosMessage'

// Fil de questions-réponses, partagé par la page d'un problème et la page
// d'une question : chargement, lecture, réponses, résolution, suppression.

export const MESSAGE_COLUMNS = 'id, ticket_id, user_id, contenu, image_url, image_urls, created_at'

type SupabaseClient = ReturnType<typeof createClient>

type Auteur = {
  id: string
  pseudo: string | null
  role: string | null
}

export function useFilQuestions({
  userId,
  cle,
  chargerTickets,
}: {
  userId: string
  isAdmin: boolean
  // Change quand les questions à afficher changent (rechargement).
  cle: string
  chargerTickets: (supabase: SupabaseClient) => PromiseLike<{ data: unknown[] | null }>
}) {
  const supabase = createClient()
  const { refresh: refreshAttente } = useForumAttente()

  const [tickets, setTickets] = useState<ForumTicket[]>([])
  const [messages, setMessages] = useState<ForumMessage[]>([])
  const [auteurs, setAuteurs] = useState<Map<string, Auteur>>(new Map())
  const [loading, setLoading] = useState(true)

  async function chargerAuteurs(ids: string[]) {
    const manquants = Array.from(new Set(ids)).filter((id) => !auteurs.has(id))
    if (manquants.length === 0) return
    const { data } = await supabase.from('profil_public').select('id, pseudo, role').in('id', manquants)
    setAuteurs((prev) => {
      const next = new Map(prev)
      ;((data ?? []) as Auteur[]).forEach((a) => next.set(a.id, a))
      return next
    })
  }

  // Lecture enregistrée (forum_lecture, lu_le imposé par trigger) puis
  // pastilles recalculées. Échec silencieux, comme dans Conversation.
  async function marquerLus(ticketIds: string[]) {
    if (ticketIds.length === 0) return
    await supabase.from('forum_lecture').upsert(
      ticketIds.map((id) => ({ user_id: userId, ticket_id: id, lu_le: new Date().toISOString() })),
      { onConflict: 'user_id,ticket_id' }
    )
    refreshAttente()
  }

  useEffect(() => {
    let cancelled = false
    // Rechargement (autre exercice) : envoi bloqué tant que les questions de
    // l'exercice affiché ne sont pas chargées (sinon « ma question » pourrait
    // être celle de l'exercice précédent).
    setLoading(true)
    async function charger() {
      const { data } = await chargerTickets(supabase)
      const rows = (data ?? []) as ForumTicket[]
      const ids = rows.map((t) => t.id)
      const { data: msgs } = ids.length
        ? await supabase.from('forum_messages').select(MESSAGE_COLUMNS).in('ticket_id', ids).order('created_at', { ascending: true })
        : { data: [] }
      if (cancelled) return
      const messagesCharges = (msgs ?? []) as ForumMessage[]
      setTickets(rows)
      setMessages(messagesCharges)
      await chargerAuteurs([...rows.map((t) => t.user_id), ...messagesCharges.map((m) => m.user_id)])
      if (cancelled) return
      setLoading(false)
      // Ouvrir la page marque ses questions comme lues.
      marquerLus(ids)
    }
    charger()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])

  // Téléversement en parallèle ; l'index évite deux noms identiques dans la
  // même milliseconde. URLs dans l'ordre des fichiers.
  async function televerserImages(ticketId: string, images: File[]): Promise<string[]> {
    const debut = Date.now()
    return Promise.all(
      images.map(async (image, i) => {
        const ext = image.name.split('.').pop()
        const path = `${ticketId}/${userId}-${debut}-${i}.${ext}`
        const { error } = await supabase.storage.from('forum-images').upload(path, image)
        if (error) throw new Error(error.message)
        return supabase.storage.from('forum-images').getPublicUrl(path).data.publicUrl
      })
    )
  }

  // Question créée ailleurs (bloc « Bloqué ? ») : ajoutée en tête du fil.
  function ajouterQuestion(ticket: ForumTicket, message: ForumMessage) {
    setTickets((prev) => [ticket, ...prev])
    setMessages((prev) => [...prev, message])
    chargerAuteurs([userId])
    marquerLus([ticket.id])
  }

  async function repondre(ticketId: string, texte: string, images: File[]): Promise<string | null> {
    let urls: string[]
    try {
      urls = await televerserImages(ticketId, images)
    } catch (e) {
      return (e as Error).message
    }
    const { data: message, error } = await supabase
      .from('forum_messages')
      .insert({ ticket_id: ticketId, user_id: userId, contenu: texte, ...colonnesPhotos(urls) })
      .select(MESSAGE_COLUMNS)
      .single()
    if (error || !message) return error?.message ?? "Erreur lors de l'envoi du message."
    setMessages((prev) => [...prev, message as ForumMessage])
    chargerAuteurs([userId])
    marquerLus([ticketId])
    return null
  }


  // Renvoie true si la question a été supprimée.
  async function supprimerQuestion(ticketId: string): Promise<boolean> {
    if (!confirm('Supprimer cette question et toutes ses réponses ? Cette action est irréversible.')) return false
    const { error } = await supabase.from('forum_tickets').delete().eq('id', ticketId)
    if (error) {
      alert('Erreur : ' + error.message)
      return false
    }
    setTickets((prev) => prev.filter((t) => t.id !== ticketId))
    setMessages((prev) => prev.filter((m) => m.ticket_id !== ticketId))
    refreshAttente()
    return true
  }

  // Épinglage (FAQ, admin) : le trigger sur forum_tickets refuse ce changement
  // à un non-admin (code P0001). .select('id') : 0 ligne = refus de la RLS.
  async function basculerEpingle(ticket: ForumTicket) {
    const epingle = !ticket.epingle
    const { data, error } = await supabase.from('forum_tickets').update({ epingle }).eq('id', ticket.id).select('id')
    if (error || !data || data.length === 0) {
      alert(
        error?.code === 'P0001' || !error
          ? 'Seul un admin peut épingler ou désépingler une question.'
          : 'Erreur : ' + error.message
      )
      return
    }
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, epingle } : t)))
  }

  // Boucler / rouvrir une question (statut 'ferme' / 'ouvert') : une question
  // bouclée n'est plus « à répondre » (lib/forum/sansReponse.ts).
  // .select('id') : 0 ligne = refus de la RLS (auteur ou admin seulement).
  async function basculerBoucle(ticket: ForumTicket) {
    const statut = ticket.statut === 'ferme' ? 'ouvert' : 'ferme'
    const { data, error } = await supabase.from('forum_tickets').update({ statut }).eq('id', ticket.id).select('id')
    if (error || !data || data.length === 0) {
      alert('Erreur : ' + (error?.message ?? 'modification refusée.'))
      return
    }
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, statut } : t)))
    refreshAttente()
  }

  async function supprimerMessage(messageId: string) {
    if (!confirm('Supprimer ce message ?')) return
    const precedent = messages
    setMessages((prev) => prev.filter((m) => m.id !== messageId))
    const { error } = await supabase.from('forum_messages').delete().eq('id', messageId)
    if (error) {
      setMessages(precedent)
      alert('Erreur : ' + error.message)
    }
  }

  return {
    supabase,
    tickets,
    messages,
    auteurs,
    loading,
    televerserImages,
    ajouterQuestion,
    repondre,
    supprimerQuestion,
    supprimerMessage,
    basculerEpingle,
    basculerBoucle,
  }
}

export type FilQuestions = ReturnType<typeof useFilQuestions>

// Question sur un problème (page du problème, volet Forum de l'énoncé
// flottant) : sujet Problème, feuille + numéro automatiques, titre
// « <feuille> · n° <numero> », puis premier message (texte + image).
// Renvoie un message d'erreur ou null.
export async function poserQuestionProbleme(
  fil: FilQuestions,
  { feuilleId, feuilleTitre, numero, userId }: { feuilleId: string; feuilleTitre: string; numero: number; userId: string },
  texte: string,
  images: File[]
): Promise<string | null> {
  const { supabase } = fil
  const { data: ticket, error: ticketError } = await supabase
    .from('forum_tickets')
    .insert({
      topic_id: null,
      sujet: 'probleme',
      feuille_id: feuilleId,
      numero_exercice: numero,
      script_id: null,
      user_id: userId,
      titre: titreQuestionProbleme(feuilleTitre, numero),
    })
    .select(TICKET_COLUMNS)
    .single()
  if (ticketError || !ticket) return friendlyTicketError(ticketError?.message)

  let urls: string[]
  try {
    urls = await fil.televerserImages(ticket.id, images)
  } catch (e) {
    return (e as Error).message
  }

  const { data: message, error: messageError } = await supabase
    .from('forum_messages')
    .insert({ ticket_id: ticket.id, user_id: userId, contenu: texte, ...colonnesPhotos(urls) })
    .select(MESSAGE_COLUMNS)
    .single()
  if (messageError || !message) return messageError?.message ?? "Erreur lors de l'envoi de la question."

  fil.ajouterQuestion(ticket as ForumTicket, message as ForumMessage)
  return null
}

function nomAffiche(auteur: Auteur | undefined, estMoi: boolean): string {
  if (estMoi) return 'Toi'
  return auteur?.pseudo?.trim() || '—'
}

function initiales(auteur: Auteur | undefined): string {
  return auteur?.pseudo?.trim().slice(0, 2).toUpperCase() || '?'
}

// Avatar à initiales : 36 px (question) ou 32 px (réponse) ; fond accent
// plein et lettres blanches pour l'admin.
function Pastille({ auteur, taille }: { auteur: Auteur | undefined; taille: 'grand' | 'petit' }) {
  const admin = auteur?.role === 'admin'
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${
        admin ? 'bg-accent text-white' : 'bg-accent/10 text-accent'
      } ${taille === 'grand' ? 'h-9 w-9 text-xs' : 'h-8 w-8 text-[11px]'}`}
    >
      {initiales(auteur)}
    </span>
  )
}

function Contenu({ message }: { message: ForumMessage }) {
  return (
    <>
      <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">
        <MathText text={message.contenu} />
      </div>
      <PhotosMessage
        urls={photosMessage(message)}
        className="mt-2"
        imageClassName="max-h-72 rounded-lg border border-border object-contain"
      />
    </>
  )
}

// Une question et ses réponses. Le premier message est le texte de la
// question ; les suivants sont les réponses, décalées de 48 px.
export function FilQuestion({
  ticket,
  fil,
  userId,
  isAdmin,
  onSupprimee,
  nomProf = false,
}: {
  ticket: ForumTicket
  fil: FilQuestions
  userId: string
  isAdmin: boolean
  // Après suppression de la question (page d'une question : retour au forum).
  onSupprimee?: () => void
  // Écran Exercice : réponse d'un admin signée « Vincent · prof » (petit,
  // gris) au lieu du pseudo et du badge PROF.
  nomProf?: boolean
}) {
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const [question, ...reponses] = fil.messages.filter((m) => m.ticket_id === ticket.id)
  const auteur = fil.auteurs.get(ticket.user_id)
  const estAuteur = ticket.user_id === userId

  async function envoyer(texte: string, images: File[]): Promise<boolean> {
    setEnvoi(true)
    setErreur(null)
    const err = await fil.repondre(ticket.id, texte, images)
    setEnvoi(false)
    setErreur(err)
    return err === null
  }

  async function supprimer() {
    if (await fil.supprimerQuestion(ticket.id)) onSupprimee?.()
  }

  return (
    <article className="space-y-4 rounded-[14px] border border-border bg-surface p-5">
      <div className="flex items-center gap-3">
        <Pastille auteur={auteur} taille="grand" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-text-primary">{nomAffiche(auteur, estAuteur)}</p>
          <p className="text-xs text-text-muted">{formatRelative(ticket.created_at)}</p>
        </div>
        {(estAuteur || isAdmin) && (
          <KebabMenu
            label="Actions de la question"
            items={[
              // Questions de la FAQ (Méthode, Application) : épinglage par l'admin.
              ...(isAdmin && (ticket.sujet === 'methode' || ticket.sujet === 'application')
                ? [{ label: ticket.epingle ? 'Désépingler' : 'Épingler', onClick: () => fil.basculerEpingle(ticket) }]
                : []),
              { label: 'Supprimer la question', danger: true, onClick: supprimer },
            ]}
          />
        )}
      </div>

      {question && <Contenu message={question} />}

      {reponses.length > 0 && (
        <div className="space-y-3">
          {reponses.map((m) => {
            const a = fil.auteurs.get(m.user_id)
            const estMoi = m.user_id === userId
            return (
              <div key={m.id} className="ml-12 space-y-2 rounded-xl bg-bg p-4">
                <div className="flex items-center gap-2">
                  <Pastille auteur={a} taille="petit" />
                  {nomProf && !estMoi && a?.role === 'admin' ? (
                    <span className="truncate text-sm font-bold text-text-primary">
                      Vincent <span className="text-xs font-semibold text-text-muted">· prof</span>
                    </span>
                  ) : (
                    <>
                      <span className="truncate text-sm font-bold text-text-primary">{nomAffiche(a, estMoi)}</span>
                      {a?.role === 'admin' && (
                        <span className="shrink-0 rounded bg-accent/10 px-1.5 py-0.5 text-[11px] font-bold text-accent">PROF</span>
                      )}
                    </>
                  )}
                  <span className="shrink-0 text-xs text-text-muted">{formatRelative(m.created_at)}</span>
                  {(estMoi || isAdmin) && (
                    <span className="ml-auto">
                      <KebabMenu
                        label="Actions du message"
                        buttonClassName="h-7 w-7"
                        items={[{ label: 'Supprimer le message', danger: true, onClick: () => fil.supprimerMessage(m.id) }]}
                      />
                    </span>
                  )}
                </div>
                <Contenu message={m} />
              </div>
            )
          })}
        </div>
      )}

      <Composer sending={envoi} error={erreur} onSend={envoyer} placeholder="Répondre…" variante="fil" />
    </article>
  )
}
