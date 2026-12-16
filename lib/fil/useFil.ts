'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import {
  chargerFil,
  envoyer as envoyerFil,
  marquerLus as marquerLusFil,
  marquerVu as marquerVuFil,
  preparerEnvoi,
  publier as publierFil,
  retirerPublication as retirerPublicationFil,
  supprimerMessage as supprimerMessageFil,
  versMessage,
} from './donnees'
import { grouperEnBlocs, parDate, totalNonLus } from './regles'
import type { BlocFil, EnvoiFil, LigneFil, MessageFil } from './types'

// Fil d'un élève, tenu à jour :
// - chargé au montage (et au changement d'élève) ;
// - Realtime sur fil_message filtré eleve_id=eq.<id> (insertions,
//   modifications : lu, publié ; suppressions) ; relu à chaque
//   (ré)abonnement, pour ne rien perdre pendant une coupure ;
// - relu au retour sur l'onglet (visibilitychange) et au focus, au plus une
//   fois toutes les 2 s ;
// - message envoyé affiché tout de suite (en_cours), remplacé par la ligne
//   du serveur reconnue à son client_id ; en échec, il reste affiché (erreur)
//   et reessayer() le renvoie avec le même client_id.
// eleveId null : inerte (aucune requête). moiId : utilisateur connecté (auteur
// des envois, calcul des non lus).
// Admin : publier / retirerPublication / supprimer / marquerVu (appliqués tout
// de suite ; renvoient un message d'erreur ou null).

type Etat = 'inactif' | 'connexion' | 'connecte' | 'erreur'

const DELAI_RELECTURE_MS = 2000

type Evenement =
  | { type: 'ecrit'; message: MessageFil }
  | { type: 'supprime'; id: string }

function appliquer(liste: MessageFil[], ev: Evenement): MessageFil[] {
  if (ev.type === 'supprime') return liste.filter((m) => m.id !== ev.id)
  const i = liste.findIndex((m) => m.id === ev.message.id)
  if (i === -1) return [...liste, ev.message]
  const copie = [...liste]
  copie[i] = ev.message
  return copie
}

let compteurCanaux = 0

export function useFil(eleveId: string | null, moiId: string | null) {
  const supabase = useMemo(() => createClient(), [])
  // Lignes du serveur, et envois pas encore confirmés (par client_id).
  const [serveur, setServeur] = useState<MessageFil[]>([])
  const [envois, setEnvois] = useState<Map<string, { envoi: EnvoiFil; message: MessageFil }>>(() => new Map())
  const [chargement, setChargement] = useState(false)
  // Élève dont le fil a été lu au moins une fois (pret : première lecture
  // terminée pour l'élève courant, même en erreur).
  const [chargePour, setChargePour] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [realtime, setRealtime] = useState<Etat>('inactif')

  // Élève courant (les réponses d'un autre élève, après changement, sont ignorées).
  const courant = useRef(eleveId)
  courant.current = eleveId
  // Lecture en cours : événements Realtime reçus pendant ce temps, rejoués
  // sur le résultat (sinon un message arrivé pendant la lecture serait perdu).
  const lecture = useRef(0)
  const recusPendantLecture = useRef<Evenement[] | null>(null)
  const derniereLecture = useRef(0)
  const enVol = useRef(new Set<string>())

  const recharger = useCallback(async () => {
    const id = courant.current
    if (!id) return
    const n = ++lecture.current
    recusPendantLecture.current = []
    derniereLecture.current = Date.now()
    try {
      const lus = await chargerFil(supabase, id)
      if (n !== lecture.current || courant.current !== id) return
      const rejoues = (recusPendantLecture.current ?? []).reduce(appliquer, lus)
      setServeur(rejoues)
      setErreur(null)
      setChargePour(id)
    } catch (e) {
      if (n === lecture.current) {
        setErreur((e as Error).message)
        setChargePour(id)
      }
    } finally {
      if (n === lecture.current) {
        recusPendantLecture.current = null
        setChargement(false)
      }
    }
  }, [supabase])

  const recevoir = useCallback((ev: Evenement) => {
    recusPendantLecture.current?.push(ev)
    setServeur((liste) => appliquer(liste, ev))
  }, [])

  // Changement d'élève : tout est remis à zéro, puis lecture.
  useEffect(() => {
    setServeur([])
    setEnvois(new Map())
    setErreur(null)
    setChargePour(null)
    if (!eleveId) {
      setChargement(false)
      return
    }
    setChargement(true)
    recharger()
  }, [eleveId, recharger])

  // Realtime : un canal par instance du hook.
  useEffect(() => {
    if (!eleveId) {
      setRealtime('inactif')
      return
    }
    setRealtime('connexion')
    let premier = true
    const canal = supabase
      .channel(`fil_message:${eleveId}:${++compteurCanaux}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fil_message', filter: `eleve_id=eq.${eleveId}` },
        (p: RealtimePostgresChangesPayload<LigneFil>) => {
          if (p.eventType === 'DELETE') {
            const id = (p.old as Partial<LigneFil>).id
            if (id) recevoir({ type: 'supprime', id })
            return
          }
          const ligne = p.new as LigneFil
          if (ligne.eleve_id !== courant.current) return
          recevoir({ type: 'ecrit', message: versMessage(ligne) })
        },
      )
      .subscribe((statut) => {
        if (statut === 'SUBSCRIBED') {
          setRealtime('connecte')
          // Réabonnement après une coupure : relecture complète. Premier
          // abonnement : la lecture du montage vient d'avoir lieu.
          if (!premier) recharger()
          premier = false
        } else if (statut === 'CHANNEL_ERROR' || statut === 'TIMED_OUT') {
          setRealtime('erreur')
        } else if (statut === 'CLOSED') {
          setRealtime('inactif')
        }
      })
    return () => {
      supabase.removeChannel(canal)
    }
  }, [eleveId, supabase, recevoir, recharger])

  // Retour sur l'onglet, focus de la fenêtre.
  useEffect(() => {
    if (!eleveId) return
    function retour() {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - derniereLecture.current < DELAI_RELECTURE_MS) return
      recharger()
    }
    document.addEventListener('visibilitychange', retour)
    window.addEventListener('focus', retour)
    return () => {
      document.removeEventListener('visibilitychange', retour)
      window.removeEventListener('focus', retour)
    }
  }, [eleveId, recharger])

  // Un envoi (premier essai ou nouvelle tentative, même client_id).
  const executer = useCallback(
    async (envoi: EnvoiFil): Promise<string | null> => {
      if (enVol.current.has(envoi.clientId)) return null
      enVol.current.add(envoi.clientId)
      const enAttente: MessageFil = {
        id: `local:${envoi.clientId}`,
        clientId: envoi.clientId,
        eleveId: envoi.eleveId,
        auteurId: envoi.auteurId,
        feuilleId: envoi.feuilleId,
        numero: envoi.numero,
        contenu: envoi.contenu.trim(),
        imageUrls: [],
        luAt: null,
        publieAt: null,
        traiteAt: null,
        createdAt: envoi.creeLe,
        envoi: 'en_cours',
        nbPhotosEnAttente: envoi.fichiers.length,
      }
      setEnvois((m) => new Map(m).set(envoi.clientId, { envoi, message: enAttente }))
      try {
        const message = await envoyerFil(supabase, envoi)
        if (courant.current === envoi.eleveId) recevoir({ type: 'ecrit', message })
        setEnvois((m) => {
          const suite = new Map(m)
          suite.delete(envoi.clientId)
          return suite
        })
        return null
      } catch (e) {
        const texte = (e as Error).message
        setEnvois((m) =>
          m.has(envoi.clientId)
            ? new Map(m).set(envoi.clientId, { envoi, message: { ...enAttente, envoi: 'erreur', erreur: texte } })
            : m,
        )
        return texte
      } finally {
        enVol.current.delete(envoi.clientId)
      }
    },
    [supabase, recevoir],
  )

  // Nouveau message dans le fil affiché (exercice, ou Général : null, null).
  // Renvoie un message d'erreur ou null.
  const envoyer = useCallback(
    (p: { feuilleId: string | null; numero: number | null; contenu: string; fichiers?: File[] }) => {
      if (!eleveId || !moiId) return Promise.resolve('Fil inactif.')
      return executer(
        preparerEnvoi({
          eleveId,
          auteurId: moiId,
          feuilleId: p.feuilleId,
          numero: p.numero,
          contenu: p.contenu,
          fichiers: p.fichiers ?? [],
        }),
      )
    },
    [eleveId, moiId, executer],
  )

  const reessayer = useCallback(
    (clientId: string) => {
      const e = envois.get(clientId)
      return e ? executer(e.envoi) : Promise.resolve(null)
    },
    [envois, executer],
  )

  const abandonner = useCallback((clientId: string) => {
    setEnvois((m) => {
      if (!m.has(clientId) || enVol.current.has(clientId)) return m
      const suite = new Map(m)
      suite.delete(clientId)
      return suite
    })
  }, [])

  // Lu : affiché lu tout de suite ; la RPC ignore ce qui n'est pas à moi de
  // marquer. En cas d'erreur, la prochaine lecture rétablit l'état réel.
  const marquerLus = useCallback(
    async (ids: string[]) => {
      if (!moiId) return
      const aMarquer = new Set(ids.filter((id) => !id.startsWith('local:')))
      if (aMarquer.size === 0) return
      const maintenant = new Date().toISOString()
      setServeur((liste) =>
        liste.map((m) => (aMarquer.has(m.id) && m.auteurId !== moiId && !m.luAt ? { ...m, luAt: maintenant } : m)),
      )
      try {
        await marquerLusFil(supabase, Array.from(aMarquer))
      } catch {
        recharger()
      }
    },
    [moiId, supabase, recharger],
  )

  // « Vu » (admin) : messages de l'élève pas encore traités affichés traités
  // (et lus) tout de suite ; en cas d'erreur, relecture de l'état réel.
  const marquerVu = useCallback(async (): Promise<string | null> => {
    if (!eleveId) return 'Fil inactif.'
    const maintenant = new Date().toISOString()
    setServeur((liste) =>
      liste.map((m) =>
        m.auteurId === m.eleveId && !m.traiteAt ? { ...m, traiteAt: maintenant, luAt: m.luAt ?? maintenant } : m,
      ),
    )
    try {
      await marquerVuFil(supabase, eleveId)
      return null
    } catch (e) {
      recharger()
      return (e as Error).message
    }
  }, [eleveId, supabase, recharger])

  const publier = useCallback(
    async (ids: string[]): Promise<string | null> => {
      try {
        const lignes = await publierFil(supabase, ids)
        lignes.forEach((message) => recevoir({ type: 'ecrit', message }))
        return null
      } catch (e) {
        return (e as Error).message
      }
    },
    [supabase, recevoir],
  )

  const retirerPublication = useCallback(
    async (ids: string[]): Promise<string | null> => {
      try {
        const lignes = await retirerPublicationFil(supabase, ids)
        lignes.forEach((message) => recevoir({ type: 'ecrit', message }))
        return null
      } catch (e) {
        return (e as Error).message
      }
    },
    [supabase, recevoir],
  )

  const supprimer = useCallback(
    async (id: string): Promise<string | null> => {
      try {
        await supprimerMessageFil(supabase, id)
        recevoir({ type: 'supprime', id })
        return null
      } catch (e) {
        return (e as Error).message
      }
    },
    [supabase, recevoir],
  )

  // Fil affiché : lignes du serveur + envois pas encore confirmés (un envoi
  // dont la ligne est déjà arrivée par Realtime n'est pas montré deux fois).
  const messages = useMemo(() => {
    const confirmes = new Set(serveur.map((m) => m.clientId))
    const attente = Array.from(envois.values())
      .map((e) => e.message)
      .filter((m) => !confirmes.has(m.clientId))
    return [...serveur, ...attente].sort(parDate)
  }, [serveur, envois])

  const blocs: BlocFil[] = useMemo(() => (moiId ? grouperEnBlocs(messages, moiId) : []), [messages, moiId])
  const nonLus = useMemo(() => (moiId ? totalNonLus(messages, moiId) : 0), [messages, moiId])

  return {
    eleveId,
    pret: eleveId !== null && chargePour === eleveId,
    messages,
    blocs,
    nonLus,
    chargement,
    erreur,
    realtime,
    recharger,
    envoyer,
    reessayer,
    abandonner,
    marquerLus,
    marquerVu,
    publier,
    retirerPublication,
    supprimer,
  }
}

export type Fil = ReturnType<typeof useFil>
