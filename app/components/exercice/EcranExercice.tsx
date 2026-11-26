'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useFilQuestions } from '../../forum/FilQuestions'
import { TICKET_COLUMNS } from '../../forum/types'
import AnneauPixels from './AnneauPixels'
import { useBarreExercice } from './BarreExerciceProvider'
import ChampQuestion from './ChampQuestion'
import EnonceExercice, { SelecteurOnglet, type Onglet } from './EnonceExercice'
import QuestionsExercice from './QuestionsExercice'
import type { DonneesEcran } from './chargement'
import { formatDuree, libelleErreurs, type ExerciceAffiche, type LigneHistorique } from './donnees'

// Écran Exercice (EN TEST : lib/featureFlags.ts), « / » du web. Port de
// monstro-expo screens/ExerciceScreen.tsx (grand écran) : colonne centrée
// de 720 px ; en-tête avec l'anneau des pixels en haut à droite ; titre
// « Exo N » / « Problème N » (30 px, 800), feuille en gris dessous, sélecteur
// discret « Énoncé · Correction » à droite du titre ; énoncé en texte posé
// sur la page (ou carte PDF) ; « TES QUESTIONS » puis les questions des
// autres élèves, repliées ; champ de question collé en bas de l'écran.
// Données chargées côté serveur (chargement.ts) :
// - exercice du jour : l'entraînement en cours, sinon la prochaine action
//   du parcours (pas encore commencée : énoncé seul) ; ni l'un ni l'autre :
//   état vide, vers /entrainement ;
// - ?lecture=<id> : un exercice passé, EN LECTURE : bandeau du bilan,
//   correction ouverte par défaut, champ de question seul (sans +), lien de
//   retour vers l'exercice du jour.
// La ligne de l'exercice à l'écran est surlignée dans la barre latérale.
// Remonté (key, app/page.tsx) à chaque changement d'exercice affiché.

const VERT = '#16784C'
const VERT_FOND = '#E7F6EE'
const ROUGE = '#B8472A'
const ROUGE_FOND = '#FDEEE9'

function aUneCorrection(exercice: ExerciceAffiche): boolean {
  return exercice.correctionUrl !== null || exercice.correctionHtml !== null
}

export default function EcranExercice({
  userId,
  isAdmin,
  donnees,
}: {
  userId: string
  isAdmin: boolean
  donnees: DonneesEcran
}) {
  const { publier } = useBarreExercice()
  const { exercice, categorie, lecture, pixels, erreur } = donnees
  const lu = lecture && lecture !== 'introuvable' ? lecture : null
  const enLecture = lecture !== null

  // Exercice à l'écran : le passé en lecture, sinon celui du jour.
  const affiche = enLecture ? lu?.exercice ?? null : exercice
  const cat = enLecture ? lu?.categorie ?? null : categorie
  const titre = cat?.titre ?? (affiche ? `Exo ${affiche.exo}` : '')

  const idAffiche = enLecture ? lu?.bilan.id ?? null : exercice?.entrainement?.id ?? null
  useEffect(() => {
    publier({ idAffiche, version: 0 })
  }, [idAffiche, publier])

  // Correction : pour un exercice en cours ou passé (en lecture, ouvert sur
  // la correction) ; jamais pour un exercice pas encore commencé.
  const [onglet, setOnglet] = useState<Onglet>(enLecture ? 'correction' : 'enonce')
  const avecCorrection = !!affiche && (enLecture || !!affiche.entrainement) && aUneCorrection(affiche)
  const ongletAffiche = avecCorrection ? onglet : 'enonce'

  const fil = useFilQuestions({
    userId,
    isAdmin,
    cle: affiche ? `${affiche.feuilleId}:${affiche.exo}` : 'aucun',
    chargerTickets: (supabase) =>
      affiche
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
        <Link
          href="/entrainement"
          className="mt-5 inline-flex min-h-[48px] items-center rounded-xl bg-[#6D28D9] px-6 text-[15px] font-bold text-white hover:opacity-90"
        >
          Choisir un exercice
        </Link>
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
        </div>
        <EnonceExercice exercice={affiche} titre={titre} onglet={ongletAffiche} />
        <div className="mt-10">
          <QuestionsExercice fil={fil} userId={userId} isAdmin={isAdmin} lecture={enLecture} />
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#FAFAFA]">
      {/* En-tête : l'anneau en haut à droite (le ☰ de la barre latérale,
          quand il est affiché, est en surimpression à gauche). */}
      <header className="flex h-14 shrink-0 items-center justify-end px-3 pt-[env(safe-area-inset-top)]">
        <AnneauPixels pixels={pixels} />
      </header>

      <main className="mx-auto w-full max-w-[720px] flex-1 px-5 pb-8 grand:px-6">{contenu}</main>

      {affiche && (
        <div className="sticky bottom-0 z-10 bg-gradient-to-t from-[#FAFAFA] from-60% to-[#FAFAFA]/0 pt-6 pb-[max(16px,env(safe-area-inset-bottom))]">
          <div className="mx-auto w-full max-w-[720px] px-5 grand:px-6">
            {enLecture ? (
              <ChampQuestion
                exercice={affiche}
                userId={userId}
                fil={fil}
                placeholder={`Une autre question sur ${titre}…`}
              />
            ) : (
              // + : menu de suivi (prompt 3) ou Suggestion (prompt 4) ; sans effet pour l'instant.
              <ChampQuestion exercice={affiche} userId={userId} fil={fil} onPlus={() => {}} />
            )}
          </div>
        </div>
      )}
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
