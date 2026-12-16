'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Avatar from '../Avatar'
import PastilleCompteur from '../PastilleCompteur'
import { useFilContexte } from '../FilProvider'
import { cleBloc, nonLusParExercice } from '@/lib/fil/regles'
import { useBarreExercice } from './BarreExerciceProvider'
import { APP_STORE_URL } from '@/lib/appStore'
import { formatDuree, grouperHistorique, titreExercice, type LigneHistorique } from './donnees'

// Contenu de la barre latérale de l'écran Exercice (en test), sous les
// pages : recherche (locale), historique en trois groupes (EN COURS, CETTE
// SEMAINE, PLUS ANCIEN), chargé par pages de 50 au défilement ; en bas, le
// compte et son menu, posé au-dessus de la ligne du compte. Port de
// monstro-expo components/exercice/ContenuBarre.tsx.
// Une ligne EN COURS ouvre « / » ; une ligne terminée, « /?lecture=<id> ».
// onChoisir : appelé à chaque lien suivi (ferme le tiroir sous 900 px).
// Au-dessus du compte : « Télécharger l'app », QR code dans une petite
// fenêtre (remplace le bandeau, masqué sur cet écran).
// Conversations (FilProvider actif, drapeau CONVERSATIONS) : point violet sur
// les lignes dont l'exercice a une réponse de Vincent non lue, à côté de la
// pastille de l'état (réussi, échoué…).

const GRIS_TITRE = '#5B5D6E'
const VERT = '#16784C'
const VERT_FOND = '#E7F6EE'
const ROUGE = '#B8472A'
const ROUGE_FOND = '#FDEEE9'

// QR code chargé à l'ouverture de « Télécharger l'app ».
const QrApp = dynamic(() => import('./QrApp'), {
  ssr: false,
  loading: () => <span className="block h-[140px] w-[140px]" />,
})

// Distance au bas de la liste (px) à partir de laquelle la page suivante est lue.
const SEUIL_SUITE = 200

export default function ContenuBarre({
  isAdmin,
  enAttente,
  onChoisir,
}: {
  isAdmin: boolean
  // Questions en attente (ForumAttenteProvider) : pastille sur « Questions
  // en attente », point rouge sur l'avatar.
  enAttente: number
  onChoisir: () => void
}) {
  const router = useRouter()
  const { profil, parcours, objectif, lignes, chargement, fin, erreur, chargerSuite, idAffiche } = useBarreExercice()
  const [recherche, setRecherche] = useState('')
  const [menu, setMenu] = useState(false)
  const [qr, setQr] = useState(false)
  const compteRef = useRef<HTMLDivElement>(null)
  const boutonCompte = useRef<HTMLButtonElement>(null)
  const appRef = useRef<HTMLDivElement>(null)
  const boutonApp = useRef<HTMLButtonElement>(null)

  // Fenêtre du QR code : fermée au clic extérieur et avec Échap.
  useEffect(() => {
    if (!qr) return
    function clic(e: MouseEvent) {
      if (appRef.current && !appRef.current.contains(e.target as Node)) setQr(false)
    }
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setQr(false)
        boutonApp.current?.focus()
      }
    }
    document.addEventListener('mousedown', clic)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', clic)
      document.removeEventListener('keydown', touche)
    }
  }, [qr])

  // Menu du compte : fermé au clic extérieur (hors ligne du compte, qui le
  // referme elle-même) et avec Échap.
  useEffect(() => {
    if (!menu) return
    function clic(e: MouseEvent) {
      if (compteRef.current && !compteRef.current.contains(e.target as Node)) setMenu(false)
    }
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenu(false)
        boutonCompte.current?.focus()
      }
    }
    document.addEventListener('mousedown', clic)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', clic)
      document.removeEventListener('keydown', touche)
    }
  }, [menu])

  // Exercices (feuille:numéro) avec une réponse non lue ; vide hors drapeau.
  const fil = useFilContexte()
  const nonLus = useMemo(
    () => (fil.actif && fil.eleveId ? nonLusParExercice(fil.messages, fil.eleveId) : new Map<string, number>()),
    [fil.actif, fil.eleveId, fil.messages],
  )

  const q = recherche.trim().toLowerCase()
  const groupes = useMemo(() => {
    const filtrees = q
      ? lignes.filter((l) =>
          `${l.titreFeuille} ${l.exo} ${titreExercice(parcours, l.feuilleId, l.exo)}`.toLowerCase().includes(q),
        )
      : lignes
    return grouperHistorique(filtrees)
  }, [lignes, q, parcours])

  function defilement(e: React.UIEvent<HTMLDivElement>) {
    if (q || fin) return
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - SEUIL_SUITE) chargerSuite()
  }

  function choisir() {
    setMenu(false)
    onChoisir()
  }

  async function deconnexion() {
    choisir()
    await createClient().auth.signOut()
    router.push('/login')
    router.refresh()
  }

  // Questions en attente (admin) en tête ; Aide (FAQ du Forum) entre Agora et Admin.
  const liensCompte: { libelle: string; href: string; pastille?: boolean }[] = [
    ...(isAdmin ? [{ libelle: 'Questions en attente', href: '/forum', pastille: true }] : []),
    { libelle: 'Profil', href: '/profil' },
    { libelle: 'Tableau de bord', href: '/dashboard' },
    { libelle: 'Agora', href: '/agora' },
    { libelle: 'Aide', href: '/forum/faq' },
    ...(isAdmin ? [{ libelle: 'Admin', href: '/admin' }] : []),
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Recherche */}
      <label className="mx-3 mb-1 mt-3 flex min-h-[44px] items-center gap-2 rounded-xl border border-[#ECECEF] bg-[#FAFAFA] px-3">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un exercice"
          aria-label="Rechercher un exercice"
          autoComplete="off"
          className="min-h-[44px] min-w-0 flex-1 bg-transparent text-[15px] text-[#1E2233] placeholder:text-[#6B6D80] focus:outline-none"
        />
      </label>

      {/* Historique */}
      <div className="defilement-fin min-h-0 flex-1 overflow-y-auto" onScroll={defilement}>
        {groupes.map((g) => (
          <section key={g.titre}>
            <h2
              className="px-4 pb-1.5 pt-4 text-[11px] font-extrabold tracking-[0.06em]"
              style={{ color: GRIS_TITRE }}
            >
              {g.titre}
            </h2>
            <ul>
              {g.lignes.map((l) => (
                <li key={l.id}>
                  <Ligne
                    ligne={l}
                    titre={titreExercice(parcours, l.feuilleId, l.exo)}
                    affichee={l.id === idAffiche}
                    reponseNonLue={(nonLus.get(cleBloc(l.feuilleId, l.exo)) ?? 0) > 0}
                    onChoisir={choisir}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!chargement && groupes.length === 0 && (
          <p className="px-4 pt-6 text-sm text-[#6B6D80]">
            {q ? 'Aucun exercice trouvé.' : 'Aucun entraînement pour l’instant.'}
          </p>
        )}
        {chargement && (
          <div className="flex justify-center py-4" aria-label="Chargement">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
          </div>
        )}
        {erreur && <p className="px-4 py-2 text-[13px] text-danger">{erreur}</p>}
      </div>

      {/* Télécharger l'app : QR code au-dessus de la ligne */}
      <div ref={appRef} className="relative border-t border-[#ECECEF] px-2 pt-1.5">
        {qr && (
          <div
            role="dialog"
            aria-label="Télécharger l’app Monstro"
            className="absolute inset-x-2 bottom-full z-10 mb-2 flex flex-col items-center rounded-2xl border border-[#ECECEF] bg-white px-4 pb-4 pt-5 text-center shadow-[0_12px_32px_rgba(30,34,51,0.14)]"
          >
            <QrApp url={APP_STORE_URL} />
            <p className="mt-3 text-sm font-extrabold text-[#1E2233]">Scanne avec ton iPhone</p>
            <a
              href={APP_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-[36px] items-center text-[13px] font-semibold text-[#6D28D9] hover:underline"
            >
              Ouvrir l’App Store
            </a>
          </div>
        )}
        <button
          ref={boutonApp}
          type="button"
          onClick={() => setQr((o) => !o)}
          aria-expanded={qr}
          className="flex min-h-[36px] w-full items-center gap-2 rounded-[10px] px-2.5 text-left text-[13px] font-semibold text-[#6B6D80] hover:bg-[#EEEEF1] hover:text-[#1E2233]"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
            <path d="M11 18.5h2" />
          </svg>
          Télécharger l’app
        </button>
      </div>

      {/* Compte */}
      <div ref={compteRef} className="relative px-2 pb-[calc(8px+env(safe-area-inset-bottom))] pt-1">
        {menu && (
          <ul
            role="menu"
            className="absolute inset-x-4 bottom-full z-10 mb-2 rounded-2xl border border-[#ECECEF] bg-white py-1.5 shadow-[0_12px_32px_rgba(30,34,51,0.14)]"
          >
            {liensCompte.map((l) => (
              <li key={l.href} role="none">
                <Link
                  href={l.href}
                  role="menuitem"
                  onClick={choisir}
                  className="flex min-h-[44px] items-center justify-between gap-2 px-4 text-[15px] font-semibold text-[#1E2233] hover:bg-[#F4F4F6]"
                >
                  {l.libelle}
                  {l.pastille && <PastilleCompteur count={enAttente} />}
                </Link>
              </li>
            ))}
            <li role="none" className="my-1 h-px bg-[#ECECEF]" />
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={deconnexion}
                className="flex min-h-[44px] w-full items-center px-4 text-left text-[15px] font-semibold hover:bg-[#F4F4F6]"
                style={{ color: ROUGE }}
              >
                Se déconnecter
              </button>
            </li>
          </ul>
        )}
        <button
          ref={boutonCompte}
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-haspopup="menu"
          aria-expanded={menu}
          aria-label={`Compte de ${profil.pseudo}`}
          className="flex min-h-[52px] w-full items-center gap-2.5 rounded-[10px] px-2 text-left hover:bg-[#EEEEF1]"
        >
          <span className="relative shrink-0">
            <Avatar
              url={profil.avatarUrl}
              pseudo={profil.pseudo.trim() || '?'}
              size={36}
              fallbackClassName="bg-[#F3EEFD] font-extrabold text-[#6D28D9]"
            />
            {enAttente > 0 && (
              <span className="absolute -right-px -top-px h-2.5 w-2.5 rounded-full border-2 border-white bg-danger">
                <span className="sr-only">Questions en attente</span>
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-extrabold text-[#1E2233]">{profil.pseudo}</span>
            {objectif && <span className="block truncate text-xs text-[#6B6D80]">{objectif}</span>}
          </span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
          </svg>
        </button>
      </div>
    </div>
  )
}

function Ligne({
  ligne,
  titre,
  affichee,
  reponseNonLue = false,
  onChoisir,
}: {
  ligne: LigneHistorique
  titre: string
  affichee: boolean
  // Réponse de Vincent non lue sur cet exercice (Conversations).
  reponseNonLue?: boolean
  onChoisir: () => void
}) {
  // Durée et erreurs en premier, abrégées (« 25 min · 5 err. »), la feuille
  // ensuite : c'est elle qui est coupée si la place manque.
  const morceaux = [
    ligne.minutes !== null ? formatDuree(ligne.minutes) : null,
    ligne.erreurs !== null ? `${ligne.erreurs} err.` : null,
    ligne.titreFeuille,
  ].filter((m): m is string => !!m)

  return (
    <Link
      href={ligne.etat === 'en_cours' ? '/' : `/?lecture=${ligne.id}`}
      onClick={onChoisir}
      aria-current={affichee ? 'true' : undefined}
      className={`mx-2 flex min-h-[56px] items-center gap-2.5 rounded-[10px] px-2 py-2 ${
        affichee ? 'bg-[#F3EEFD]' : 'hover:bg-[#EEEEF1]'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold text-[#1E2233]">{titre}</span>
        <span className="mt-px block truncate text-xs text-[#6B6D80]">{morceaux.join(' · ')}</span>
      </span>
      {reponseNonLue && (
        <span className="h-2 w-2 shrink-0 rounded-full bg-[#6D28D9]" title="Réponse de Vincent non lue">
          <span className="sr-only">Réponse de Vincent non lue</span>
        </span>
      )}
      <Pastille etat={ligne.etat} />
    </Link>
  )
}

function Pastille({ etat }: { etat: LigneHistorique['etat'] }) {
  if (etat === 'en_cours') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center" title="En cours">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: VERT }} />
        <span className="sr-only">En cours</span>
      </span>
    )
  }
  if (etat === 'reussi') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: VERT_FOND }} title="Réussi">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={VERT} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12l5 5 9-10" />
        </svg>
        <span className="sr-only">Réussi</span>
      </span>
    )
  }
  if (etat === 'echoue') {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: ROUGE_FOND }} title="Échoué">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={ROUGE} strokeWidth="3" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
        <span className="sr-only">Échoué</span>
      </span>
    )
  }
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center" title="Terminé">
      <span className="h-2 w-2 rounded-full bg-[#C9CAD3]" />
      <span className="sr-only">Terminé</span>
    </span>
  )
}
