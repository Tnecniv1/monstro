'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { creerEntrainement } from '@/lib/entrainementActions'
import type { ParcoursAccueil } from '@/lib/parcours/charger'
import type { ChoixExercice } from './chargement'
import { categorieExercice } from './donnees'
import FenetreBas, { useGrandEcran, type FenetreBasRef } from './FenetreBas'

// « Exercice suivant » : port de monstro-expo components/exercice/Suggestion.tsx.
// Grand écran : fenêtre centrée de 480 px ; sinon feuille qui monte du bas.
// Carte de la suggestion (prochaine action du parcours, ou l'exercice
// affiché), lignes Feuille (liste avec recherche, glissée dans la même
// fenêtre) et Numéro (− / +, saisie au clavier), bouton « Commencer »
// (entrainement + observation, lib/entrainementActions.ts). Sans suggestion :
// ouverte sur le choix de la feuille.
// attente : la suggestion se recalcule (après un Échec, données relues) :
// la carte attend, puis prend la nouvelle proposition (sauf choix à la main).

export type SuiteSuggestion = { type: 'commence' } | { type: 'ferme'; choix: ChoixExercice | null }

type Feuille = {
  id: string
  titre: string
  volume: number
  ordre: number
  noeud: { nom: string; parent: { nom: string; grandparent: { nom: string } | null } | null } | null
}

// Copie de cheminFeuille() de NouvelEntrainementModal.
function cheminFeuille(f: Feuille): string {
  const n = f.noeud
  const parts: string[] = []
  if (n?.parent?.grandparent?.nom) parts.push(n.parent.grandparent.nom)
  if (n?.parent?.nom) parts.push(n.parent.nom)
  if (n?.nom) parts.push(n.nom)
  return parts.join(' › ')
}

type Vue = 'carte' | 'feuilles'

function mouvementsReduits(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function Suggestion({
  userId,
  parcours,
  initiale,
  suggere,
  attente = false,
  onFermer,
}: {
  userId: string
  parcours: ParcoursAccueil | null
  initiale: ChoixExercice | null
  // Prochaine action du parcours (pastille « Proposé par ton parcours »).
  suggere: ChoixExercice | null
  attente?: boolean
  // Appelé une fois l'animation de fermeture finie.
  onFermer: (suite: SuiteSuggestion) => void
}) {
  const grand = useGrandEcran()
  const fenetreRef = useRef<FenetreBasRef>(null)
  const vueRef = useRef<HTMLDivElement>(null)
  const fermeture = useRef(false)
  // Feuille ou numéro changés à la main : la proposition recalculée ne les remplace pas.
  const touche = useRef(false)

  const [vue, setVue] = useState<Vue>(initiale || attente ? 'carte' : 'feuilles')
  const [feuilles, setFeuilles] = useState<Feuille[] | null>(null)
  const [erreurFeuilles, setErreurFeuilles] = useState<string | null>(null)
  const [recherche, setRecherche] = useState('')
  const [feuilleId, setFeuilleId] = useState<string | null>(initiale?.feuilleId ?? null)
  const [exo, setExo] = useState(initiale?.exo ?? 1)
  const [saisie, setSaisie] = useState<string | null>(null)
  const [creation, setCreation] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  // Copie de la lecture des feuilles de NouvelEntrainementModal (sans les focus).
  useEffect(() => {
    createClient()
      .from('feuille_entrainement')
      .select(
        `id, titre, volume, ordre,
         noeud:noeud_id ( nom, parent:parent_id ( nom, grandparent:parent_id ( nom ) ) )`,
      )
      .order('ordre')
      .then(
        ({ data, error }) => {
          if (error) setErreurFeuilles(`Feuilles introuvables : ${error.message}`)
          setFeuilles((data as unknown as Feuille[]) ?? [])
        },
        () => {
          setErreurFeuilles('Connexion impossible. Vérifie ta connexion et réessaie.')
          setFeuilles([])
        },
      )
  }, [])

  // Proposition recalculée (fin de l'attente) : prise si rien n'a été touché.
  useEffect(() => {
    if (attente || touche.current) return
    if (initiale) {
      setFeuilleId(initiale.feuilleId)
      setExo(initiale.exo)
    } else if (!feuilleId) {
      setVue('feuilles')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attente, initiale?.feuilleId, initiale?.exo])

  const feuille = feuilles?.find((f) => f.id === feuilleId) ?? null
  const titreFeuille = feuille?.titre ?? (feuilleId === initiale?.feuilleId ? initiale?.titreFeuille : undefined) ?? '…'
  const volume = feuille?.volume ?? null
  const categorie = feuilleId ? categorieExercice(parcours, feuilleId, exo) : null
  const propose = !!suggere && suggere.feuilleId === feuilleId && suggere.exo === exo

  const choix: ChoixExercice | null = feuilleId ? { feuilleId, exo, titreFeuille: feuille?.titre ?? initiale?.titreFeuille } : null
  const choixRef = useRef(choix)
  choixRef.current = choix

  async function fermer(suite?: SuiteSuggestion) {
    if (fermeture.current) return
    fermeture.current = true
    await fenetreRef.current?.fermer()
    onFermer(suite ?? { type: 'ferme', choix: attente ? null : choixRef.current })
  }
  const fermerRef = useRef(fermer)
  fermerRef.current = fermer

  // Nouvelle vue : elle entre par la droite (feuilles) ou par la gauche (carte).
  const sens = useRef(0)
  function changerVue(v: Vue) {
    sens.current = v === 'feuilles' ? 1 : -1
    setRecherche('')
    setVue(v)
  }
  useLayoutEffect(() => {
    if (!sens.current || mouvementsReduits()) return
    vueRef.current?.animate(
      [{ transform: `translateX(${sens.current * 40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 220, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
    )
  }, [vue])

  function choisirFeuille(f: Feuille) {
    touche.current = true
    setFeuilleId(f.id)
    setExo(1)
    setErreur(null)
    changerVue('carte')
  }

  function borner(n: number): number {
    return Math.max(1, Math.min(volume ?? 9999, Math.round(n)))
  }

  function changerExo(n: number) {
    touche.current = true
    setExo(borner(n))
  }

  function validerSaisie() {
    const n = parseInt(saisie ?? '', 10)
    if (Number.isFinite(n)) changerExo(n)
    setSaisie(null)
  }

  async function commencer() {
    if (!feuilleId || creation || attente) return
    if (volume !== null && (exo < 1 || exo > volume)) {
      setErreur(`Numéro entre 1 et ${volume}`)
      return
    }
    setCreation(true)
    setErreur(null)
    const err = await creerEntrainement(userId, feuilleId, exo)
    setCreation(false)
    if (err) {
      setErreur(`Exercice non commencé : ${err}`)
      return
    }
    fermer({ type: 'commence' })
  }

  const feuillesFiltrees = useMemo(() => {
    const base = feuilles ?? []
    const q = recherche.trim().toLowerCase()
    if (!q) return base
    return base.filter((f) => f.titre.toLowerCase().includes(q) || cheminFeuille(f).toLowerCase().includes(q))
  }, [feuilles, recherche])

  const chevron = (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
  const classePas =
    'flex h-11 w-11 items-center justify-center rounded-full border border-[#ECECEF] text-[22px] font-semibold leading-none text-[#1E2233] hover:bg-[#F4F4F6] disabled:opacity-40'

  const carte = (
    <>
      <p className={`pb-3 text-center text-lg font-extrabold text-[#1E2233] ${grand ? 'pt-5' : 'pt-1'}`}>Exercice suivant</p>

      <div className="mb-2 rounded-2xl bg-[#F4F4F6] px-4 py-3.5">
        {attente ? (
          <div className="flex items-center gap-2.5 py-1.5 text-sm text-[#6B6D80]">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
            Je cherche la suite de ton parcours…
          </div>
        ) : (
          <>
            {(categorie?.chaotique || propose) && (
              <p className={`truncate text-[11px] font-bold uppercase tracking-[0.05em] ${categorie?.chaotique ? 'text-[#B8472A]' : 'text-[#6D28D9]'}`}>
                {categorie?.chaotique ? 'Problème chaotique' : 'Proposé par ton parcours'}
              </p>
            )}
            <p className="text-[22px] font-extrabold leading-7 text-[#1E2233]">
              {categorie?.titre ?? `Exo ${exo}`} · {titreFeuille}
            </p>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => changerVue('feuilles')}
        disabled={creation}
        className="flex min-h-[60px] w-full items-center gap-3 border-b border-[#ECECEF] py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold tracking-[0.03em] text-[#6B6D80]">Feuille</span>
          <span className="mt-0.5 line-clamp-2 text-[15px] font-semibold text-[#1E2233]">{attente ? '…' : titreFeuille}</span>
        </span>
        {chevron}
      </button>

      <div className="flex min-h-[64px] items-center gap-3 border-b border-[#ECECEF] py-2">
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold tracking-[0.03em] text-[#6B6D80]">Numéro</span>
          {volume !== null && <span className="mt-0.5 block text-[13px] text-[#6B6D80]">sur {volume}</span>}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => changerExo(exo - 1)} disabled={exo <= 1 || creation || attente} aria-label="Numéro précédent" className={classePas}>
            −
          </button>
          <div className="flex min-h-[44px] min-w-[56px] items-center justify-center">
            {saisie !== null ? (
              <input
                value={saisie}
                onChange={(e) => setSaisie(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                onBlur={validerSaisie}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') validerSaisie()
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    setSaisie(null)
                  }
                }}
                inputMode="numeric"
                autoFocus
                onFocus={(e) => e.target.select()}
                aria-label="Numéro de l’exercice"
                className="w-16 rounded-lg border border-[#6D28D9] px-2 py-0.5 text-center text-xl font-extrabold text-[#1E2233] focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => !attente && setSaisie(String(exo))}
                aria-label={`Exercice ${exo}. Cliquer pour saisir`}
                className="text-xl font-extrabold text-[#1E2233] underline decoration-[#ECECEF] underline-offset-4"
              >
                {exo}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => changerExo(exo + 1)}
            disabled={(volume !== null && exo >= volume) || creation || attente}
            aria-label="Numéro suivant"
            className={classePas}
          >
            +
          </button>
        </div>
      </div>

      {erreur && (
        <p role="alert" className="pt-2 text-[13px] text-danger">
          {erreur}
        </p>
      )}

      <button
        type="button"
        onClick={commencer}
        disabled={creation || !feuilleId || attente}
        className="mt-4 flex h-[52px] w-full items-center justify-center rounded-[14px] bg-[#6D28D9] text-[17px] font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {creation ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : 'Commencer'}
      </button>
    </>
  )

  const listeFeuilles = (
    <>
      <div className={`flex items-center gap-2 pb-3 ${grand ? 'pt-4' : 'pt-0'}`}>
        {feuilleId ? (
          <button
            type="button"
            onClick={() => changerVue('carte')}
            aria-label="Retour"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-[10px] hover:bg-[#F4F4F6]"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
        ) : (
          <span className="w-11" />
        )}
        <p className="flex-1 text-center text-[17px] font-extrabold text-[#1E2233]">Choisir une feuille</p>
        <span className="w-11" />
      </div>
      <label className="mb-2 flex min-h-[44px] items-center gap-2 rounded-xl border border-[#ECECEF] bg-[#FAFAFA] px-3">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher une feuille"
          aria-label="Rechercher une feuille"
          className="min-h-[44px] min-w-0 flex-1 bg-transparent text-[15px] text-[#1E2233] placeholder:text-[#6B6D80] focus:outline-none"
        />
      </label>
      {erreurFeuilles && (
        <p role="alert" className="py-1.5 text-[13px] text-danger">
          {erreurFeuilles}
        </p>
      )}
      {feuilles === null ? (
        <div className="flex justify-center py-6">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
        </div>
      ) : feuillesFiltrees.length === 0 ? (
        <p className="py-4 text-sm text-[#6B6D80]">Aucune feuille trouvée.</p>
      ) : (
        <ul>
          {feuillesFiltrees.map((f) => {
            const chemin = cheminFeuille(f)
            return (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => choisirFeuille(f)}
                  className={`flex min-h-[52px] w-full flex-col justify-center rounded-[10px] px-2 py-2 text-left hover:bg-[#F4F4F6] ${
                    f.id === feuilleId ? 'bg-[#EDE7FB] hover:bg-[#EDE7FB]' : ''
                  }`}
                >
                  <span className="line-clamp-2 text-[15px] font-bold text-[#1E2233]">{f.titre}</span>
                  {chemin && <span className="mt-px truncate text-xs text-[#6B6D80]">{chemin}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )

  return (
    <FenetreBas ref={fenetreRef} centre={grand} label="Exercice suivant" onDemandeFermeture={() => fermerRef.current()}>
      <div className="defilement-fin min-h-0 overflow-y-auto overflow-x-hidden px-5 pb-5">
        <div ref={vueRef}>{vue === 'carte' ? carte : listeFeuilles}</div>
      </div>
    </FenetreBas>
  )
}
