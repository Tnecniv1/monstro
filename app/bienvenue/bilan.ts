// Écran Positionnement de l'onboarding (/bienvenue) : calculs purs, sans
// Supabase ni React, à partir des étapes du parcours, de l'étape de départ
// (parcours_eleve.etape_depart_id) et des réponses du dernier passage du test
// (positionnement_reponse, avec le chapitre de qcm_positionnement).
//
// - Score : justes / réponses du passage.
// - Bilan : une ligne par étape testée (au moins une réponse), dans l'ordre du
//   parcours ; « Acquis » avant l'étape de départ, « À travailler » sinon.
//   Sous l'étape de départ, une pastille par chapitre (ordre d'apparition ;
//   questions sans chapitre regroupées sous « Autres questions »).
// - Frise : acquises (avant le départ), départ, à venir.
// - Restants : problèmes de l'étape de départ (incluse) jusqu'à la fin.
// Sans étape de départ (parcours sans test), le départ est la première étape.

export type EtapeParcours = {
  id: string
  ordre: number
  type: 'feuille' | 'examen'
  titre: string
  // Nombre de problèmes (nombreProblemes, lib/parcours/volume.ts).
  problemes: number
  // feuille_entrainement.programme : '2de', '1re', 'Tle'… ; null = pas d'étiquette.
  programme: string | null
  // 1 à 5, selon la position dans le parcours (difficulte, lib/parcours/volume.ts).
  difficulte: number
}

export type ReponseLue = { etape_id: string; juste: boolean; chapitre: string | null }

export type Compte = { justes: number; total: number }

export type LigneBilan = Compte & {
  id: string
  titre: string
  statut: 'acquis' | 'a_travailler'
  // Étape de départ seulement : pastilles par chapitre.
  chapitres: (Compte & { nom: string })[]
}

export type StatutFriseDepart = 'acquis' | 'depart' | 'a_venir'

export type Bilan = {
  // null : aucune réponse lue (parcours sans test, ou passage introuvable).
  score: Compte | null
  lignes: LigneBilan[]
  depart: EtapeParcours | null
  frise: (EtapeParcours & { statut: StatutFriseDepart })[]
  restants: number
}

export const AUTRES_QUESTIONS = 'Autres questions'

function compter(reponses: ReponseLue[]): Compte {
  return { justes: reponses.filter((r) => r.juste).length, total: reponses.length }
}

function chapitresDe(reponses: ReponseLue[]): (Compte & { nom: string })[] {
  const ordre: string[] = []
  const parNom = new Map<string, ReponseLue[]>()
  for (const r of reponses) {
    const nom = r.chapitre?.trim() || AUTRES_QUESTIONS
    if (!parNom.has(nom)) {
      parNom.set(nom, [])
      ordre.push(nom)
    }
    parNom.get(nom)!.push(r)
  }
  // « Autres questions » en dernier.
  ordre.sort((a, b) => Number(a === AUTRES_QUESTIONS) - Number(b === AUTRES_QUESTIONS))
  return ordre.map((nom) => ({ nom, ...compter(parNom.get(nom)!) }))
}

export function calculerBilan(etapes: EtapeParcours[], departId: string | null, reponses: ReponseLue[]): Bilan {
  const triees = etapes.slice().sort((a, b) => a.ordre - b.ordre)
  const depart = (departId ? triees.find((e) => e.id === departId) : undefined) ?? triees[0] ?? null

  const lignes: LigneBilan[] = []
  for (const e of triees) {
    const siennes = reponses.filter((r) => r.etape_id === e.id)
    if (siennes.length === 0) continue
    const estDepart = e.id === depart?.id
    lignes.push({
      id: e.id,
      titre: e.titre,
      ...compter(siennes),
      statut: depart && e.ordre < depart.ordre ? 'acquis' : 'a_travailler',
      chapitres: estDepart ? chapitresDe(siennes) : [],
    })
  }

  const frise = triees.map((e) => ({
    ...e,
    statut: (!depart ? 'a_venir' : e.id === depart.id ? 'depart' : e.ordre < depart.ordre ? 'acquis' : 'a_venir') as StatutFriseDepart,
  }))

  return {
    score: reponses.length > 0 ? compter(reponses) : null,
    lignes,
    depart,
    frise,
    restants: frise.filter((e) => e.statut !== 'acquis').reduce((s, e) => s + e.problemes, 0),
  }
}
