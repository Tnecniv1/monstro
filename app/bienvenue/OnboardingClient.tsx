'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { SEGMENTS_ONBOARDING, type SegmentOnboarding } from '@/lib/onboarding'
import { construireTest, etapeDepart, prochaineQuestion, type Reponses } from '@/lib/parcours/positionnement'
import { ligneReponse, type LigneReponse } from './ligneReponse'
import type { Bilan } from './bilan'
import QcmTexte from '../components/QcmTexte'
import { BORDURE, GRIS_FRISE, TEXTE, VIOLET, VIOLET_FOND } from '../parcours/couleursFrise'
import { Etiquette, LigneFrise, PointArrivee, PointDepart } from '../parcours/FriseVerticale'
import { jakarta } from '../parcours/police'

export type EtapeBienvenue = { id: string; ordre: number; type: 'feuille' | 'examen'; titre: string }

export type QuestionBienvenue = {
  // Identifiant dans le test, « <etape_id>:<question_id> » (rattacherQuestionsParSet).
  id: string
  // id de la ligne qcm_positionnement
  question_id: string
  etape_id: string
  ordre: number
  reponses_correctes: string[] | null
  enonce: string
  choix: { id: string; texte: string }[]
  image_url: string | null
}

export type ParcoursPresente = { id: string; nom: string; description: string | null; presentation: string | null }

export type DonneesOnboarding =
  | { etape: null; erreur: string }
  | { etape: 'objectif'; erreur: string }
  | { etape: 'objectif'; parcours: { id: string; nom: string; description: string | null }[] }
  | { etape: 'test'; erreur: string }
  | { etape: 'test'; parcours: ParcoursPresente; etapes: EtapeBienvenue[]; questions: QuestionBienvenue[] }
  | { etape: 'positionnement'; erreur: string }
  | {
      etape: 'positionnement'
      parcours: { nom: string }
      bilan: Bilan
      // « samedi 19/12 à 18h45 » (user_profile.premiere_session_at), null si non fixée.
      premiereSeance: string | null
    }

const LIBELLES: Record<SegmentOnboarding, string> = {
  objectif: 'Objectif',
  presentation: 'Présentation',
  test: 'Test',
  positionnement: 'Positionnement',
}

const VERT = '#16784C'
const ORANGE = '#B8472A'
const GRIS_TEXTE = '#69707D'

const ERREUR_ECRITURE = 'L’enregistrement a échoué. Vérifie ta connexion et réessaie.'

const btnAction =
  'h-14 w-full rounded-2xl bg-accent text-sm font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 disabled:opacity-40'

// Carte blanche du style de la frise « Mon parcours ».
const carte = 'rounded-[14px] border bg-white'

// Onboarding plein écran (sans barre d'onglets) : barre de progression en
// 4 segments, contenu, gros bouton d'action en bas. Largeur max 420 px.
// Police et couleurs de la frise « Mon parcours » (app/parcours).
export default function OnboardingClient({ userId, donnees }: { userId: string; donnees: DonneesOnboarding }) {
  const router = useRouter()
  // Étape « test » : Présentation d'abord, puis le test après « Faire le test ».
  const [testOuvert, setTestOuvert] = useState(false)

  const segment: SegmentOnboarding | null =
    donnees.etape === 'test' ? (testOuvert ? 'test' : 'presentation') : donnees.etape

  return (
    <div className={`${jakarta.className} flex min-h-dvh justify-center bg-bg`} style={{ color: TEXTE }}>
      <div className="flex min-h-dvh w-full max-w-[420px] flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <EnTete segment={segment} />
        {'erreur' in donnees ? (
          <Erreur message={donnees.erreur} onReessayer={() => router.refresh()} />
        ) : donnees.etape === 'objectif' ? (
          <EtapeObjectif userId={userId} parcours={donnees.parcours} />
        ) : donnees.etape === 'test' ? (
          testOuvert ? (
            <EtapeTest userId={userId} parcoursId={donnees.parcours.id} etapes={donnees.etapes} questions={donnees.questions} />
          ) : (
            <EtapePresentation parcours={donnees.parcours} etapes={donnees.etapes} onFaireTest={() => setTestOuvert(true)} />
          )
        ) : (
          <EtapePositionnement
            userId={userId}
            objectif={donnees.parcours.nom}
            bilan={donnees.bilan}
            premiereSeance={donnees.premiereSeance}
          />
        )}
      </div>
    </div>
  )
}

function EnTete({ segment }: { segment: SegmentOnboarding | null }) {
  const courant = segment ? SEGMENTS_ONBOARDING.indexOf(segment) : -1
  async function deconnecter() {
    await createClient().auth.signOut()
    window.location.assign('/')
  }
  return (
    <header className="mb-6 space-y-2">
      <div className="flex gap-1.5">
        {SEGMENTS_ONBOARDING.map((s, i) => (
          <div key={s} className="min-w-0 flex-1 space-y-1">
            <div className="h-1.5 rounded-full" style={{ background: i <= courant ? VIOLET : GRIS_FRISE }} />
            <p
              className={`truncate text-[11px] font-semibold ${i < courant ? 'text-text-secondary' : 'text-text-muted'}`}
              style={i === courant ? { color: VIOLET } : undefined}
            >
              {LIBELLES[s]}
            </p>
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={deconnecter} className="text-xs text-text-muted hover:text-text-secondary">
          Se déconnecter
        </button>
      </div>
    </header>
  )
}

function Erreur({ message, onReessayer }: { message: string; onReessayer: () => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-text-primary">{message}</div>
      </div>
      <button type="button" onClick={onReessayer} className={btnAction}>
        Réessayer
      </button>
    </div>
  )
}

// Contenu défilant au-dessus d'un pied fixé en bas de l'écran.
function Ecran({ children, pied }: { children: React.ReactNode; pied: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-5 pb-4">{children}</div>
      <div className="sticky bottom-0 -mx-4 space-y-3 bg-bg px-4 pb-[max(0px,env(safe-area-inset-bottom))] pt-2">
        {pied}
      </div>
    </div>
  )
}

function Titre({ titre, sousTitre }: { titre: string; sousTitre?: string }) {
  return (
    <div className="space-y-1.5">
      <h1 className="text-2xl font-extrabold leading-tight text-text-primary">{titre}</h1>
      {sousTitre && <p className="text-sm text-text-secondary">{sousTitre}</p>}
    </div>
  )
}

// Petit libellé violet en capitales (« TON PARCOURS », « TON BILAN »…).
function Surtitre({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: VIOLET }}>
      {children}
    </p>
  )
}

// Titre de section en capitales grises, avec un complément éventuel à droite.
function Section({ titre, complement, children }: { titre: string; complement?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">{titre}</h2>
        {complement && <span className="text-xs text-text-muted">{complement}</span>}
      </div>
      {children}
    </section>
  )
}

function MessageErreur({ message }: { message: string | null }) {
  if (!message) return null
  return <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">{message}</p>
}

function pluriel(n: number, singulier: string, plurielTexte: string) {
  return `${n} ${n > 1 ? plurielTexte : singulier}`
}

// ─── Étape 1 : Objectif ────────────────────────────────────────────────────

function EtapeObjectif({
  userId,
  parcours,
}: {
  userId: string
  parcours: { id: string; nom: string; description: string | null }[]
}) {
  const router = useRouter()
  const [choix, setChoix] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function continuer() {
    if (!choix) return
    setEnCours(true)
    setErreur(null)
    const { error } = await createClient().from('parcours_eleve').insert({
      user_id: userId,
      parcours_id: choix,
      created_at: new Date().toISOString(),
      etape_depart_id: null,
      positionnement_at: null,
      date_objectif: null,
    })
    if (error) {
      console.error('[bienvenue] objectif', error)
      setErreur(ERREUR_ECRITURE)
      setEnCours(false)
      return
    }
    router.refresh()
  }

  return (
    <Ecran
      pied={
        <>
          <MessageErreur message={erreur} />
          <button type="button" onClick={continuer} disabled={!choix || enCours} className={btnAction}>
            {enCours ? 'Enregistrement…' : erreur ? 'Réessayer' : 'Continuer'}
          </button>
        </>
      }
    >
      <Titre titre="Quel est ton objectif ?" sousTitre="Monstro construit ton parcours à partir de ton examen." />
      {parcours.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-text-muted">
          Aucun objectif n’est disponible pour le moment.
        </p>
      ) : (
        <ul className="space-y-3">
          {parcours.map((p) => {
            const actif = p.id === choix
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setChoix(p.id)}
                  aria-pressed={actif}
                  className={`w-full rounded-2xl px-4 py-4 text-left transition-colors ${
                    actif ? 'border-2 border-accent bg-accent-soft' : 'border border-border bg-surface hover:bg-surface-2'
                  }`}
                >
                  <span className={`block text-base font-bold ${actif ? 'text-accent' : 'text-text-primary'}`}>{p.nom}</span>
                  {p.description && <span className="mt-1 block text-sm text-text-secondary">{p.description}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Ecran>
  )
}

// ─── Étape 2 : Présentation du parcours ────────────────────────────────────

const POINTS_COMMENT = [
  'Une feuille à la fois : tu termines une étape avant de passer à la suivante.',
  'Une session de 5 à 15 minutes par jour, au même endroit, à la même heure.',
]
const POINT_EXAMEN = 'Des sujets type bac, pour t’entraîner dans les conditions de l’examen.'

function EtapePresentation({
  parcours,
  etapes,
  onFaireTest,
}: {
  parcours: ParcoursPresente
  etapes: EtapeBienvenue[]
  onFaireTest: () => void
}) {
  const livrets = etapes.filter((e) => e.type === 'feuille').length
  const sujets = etapes.filter((e) => e.type === 'examen').length
  const compteur = [
    livrets > 0 ? pluriel(livrets, 'livret', 'livrets') : null,
    sujets > 0 ? pluriel(sujets, 'sujet type bac', 'sujets type bac') : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const points = sujets > 0 ? [...POINTS_COMMENT, POINT_EXAMEN] : POINTS_COMMENT
  const presentation = parcours.presentation?.trim()

  return (
    <Ecran
      pied={
        <button type="button" onClick={onFaireTest} className={btnAction}>
          Faire le test
        </button>
      }
    >
      <div className="space-y-2">
        <Surtitre>Ton parcours</Surtitre>
        <h1 className="text-2xl font-extrabold leading-tight">{parcours.nom}</h1>
        {parcours.description && <p className="text-sm text-text-secondary">Ton objectif : {parcours.description}</p>}
      </div>

      {presentation && (
        <div className={`${carte} space-y-1.5 p-4`} style={{ borderColor: BORDURE }}>
          <p className="text-sm font-bold">Pourquoi ce parcours</p>
          <p className="whitespace-pre-line text-sm leading-relaxed text-text-secondary">{presentation}</p>
        </div>
      )}

      <Section titre="Les étapes" complement={compteur || undefined}>
        <ol>
          <PointDepart libelle="Test de positionnement" segmentBas={GRIS_FRISE} />
          {etapes.map((e) => (
            <LigneFrise key={e.id} couleur={GRIS_FRISE} segmentBas={GRIS_FRISE}>
              <CarteEtapeOnboarding titre={e.titre} examen={e.type === 'examen'} statut={{ texte: 'À venir', couleur: GRIS_TEXTE }} />
            </LigneFrise>
          ))}
          <PointArrivee libelle={`Objectif ${parcours.nom}`} segmentHaut={GRIS_FRISE} />
        </ol>
      </Section>

      <Section titre="Comment ça marche">
        <ol className="space-y-2">
          {points.map((p, i) => (
            <li key={p} className={`${carte} flex gap-3 p-3`} style={{ borderColor: BORDURE }}>
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                style={{ background: VIOLET_FOND, color: VIOLET }}
              >
                {i + 1}
              </span>
              <p className="text-sm leading-relaxed">{p}</p>
            </li>
          ))}
        </ol>
      </Section>

      <p className="text-sm text-text-secondary">
        Prochaine étape : un test d’une dizaine de questions pour trouver ton point de départ. Ce n’est pas une note.
      </p>
    </Ecran>
  )
}

// Carte d'une étape dans les frises de l'onboarding.
function CarteEtapeOnboarding({
  titre,
  examen,
  statut,
  barre = false,
  attenue = false,
  encadre = false,
  detail,
}: {
  titre: string
  examen: boolean
  statut: { texte: string; couleur: string }
  // Étape acquise : titre barré, carte grisée.
  barre?: boolean
  attenue?: boolean
  // Étape de départ : bordure violette.
  encadre?: boolean
  detail?: string
}) {
  return (
    <div
      className={`${carte} space-y-1 px-3 py-3 ${attenue ? 'opacity-60' : ''}`}
      style={{ borderColor: encadre ? VIOLET : BORDURE, borderWidth: encadre ? 2 : undefined }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={`${examen ? 'line-clamp-2' : 'truncate'} text-sm font-semibold ${barre ? 'line-through' : ''}`} title={titre}>
          {titre}
        </span>
        <span className="shrink-0 text-xs font-semibold" style={{ color: statut.couleur }}>
          {statut.texte}
        </span>
      </div>
      {examen && (
        <p className="flex">
          <Etiquette texte="Examen" couleur={VIOLET} fond={VIOLET_FOND} />
        </p>
      )}
      {detail && <p className="text-xs text-text-secondary">{detail}</p>}
    </div>
  )
}

// ─── Étape 3 : Test de positionnement ──────────────────────────────────────

// Enregistre une réponse du test (positionnement_reponse) en arrière-plan.
// La promesse est gardée : l'écran Positionnement relit ces réponses, on les
// attend donc avant de recharger la page. Un échec est seulement journalisé.
function journaliserReponse(ligne: LigneReponse): Promise<void> {
  try {
    return Promise.resolve(
      createClient()
        .from('positionnement_reponse')
        .insert(ligne)
        .then(({ error }) => {
          if (error) console.error('[bienvenue] positionnement_reponse', error)
        })
    ).catch((e) => console.error('[bienvenue] positionnement_reponse', e))
  } catch (e) {
    console.error('[bienvenue] positionnement_reponse', e)
    return Promise.resolve()
  }
}

// Identifiant d'un passage du test (crypto.randomUUID, repli si absent).
function nouveauPassage(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

function EtapeTest({
  userId,
  parcoursId,
  etapes,
  questions,
}: {
  userId: string
  parcoursId: string
  etapes: EtapeBienvenue[]
  questions: QuestionBienvenue[]
}) {
  const router = useRouter()
  // Passage en cours (un par « Commencer le test ») : regroupe ses réponses.
  const [passageId, setPassageId] = useState<string | null>(null)
  const test = useMemo(() => construireTest(etapes, questions), [etapes, questions])
  const [enQuestions, setEnQuestions] = useState(false)
  // Réponses en mémoire seulement : un élève qui quitte recommence le test.
  const [reponses, setReponses] = useState<Reponses>({})
  // Questions déjà répondues dans le passage : une deuxième réponse (double
  // appui dans la même image) n'est ni comptée ni journalisée.
  const dejaRepondues = useRef<Set<string>>(new Set())
  // Enregistrements des réponses en cours, attendus avant le rechargement.
  const enregistrements = useRef<Promise<void>[]>([])
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Écriture à refaire en cas d'échec (« Réessayer »).
  const [aEnregistrer, setAEnregistrer] = useState<{ departId: string | null } | null>(null)

  const sansQuestion = questions.length === 0

  // Départ enregistré (positionnement_at), puis page relue : étape Positionnement.
  async function enregistrer(departId: string | null) {
    setEnCours(true)
    setErreur(null)
    setAEnregistrer({ departId })
    const maintenant = new Date().toISOString()
    const { data, error } = await createClient()
      .from('parcours_eleve')
      .update({ etape_depart_id: departId, positionnement_at: maintenant, updated_at: maintenant })
      .eq('user_id', userId)
      .select('user_id')
    if (error || !data || data.length === 0) {
      console.error('[bienvenue] positionnement', error ?? '0 ligne mise à jour')
      setErreur(ERREUR_ECRITURE)
      setEnCours(false)
      return
    }
    setAEnregistrer(null)
    await Promise.allSettled(enregistrements.current)
    router.refresh()
  }

  function terminer(r: Reponses) {
    enregistrer(etapeDepart(test, r))
  }

  function commencer() {
    setReponses({})
    dejaRepondues.current = new Set()
    enregistrements.current = []
    setPassageId(nouveauPassage())
    if (!prochaineQuestion(test, {})) terminer({})
    else setEnQuestions(true)
  }

  function repondre(questionId: string, choix: string[] | null) {
    if (dejaRepondues.current.has(questionId)) return
    dejaRepondues.current.add(questionId)
    const question = questions.find((q) => q.id === questionId)
    if (question && passageId) {
      enregistrements.current.push(journaliserReponse(ligneReponse({ passageId, userId, parcoursId, question, choix })))
    }
    const suivantes = { ...reponses, [questionId]: choix }
    setReponses(suivantes)
    if (!prochaineQuestion(test, suivantes)) terminer(suivantes)
  }

  function reessayer() {
    if (aEnregistrer) enregistrer(aEnregistrer.departId)
  }

  // Parcours sans aucune question : pas de test, départ au début.
  if (sansQuestion) {
    return (
      <Ecran
        pied={
          <>
            <MessageErreur message={erreur} />
            <button type="button" onClick={erreur ? reessayer : () => enregistrer(null)} disabled={enCours} className={btnAction}>
              {enCours ? 'Enregistrement…' : erreur ? 'Réessayer' : 'Continuer'}
            </button>
          </>
        }
      >
        <Titre
          titre="Trouvons ton point de départ"
          sousTitre="Ton parcours n’a pas encore de test : tu commences au début. Si c’est trop facile, tu avanceras très vite."
        />
      </Ecran>
    )
  }

  if (enQuestions) {
    const question = prochaineQuestion(test, reponses)
    const total = questions.length
    const repondues = Object.keys(reponses).length
    if (!question || erreur || enCours) {
      // Fin du test : enregistrement du départ (ou échec à réessayer).
      return (
        <Ecran
          pied={
            erreur ? (
              <>
                <MessageErreur message={erreur} />
                <button type="button" onClick={reessayer} disabled={enCours} className={btnAction}>
                  Réessayer
                </button>
              </>
            ) : null
          }
        >
          <p className="pt-10 text-center text-sm text-text-muted">Calcul de ton point de départ…</p>
        </Ecran>
      )
    }
    return (
      <QuestionTest
        key={question.id}
        question={question}
        numero={repondues + 1}
        progression={total > 0 ? repondues / total : 0}
        onRepondre={(choix) => repondre(question.id, choix)}
      />
    )
  }

  return (
    <Ecran
      pied={
        <>
          <MessageErreur message={erreur} />
          <button type="button" onClick={erreur ? reessayer : commencer} disabled={enCours} className={btnAction}>
            {enCours ? 'Enregistrement…' : erreur ? 'Réessayer' : 'Commencer le test'}
          </button>
        </>
      }
    >
      <Titre
        titre="Trouvons ton point de départ"
        sousTitre="Une dizaine de questions, 5 à 10 minutes. Si tu ne sais pas, réponds « Je ne sais pas » : c’est ce qui nous aide le plus à bien te placer."
      />
      <div className="rounded-2xl border border-border bg-surface p-4 text-sm font-semibold text-text-primary">
        Ce n’est pas une note.
      </div>
    </Ecran>
  )
}

// Durée pendant laquelle une question qui vient de s'afficher ignore les appuis.
const VERROU_MS = 400

function QuestionTest({
  question,
  numero,
  progression,
  onRepondre,
}: {
  question: QuestionBienvenue
  numero: number
  progression: number
  onRepondre: (choix: string[] | null) => void
}) {
  const multiple = (question.reponses_correctes?.length ?? 0) > 1
  const [coches, setCoches] = useState<string[]>([])

  // Verrou anti double appui : pendant VERROU_MS après l'affichage de la
  // question (composant remonté à chaque question, key={question.id}), les
  // appuis sur les boutons de réponse sont ignorés, sans changement visuel.
  // Vaut aussi pour la première question (double appui sur « Commencer »).
  const afficheeA = useRef<number | null>(null)
  useEffect(() => {
    afficheeA.current = performance.now()
  }, [])
  function verrouille(): boolean {
    return afficheeA.current === null || performance.now() - afficheeA.current < VERROU_MS
  }

  function basculer(id: string) {
    if (verrouille()) return
    setCoches((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  }

  function valider(choix: string[] | null) {
    if (verrouille()) return
    onRepondre(choix)
  }

  const btnChoix = 'w-full rounded-2xl border px-4 py-3.5 text-left text-sm transition-colors'

  return (
    <Ecran
      pied={
        multiple ? (
          <button type="button" onClick={() => valider(coches)} disabled={coches.length === 0} className={btnAction}>
            Valider
          </button>
        ) : null
      }
    >
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">Question {numero}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.round(progression * 100)}%` }} />
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <div className="text-base leading-relaxed text-text-primary">
          <QcmTexte text={question.enonce} />
        </div>
        {question.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={question.image_url} alt="" className="mx-auto max-h-64 rounded-lg" />
        )}
      </div>

      {multiple && <p className="text-xs font-semibold text-text-muted">Plusieurs réponses possibles</p>}

      <ul className="space-y-2">
        {question.choix.map((c) => {
          const coche = coches.includes(c.id)
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => (multiple ? basculer(c.id) : valider([c.id]))}
                aria-pressed={multiple ? coche : undefined}
                className={`${btnChoix} flex items-start gap-3 ${
                  coche ? 'border-2 border-accent bg-accent-soft' : 'border-border bg-surface hover:bg-surface-2'
                }`}
              >
                {multiple && (
                  <span
                    aria-hidden
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                      coche ? 'border-accent bg-accent text-white' : 'border-border-strong bg-surface'
                    }`}
                  >
                    {coche ? '✓' : ''}
                  </span>
                )}
                <span className="min-w-0 text-text-primary">
                  <QcmTexte text={c.texte} />
                </span>
              </button>
            </li>
          )
        })}
        <li>
          <button
            type="button"
            onClick={() => valider(null)}
            className={`${btnChoix} border-dashed border-border-strong bg-surface text-center font-semibold text-text-secondary hover:bg-surface-2`}
          >
            Je ne sais pas
          </button>
        </li>
      </ul>
    </Ecran>
  )
}

// ─── Étape 4 : Positionnement (résultat) ───────────────────────────────────

function EtapePositionnement({
  userId,
  objectif,
  bilan,
  premiereSeance,
}: {
  userId: string
  objectif: string
  bilan: Bilan
  premiereSeance: string | null
}) {
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const { score, lignes, depart, frise } = bilan

  // Fin de l'onboarding : onboarding_termine_at, puis l'accueil (rechargement
  // complet : le middleware relit l'état).
  async function cestParti() {
    setEnCours(true)
    setErreur(null)
    const { data, error } = await createClient()
      .from('user_profile')
      .update({ onboarding_termine_at: new Date().toISOString() })
      .eq('id', userId)
      .select('id')
    if (error || !data || data.length === 0) {
      console.error('[bienvenue] onboarding_termine_at', error ?? '0 ligne mise à jour')
      setErreur(ERREUR_ECRITURE)
      setEnCours(false)
      return
    }
    window.location.assign('/')
  }

  return (
    <Ecran
      pied={
        <>
          <MessageErreur message={erreur} />
          <button type="button" onClick={cestParti} disabled={enCours} className={btnAction}>
            {enCours ? 'Enregistrement…' : erreur ? 'Réessayer' : 'C’est parti'}
          </button>
        </>
      }
    >
      {score && (
        <div className="space-y-1">
          <Surtitre>Ton résultat</Surtitre>
          <p className="text-4xl font-extrabold leading-tight">
            {score.justes}/{score.total}
          </p>
          <p className="text-sm text-text-secondary">bonnes réponses au test</p>
        </div>
      )}

      {lignes.length > 0 && (
        <Section titre="Ton bilan">
          <ul className={`${carte} divide-y`} style={{ borderColor: BORDURE }}>
            {lignes.map((l) => {
              const acquis = l.statut === 'acquis'
              return (
                <li key={l.id} className="space-y-2 px-4 py-3" style={{ borderColor: BORDURE }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{l.titre}</p>
                      <p className="text-xs text-text-secondary">
                        {pluriel(l.justes, 'bonne réponse', 'bonnes réponses')} sur {l.total}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold" style={{ color: acquis ? VERT : ORANGE }}>
                      {acquis ? 'Acquis' : 'À travailler'}
                    </span>
                  </div>
                  {l.chapitres.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {l.chapitres.map((c) => (
                        <span
                          key={c.nom}
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={
                            c.justes / c.total < 0.5
                              ? { color: ORANGE, background: '#FBEDE8' }
                              : { color: VIOLET, background: VIOLET_FOND }
                          }
                        >
                          {c.nom} · {c.justes}/{c.total}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Section>
      )}

      <Section titre="Ton point de départ">
        <p className="text-lg font-extrabold leading-snug">
          {depart ? `Tu commences au ${depart.titre}` : 'Tu commences au début de ton parcours'}
        </p>
        {frise.length > 0 && (
          <ol>
            <PointDepart libelle="Test de positionnement" segmentBas={VIOLET} />
            {frise.map((e, i) => {
              const couleur = e.statut === 'a_venir' ? GRIS_FRISE : VIOLET
              const suivante = frise[i + 1]
              const segmentBas = suivante ? (suivante.statut === 'a_venir' ? GRIS_FRISE : VIOLET) : GRIS_FRISE
              return (
                <LigneFrise key={e.id} couleur={couleur} segmentBas={segmentBas} courante={e.statut === 'depart'}>
                  {e.statut === 'acquis' ? (
                    <CarteEtapeOnboarding
                      titre={e.titre}
                      examen={e.type === 'examen'}
                      statut={{ texte: 'Acquis', couleur: GRIS_TEXTE }}
                      barre
                      attenue
                    />
                  ) : e.statut === 'depart' ? (
                    <CarteEtapeOnboarding
                      titre={e.titre}
                      examen={e.type === 'examen'}
                      statut={{ texte: 'Tu commences ici', couleur: VIOLET }}
                      encadre
                      detail="Tu le reprends depuis le début, exercice par exercice."
                    />
                  ) : (
                    <CarteEtapeOnboarding
                      titre={e.titre}
                      examen={e.type === 'examen'}
                      statut={{ texte: 'À venir', couleur: GRIS_TEXTE }}
                    />
                  )}
                </LigneFrise>
              )
            })}
            <PointArrivee libelle={`Objectif ${objectif}`} segmentHaut={GRIS_FRISE} />
          </ol>
        )}
      </Section>

      <div className={`${carte} space-y-1.5 p-4`} style={{ borderColor: BORDURE }}>
        <p className="text-sm font-bold">Pourquoi ici</p>
        <p className="text-sm leading-relaxed text-text-secondary">{bilan.pourquoi}</p>
      </div>

      <Section titre="Ce qui t’attend">
        <p className="text-sm">Une session de 5 à 15 minutes par jour, au même endroit, à la même heure.</p>
        {premiereSeance && (
          <div className={`${carte} p-4 text-sm font-semibold`} style={{ borderColor: VIOLET, background: VIOLET_FOND }}>
            Ta première séance : {premiereSeance}
          </div>
        )}
      </Section>
    </Ecran>
  )
}
