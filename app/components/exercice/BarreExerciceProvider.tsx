'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { chargerParcoursEleve, type ParcoursAccueil } from '@/lib/parcours/charger'
import { chargerHistorique, objectifCourt, type LigneHistorique } from './donnees'

// Données de la barre latérale de l'écran Exercice (en test,
// lib/featureFlags.ts), gardées d'une page à l'autre : monté dans
// app/layout.tsx, qui ne se démonte jamais, alors que la barre (rendue par
// AvecBarreOnglets dans le layout de chaque section) est remontée à chaque
// changement de section.
// Inerte tant que la barre ne l'a pas activé (activer(userId)) : aucune
// requête pour les comptes qui ne voient pas le nouvel écran.
// Une fois activé : profil (pseudo, avatar), parcours (titres « Problème 5 »,
// objectif) lus une fois ; historique par pages de 50, première page
// relue sans indicateur à chaque changement de route et à chaque nouvelle
// version publiée par l'écran Exercice (prompt 2). État replié : en mémoire
// seulement (remis à zéro par un rechargement de la page).

const PAGE = 50

type Profil = { pseudo: string; avatarUrl: string | null }

// Publié par l'écran Exercice : ligne surlignée, et version (nouvelle valeur :
// l'historique est relu, ex. fin d'exercice).
export type InfosEcran = { idAffiche: string | null; version: number }

type Valeur = {
  activer: (userId: string) => void
  profil: Profil
  parcours: ParcoursAccueil | null
  objectif: string | null
  lignes: LigneHistorique[]
  chargement: boolean
  fin: boolean
  erreur: string | null
  chargerSuite: () => void
  idAffiche: string | null
  publier: (infos: InfosEcran) => void
  repliee: boolean
  setRepliee: (repliee: boolean) => void
}

const PROFIL_VIDE: Profil = { pseudo: '', avatarUrl: null }

const BarreExerciceContext = createContext<Valeur>({
  activer: () => {},
  profil: PROFIL_VIDE,
  parcours: null,
  objectif: null,
  lignes: [],
  chargement: false,
  fin: true,
  erreur: null,
  chargerSuite: () => {},
  idAffiche: null,
  publier: () => {},
  repliee: false,
  setRepliee: () => {},
})

export function BarreExerciceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const [userId, setUserId] = useState<string | null>(null)
  const [profil, setProfil] = useState<Profil>(PROFIL_VIDE)
  const [parcours, setParcours] = useState<ParcoursAccueil | null>(null)
  const [lignes, setLignes] = useState<LigneHistorique[]>([])
  const [chargement, setChargement] = useState(false)
  const [fin, setFin] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [infos, setInfos] = useState<InfosEcran>({ idAffiche: null, version: 0 })
  const [repliee, setRepliee] = useState(false)
  // Seule la réponse de la dernière lecture de l'historique est retenue.
  const derniere = useRef(0)
  const nbLignes = useRef(0)
  nbLignes.current = lignes.length

  const activer = useCallback((id: string) => {
    setUserId((precedent) => (precedent === id ? precedent : id))
  }, [])

  const publier = useCallback((i: InfosEcran) => {
    setInfos((p) => (p.idAffiche === i.idAffiche && p.version === i.version ? p : i))
  }, [])

  // Nouveau compte (activation, ou changement de compte dans l'onglet) :
  // tout est remis à zéro, puis profil et parcours lus une fois.
  useEffect(() => {
    // Jamais activé (comptes sans le nouvel écran) : aucun changement d'état.
    if (!userId) return
    setProfil(PROFIL_VIDE)
    setParcours(null)
    setLignes([])
    setFin(false)
    setErreur(null)
    let annule = false
    const supabase = createClient()
    supabase
      .from('user_profile')
      .select('pseudo, avatar_url')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (annule) return
        const p = data as { pseudo: string | null; avatar_url: string | null } | null
        setProfil({ pseudo: p?.pseudo ?? '', avatarUrl: p?.avatar_url ?? null })
      })
    chargerParcoursEleve(supabase, userId)
      .then((p) => {
        if (!annule) setParcours(p)
      })
      .catch((e: Error) => console.error('[barre exercice] parcours', e.message))
    return () => {
      annule = true
    }
  }, [userId])

  const chargerPage = useCallback(
    async (depuis: number) => {
      if (!userId) return
      const n = ++derniere.current
      // Indicateur seulement s'il n'y a encore rien à montrer ou pour une
      // page suivante ; la relecture de la première page est silencieuse.
      if (depuis > 0 || nbLignes.current === 0) setChargement(true)
      try {
        const page = await chargerHistorique(createClient(), userId, depuis, PAGE)
        if (n !== derniere.current) return
        setLignes((prev) => (depuis === 0 ? page : [...prev, ...page]))
        setFin(page.length < PAGE)
        setErreur(null)
      } catch (e) {
        if (n === derniere.current) setErreur((e as Error).message)
      } finally {
        if (n === derniere.current) setChargement(false)
      }
    },
    [userId],
  )

  // Première page : à l'activation, à chaque changement de route, à chaque
  // nouvelle version publiée.
  useEffect(() => {
    chargerPage(0)
  }, [chargerPage, pathname, infos.version])

  const chargerSuite = useCallback(() => {
    if (chargement || fin) return
    chargerPage(nbLignes.current)
  }, [chargement, fin, chargerPage])

  const objectif = useMemo(() => objectifCourt(parcours), [parcours])

  const valeur = useMemo<Valeur>(
    () => ({
      activer,
      profil,
      parcours,
      objectif,
      lignes,
      chargement,
      fin,
      erreur,
      chargerSuite,
      idAffiche: infos.idAffiche,
      publier,
      repliee,
      setRepliee,
    }),
    [activer, profil, parcours, objectif, lignes, chargement, fin, erreur, chargerSuite, infos.idAffiche, publier, repliee],
  )
  return <BarreExerciceContext.Provider value={valeur}>{children}</BarreExerciceContext.Provider>
}

export function useBarreExercice(): Valeur {
  return useContext(BarreExerciceContext)
}
