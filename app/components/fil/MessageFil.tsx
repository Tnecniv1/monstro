'use client'

import type { ReactNode } from 'react'
import MathText from '../MathText'
import { PhotosMessage } from '../../forum/PhotosMessage'
import { messageVuParVincent } from '@/lib/fil/regles'
import type { MessageFil as Message } from '@/lib/fil/types'

// Bulles des Conversations (ACT-127), réutilisées par l'écran Exercice, la
// page Conversations et l'admin :
// - les miens à droite (fond violet de l'app, texte blanc) ; ceux de l'autre
//   à gauche (fond gris neutre), avec son nom au-dessus si nom est fourni ;
// - texte avec LaTeX (MathText), photos (PhotosMessage) ;
// - heure discrète sous le dernier message d'une série du même auteur ;
//   message pas encore confirmé : « Envoi… » ; en échec : « Non envoyé ·
//   Réessayer » ; publié : « Publié sous l'exercice ».
// - admin : avant (case à cocher de la publication, à gauche) et outils
//   (« Retirer », menu ⋮), sur la ligne sous la bulle.

const VIOLET = '#6D28D9'
const FUSEAU = 'Europe/Paris'

// Affiché sous le message juste après un envoi (écran Exercice, Conversations).
export const TEXTE_DELAI_REPONSE = 'Vincent te répond en général avant demain 12h. Tu peux passer à la suite.'

function jourParis(d: Date): string {
  return d.toLocaleDateString('fr-CA', { timeZone: FUSEAU })
}

// « 14:32 » aujourd'hui, sinon « 12 déc. · 14:32 ».
export function heureMessage(iso: string): string {
  const d = new Date(iso)
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: FUSEAU })
  if (jourParis(d) === jourParis(new Date())) return heure
  const jour = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: FUSEAU })
  return `${jour} · ${heure}`
}

// Date courte du dernier message d'un bloc replié : heure aujourd'hui,
// « hier », sinon « 12 déc. ».
export function dateCourte(iso: string): string {
  const d = new Date(iso)
  const jour = jourParis(d)
  if (jour === jourParis(new Date())) return heureMessage(iso)
  if (jour === jourParis(new Date(Date.now() - 86_400_000))) return 'hier'
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: FUSEAU })
}

export default function MessageFil({
  message: m,
  mien,
  nom,
  avecHeure = true,
  refLu,
  onReessayer,
  avant,
  outils,
}: {
  message: Message
  mien: boolean
  // Nom affiché au-dessus d'une bulle de l'autre (« Vincent », pseudo…).
  nom?: string
  avecHeure?: boolean
  // Observation « lu quand visible » (useMarquerLuQuandVisible).
  refLu?: (el: Element | null) => void
  onReessayer?: () => void
  avant?: ReactNode
  outils?: ReactNode
}) {
  const pied =
    m.envoi === 'en_cours'
      ? 'Envoi…'
      : m.envoi === 'erreur'
        ? null
        : avecHeure
          ? [heureMessage(m.createdAt), m.publieAt ? 'Publié sous l’exercice' : null].filter(Boolean).join(' · ')
          : m.publieAt
            ? 'Publié sous l’exercice'
            : null

  const message = (
    <div ref={refLu} className={`flex min-w-0 flex-1 flex-col ${mien ? 'items-end' : 'items-start'}`}>
      {nom && !mien && <p className="mb-0.5 px-1 text-xs font-bold text-[#6B6D80]">{nom}</p>}
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${mien ? 'rounded-br-md text-white' : 'rounded-bl-md bg-[#EEEEF1] text-[#1E2233]'} ${
          m.envoi === 'en_cours' ? 'opacity-70' : ''
        }`}
        style={mien ? { background: VIOLET } : undefined}
      >
        {m.contenu && (
          <div className="whitespace-pre-wrap break-words text-[15px] leading-[22px]">
            <MathText text={m.contenu} />
          </div>
        )}
        <PhotosMessage urls={m.imageUrls} className={m.contenu ? 'mt-2' : ''} imageClassName="max-h-72 rounded-xl" />
        {m.envoi !== 'envoye' && !!m.nbPhotosEnAttente && (
          <p className="mt-1 text-xs opacity-80">
            {m.nbPhotosEnAttente === 1 ? '1 photo' : `${m.nbPhotosEnAttente} photos`}
          </p>
        )}
      </div>
      {m.envoi === 'erreur' ? (
        <p className="mt-1 px-1 text-xs text-danger">
          Non envoyé
          {onReessayer && (
            <>
              {' · '}
              <button type="button" onClick={onReessayer} className="font-bold underline">
                Réessayer
              </button>
            </>
          )}
        </p>
      ) : (
        (pied || outils) && (
          <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-[#8A8B9B]">
            {pied && <span>{pied}</span>}
            {outils}
          </div>
        )
      )}
    </div>
  )

  if (!avant) return message
  return (
    <div className="flex items-start gap-2">
      <div className="shrink-0 pt-2">{avant}</div>
      {message}
    </div>
  )
}

// Liste de bulles : heure sous le dernier message d'une série du même auteur
// (ou avant un écart de plus de 10 minutes) ; espacement réduit dans une série.
// Chaque message porte data-message-id (défilement jusqu'à un message).
// afficherVu (côté élève) : « Vu par Vincent » sous le dernier message de
// l'élève s'il a été vu et qu'aucune réponse de Vincent ne le suit.
export function ListeMessagesFil({
  messages,
  moiId,
  nomDe,
  refLu,
  onReessayer,
  extra,
  afficherVu = false,
}: {
  messages: Message[]
  moiId: string
  nomDe?: (m: Message) => string | undefined
  // Ref d'observation pour un message (non lu des autres), sinon undefined.
  refLu?: (m: Message) => ((el: Element | null) => void) | undefined
  onReessayer?: (m: Message) => void
  // Admin : case à cocher (avant) et outils sous la bulle, par message.
  extra?: (m: Message) => { avant?: ReactNode; outils?: ReactNode } | undefined
  afficherVu?: boolean
}) {
  const idVu = afficherVu ? messageVuParVincent(messages) : null
  return (
    <div className="flex flex-col">
      {messages.map((m, i) => {
        const suivant = messages[i + 1]
        const precedent = messages[i - 1]
        const finSerie =
          !suivant ||
          suivant.auteurId !== m.auteurId ||
          Date.parse(suivant.createdAt) - Date.parse(m.createdAt) > 10 * 60_000
        const debutSerie = !precedent || precedent.auteurId !== m.auteurId
        const x = extra?.(m)
        return (
          <div key={m.id} data-message-id={m.id} className={i === 0 ? '' : debutSerie ? 'mt-3' : 'mt-1'}>
            <MessageFil
              message={m}
              mien={m.auteurId === moiId}
              nom={debutSerie ? nomDe?.(m) : undefined}
              avecHeure={finSerie}
              refLu={refLu?.(m)}
              onReessayer={onReessayer ? () => onReessayer(m) : undefined}
              avant={x?.avant}
              outils={x?.outils}
            />
            {m.id === idVu && <p className="mt-0.5 px-1 text-right text-[11px] text-[#8A8B9B]">Vu par Vincent</p>}
          </div>
        )
      })}
    </div>
  )
}
