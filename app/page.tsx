import type { Metadata } from 'next'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import type { UserProfile } from '@/lib/supabase/getUser'
import PixelGrid from './components/PixelGrid'
import StreakBadge from './components/StreakBadge'
import LogoutButton from './components/LogoutButton'
import MenuProfil from './components/accueil/MenuProfil'
import AvecBarreOnglets from './components/navigation/AvecBarreOnglets'
import EnonceFlottant from './components/enonce/EnonceFlottant'
import { chargerExerciceEnCours } from '@/lib/exerciceEnCours'
import LandingPage from './components/LandingPage'
import AccueilParcours from './components/accueil/AccueilParcours'
import ProchaineAction, { type EtatProchaineAction } from './components/accueil/ProchaineAction'
import { chargerParcoursEleve } from '@/lib/parcours/charger'
import { joursRestants } from '@/lib/parcours/progression'
import { evaluerParcours } from '@/lib/parcours/suggestion'
import { voitConversations, voitNouvelEcranExercice } from '@/lib/featureFlags'
import { redirect } from 'next/navigation'
import { chargerEcranExercice } from './components/exercice/chargement'
// Écran Exercice (en test) : code client chargé à la demande, seulement pour
// les comptes qui le voient ; l'accueil des autres comptes garde son poids.
import EcranExercice from './components/exercice/EcranExerciceDiffere'
import type { VideoMethode } from './components/exercice/EcranExercice'

export const metadata: Metadata = {
  title: 'Monstro — Apprendre à raisonner.',
  description: 'Monstro, la promesse de réussite. Apprendre à raisonner.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Monstro — Apprendre à raisonner.',
    description: 'Monstro, la promesse de réussite. Apprendre à raisonner.',
    url: '/',
    locale: 'fr_FR',
    type: 'website',
    siteName: 'Monstro',
  },
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined }
}) {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Visiteur non connecté → page d'accueil avec formulaire de connexion
  if (!user) return <LandingPage />

  const { data } = await supabase
    .from('user_profile')
    .select('pseudo, role, avatar_url, confidentiel, video_methode_vue_at, video_methode_finie_at')
    .eq('id', user.id)
    .single()
  const profile = data as
    | (UserProfile & {
        confidentiel: boolean | null
        video_methode_vue_at: string | null
        video_methode_finie_at: string | null
      })
    | null

  // Nouvel écran Exercice (en test, lib/featureFlags.ts) : barre latérale et
  // écran Exercice ; ?lecture=<id> : un exercice passé, en lecture (celui en
  // cours : l'écran normal).
  if (voitNouvelEcranExercice(user.id)) {
    const brut = Array.isArray(searchParams.lecture) ? searchParams.lecture[0] : searchParams.lecture
    const lectureId = brut && /^[0-9a-f-]{36}$/i.test(brut) ? brut : null
    // ?choix=<feuilleId>.<exo> : aperçu d'un exercice choisi dans Suggestion.
    const choixBrut = Array.isArray(searchParams.choix) ? searchParams.choix[0] : searchParams.choix
    const m = choixBrut?.match(/^([0-9a-f-]{36})\.([1-9][0-9]{0,3})$/i)
    const choix = m ? { feuilleId: m[1], exo: Number(m[2]) } : null
    const [donnees, videoMethode] = await Promise.all([
      chargerEcranExercice(supabase, user.id, lectureId, lectureId ? null : choix),
      chargerVideoMethode(supabase, user.id, profile),
    ])
    if (donnees.lecture && donnees.lecture !== 'introuvable' && donnees.lecture.bilan.etat === 'en_cours') redirect('/')
    return (
      <AvecBarreOnglets profil={{ role: profile?.role ?? null, confidentiel: profile?.confidentiel ?? null, userId: user.id }}>
        <EcranExercice
          key={lectureId ?? 'jour'}
          choix={choix}
          userId={user.id}
          isAdmin={profile?.role === 'admin'}
          conversations={voitConversations(user.id, profile?.role)}
          donnees={donnees}
          videoMethode={videoMethode}
        />
      </AvecBarreOnglets>
    )
  }

  const pseudo = profile?.pseudo ?? user.email ?? ''
  const isAdmin = profile?.role === 'admin'
  const avatarUrl = profile?.avatar_url ?? null

  const { data: entIds } = await supabase
    .from('entrainement')
    .select('id')
    .eq('user_id', user.id)

  const ids = entIds?.map((e) => e.id) ?? []

  const [{ count }, { data: sessionDates }, parcoursAccueil, exerciceEnCours] = await Promise.all([
    ids.length > 0
      ? supabase
          .from('observation')
          .select('id', { count: 'exact', head: true })
          .in('etat', ['succes', 'corrige'])
          .in('entrainement_id', ids)
      : Promise.resolve({ count: 0 }),
    ids.length > 0
      ? supabase
          .from('session')
          .select('date')
          .in('entrainement_id', ids)
          .order('date', { ascending: false })
      : Promise.resolve({ data: [] }),
    // Parcours assigné (élève ou admin) : nouvel accueil ; null = accueil actuel
    chargerParcoursEleve(supabase, user.id).catch((e: Error) => {
      console.error('[accueil] parcours', e.message)
      return null
    }),
    // Énoncé flottant et carte « Exercice n » (null : rien en cours).
    chargerExerciceEnCours(supabase, user.id).catch((e: Error) => {
      console.error('[accueil] exercice en cours', e.message)
      return null
    }),
  ])
  const evaluation = parcoursAccueil ? evaluerParcours(parcoursAccueil) : null
  const progression = evaluation?.progression ?? null
  // J-n de l'objectif (J+n une fois la date passée, J-0 le jour même) ; seulement avec une date.
  const jours = parcoursAccueil?.dateObjectif ? joursRestants(parcoursAccueil.dateObjectif) : null
  const compteARebours = jours === null ? null : jours >= 0 ? `J-${jours}` : `J+${-jours}`
  let prochaineAction: EtatProchaineAction = { type: 'aucune' }
  if (parcoursAccueil && progression) {
    // Règles dans lib/parcours/accompagnement.ts : activité en cours, Parcours
    // terminé, problème chaotique quand une feuille a son tour, sinon le parcours.
    const action = evaluation?.action ?? null
    if (action?.type === 'en_cours')
      prochaineAction = exerciceEnCours
        ? { type: 'en_cours', exo: exerciceEnCours.exo, titre: exerciceEnCours.titre }
        : { type: 'en_cours' }
    else if (action?.type === 'termine') prochaineAction = { type: 'termine' }
    else if (action?.type === 'commencer' && action.source === 'chaotique') {
      const feuille = parcoursAccueil.chaotiques.find((c) => c.id === action.accompagnementId)
      prochaineAction = { type: 'chaotique', feuilleId: action.feuilleId, titre: feuille?.titre ?? 'Feuille', exo: action.exo }
    } else if (action?.type === 'commencer') {
      const etapeCourante =
        progression.etapeCouranteIndex !== null ? parcoursAccueil.etapes[progression.etapeCouranteIndex] : null
      prochaineAction = {
        type: 'commencer',
        feuilleId: action.feuilleId,
        titre: etapeCourante?.titre ?? 'Feuille',
        exo: action.exo,
        examen: etapeCourante?.type === 'examen',
        libelle: etapeCourante?.libelle ?? null,
      }
    }
  }

  const uniqueDates = Array.from(
    new Set((sessionDates ?? []).map((s: { date: string }) => s.date))
  ).sort().reverse()

  let streak = 0
  const today = new Date().toISOString().split('T')[0]
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0]

  let current: string | null =
    uniqueDates[0] === today || uniqueDates[0] === yesterday
      ? uniqueDates[0]
      : null

  if (current) {
    for (const date of uniqueDates) {
      if (date === current) {
        streak++
        const prev: string = new Date(new Date(current).getTime() - 86400000)
          .toISOString().split('T')[0]
        current = prev
      } else break
    }
  }

  return (
    <AvecBarreOnglets profil={{ role: profile?.role ?? null, confidentiel: profile?.confidentiel ?? null }}>
      {/* Avec parcours : colonne de toute la hauteur au-dessus de la barre
          d'onglets, blocs à leur taille naturelle, PixelGrid dans le reste,
          16 px entre les blocs ; ne défile que si l'écran est trop petit. */}
      <div
        className={
          parcoursAccueil && progression
            ? 'flex min-h-[calc(100dvh-56px-env(safe-area-inset-bottom))] flex-col items-center gap-4 bg-bg px-4 py-4'
            : 'min-h-screen bg-bg flex flex-col items-center px-4 py-8 space-y-8'
        }
      >
        <div className="w-full max-w-sm flex items-center justify-between">
          <MenuProfil pseudo={pseudo} avatarUrl={avatarUrl} isAdmin={isAdmin} />
          <div className="flex items-center gap-4">
            <Link href="/dashboard">
              <svg xmlns="http://www.w3.org/2000/svg"
                width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor"
                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                className="text-text-muted hover:text-text-secondary transition-colors cursor-pointer">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            </Link>
            <Link href="/agora">
              <svg xmlns="http://www.w3.org/2000/svg"
                width="20" height="20" viewBox="0 0 24 24"
                fill="none" stroke="currentColor"
                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                className="text-text-muted hover:text-text-secondary transition-colors cursor-pointer">
                <path d="M6 3h12" />
                <path d="M6 21h12" />
                <path d="M6 3c0 5 4 7 6 9-2 2-6 4-6 9" />
                <path d="M18 3c0 5-4 7-6 9 2 2 6 4 6 9" />
              </svg>
            </Link>
            <LogoutButton />
          </div>
        </div>
        {parcoursAccueil && progression ? (
          <>
            <AccueilParcours
              parcours={parcoursAccueil}
              progression={progression}
              pixels={count ?? 0}
              streak={streak}
              compteARebours={compteARebours}
            />
            <ProchaineAction etat={prochaineAction} />
          </>
        ) : (
          <>
            <StreakBadge streak={streak} pixels={count ?? 0} />
            <div className="w-full max-w-sm rounded-2xl p-4">
              <PixelGrid count={count ?? 0} />
            </div>
            <div className="w-full max-w-sm">
              <Link href="/entrainement" className="block w-full rounded-2xl py-5 text-center font-bold text-lg bg-accent text-bg hover:opacity-90 transition-opacity">
                Entraînement
              </Link>
            </div>
          </>
        )}
      </div>
      <EnonceFlottant exercice={exerciceEnCours} userId={user.id} />
    </AvecBarreOnglets>
  )
}

// Vidéo « La structure d'un entraînement » (lib/videoMethode.ts) : seulement
// pour un élève qui n'a encore aucune session (une seule requête, head +
// count). null : pas de vidéo (autre rôle, session existante ou lecture en
// échec, journalisée). Après chaque enregistrement de session, l'écran relit
// la page (router.refresh) : le compte est refait.
async function chargerVideoMethode(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  profile: { role?: string | null; video_methode_vue_at: string | null; video_methode_finie_at: string | null } | null,
): Promise<VideoMethode> {
  if (profile?.role !== 'etudiant') return null
  const { count, error } = await supabase
    .from('session')
    .select('entrainement_id, entrainement!inner ( user_id )', { count: 'exact', head: true })
    .eq('entrainement.user_id', userId)
  if (error || count === null) {
    console.error('[accueil] sessions (vidéo méthode)', error?.message ?? 'compte absent')
    return null
  }
  return count === 0
    ? { vueAt: profile.video_methode_vue_at ?? null, finieAt: profile.video_methode_finie_at ?? null }
    : null
}
