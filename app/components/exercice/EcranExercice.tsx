'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useFilQuestions } from '../../forum/FilQuestions'
import { ajouterPhotos } from '../../forum/PhotosMessage'
import { TICKET_COLUMNS } from '../../forum/types'
import { cleBloc } from '@/lib/fil/regles'
import { createClient } from '@/lib/supabase/client'
import { TEXTES_VIDEO_METHODE, cleVideoMethodeMasquee } from '@/lib/videoMethode'
import { useFilContexte } from '../FilProvider'
import AnneauPixels from './AnneauPixels'
import BandeauReponse from './BandeauReponse'
import { useBarreExercice } from './BarreExerciceProvider'
import ChampQuestion from './ChampQuestion'
import ConversationExercice from './ConversationExercice'
import EnonceExercice, { SelecteurOnglet, type Onglet } from './EnonceExercice'
import MenuSuivi, { type SuiteFermeture } from './MenuSuivi'
import QuestionsExercice from './QuestionsExercice'
import type { Celebration, Origine } from './GrillePixels'
import type { SuiteSuggestion } from './Suggestion'
import { useGrandEcran } from './FenetreBas'
import type { ChoixExercice, DonneesEcran } from './chargement'
import { formatDuree, libelleErreurs, type ExerciceAffiche, type LigneHistorique } from './donnees'

// Grille des pixels et Suggestion chargées à la première ouverture.
const GrillePixels = dynamic(() => import('./GrillePixels'), { ssr: false })
const Suggestion = dynamic(() => import('./Suggestion'), { ssr: false })
const FeuilleMethode = dynamic(() => import('./FeuilleMethode'), { ssr: false })

// Écran Exercice (EN TEST : lib/featureFlags.ts), « / » du web. Port de
// monstro-expo screens/ExerciceScreen.tsx (grand écran) : colonne centrée
// de 720 px ; en-tête avec l'anneau des pixels en haut à droite ; titre
// « Exo N » / « Problème N » (30 px, 800), feuille en gris dessous, sélecteur
// discret « Énoncé · Correction » à droite du titre ; énoncé en texte posé
// sur la page (ou carte PDF) ; « TES QUESTIONS » puis les questions des
// autres élèves, repliées ; champ de question collé en bas de l'écran.
// Données chargées côté serveur (chargement.ts) :
// - exercice du jour : l'entraînement en cours, sinon l'aperçu choisi dans
//   Suggestion (?choix=), sinon la prochaine action du parcours (une
//   correction en cours ne la bloque pas) ; pas encore commencé : énoncé
//   seul, pastille « Commencer », le + ouvre Suggestion ; rien : état vide,
//   « Choisir un exercice » ouvre Suggestion ;
// - ?lecture=<id> : un exercice passé, EN LECTURE : bandeau du bilan,
//   correction ouverte par défaut, champ de question seul (sans +), lien de
//   retour vers l'exercice du jour.
// La ligne de l'exercice à l'écran est surlignée dans la barre latérale.
// + (exercice en cours) : menu de suivi (MenuSuivi : sessions, erreurs,
// photo, Échec / Succès). Après chaque écriture, données du serveur relues
// (router.refresh) et historique de la barre relu, en arrière-plan. Après un
// Succès confirmé : la grille s'ouvre tout de suite depuis l'anneau, avec la
// célébration (pixels + 1 calculé localement, sans attendre le rechargement).
// Anneau : ouvre la grille (GrillePixels).
// Suggestion (« Exercice suivant ») : après un Échec (tout de suite, la
// proposition arrive avec le rechargement), après « Exercice suivant » de la
// grille, depuis le + d'un exercice pas encore commencé et depuis l'état
// vide. Fermée sans commencer : l'écran montre le choix en aperçu.
// Moins de 900 px : le menu du + est une feuille qui monte du bas.
// Remonté (key, app/page.tsx) à chaque changement d'exercice affiché.
// conversations (drapeau CONVERSATIONS, lib/featureFlags.ts) : sous l'énoncé,
// ConversationExercice (fil_message, FilProvider activé ici) à la place des
// questions du forum ; le champ du bas envoie dans le fil, rattaché à
// l'exercice affiché. Sans le drapeau : l'ancien système, inchangé (et
// useFilQuestions n'est alors pas utilisé : aucune requête ni lecture forum).
// Tout en haut, BandeauReponse : réponse de Vincent non lue sur un autre
// exercice.
// Vidéo « La structure d'un entraînement » (videoMethode, app/page.tsx :
// élève sans aucune session) : la feuille « Ta méthode » s'ouvre seule une
// fois si video_methode_vue_at est null (dès qu'aucun autre panneau n'est
// ouvert) ; sa fermeture écrit video_methode_vue_at. Tant que la vidéo n'a
// pas été regardée jusqu'au bout (video_methode_finie_at null), la feuille
// ne se ferme que par « J'ai compris » une fois la fin signalée par le
// lecteur (video_methode_finie_at écrit alors) ou par « Passer » après 90 s
// (FeuilleMethode.tsx). Pastille sous la ligne
// de la feuille (pas en lecture ni sur l'état vide) qui la rouvre ; ✕ la
// masque sur cet appareil (localStorage). Dès qu'une session existe,
// videoMethode vaut null : ni feuille ni pastille.

// Vidéo méthode : null = rien à montrer ; vueAt = video_methode_vue_at ;
// finieAt = video_methode_finie_at.
export type VideoMethode = { vueAt: string | null; finieAt: string | null } | null

const VERT = '#16784C'
const VERT_FOND = '#E7F6EE'
const ROUGE = '#B8472A'
const ROUGE_FOND = '#FDEEE9'
const VIOLET = '#6D28D9'
const VIOLET_FOND = '#F3EEFD'

function aUneCorrection(exercice: ExerciceAffiche): boolean {
  return exercice.correctionUrl !== null || exercice.correctionHtml !== null
}

export default function EcranExercice({
  userId,
  isAdmin,
  donnees,
  choix,
  conversations = false,
  videoMethode = null,
}: {
  userId: string
  isAdmin: boolean
  // Drapeau CONVERSATIONS (lib/featureFlags.ts) pour ce compte.
  conversations?: boolean
  donnees: DonneesEcran
  // ?choix= de l'adresse (aperçu choisi dans Suggestion).
  choix: { feuilleId: string; exo: number } | null
  videoMethode?: VideoMethode
}) {
  const router = useRouter()
  const grand = useGrandEcran()
  const { publier, objectif, parcours } = useBarreExercice()
  const { exercice, categorie, lecture, pixels, erreur } = donnees
  const lu = lecture && lecture !== 'introuvable' ? lecture : null
  const enLecture = lecture !== null

  // Exercice à l'écran : le passé en lecture, sinon celui du jour.
  const affiche = enLecture ? lu?.exercice ?? null : exercice
  const cat = enLecture ? lu?.categorie ?? null : categorie
  const titre = cat?.titre ?? (affiche ? `Exo ${affiche.exo}` : '')

  const racineRef = useRef<HTMLDivElement>(null)
  const anneauRef = useRef<HTMLButtonElement>(null)
  const plusRef = useRef<HTMLButtonElement>(null)
  const fichierRef = useRef<HTMLInputElement>(null)
  // Menu de suivi (+), photos jointes au champ, grille des pixels.
  const [menu, setMenu] = useState(false)
  // Fermeture du menu demandée par le + (erreurs modifiées enregistrées d'abord).
  const fermerMenu = useRef<() => void>(() => setMenu(false))
  const [photos, setPhotos] = useState<File[]>([])
  const [erreurPhoto, setErreurPhoto] = useState<string | null>(null)
  const [grille, setGrille] = useState<{ origine: Origine; celebration: Celebration | null } | null>(null)
  // Nouvelle version : l'historique de la barre latérale est relu.
  const [version, setVersion] = useState(0)
  // Pixels calculés localement après un Succès (+1), affichés par l'anneau
  // tant que les données d'avant sont à l'écran ; dès que le rechargement
  // arrive (autres données), le vrai nombre les remplace.
  const [pixelsLocaux, setPixelsLocaux] = useState<{ valeur: number; avant: DonneesEcran } | null>(null)
  const pixelsAnneau = pixelsLocaux && pixelsLocaux.avant === donnees ? pixelsLocaux.valeur : pixels
  // Suggestion ouverte ; attente : données d'avant le rechargement (après un
  // Échec), la proposition n'est connue qu'à l'arrivée des nouvelles.
  const [suggestion, setSuggestion] = useState<{ attente: DonneesEcran | null } | null>(null)
  const [creation, setCreation] = useState(false)
  const [erreurCreation, setErreurCreation] = useState<string | null>(null)

  // Vidéo méthode : feuille ouverte ; ouverture automatique déjà faite ;
  // pastille masquée sur cet appareil (null : pas encore lu).
  const [methode, setMethode] = useState(false)
  const [methodeAutoFaite, setMethodeAutoFaite] = useState(false)
  const methodeEcrite = useRef(false)
  // Vidéo regardée jusqu'au bout : déjà en base, ou fin signalée ici.
  const [methodeFinieIci, setMethodeFinieIci] = useState(false)
  const methodeFinie = !!videoMethode?.finieAt || methodeFinieIci
  const [pastilleMasquee, setPastilleMasquee] = useState<boolean | null>(null)
  const autrePanneau = menu || suggestion !== null || grille !== null
  useEffect(() => {
    if (methodeAutoFaite || !videoMethode || videoMethode.vueAt || autrePanneau) return
    setMethodeAutoFaite(true)
    setMethode(true)
  }, [methodeAutoFaite, videoMethode, autrePanneau])

  useEffect(() => {
    let masquee = false
    try {
      masquee = window.localStorage.getItem(cleVideoMethodeMasquee(userId)) === '1'
    } catch {
      // localStorage indisponible : pastille affichée.
    }
    setPastilleMasquee(masquee)
  }, [userId])

  function masquerPastille() {
    setPastilleMasquee(true)
    try {
      window.localStorage.setItem(cleVideoMethodeMasquee(userId), '1')
    } catch {
      // Masquée pour cet affichage seulement.
    }
  }

  // Fermeture de la feuille : video_methode_vue_at écrit (s'il était null),
  // une seule fois ; un échec est journalisé.
  async function methodeFermee() {
    setMethode(false)
    if (!videoMethode || videoMethode.vueAt || methodeEcrite.current) return
    methodeEcrite.current = true
    const { error } = await createClient()
      .from('user_profile')
      .update({ video_methode_vue_at: new Date().toISOString() })
      .eq('id', userId)
      .is('video_methode_vue_at', null)
    if (error) console.error('[écran exercice] video_methode_vue_at', error.message)
  }

  // Fin de la vidéo signalée par le lecteur : fermeture libérée tout de suite,
  // video_methode_finie_at écrit (s'il était null), une seule fois ; un échec
  // est journalisé.
  async function videoFinie() {
    if (methodeFinie) return
    setMethodeFinieIci(true)
    const { error } = await createClient()
      .from('user_profile')
      .update({ video_methode_finie_at: new Date().toISOString() })
      .eq('id', userId)
      .is('video_methode_finie_at', null)
    if (error) console.error('[écran exercice] video_methode_finie_at', error.message)
  }

  const idAffiche = enLecture ? lu?.bilan.id ?? null : exercice?.entrainement?.id ?? null
  useEffect(() => {
    publier({ idAffiche, version })
  }, [idAffiche, version, publier])

  // La page elle-même ne défile jamais tant que l'écran est affiché (la
  // barre latérale et la zone de l'exercice ont leur propre défilement).
  useEffect(() => {
    const html = document.documentElement
    const avant = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = avant
    }
  }, [])

  // Session ajoutée, erreurs enregistrées, exercice terminé : données du
  // serveur relues (sessions, pixels, exercice du jour) et historique relu.
  function recharger() {
    router.refresh()
    setVersion((v) => v + 1)
  }

  // Grille ouverte depuis la position de l'anneau (mesurée à l'instant).
  function ouvrirGrille(celebration: Celebration | null) {
    const b = anneauRef.current?.getBoundingClientRect()
    setGrille({ origine: b ? { x: b.left, y: b.top, taille: b.width } : null, celebration })
  }

  // Code de la grille chargé dès l'ouverture du menu : la célébration n'attend
  // pas son téléchargement.
  useEffect(() => {
    if (menu) import('./GrillePixels')
  }, [menu])

  // Fermeture du menu. Échec / Succès : les écritures sont déjà confirmées
  // (sinon le menu reste ouvert avec son message d'erreur). Succès : la
  // célébration part tout de suite, avec un pixel de plus calculé ici
  // (l'entraînement en cours n'en avait pas encore) ; le rechargement de
  // l'écran et de la barre se fait pendant l'animation, sans la relancer.
  function menuFerme(suite: SuiteFermeture) {
    setMenu(false)
    if (suite === 'aucune') return
    if (suite === 'succes') {
      const a = pixelsAnneau + 1
      setPixelsLocaux({ valeur: a, avant: donnees })
      ouvrirGrille({ de: pixelsAnneau, a, titre })
    }
    // Échec : Suggestion tout de suite, en attente de la proposition.
    if (suite === 'echec') setSuggestion({ attente: donnees })
    recharger()
  }

  // Proposition de Suggestion : l'exercice affiché s'il n'est pas commencé
  // (aperçu ou prochaine action), sinon la prochaine action du parcours.
  const attenteSuggestion = !!suggestion?.attente && suggestion.attente === donnees
  const nonCommence = !enLecture && exercice && !exercice.entrainement ? exercice : null
  const initiale: ChoixExercice | null = attenteSuggestion
    ? null
    : nonCommence
      ? { feuilleId: nonCommence.feuilleId, exo: nonCommence.exo, titreFeuille: nonCommence.titreFeuille }
      : donnees.suggere

  function ouvrirSuggestion() {
    setErreurCreation(null)
    setSuggestion({ attente: null })
  }

  // Retour à l'exercice du jour (adresse sans ?choix=) et relecture.
  function apresCreation() {
    if (choix) router.replace('/')
    recharger()
  }

  function suggestionFermee(suite: SuiteSuggestion) {
    setSuggestion(null)
    if (suite.type === 'commence') {
      apresCreation()
      return
    }
    // Fermée sans commencer : le choix en aperçu (sauf s'il est déjà affiché,
    // ou si un exercice est en cours).
    const c = suite.choix
    if (!c || exercice?.entrainement) return
    if (exercice && c.feuilleId === exercice.feuilleId && c.exo === exercice.exo) return
    const s = donnees.suggere
    if (s && c.feuilleId === s.feuilleId && c.exo === s.exo) router.replace('/')
    else router.replace(`/?choix=${c.feuilleId}.${c.exo}`)
  }

  // Pastille « Commencer » d'un exercice pas encore commencé.
  async function commencerAffiche() {
    if (!nonCommence || creation) return
    setCreation(true)
    setErreurCreation(null)
    const { creerEntrainement } = await import('@/lib/entrainementActions')
    const err = await creerEntrainement(userId, nonCommence.feuilleId, nonCommence.exo)
    setCreation(false)
    if (err) {
      setErreurCreation(`Exercice non commencé : ${err}`)
      return
    }
    apresCreation()
  }

  // « Envoyer une photo » : sélecteur de fichier ouvert pendant le clic.
  function choisirPhoto() {
    setMenu(false)
    setErreurPhoto(null)
    fichierRef.current?.click()
  }

  // Les photos choisies s'ajoutent aux précédentes (MAX_PHOTOS au plus).
  function photoChoisie(e: React.ChangeEvent<HTMLInputElement>) {
    const { photos: suivantes, erreur } = ajouterPhotos(photos, e.target.files)
    e.target.value = ''
    setPhotos(suivantes)
    setErreurPhoto(erreur)
  }

  // Correction : pour un exercice en cours ou passé (en lecture, ouvert sur
  // la correction) ; jamais pour un exercice pas encore commencé.
  const [onglet, setOnglet] = useState<Onglet>(enLecture ? 'correction' : 'enonce')
  const avecCorrection = !!affiche && (enLecture || !!affiche.entrainement) && aUneCorrection(affiche)
  const ongletAffiche = avecCorrection ? onglet : 'enonce'

  // Ancien système : inerte avec le drapeau CONVERSATIONS (aucun ticket
  // chargé, donc rien de marqué lu dans forum_lecture).
  const fil = useFilQuestions({
    userId,
    isAdmin,
    cle: conversations ? 'conversations' : affiche ? `${affiche.feuilleId}:${affiche.exo}` : 'aucun',
    chargerTickets: (supabase) =>
      affiche && !conversations
        ? supabase
            .from('forum_tickets')
            .select(TICKET_COLUMNS)
            .is('topic_id', null)
            .eq('sujet', 'probleme')
            .eq('feuille_id', affiche.feuilleId)
            .eq('numero_exercice', affiche.exo)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
  })

  // Conversations : fil de l'utilisateur (FilProvider), activé ici.
  const filConversations = useFilContexte()
  const { activer: activerFil } = filConversations
  useEffect(() => {
    if (conversations) activerFil(userId, isAdmin ? 'admin' : null)
  }, [conversations, activerFil, userId, isAdmin])
  const cleAffiche = affiche ? cleBloc(affiche.feuilleId, affiche.exo) : null
  // Exercice sur lequel un message vient d'être envoyé (délai de réponse
  // affiché jusqu'au changement d'exercice).
  const [envoyeSur, setEnvoyeSur] = useState<string | null>(null)

  async function envoyerConversation(texte: string, images: File[]): Promise<string | null> {
    if (!affiche) return 'Aucun exercice affiché.'
    const cle = cleBloc(affiche.feuilleId, affiche.exo)
    const err = await filConversations.envoyer({
      feuilleId: affiche.feuilleId,
      numero: affiche.exo,
      contenu: texte,
      fichiers: images,
    })
    if (err === null) setEnvoyeSur(cle)
    return err
  }

  const libelleRetour = exercice?.entrainement ? 'Revenir à l’exercice en cours' : 'Revenir à l’exercice du jour'

  let contenu: React.ReactNode
  if (lecture === 'introuvable') {
    contenu = (
      <div className="py-16 text-center">
        <p className="text-[15px] text-danger">Exercice introuvable.</p>
        <Link href="/" className="mt-2 inline-flex min-h-[44px] items-center text-[15px] font-bold text-[#6D28D9] hover:underline">
          {libelleRetour}
        </Link>
      </div>
    )
  } else if (!affiche) {
    contenu = (
      <div className="py-16 text-center">
        {erreur && <p className="mb-3 text-[15px] text-danger">{erreur}</p>}
        <p className="text-lg font-extrabold text-[#1E2233]">Aucun exercice en cours.</p>
        <button
          type="button"
          onClick={ouvrirSuggestion}
          className="mt-5 inline-flex min-h-[48px] items-center rounded-xl bg-[#6D28D9] px-6 text-[15px] font-bold text-white hover:opacity-90"
        >
          Choisir un exercice
        </button>
      </div>
    )
  } else {
    contenu = (
      <>
        {lu && <BandeauLecture bilan={lu.bilan} libelleRetour={libelleRetour} />}
        {erreur && !enLecture && <p className="mb-3 text-[15px] text-danger">{erreur}</p>}
        <div className="mb-5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="min-w-0 truncate text-[30px] font-extrabold leading-[38px] text-[#1E2233]">{titre}</h1>
            <SelecteurOnglet onglet={ongletAffiche} avecCorrection={avecCorrection} onChoisir={setOnglet} />
          </div>
          <p className="mt-0.5 line-clamp-2 text-[15px] text-[#6B6D80]">
            {cat?.chaotique ? `Problème chaotique · ${affiche.titreFeuille}` : affiche.titreFeuille}
          </p>
          {!enLecture && videoMethode && pastilleMasquee === false && (
            <PastilleMethode onOuvrir={() => setMethode(true)} onMasquer={masquerPastille} />
          )}
        </div>
        <EnonceExercice exercice={affiche} titre={titre} onglet={ongletAffiche} />
        <div className="mt-10">
          {conversations ? (
            <ConversationExercice
              feuilleId={affiche.feuilleId}
              numero={affiche.exo}
              moiId={userId}
              envoye={envoyeSur !== null && envoyeSur === cleAffiche}
            />
          ) : (
            <QuestionsExercice fil={fil} userId={userId} isAdmin={isAdmin} lecture={enLecture} />
          )}
        </div>
      </>
    )
  }

  const enCours = !enLecture ? exercice?.entrainement ?? null : null

  return (
    // Mise en page « application » : hauteur de l'écran, rien ne déborde ;
    // seule la zone de l'exercice défile, le champ reste en bas, hors d'elle.
    <div ref={racineRef} className="flex h-dvh flex-col overflow-hidden bg-[#FAFAFA]">
      {/* En-tête : l'anneau en haut à droite (le ☰ de la barre latérale,
          quand il est affiché, est en surimpression à gauche). */}
      <header className="flex h-14 shrink-0 items-center justify-end px-3 pt-[env(safe-area-inset-top)]">
        <AnneauPixels pixels={pixelsAnneau} boutonRef={anneauRef} onOuvrir={() => ouvrirGrille(null)} />
      </header>

      <div className="defilement-fin min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <main className="mx-auto w-full max-w-[720px] px-5 pb-8 grand:px-6">
          {conversations && <BandeauReponse affiche={affiche ? { feuilleId: affiche.feuilleId, exo: affiche.exo } : null} />}
          {contenu}
        </main>
      </div>

      {affiche && (
        <div className="relative z-10 shrink-0 pb-[max(16px,env(safe-area-inset-bottom))]">
          {/* Fondu au-dessus du champ, sur le bas de la zone qui défile. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-full h-6 bg-gradient-to-t from-[#FAFAFA] to-[#FAFAFA]/0" />
          <div className="relative mx-auto w-full max-w-[720px] px-5 grand:px-6">
            {enLecture ? (
              <ChampQuestion
                exercice={affiche}
                userId={userId}
                fil={fil}
                placeholder={`Une autre question sur ${titre}…`}
                envoyerMessage={conversations ? envoyerConversation : undefined}
              />
            ) : (
              <>
                {nonCommence && (
                  <div className="mb-2.5 flex flex-col items-center">
                    <button
                      type="button"
                      onClick={commencerAffiche}
                      disabled={creation}
                      className="flex h-10 min-w-[140px] items-center justify-center rounded-full bg-[#6D28D9] px-5 text-sm font-extrabold text-white shadow-[0_4px_12px_rgba(109,40,217,0.25)] hover:opacity-90 disabled:opacity-60"
                    >
                      {creation ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      ) : (
                        `Commencer ${titre}`
                      )}
                    </button>
                    {erreurCreation && (
                      <p role="alert" className="mt-1.5 text-center text-xs text-danger">
                        {erreurCreation}
                      </p>
                    )}
                  </div>
                )}
                {menu && enCours && (
                  <div className="absolute bottom-full left-5 right-5 grand:left-6 grand:right-6">
                    <MenuSuivi
                      feuille={!grand}
                      titre={titre}
                      entrainementId={enCours.id}
                      sessions={enCours.sessions}
                      totalErreurs={enCours.erreurs}
                      plusRef={plusRef}
                      demandeFermeture={fermerMenu}
                      onModifie={recharger}
                      onPhoto={choisirPhoto}
                      onFermer={menuFerme}
                    />
                  </div>
                )}
                {erreurPhoto && <p className="mb-2 text-xs text-danger">{erreurPhoto}</p>}
                <ChampQuestion
                  exercice={affiche}
                  userId={userId}
                  fil={fil}
                  images={photos}
                  onImages={(p) => {
                    setPhotos(p)
                    setErreurPhoto(null)
                  }}
                  plusRef={plusRef}
                  envoyerMessage={conversations ? envoyerConversation : undefined}
                  // + : suivi de l'entraînement en cours ; exercice pas encore
                  // commencé : Suggestion.
                  onPlus={enCours ? () => (menu ? fermerMenu.current() : setMenu(true)) : ouvrirSuggestion}
                />
              </>
            )}
            <input ref={fichierRef} type="file" accept="image/*" multiple onChange={photoChoisie} className="hidden" />
          </div>
        </div>
      )}

      {grille && (
        <GrillePixels
          pixels={pixelsAnneau}
          origine={grille.origine}
          celebration={grille.celebration}
          objectif={objectif}
          zoneRef={racineRef}
          // « Exercice suivant » : Suggestion (les données sont en général
          // déjà relues ; sinon elle attend la proposition).
          onFermee={(suivant) => {
            const avant = pixelsLocaux?.avant ?? null
            setGrille(null)
            if (suivant) setSuggestion({ attente: avant })
          }}
        />
      )}

      {suggestion && (
        <Suggestion
          userId={userId}
          parcours={parcours}
          initiale={initiale}
          suggere={donnees.suggere}
          attente={attenteSuggestion}
          onFermer={suggestionFermee}
        />
      )}

      {methode && <FeuilleMethode finie={methodeFinie} onFinie={videoFinie} onFermee={methodeFermee} />}
    </div>
  )
}

// Pastille « Comment s'entraîner · 1 min » : ouvre la feuille « Ta méthode » ;
// ✕ (bouton séparé) la masque sur cet appareil.
function PastilleMethode({ onOuvrir, onMasquer }: { onOuvrir: () => void; onMasquer: () => void }) {
  return (
    <div className="mt-2.5 flex">
      <div className="flex h-9 items-center rounded-full" style={{ background: VIOLET_FOND }}>
        <button
          type="button"
          onClick={onOuvrir}
          className="flex h-9 items-center gap-2 rounded-full pl-1.5 pr-1 text-[13px] font-bold"
          style={{ color: VIOLET }}
        >
          <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full" style={{ background: VIOLET }}>
            <svg width="10" height="10" viewBox="0 0 10 10">
              <path d="M3 1.5v7l5.5-3.5z" fill="#fff" />
            </svg>
          </span>
          {TEXTES_VIDEO_METHODE.pastille}
        </button>
        <button
          type="button"
          onClick={onMasquer}
          aria-label={TEXTES_VIDEO_METHODE.masquer}
          className="flex h-9 min-w-[32px] items-center justify-center rounded-full pr-1.5 text-[13px] font-bold"
          style={{ color: '#9B7BE0' }}
        >
          ✕
        </button>
      </div>
    </div>
  )
}

// Bandeau d'un exercice passé : ✓ « Réussi le 21 nov. · 1h10 · 6 erreurs »
// (vert), ✗ « Échoué le … » (rouge), sinon • « Terminé le … » (neutre) ;
// lien de retour vers l'exercice du jour. Date à l'heure de Paris (même
// texte au rendu serveur et dans le navigateur).
function BandeauLecture({ bilan, libelleRetour }: { bilan: LigneHistorique; libelleRetour: string }) {
  const date = new Date(bilan.dateFin).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/Paris',
  })
  const verbe = bilan.etat === 'reussi' ? 'Réussi' : bilan.etat === 'echoue' ? 'Échoué' : 'Terminé'
  const texte = [
    `${verbe} le ${date}`,
    bilan.minutes !== null ? formatDuree(bilan.minutes) : null,
    bilan.erreurs !== null ? libelleErreurs(bilan.erreurs) : null,
  ]
    .filter((m): m is string => !!m)
    .join(' · ')
  const couleur = bilan.etat === 'reussi' ? VERT : bilan.etat === 'echoue' ? ROUGE : '#1E2233'
  const fond = bilan.etat === 'reussi' ? VERT_FOND : bilan.etat === 'echoue' ? ROUGE_FOND : '#EEEEF1'
  const symbole = bilan.etat === 'reussi' ? '✓' : bilan.etat === 'echoue' ? '✗' : '•'

  return (
    <div
      className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-4 py-2.5"
      style={{ background: fond, color: couleur }}
    >
      <p className="text-sm font-bold">
        {symbole} {texte}
      </p>
      <Link href="/" className="inline-flex min-h-[36px] items-center text-sm font-semibold underline-offset-2 hover:underline">
        {libelleRetour}
      </Link>
    </div>
  )
}
