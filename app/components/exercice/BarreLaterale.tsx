'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { voitConversations } from '@/lib/featureFlags'
import { useFilContexte } from '../FilProvider'
import { useForumAttente } from '../ForumAttenteProvider'
import { useBarreExercice } from './BarreExerciceProvider'
import ContenuBarre from './ContenuBarre'

// Barre latérale de l'écran Exercice (en test, lib/featureFlags.ts), à la
// place de la barre d'onglets du bas (AvecBarreOnglets). Port de la barre
// fixe du grand écran de monstro-expo (components/exercice/BarreFixe.tsx) :
// 260 px, fond #F4F4F6, bordure droite #ECECEF ; « MONSTRO » et l'icône pour
// la replier, les 4 pages (Exercice, Parcours, Bibliothèque, Classement),
// puis ContenuBarre (recherche, historique, compte).
// Drapeau CONVERSATIONS (lib/featureFlags.ts) : entrée « Conversations » sous
// Classement, avec le nombre de réponses de Vincent non lues (FilProvider,
// activé ici pour que le compteur soit juste sur toutes les pages) ; pour un
// élève, le point du ☰ suit ces non lus et celui de l'avatar disparaît
// (l'admin garde « Questions en attente » du forum).
// Largeur gérée en CSS (écran « grand » = 900 px, tailwind.config.ts) :
// - ≥ 900 px : barre fixe à gauche, collée en haut sur toute la hauteur ;
//   repliée, un ☰ en surimpression en haut à gauche du contenu la rouvre ;
// - < 900 px : ☰ en surimpression, qui ouvre la barre en tiroir par-dessus
//   le contenu, glissé depuis la gauche (fermé par le fond, Échap, un lien
//   suivi, ou en le glissant vers la gauche).

export const LARGEUR_BARRE = 260

type Page = { href: string; libelle: string; d: string }

const CONVERSATIONS: Page = {
  href: '/conversations',
  libelle: 'Conversations',
  d: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z',
}

const PAGES: Page[] = [
  { href: '/', libelle: 'Exercice', d: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z' },
  {
    href: '/parcours',
    libelle: 'Parcours',
    d: 'M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 17h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6',
  },
  { href: '/bibliotheque', libelle: 'Bibliothèque', d: 'M4 4h6v16H4zM14 4l5 1-3 15-5-1z' },
  {
    href: '/classement',
    libelle: 'Classement',
    d: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4',
  },
]

function estActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(`${href}/`)
}

export default function BarreLaterale({
  userId,
  isAdmin,
  afficherClassement,
}: {
  userId: string
  isAdmin: boolean
  // Même règle que la barre d'onglets : absent pour un élève confidentiel.
  afficherClassement: boolean
}) {
  const pathname = usePathname()
  const { count: enAttente } = useForumAttente()
  const conversations = voitConversations(userId, isAdmin ? 'admin' : null)
  const fil = useFilContexte()
  const { activer: activerFil } = fil
  useEffect(() => {
    if (conversations) activerFil(userId, isAdmin ? 'admin' : null)
  }, [conversations, activerFil, userId, isAdmin])
  const nonLusConversations = conversations ? fil.nonLus : 0
  // Point du ☰ : Conversations non lues pour un élève du drapeau, sinon
  // questions du forum en attente (comportement d'avant).
  const pointMenu = conversations && !isAdmin ? nonLusConversations > 0 : enAttente > 0
  const { activer, repliee, setRepliee } = useBarreExercice()
  // Tiroir ouvert (sous 900 px seulement).
  const [tiroir, setTiroir] = useState(false)
  // Fermeture animée (fond, Échap, bouton, glissement) ; un lien suivi ferme
  // tout de suite (la page change).
  const fermerTiroir = useRef<() => void>(() => setTiroir(false))

  useEffect(() => {
    activer(userId)
  }, [activer, userId])

  // Changement de page : tiroir fermé.
  useEffect(() => {
    setTiroir(false)
  }, [pathname])

  // Tiroir fermé par Échap, et quand la fenêtre passe à 900 px ou plus (la
  // barre fixe, ou le ☰ si elle est repliée, prend le relais).
  useEffect(() => {
    if (!tiroir) return
    const grand = window.matchMedia('(min-width: 900px)')
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape') fermerTiroir.current()
    }
    function largeur() {
      if (grand.matches) setTiroir(false)
    }
    document.addEventListener('keydown', touche)
    grand.addEventListener('change', largeur)
    return () => {
      document.removeEventListener('keydown', touche)
      grand.removeEventListener('change', largeur)
    }
  }, [tiroir])

  const pages = [
    ...(afficherClassement ? PAGES : PAGES.filter((p) => p.href !== '/classement')),
    ...(conversations ? [CONVERSATIONS] : []),
  ]

  function contenu(enTiroir: boolean) {
    return (
      <>
        <div className="flex h-[52px] shrink-0 items-center pl-4 pr-1.5">
          <span className="flex-1 text-[17px] font-extrabold tracking-[0.04em] text-[#1E2233]">MONSTRO</span>
          <button
            type="button"
            onClick={() => (enTiroir ? fermerTiroir.current() : setRepliee(true))}
            aria-label={enTiroir ? 'Fermer la barre latérale' : 'Replier la barre latérale'}
            className="flex h-11 w-11 items-center justify-center rounded-[10px] hover:bg-[#EEEEF1]"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
              <path d="M9.5 4.5v15" />
            </svg>
          </button>
        </div>

        <nav aria-label="Navigation principale" className="shrink-0 px-2 pb-1">
          <ul className="flex flex-col gap-0.5">
            {pages.map((p) => {
              const active = estActive(pathname, p.href)
              return (
                <li key={p.href}>
                  <Link
                    href={p.href}
                    onClick={() => setTiroir(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[40px] items-center gap-2.5 rounded-[10px] px-2.5 text-sm text-[#1E2233] ${
                      active ? 'bg-[#EEEEF1] font-extrabold' : 'font-semibold hover:bg-[#EEEEF1]'
                    }`}
                  >
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d={p.d} />
                    </svg>
                    <span className="min-w-0 flex-1 truncate">{p.libelle}</span>
                    {p.href === CONVERSATIONS.href && nonLusConversations > 0 && (
                      <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#6D28D9] px-1.5 text-[11px] font-bold text-white">
                        {nonLusConversations}
                        <span className="sr-only"> réponse{nonLusConversations > 1 ? 's' : ''} non lue{nonLusConversations > 1 ? 's' : ''}</span>
                      </span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <ContenuBarre
          isAdmin={isAdmin}
          // Élève du drapeau CONVERSATIONS : plus de point rouge sur l'avatar.
          enAttente={conversations && !isAdmin ? 0 : enAttente}
          onChoisir={() => setTiroir(false)}
        />
      </>
    )
  }

  const classesBarre =
    'flex flex-col border-r border-[#ECECEF] bg-[#F4F4F6] pt-[env(safe-area-inset-top)]'

  return (
    <>
      {/* ≥ 900 px, barre ouverte : fixe à gauche. */}
      {!repliee && (
        <aside
          className={`${classesBarre} sticky top-0 hidden h-dvh shrink-0 grand:flex`}
          style={{ width: LARGEUR_BARRE }}
        >
          {contenu(false)}
        </aside>
      )}

      {/* ☰ : toujours sous 900 px (tiroir) ; au-dessus, seulement repliée. */}
      {!tiroir && (
        <button
          type="button"
          onClick={() => (window.matchMedia('(min-width: 900px)').matches ? setRepliee(false) : setTiroir(true))}
          aria-label="Ouvrir la barre latérale"
          className={`fixed left-2 top-[calc(6px+env(safe-area-inset-top))] z-40 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-[0_1px_4px_rgba(30,34,51,0.12)] backdrop-blur ${
            repliee ? '' : 'grand:hidden'
          }`}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          {pointMenu && (
            <span
              className={`absolute right-[7px] top-[9px] h-[9px] w-[9px] rounded-full border-[1.5px] border-white ${
                conversations && !isAdmin ? 'bg-[#6D28D9]' : 'bg-danger'
              }`}
            >
              <span className="sr-only">{conversations && !isAdmin ? 'Réponses de Vincent non lues' : 'Questions en attente'}</span>
            </span>
          )}
        </button>
      )}

      {/* < 900 px : tiroir par-dessus le contenu. */}
      {tiroir && (
        <Tiroir classes={classesBarre} fermeture={fermerTiroir} onFerme={() => setTiroir(false)}>
          {contenu(true)}
        </Tiroir>
      )}
    </>
  )
}

const DUREE_TIROIR = 220
const SEUIL_GLISSEMENT = 80

function mouvementsReduits(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Tiroir (< 900 px) : entre par la gauche, fond en fondu ; glissé vers la
// gauche de plus de 80 px, il se ferme. fermeture : rempli ici (fermeture
// animée, appelée par le fond, Échap et le bouton de la barre).
function Tiroir({
  classes,
  fermeture,
  onFerme,
  children,
}: {
  classes: string
  fermeture: React.MutableRefObject<() => void>
  onFerme: () => void
  children: ReactNode
}) {
  const barreRef = useRef<HTMLElement>(null)
  const fondRef = useRef<HTMLDivElement>(null)
  const enCours = useRef(false)

  useLayoutEffect(() => {
    if (mouvementsReduits()) return
    barreRef.current?.animate([{ transform: 'translateX(-100%)' }, { transform: 'none' }], {
      duration: DUREE_TIROIR,
      easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
    })
    fondRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DUREE_TIROIR })
  }, [])

  function fermer() {
    if (enCours.current) return
    enCours.current = true
    const b = barreRef.current
    if (!b || mouvementsReduits()) return onFerme()
    const depart = b.style.transform || 'none'
    const anim = b.animate([{ transform: depart }, { transform: 'translateX(-100%)' }], {
      duration: 180,
      easing: 'cubic-bezier(0.32, 0, 0.67, 0)',
      fill: 'forwards',
    })
    fondRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })
    anim.onfinish = onFerme
  }
  fermeture.current = fermer
  useEffect(() => {
    const f = fermeture
    return () => {
      f.current = () => {}
    }
  }, [fermeture])

  // Glissement horizontal vers la gauche (doigt ou souris).
  const glisse = useRef<{ x: number; y: number; id: number; actif: boolean } | null>(null)
  function debut(e: React.PointerEvent<HTMLElement>) {
    if (e.pointerType === 'mouse') return
    glisse.current = { x: e.clientX, y: e.clientY, id: e.pointerId, actif: false }
  }
  function mouvement(e: React.PointerEvent<HTMLElement>) {
    const g = glisse.current
    const b = barreRef.current
    if (!g || g.id !== e.pointerId || !b) return
    const dx = e.clientX - g.x
    if (!g.actif) {
      // Geste vertical (défilement de l'historique) : ignoré.
      if (Math.abs(e.clientY - g.y) > Math.abs(dx)) {
        glisse.current = null
        return
      }
      if (dx > -8) return
      g.actif = true
    }
    b.style.transform = `translateX(${Math.min(0, dx)}px)`
  }
  function fin(e: React.PointerEvent<HTMLElement>) {
    const g = glisse.current
    glisse.current = null
    const b = barreRef.current
    if (!g || !g.actif || !b) return
    if (g.x - e.clientX > SEUIL_GLISSEMENT && e.type === 'pointerup') return fermer()
    const actuel = b.style.transform
    b.style.transform = ''
    if (actuel) b.animate([{ transform: actuel }, { transform: 'none' }], { duration: 160 })
  }

  return (
    <div className="fixed inset-0 z-50 grand:hidden">
      <div ref={fondRef} aria-hidden className="absolute inset-0 bg-[#1E2233]/30" onClick={fermer} />
      <aside
        ref={barreRef}
        role="dialog"
        aria-modal="true"
        aria-label="Barre latérale"
        onPointerDown={debut}
        onPointerMove={mouvement}
        onPointerUp={fin}
        onPointerCancel={fin}
        className={`${classes} absolute inset-y-0 left-0 max-w-[85vw]`}
        style={{ width: LARGEUR_BARRE }}
      >
        {children}
      </aside>
    </div>
  )
}
