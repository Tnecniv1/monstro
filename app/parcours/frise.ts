import type { ParcoursAccueil } from '@/lib/parcours/charger'
import { cleExercice, plageEtape, type EtapeProgression, type Progression } from '@/lib/parcours/progression'
import { etapeDeReprise } from '@/lib/parcours/consolidation'
import { formatTemps } from './format'
import type { EntHistorique } from './TableauHistorique'

// Données de la frise « Parcours » de /parcours (bloc et plein écran), en
// objets simples : calculées côté serveur, transmises telles quelles au
// composant client du plein écran.
//
// Progression = exercices distincts faits (succes, echec ou corrige) dans la
// plage, via calculerProgression comme l'accueil. Correction = rattrapés ÷
// (rattrapés + échecs), « — » sans échec. Réussite et temps : mêmes formules
// que TableauHistorique, restreintes aux entraînements terminés dont le
// ref_exo est dans la plage (null sinon).
// Les étapes d'avant l'étape de départ (acquises par le test de
// positionnement, règle A) ne figurent pas dans la frise.
// Consolidations (règle C) : à leur place dans la frise, avant leur étape ;
// tant que l'une d'elles est en cours, l'étape à reprendre est « en pause ».

export type StatutEtape = 'terminee' | 'en_cours' | 'en_pause' | 'a_venir'

export type EtapeFrise = {
  id: string
  titre: string
  examen: boolean
  // Feuille ajoutée par l'élève (étiquette « Consolidation »).
  consolidation: boolean
  // Plage restreinte (exo_debut ou exo_fin) : « ex. debut–fin ».
  plage: string | null
  faits: number
  total: number
  pct: number
  // Réussite en %, null sans entraînement terminé dans la plage.
  taux: number | null
  // « rattrapés / à corriger », null sans échec.
  correction: string | null
  // Temps total formaté, null sans temps.
  temps: string | null
  statut: StatutEtape
}

export type ChaotiqueFrise = Omit<EtapeFrise, 'examen' | 'consolidation' | 'statut'> & { rythme: number }

export type Frise = {
  objectif: string
  etapes: EtapeFrise[]
  // Tout est fait : le dernier segment, vers l'arrivée, est violet.
  termine: boolean
  chaotiques: ChaotiqueFrise[]
}

function stats(
  feuilleId: string | null,
  debut: number,
  fin: number,
  faits: number,
  rattrapes: number,
  echecs: number,
  historique: EntHistorique[]
) {
  const total = Math.max(0, fin - debut + 1)
  const aCorriger = rattrapes + echecs
  const termines = historique.filter(
    (h) => feuilleId && h.feuille_entrainement?.id === feuilleId && h.ref_exo >= debut && h.ref_exo <= fin
  )
  const succes = termines.filter((h) => h.observation?.etat === 'succes').length
  const temps = termines.reduce((s, h) => s + h.session.reduce((t, sess) => t + sess.temps_min, 0), 0)
  return {
    faits,
    total,
    pct: total > 0 ? Math.min(100, Math.round((faits / total) * 100)) : 0,
    taux: termines.length > 0 ? Math.round((succes / termines.length) * 100) : null,
    correction: aCorriger === 0 ? null : `${rattrapes} / ${aCorriger}`,
    temps: termines.length > 0 && temps > 0 ? formatTemps(temps) : null,
  }
}

// Titre affiché d'une étape d'examen : sans le préfixe « Exam - » (l'étiquette
// « Examen » suffit). Titre entier s'il ne reste rien après le préfixe.
export function titreExamen(titre: string): string {
  const sans = titre.replace(/^exam(en)?\s*[-–—:]\s*/i, '')
  return sans === '' ? titre : sans
}

function plage(e: { exo_debut: number | null; exo_fin: number | null }, debut: number, fin: number) {
  return e.exo_debut != null || e.exo_fin != null ? `ex. ${debut}–${fin}` : null
}

export function construireFrise(
  parcours: ParcoursAccueil,
  progression: Progression,
  historique: EntHistorique[]
): Frise {
  const etapes: EtapeFrise[] = []
  const courante = progression.etapeCouranteIndex
  // Une consolidation est en cours : l'étape qu'elle précède est en pause.
  const enPause =
    courante !== null && parcours.etapes[courante].type === 'consolidation'
      ? etapeDeReprise(parcours, progression)?.id ?? null
      : null
  parcours.etapes.forEach((e, i) => {
    if (progression.acquisParTest[i]) return
    const { debut, fin } = plageEtape(e)
    const statut: StatutEtape =
      courante === null || i < courante
        ? 'terminee'
        : i === courante
          ? 'en_cours'
          : e.id === enPause
            ? 'en_pause'
            : 'a_venir'
    const examen = e.type === 'examen'
    const titre = e.titre ?? 'Feuille introuvable'
    etapes.push({
      id: e.id,
      titre: examen ? titreExamen(titre) : titre,
      examen,
      consolidation: e.type === 'consolidation',
      plage: plage(e, debut, fin),
      statut,
      ...stats(
        e.feuille_id,
        debut,
        fin,
        progression.faitsParEtape[i] ?? 0,
        progression.rattrapesParEtape[i] ?? 0,
        progression.echecsParEtape[i] ?? 0,
        historique
      ),
    })
  })

  const chaotiques: ChaotiqueFrise[] = parcours.chaotiques.map((c) => {
    const { debut, fin } = plageEtape(c as unknown as EtapeProgression)
    let faits = 0
    let rattrapes = 0
    let echecs = 0
    for (let n = debut; n <= fin; n++) {
      const cle = cleExercice(c.feuille_id, n)
      if (parcours.exercices.faits.has(cle)) faits++
      if (parcours.exercices.rattrapes.has(cle)) rattrapes++
      if (parcours.exercices.echecs.has(cle)) echecs++
    }
    return {
      id: c.id,
      titre: c.titre ?? 'Feuille introuvable',
      plage: plage(c, debut, fin),
      rythme: c.rythme,
      ...stats(c.feuille_id, debut, fin, faits, rattrapes, echecs, historique),
    }
  })

  return { objectif: parcours.nom, etapes, termine: progression.termine, chaotiques }
}
