'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  chargerConversationsAction,
  envoyerReponseAction,
  marquerConversationLueAction,
  type ConversationWhatsApp,
  type MessageWhatsApp,
} from '../forum/suivi/conversationActions'
import { chargerElevesSuivisAction } from './suiviActions'

// Vue Messages de /suivi, même structure que WhatsApp Web :
// - à gauche (360 px) : recherche, puis un fil par élève (messages portant
//   eleve_id) ou par suiveur / numéro, du plus récent au plus ancien :
//   initiales, nom, aperçu (« Vous : » si sortant), heure ou jour, pastille
//   des messages reçus non lus ;
// - à droite : en-tête (initiales, nom, « Mère de Nathan B. »), fil sur fond
//   #F4F2F8 avec séparateurs de jour, bulles (sortantes à droite #E9E0FB,
//   reçues à gauche en blanc), médias ; champ « Écrire un message » (Entrée
//   envoie, Maj+Entrée va à la ligne).
// Données : actions de app/forum/suivi/conversationActions.ts, réutilisées
// telles quelles (chargement, lecture, envoi : fenêtre de 24 h vérifiée par
// le serveur, erreur affichée sous le champ). Rafraîchissement toutes les
// 30 s quand l'onglet est visible, au retour sur l'onglet et après un envoi.
// Ouverture d'un fil : ses messages reçus non lus sont marqués lus.
// Moins de 768 px : la liste, puis le fil ouvert en plein écran.

const RAFRAICHISSEMENT_MS = 30_000
const HAUTEUR_MAX_CHAMP = 140
const FUSEAU = 'Europe/Paris'

// Codes de referent.relation (copie de app/forum/suivi/ConversationView.tsx).
const RELATIONS: Record<string, string> = {
  pere: 'Père',
  mere: 'Mère',
  frere: 'Frère',
  soeur: 'Sœur',
  parrain: 'Parrain',
  marraine: 'Marraine',
  ami: 'Ami',
  oncle: 'Oncle',
  tante: 'Tante',
  coach_sport: 'Coach de sport',
  parent: 'Parent',
  autre: 'Proche',
}

// 33612345678 → « +33 6 •• •• •• 78 » ; autres pays : indicatif et 2 derniers chiffres.
function numeroMasque(t: string): string {
  if (/^33\d{9}$/.test(t)) return `+33 ${t[2]} •• •• •• ${t.slice(-2)}`
  return `+${t.slice(0, 2)} •• ${t.slice(-2)}`
}

function nomAffiche(c: ConversationWhatsApp): string {
  if (c.eleve) return [c.eleve.prenom, c.eleve.nom].filter(Boolean).join(' ') || c.eleve.pseudo || numeroMasque(c.telephone)
  return [c.suiveur?.prenom, c.suiveur?.nom].filter(Boolean).join(' ') || numeroMasque(c.telephone)
}

// « Mère de Nathan B. », « Ami d'Alice M. », « Élève », « Numéro inconnu ».
function sousTitre(c: ConversationWhatsApp, eleves: string[] | undefined): string {
  if (c.eleve) return 'Élève'
  if (!c.suiveur) return 'Numéro inconnu'
  const noms = (eleves ?? c.suiveur.eleves).join(', ')
  if (c.suiveur.relation === 'moi') return noms ? `${noms} (élève)` : 'Élève'
  const relation = RELATIONS[c.suiveur.relation ?? ''] ?? 'Suiveur'
  if (!noms) return relation
  return /^[aeiouyàâéèêëîïôöûü]/i.test(noms) ? `${relation} d'${noms}` : `${relation} de ${noms}`
}

function initiales(nom: string): string {
  if (nom.startsWith('+')) return '#'
  const mots = nom.split(/\s+/).filter(Boolean)
  return ((mots[0]?.[0] ?? '') + (mots[1]?.[0] ?? '')).toUpperCase() || '?'
}

function libelleMedia(type: string | null): string | null {
  if (!type) return null
  if (type.startsWith('image/')) return 'Photo'
  if (type.startsWith('audio/')) return 'Note vocale'
  return 'Pièce jointe'
}

function apercu(m: MessageWhatsApp): string {
  const texte = m.contenu?.trim() || libelleMedia(m.media_type) || (m.rapport_url ? 'Rapport' : '')
  return m.sens === 'sortant' ? `Vous : ${texte}` : texte
}

function nonLus(c: ConversationWhatsApp): number {
  return c.messages.filter((m) => m.sens === 'entrant' && !m.lu_le).length
}

function dernier(c: ConversationWhatsApp): MessageWhatsApp {
  return c.messages[c.messages.length - 1]
}

// Jour civil à Paris (« 2026-11-28 »), pour comparer les dates.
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

export default function VueMessages() {
  const [conversations, setConversations] = useState<ConversationWhatsApp[] | null>(null)
  const [eleves, setEleves] = useState<Record<string, string[]>>({})
  const [erreur, setErreur] = useState<string | null>(null)
  const [recherche, setRecherche] = useState('')
  const [cle, setCle] = useState<string | null>(null)
  const enCours = useRef(false)

  const recharger = useCallback(async () => {
    if (enCours.current) return
    enCours.current = true
    try {
      const [conv, suivis] = await Promise.all([chargerConversationsAction(), chargerElevesSuivisAction()])
      if (conv.erreur) setErreur(`Messages illisibles : ${conv.erreur}`)
      else {
        setErreur(null)
        setConversations(conv.conversations)
      }
      if (!suivis.erreur) setEleves(suivis.parTelephone)
    } catch {
      setErreur('Connexion impossible. Nouvel essai dans 30 s.')
    } finally {
      enCours.current = false
    }
  }, [])

  // Premier chargement, puis toutes les 30 s si l'onglet est visible, et
  // tout de suite au retour sur l'onglet.
  useEffect(() => {
    recharger()
    const minuterie = setInterval(() => {
      if (document.visibilityState === 'visible') recharger()
    }, RAFRAICHISSEMENT_MS)
    function visibilite() {
      if (document.visibilityState === 'visible') recharger()
    }
    document.addEventListener('visibilitychange', visibilite)
    return () => {
      clearInterval(minuterie)
      document.removeEventListener('visibilitychange', visibilite)
    }
  }, [recharger])

  const ouverte = conversations?.find((c) => c.cle === cle) ?? null
  const nonLusOuverte = ouverte ? nonLus(ouverte) : 0

  // Fil ouvert avec des messages reçus non lus (à l'ouverture, ou arrivés
  // depuis) : marqués lus en base, puis ici.
  useEffect(() => {
    if (!cle || nonLusOuverte === 0) return
    let annule = false
    marquerConversationLueAction(cle).then(({ lu_le, erreur: err }) => {
      if (annule) return
      if (err || !lu_le) {
        setErreur(`Lecture non enregistrée : ${err ?? 'erreur inconnue'}`)
        return
      }
      setConversations((liste) =>
        liste?.map((c) =>
          c.cle === cle
            ? { ...c, messages: c.messages.map((m) => (m.sens === 'entrant' && !m.lu_le ? { ...m, lu_le } : m)) }
            : c,
        ) ?? null,
      )
    })
    return () => {
      annule = true
    }
  }, [cle, nonLusOuverte])

  const q = recherche.trim().toLowerCase()
  const filtrees = useMemo(() => {
    const liste = conversations ?? []
    if (!q) return liste
    return liste.filter((c) =>
      `${nomAffiche(c)} ${sousTitre(c, eleves[c.telephone])} ${c.telephone}`.toLowerCase().includes(q),
    )
  }, [conversations, eleves, q])

  // Message envoyé : ajouté tout de suite, puis tout est relu.
  function envoye(m: MessageWhatsApp) {
    setConversations((liste) => {
      if (!liste) return liste
      const maj = liste.map((c) => (c.cle === cle ? { ...c, messages: [...c.messages, m] } : c))
      return maj.sort((a, b) => Date.parse(dernier(b).created_at) - Date.parse(dernier(a).created_at))
    })
    recharger()
  }

  return (
    <div className="flex h-full">
      {/* Liste des conversations */}
      <aside
        className={`h-full w-full shrink-0 flex-col border-r border-[#ECECEF] bg-white md:flex md:w-[360px] ${ouverte ? 'hidden' : 'flex'}`}
      >
        <div className="shrink-0 p-3">
          <label className="flex h-10 items-center gap-2 rounded-full border border-[#ECECEF] bg-[#FAFAFA] px-3.5">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B5D6E" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher"
              aria-label="Rechercher une conversation"
              className="min-w-0 flex-1 bg-transparent text-sm text-[#1E2233] placeholder:text-[#5B5D6E] focus:outline-none"
            />
          </label>
        </div>
        {erreur && (
          <p role="alert" className="mx-3 mb-2 text-[13px] text-[#B8472A]">
            {erreur}
          </p>
        )}
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {conversations === null && !erreur && (
            <li className="flex justify-center py-8">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
            </li>
          )}
          {conversations !== null && filtrees.length === 0 && (
            <li className="px-4 py-6 text-sm text-[#5B5D6E]">{q ? 'Aucune conversation trouvée.' : 'Aucune conversation.'}</li>
          )}
          {filtrees.map((c) => (
            <LigneConversation key={c.cle} conversation={c} active={c.cle === cle} onOuvrir={() => setCle(c.cle)} />
          ))}
        </ul>
      </aside>

      {/* Conversation ouverte */}
      <section className={`h-full min-w-0 flex-1 flex-col ${ouverte ? 'flex' : 'hidden md:flex'}`}>
        {ouverte ? (
          <Fil
            key={ouverte.cle}
            conversation={ouverte}
            sousTitre={sousTitre(ouverte, eleves[ouverte.telephone])}
            onRetour={() => setCle(null)}
            onEnvoye={envoye}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[#F4F2F8] text-sm font-semibold text-[#5B5D6E]">
            Choisis une conversation.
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

function LigneConversation({
  conversation: c,
  active,
  onOuvrir,
}: {
  conversation: ConversationWhatsApp
  active: boolean
  onOuvrir: () => void
}) {
  const nom = nomAffiche(c)
  const m = dernier(c)
  const n = nonLus(c)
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
            <span className={`shrink-0 text-xs ${n > 0 ? 'font-bold text-[#6D28D9]' : 'text-[#5B5D6E]'}`}>{dateListe(m.created_at)}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[13px] text-[#5B5D6E]">{apercu(m)}</span>
            {n > 0 && (
              <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#6D28D9] px-1.5 text-[11px] font-bold text-white">
                {n}
                <span className="sr-only"> non lu{n > 1 ? 's' : ''}</span>
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

function Fil({
  conversation: c,
  sousTitre: sous,
  onRetour,
  onEnvoye,
}: {
  conversation: ConversationWhatsApp
  sousTitre: string
  onRetour: () => void
  onEnvoye: (m: MessageWhatsApp) => void
}) {
  const nom = nomAffiche(c)
  const filRef = useRef<HTMLDivElement>(null)
  const champ = useRef<HTMLTextAreaElement>(null)
  const [texte, setTexte] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  // Bas du fil à l'ouverture et à chaque nouveau message.
  const nombre = c.messages.length
  useLayoutEffect(() => {
    const el = filRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [nombre])

  // Le champ grandit avec le texte jusqu'à HAUTEUR_MAX_CHAMP, puis défile.
  useLayoutEffect(() => {
    const el = champ.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, HAUTEUR_MAX_CHAMP)}px`
  }, [texte])

  async function envoyer() {
    const t = texte.trim()
    if (!t || envoi) return
    setEnvoi(true)
    setErreur(null)
    try {
      const { message, erreur: err } = await envoyerReponseAction(c.cle, t)
      // message non null : parti chez Twilio (même si l'enregistrement a échoué).
      if (message) {
        setTexte('')
        onEnvoye(message)
      }
      setErreur(err)
    } catch {
      setErreur('Connexion impossible : message non envoyé.')
    } finally {
      setEnvoi(false)
      requestAnimationFrame(() => champ.current?.focus())
    }
  }

  // Messages groupés par jour (Paris).
  const blocs: { jour: string; date: string; messages: MessageWhatsApp[] }[] = []
  for (const m of c.messages) {
    const jour = jourParis(new Date(m.created_at))
    const bloc = blocs[blocs.length - 1]
    if (bloc && bloc.jour === jour) bloc.messages.push(m)
    else blocs.push({ jour, date: m.created_at, messages: [m] })
  }

  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[#ECECEF] bg-white px-4">
        <button
          type="button"
          onClick={onRetour}
          aria-label="Retour aux conversations"
          className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#FAFAFA] md:hidden"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <Rond nom={nom} taille={40} />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-[#1E2233]">{nom}</p>
          <p className="truncate text-[13px] text-[#5B5D6E]">{sous}</p>
        </div>
      </div>

      <div ref={filRef} className="min-h-0 flex-1 overflow-y-auto bg-[#F4F2F8] px-4 py-3 md:px-[8%]">
        {blocs.map((b) => (
          <div key={b.jour}>
            <div className="my-3 flex justify-center">
              <span className="rounded-full border border-[#ECECEF] bg-white px-3 py-1 text-xs font-semibold text-[#5B5D6E]">
                {dateSeparateur(b.date)}
              </span>
            </div>
            {b.messages.map((m) => (
              <Bulle key={m.id} message={m} />
            ))}
          </div>
        ))}
      </div>

      <div className="shrink-0 border-t border-[#ECECEF] bg-white px-3 py-2.5">
        <div className="flex items-end gap-2">
          <textarea
            ref={champ}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                envoyer()
              }
            }}
            rows={1}
            placeholder="Écrire un message"
            aria-label="Écrire un message"
            className="min-h-[44px] flex-1 resize-none rounded-[22px] border border-[#ECECEF] bg-[#FAFAFA] px-4 py-[11px] text-[15px] leading-[20px] text-[#1E2233] placeholder:text-[#5B5D6E] focus:border-[#6D28D9] focus:outline-none"
          />
          <button
            type="button"
            onClick={envoyer}
            disabled={envoi || !texte.trim()}
            aria-label="Envoyer"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#6D28D9] text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {envoi ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            )}
          </button>
        </div>
        {erreur && (
          <p role="alert" className="mt-1.5 px-2 text-[13px] text-[#B8472A]">
            {erreur}
          </p>
        )}
      </div>
    </>
  )
}

function Bulle({ message: m }: { message: MessageWhatsApp }) {
  const sortant = m.sens === 'sortant'
  const texte = m.contenu?.trim()
  return (
    <div className={`mb-1.5 flex ${sortant ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[75%] rounded-2xl border px-3 py-2 ${
          sortant ? 'rounded-br-md border-[#E9E0FB] bg-[#E9E0FB]' : 'rounded-bl-md border-[#ECECEF] bg-white'
        }`}
      >
        {m.rapport_url && <ImageMessage url={m.rapport_url} alt="Rapport hebdomadaire" />}
        {m.media_url ? (
          <Media url={m.media_url} type={m.media_type} />
        ) : (
          m.media_type && <p className="text-[13px] italic text-[#5B5D6E]">{libelleMedia(m.media_type)} non disponible</p>
        )}
        {texte && <p className="whitespace-pre-wrap break-words text-[15px] leading-[21px] text-[#1E2233]">{texte}</p>}
        <p className="mt-0.5 text-right text-[11px] text-[#5B5D6E]">{heure(m.created_at)}</p>
      </div>
    </div>
  )
}

function ImageMessage({ url, alt }: { url: string; alt: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="mb-1 block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} className="max-h-72 rounded-xl" />
    </a>
  )
}

// Image affichée, note vocale lisible ; autre média : lien.
function Media({ url, type }: { url: string; type: string | null }) {
  if (type?.startsWith('image/')) return <ImageMessage url={url} alt="Photo reçue" />
  if (type?.startsWith('audio/')) return <audio controls src={url} className="mb-1 max-w-full" />
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mb-1 inline-flex min-h-[32px] items-center gap-1.5 text-sm font-semibold text-[#6D28D9] hover:underline"
    >
      Ouvrir la pièce jointe{type ? ` (${type.split('/')[1]?.split(';')[0]})` : ''}
    </a>
  )
}
