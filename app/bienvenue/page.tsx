import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { etapeOnboarding, premiereAssignation } from '@/lib/onboarding'
import { rattacherQuestionsParSet } from '@/lib/parcours/positionnement'
import { formaterMoment } from '@/lib/client/analyseReponse'
import { difficulte, nombreProblemes, titreCourtExamen } from '@/lib/parcours/volume'
import { calculerBilan, type ReponseLue } from './bilan'
import OnboardingClient, { type DonneesOnboarding, type EtapeBienvenue, type QuestionBienvenue } from './OnboardingClient'

export const metadata: Metadata = { title: 'Bienvenue · Monstro' }
export const dynamic = 'force-dynamic'

type LigneEtape = {
  id: string
  ordre: number
  type: 'feuille' | 'examen'
  feuille_id: string | null
  qcm_set_id: string | null
  libelle: string | null
  exo_debut: number | null
  exo_fin: number | null
  feuille: { titre: string; volume: number | null; programme: string | null } | null
}

// Ligne de qcm_positionnement (questions rangées en sets).
type LigneQuestion = {
  id: string
  set_id: string
  ordre: number
  actif: boolean
  enonce: string
  choix: { id: string; texte: string }[] | null
  reponses_correctes: string[] | null
  image_url: string | null
}

type Assignation = { parcours_id: string; positionnement_at: string | null; etape_depart_id: string | null }

type Client = ReturnType<typeof createClient>

// Onboarding v2 (règles dans lib/onboarding.ts) : Objectif → Présentation →
// Test → Positionnement. Le middleware y envoie l'élève tant qu'il n'a pas
// fini ; la page recalcule l'étape et ne charge que ce dont elle a besoin.
// Une erreur de lecture affiche un message et « Réessayer », jamais un écran
// blanc.
export default async function BienvenuePage() {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/')

  const { data: profile, error: errProfil } = await supabase
    .from('user_profile')
    .select('role, plan, onboarding_termine_at, premiere_session_at, parcours_eleve ( parcours_id, positionnement_at, etape_depart_id )')
    .eq('id', user.id)
    .single()
  if (errProfil || !profile) {
    console.error('[bienvenue] profil', errProfil)
    return <OnboardingClient userId={user.id} donnees={{ etape: null, erreur: 'Impossible de charger ton profil.' }} />
  }

  const assignation = premiereAssignation(profile.parcours_eleve as Assignation | Assignation[] | null)
  const etape = etapeOnboarding({
    role: profile.role,
    plan: profile.plan,
    onboardingTermineAt: profile.onboarding_termine_at as string | null,
    assignation,
  })
  if (!etape) redirect('/')

  let donnees: DonneesOnboarding
  if (etape === 'objectif') donnees = await chargerObjectifs(supabase)
  else if (etape === 'test') donnees = await chargerTest(supabase, assignation!.parcours_id)
  else
    donnees = await chargerPositionnement(
      supabase,
      user.id,
      assignation!,
      (profile.premiere_session_at as string | null) ?? null
    )

  return <OnboardingClient key={etape} userId={user.id} donnees={donnees} />
}

async function chargerObjectifs(supabase: Client): Promise<DonneesOnboarding> {
  const { data, error } = await supabase
    .from('parcours')
    .select('id, nom, description')
    .eq('actif', true)
    .order('ordre')
    .order('created_at')
  if (error) {
    console.error('[bienvenue] parcours', error)
    return { etape: 'objectif', erreur: 'Impossible de charger les objectifs.' }
  }
  return { etape: 'objectif', parcours: data ?? [] }
}

// Parcours (nom) et ses étapes, dans l'ordre, avec leur nombre de problèmes,
// leur programme et leur difficulté (lib/parcours/volume.ts).
async function chargerParcours(supabase: Client, parcoursId: string) {
  const [{ data: parcours, error: errParcours }, { data: lignesEtapes, error: errEtapes }] = await Promise.all([
    supabase.from('parcours').select('id, nom').eq('id', parcoursId).single(),
    supabase
      .from('parcours_etape')
      .select(
        'id, ordre, type, feuille_id, qcm_set_id, libelle, exo_debut, exo_fin, feuille:feuille_entrainement ( titre, volume, programme )'
      )
      .eq('parcours_id', parcoursId)
      .order('ordre'),
  ])
  if (errParcours || !parcours || errEtapes) {
    console.error('[bienvenue] parcours', errParcours ?? errEtapes)
    return null
  }
  const lignes = (lignesEtapes ?? []) as unknown as LigneEtape[]
  const etapes: EtapeBienvenue[] = lignes.map((e, i) => {
    const titre = (e.type === 'examen' ? e.libelle : e.feuille?.titre) ?? e.feuille?.titre ?? e.libelle ?? 'Étape'
    return {
      id: e.id,
      ordre: e.ordre,
      type: e.type,
      titre: e.type === 'examen' ? titreCourtExamen(titre) : titre,
      problemes: nombreProblemes({ exo_debut: e.exo_debut, exo_fin: e.exo_fin, volume: e.feuille?.volume ?? null }),
      programme: e.feuille?.programme?.trim() || null,
      difficulte: difficulte(i, lignes.length),
    }
  })
  return {
    parcours: { id: parcours.id as string, nom: parcours.nom as string },
    lignes,
    etapes,
  }
}

async function chargerTest(supabase: Client, parcoursId: string): Promise<DonneesOnboarding> {
  const charge = await chargerParcours(supabase, parcoursId)
  if (!charge) return { etape: 'test', erreur: 'Impossible de charger ton parcours.' }
  const { parcours, lignes, etapes } = charge

  // Questions actives des sets choisis par les étapes (qcm_positionnement),
  // rattachées à leurs étapes par rattacherQuestionsParSet.
  let questions: QuestionBienvenue[] = []
  const setIds = Array.from(new Set(lignes.filter((e) => e.type === 'feuille' && e.qcm_set_id).map((e) => e.qcm_set_id!)))
  if (setIds.length > 0) {
    const { data: lignesQuestions, error: errQuestions } = await supabase
      .from('qcm_positionnement')
      .select('id, set_id, ordre, actif, enonce, choix, reponses_correctes, image_url')
      .in('set_id', setIds)
      .eq('actif', true)
      .order('ordre')
    if (errQuestions) {
      console.error('[bienvenue] qcm_positionnement', errQuestions)
      return { etape: 'test', erreur: 'Impossible de charger le test.' }
    }
    questions = rattacherQuestionsParSet(lignes, (lignesQuestions ?? []) as unknown as LigneQuestion[]).map((q) => ({
      id: q.id,
      question_id: q.question_id,
      etape_id: q.etape_id,
      ordre: q.ordre,
      reponses_correctes: q.reponses_correctes,
      enonce: q.enonce,
      choix: q.choix ?? [],
      image_url: q.image_url,
    }))
  }
  return { etape: 'test', parcours, etapes, questions }
}

// Résultat : réponses du dernier passage (passage_id de la réponse la plus
// récente de l'élève sur ce parcours), avec le chapitre de chaque question.
async function chargerPositionnement(
  supabase: Client,
  userId: string,
  assignation: Assignation,
  premiereSessionAt: string | null
): Promise<DonneesOnboarding> {
  const erreur: DonneesOnboarding = { etape: 'positionnement', erreur: 'Impossible de charger ton résultat.' }
  const charge = await chargerParcours(supabase, assignation.parcours_id)
  if (!charge) return erreur

  const { data: derniere, error: errDerniere } = await supabase
    .from('positionnement_reponse')
    .select('passage_id')
    .eq('user_id', userId)
    .eq('parcours_id', assignation.parcours_id)
    .not('passage_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (errDerniere) {
    console.error('[bienvenue] dernier passage', errDerniere)
    return erreur
  }

  let reponses: ReponseLue[] = []
  if (derniere?.passage_id) {
    const { data: lignes, error: errLignes } = await supabase
      .from('positionnement_reponse')
      .select('etape_id, juste, qcm_positionnement_id')
      .eq('user_id', userId)
      .eq('passage_id', derniere.passage_id)
    if (errLignes) {
      console.error('[bienvenue] réponses du passage', errLignes)
      return erreur
    }
    const lues = (lignes ?? []) as { etape_id: string; juste: boolean; qcm_positionnement_id: string | null }[]
    const ids = Array.from(new Set(lues.map((l) => l.qcm_positionnement_id).filter((id): id is string => !!id)))
    const chapitres = new Map<string, string | null>()
    if (ids.length > 0) {
      const { data: questions, error: errQuestions } = await supabase
        .from('qcm_positionnement')
        .select('id, chapitre')
        .in('id', ids)
      if (errQuestions) {
        console.error('[bienvenue] chapitres', errQuestions)
        return erreur
      }
      for (const q of (questions ?? []) as { id: string; chapitre: string | null }[]) chapitres.set(q.id, q.chapitre)
    }
    reponses = lues.map((l) => ({
      etape_id: l.etape_id,
      juste: !!l.juste,
      chapitre: l.qcm_positionnement_id ? chapitres.get(l.qcm_positionnement_id) ?? null : null,
    }))
  }

  return {
    etape: 'positionnement',
    parcours: { nom: charge.parcours.nom },
    bilan: calculerBilan(charge.etapes, assignation.etape_depart_id, reponses),
    premiereSeance: premiereSessionAt ? formaterMoment(new Date(premiereSessionAt)) : null,
  }
}
