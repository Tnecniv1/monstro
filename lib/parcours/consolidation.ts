import type { createClient } from '@/lib/supabase/server'
import type { EtapeAccueil, ParcoursAccueil } from './charger'
import { cleExercice, type Progression } from './progression'

type Client = ReturnType<typeof createClient>

// Consolidations (règle C, progression.ts) : feuilles que l'élève peut ajouter
// à son parcours et étape qu'il reprendra ensuite. Partagé par la page
// /parcours (liste du plein écran) et la route POST /api/parcours/consolidation
// (qui revérifie tout avant d'écrire).

// Nœud racine « Entrainement et Défi » : ses enfants sont les sous-filtres
// (Calcul, Algèbre, Géométrie…), dont les feuilles sont ajoutables.
export const RACINE_ENTRAINEMENT_DEFI = 'd47fb3cb-6fe4-4ac3-8991-9daeba4abcae'

export type FeuilleAjoutable = { id: string; titre: string; volume: number }
export type GroupeAjoutable = { sousFiltre: string; feuilles: FeuilleAjoutable[] }

type LigneFeuille = {
  id: string
  titre: string
  volume: number
  ordre: number
  noeud: { id: string; nom: string; ordre: number; parent_id: string | null } | null
}

// Étape de base que l'élève reprendra après ses consolidations : l'étape en
// cours, ou, si c'est une consolidation, l'étape qu'elle précède. null si le
// parcours est terminé.
export function etapeDeReprise(parcours: ParcoursAccueil, progression: Progression): EtapeAccueil | null {
  const i = progression.etapeCouranteIndex
  if (i === null) return null
  const courante = parcours.etapes[i]
  if (courante.type !== 'consolidation') return courante
  const cible = courante.avantEtapeId ? parcours.etapes.find((e) => e.id === courante.avantEtapeId) : undefined
  return cible ?? parcours.etapes.slice(i + 1).find((e) => e.type !== 'consolidation') ?? null
}

// Feuilles ajoutables, groupées par sous-filtre (ordre des nœuds puis des
// feuilles). Exclues : celles déjà dans le parcours de l'élève (étapes,
// consolidations comprises, et feuilles en parallèle), et celles dont tous
// les exercices sont déjà faits.
export async function feuillesAjoutables(supabase: Client, parcours: ParcoursAccueil): Promise<GroupeAjoutable[]> {
  const { data, error } = await supabase
    .from('feuille_entrainement')
    .select('id, titre, volume, ordre, noeud:noeud_id!inner ( id, nom, ordre, parent_id )')
    .eq('noeud.parent_id', RACINE_ENTRAINEMENT_DEFI)
  if (error) throw new Error(`feuilles ajoutables : ${error.message}`)

  const dejaLa = new Set<string>()
  for (const e of parcours.etapes) if (e.feuille_id) dejaLa.add(e.feuille_id)
  for (const c of parcours.chaotiques) dejaLa.add(c.feuille_id)

  const groupes = new Map<string, { nom: string; ordre: number; feuilles: (FeuilleAjoutable & { ordre: number })[] }>()
  for (const f of (data ?? []) as unknown as LigneFeuille[]) {
    if (!f.noeud || dejaLa.has(f.id) || f.volume < 1) continue
    let faits = 0
    for (let n = 1; n <= f.volume; n++) if (parcours.exercices.faits.has(cleExercice(f.id, n))) faits++
    if (faits >= f.volume) continue
    const g = groupes.get(f.noeud.id) ?? { nom: f.noeud.nom, ordre: f.noeud.ordre, feuilles: [] }
    g.feuilles.push({ id: f.id, titre: f.titre, volume: f.volume, ordre: f.ordre })
    groupes.set(f.noeud.id, g)
  }

  return Array.from(groupes.values())
    .sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, 'fr'))
    .map((g) => ({
      sousFiltre: g.nom,
      feuilles: g.feuilles
        .sort((a, b) => a.ordre - b.ordre || a.titre.localeCompare(b.titre, 'fr'))
        .map(({ id, titre, volume }) => ({ id, titre, volume })),
    }))
}
