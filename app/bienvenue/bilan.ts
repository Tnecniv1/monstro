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
// - Pourquoi ici : phrase construite par règle (voir pourquoiIci).
// Sans étape de départ (parcours sans test), le départ est la première étape.

export type EtapeParcours = { id: string; ordre: number; type: 'feuille' | 'examen'; titre: string }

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
  pourquoi: string
}

export const AUTRES_QUESTIONS = 'Autres questions'

// Un chapitre est « pas encore solide » sous ce taux de réussite.
const SEUIL_SOLIDE = 0.5

function compter(reponses: ReponseLue[]): Compte {
  return { justes: reponses.filter((r) => r.juste).length, total: reponses.length }
}

// « A », « A et B », « A, B et C ».
export function enumerer(elements: string[]): string {
  if (elements.length <= 1) return elements[0] ?? ''
  return `${elements.slice(0, -1).join(', ')} et ${elements[elements.length - 1]}`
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

  const ligneDepart = lignes.find((l) => l.id === depart?.id)
  const faibles = (ligneDepart?.chapitres ?? [])
    .filter((c) => c.nom !== AUTRES_QUESTIONS && c.justes / c.total < SEUIL_SOLIDE)
    .map((c) => c.nom)
  const livretsAcquis = depart ? triees.filter((e) => e.type === 'feuille' && e.ordre < depart.ordre).map((e) => e.titre) : []

  return {
    score: reponses.length > 0 ? compter(reponses) : null,
    lignes,
    depart,
    frise,
    pourquoi: pourquoiIci({ teste: reponses.length > 0, depart, livretsAcquis, faibles }),
  }
}

// Phrase « Pourquoi ici » :
// - pas de test : « Tu commences au début de ton parcours. Si c'est trop
//   facile, tu avanceras très vite. »
// - tout acquis (départ sur un examen, après toutes les feuilles) : « Tu
//   maîtrises le L1 et le L2. Tu passes directement au <départ>. »
// - rien d'acquis : chapitres faibles du départ, puis « Tu commences donc au
//   début de ton parcours, par le <départ>. » ; sans chapitre faible : « Tu
//   commences au début de ton parcours, par le <départ> : si c'est facile, tu
//   avanceras très vite. »
// - sinon : « Tu maîtrises le L1. » + « En revanche, les chapitres A et B du
//   <départ> ne sont pas encore solides : c'est ce qui bloquerait la suite. »
//   (si chapitres faibles) + « Tu reprends donc le <départ> depuis le début. »
export function pourquoiIci(p: {
  teste: boolean
  depart: EtapeParcours | null
  livretsAcquis: string[]
  faibles: string[]
}): string {
  const { depart, livretsAcquis, faibles } = p
  if (!p.teste || !depart) return 'Tu commences au début de ton parcours. Si c’est trop facile, tu avanceras très vite.'

  const maitrises = livretsAcquis.length > 0 ? `Tu maîtrises ${enumerer(livretsAcquis.map((t) => `le ${t}`))}.` : ''
  const fragiles =
    faibles.length === 0
      ? ''
      : faibles.length === 1
        ? `le chapitre ${faibles[0]} du ${depart.titre} n’est pas encore solide`
        : `les chapitres ${enumerer(faibles)} du ${depart.titre} ne sont pas encore solides`

  if (depart.type === 'examen' && livretsAcquis.length > 0) {
    return `${maitrises} Tu passes directement au ${depart.titre}.`
  }
  if (livretsAcquis.length === 0) {
    if (!fragiles) return `Tu commences au début de ton parcours, par le ${depart.titre} : si c’est facile, tu avanceras très vite.`
    return `${majuscule(fragiles)}. Tu commences donc au début de ton parcours, par le ${depart.titre}.`
  }
  const enRevanche = fragiles ? ` En revanche, ${fragiles} : c’est ce qui bloquerait la suite.` : ''
  return `${maitrises}${enRevanche} Tu reprends donc le ${depart.titre} depuis le début.`
}

function majuscule(texte: string): string {
  return texte.charAt(0).toUpperCase() + texte.slice(1)
}
