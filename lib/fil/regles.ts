import type { BlocFil, CleBloc, EchangePublie, MessageFil, MessagePublie } from './types'

// Règles du fil (fonctions pures, sans requête). moiId : utilisateur
// connecté (l'élève sur son fil, l'admin sur le fil d'un élève).

export const CLE_GENERAL: CleBloc = 'general'

// Bloc d'un message : exercice si feuille ET numéro, sinon Général.
export function cleBloc(feuilleId: string | null, numero: number | null): CleBloc {
  return feuilleId && numero != null ? `${feuilleId}:${numero}` : CLE_GENERAL
}

export function deLEleve(m: Pick<MessageFil, 'auteurId' | 'eleveId'>): boolean {
  return m.auteurId === m.eleveId
}

// Message d'un autre, confirmé par le serveur, pas encore vu.
export function estNonLu(m: MessageFil, moiId: string): boolean {
  return m.envoi === 'envoye' && m.auteurId !== moiId && m.luAt === null
}

// Ordre d'affichage : date, puis id (deux messages dans la même milliseconde).
export function parDate(a: MessageFil, b: MessageFil): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
}

// Un message en échec d'envoi n'est pas dans le fil (il attend une nouvelle
// tentative) : il ne compte ni pour l'attente ni pour l'ordre des blocs.
function compte(m: MessageFil): boolean {
  return m.envoi !== 'erreur'
}

// Dernier message d'un bloc ou du fil : il attend Vincent s'il vient de
// l'élève et n'a pas été marqué « Vu » (même règle que fil_resume.attend_reponse).
function attend(dernier: MessageFil): boolean {
  return deLEleve(dernier) && dernier.traiteAt === null
}

// Blocs par exercice + Général ; chacun du plus ancien au plus récent, les
// blocs triés par dernier message (le plus récent en bas).
export function grouperEnBlocs(messages: MessageFil[], moiId: string): BlocFil[] {
  const parCle = new Map<CleBloc, MessageFil[]>()
  for (const m of messages) {
    const cle = cleBloc(m.feuilleId, m.numero)
    const liste = parCle.get(cle)
    if (liste) liste.push(m)
    else parCle.set(cle, [m])
  }
  const blocs: BlocFil[] = []
  parCle.forEach((liste, cle) => {
    const tries = [...liste].sort(parDate)
    const comptes = tries.filter(compte)
    const dernier = comptes[comptes.length - 1] ?? tries[tries.length - 1]
    blocs.push({
      cle,
      feuilleId: cle === CLE_GENERAL ? null : dernier.feuilleId,
      numero: cle === CLE_GENERAL ? null : dernier.numero,
      messages: tries,
      nonLus: tries.filter((m) => estNonLu(m, moiId)).length,
      attendVincent: comptes.length > 0 && attend(comptes[comptes.length - 1]),
      dernierAt: dernier.createdAt,
    })
  })
  return blocs.sort((a, b) => a.dernierAt.localeCompare(b.dernierAt) || a.cle.localeCompare(b.cle))
}

// Non lus par bloc (clé d'exercice ou 'general') ; blocs sans non lu absents.
export function nonLusParExercice(messages: MessageFil[], moiId: string): Map<CleBloc, number> {
  const n = new Map<CleBloc, number>()
  for (const m of messages) {
    if (!estNonLu(m, moiId)) continue
    const cle = cleBloc(m.feuilleId, m.numero)
    n.set(cle, (n.get(cle) ?? 0) + 1)
  }
  return n
}

export function totalNonLus(messages: MessageFil[], moiId: string): number {
  return messages.filter((m) => estNonLu(m, moiId)).length
}

// Message non lu le plus récent (bandeau « Vincent t'a répondu »), sinon null.
export function dernierNonLu(messages: MessageFil[], moiId: string): MessageFil | null {
  let dernier: MessageFil | null = null
  for (const m of messages) {
    if (estNonLu(m, moiId) && (!dernier || parDate(m, dernier) > 0)) dernier = m
  }
  return dernier
}

// Le fil attend Vincent : son dernier message vient de l'élève et n'est pas
// marqué « Vu » (même règle que la vue fil_a_repondre).
export function filAttend(messages: MessageFil[]): boolean {
  let dernier: MessageFil | null = null
  for (const m of messages) {
    if (compte(m) && (!dernier || parDate(m, dernier) > 0)) dernier = m
  }
  return dernier !== null && attend(dernier)
}

// « Vu par Vincent » (côté élève) : id du dernier message du bloc s'il vient
// de l'élève, est confirmé et a été vu (lu_at) ; sinon null (aucune réponse
// de Vincent ne doit le suivre).
export function messageVuParVincent(messages: MessageFil[]): string | null {
  let dernier: MessageFil | null = null
  for (const m of messages) {
    if (compte(m) && (!dernier || parDate(m, dernier) > 0)) dernier = m
  }
  if (!dernier || !deLEleve(dernier) || dernier.envoi !== 'envoye' || !dernier.luAt) return null
  return dernier.id
}

// Bloc déplié : réponse non lue, ou attend Vincent, ou exercice en cours.
export function blocDeplie(
  bloc: BlocFil,
  exerciceEnCours: { feuilleId: string; numero: number } | null,
): boolean {
  if (bloc.nonLus > 0 || bloc.attendVincent) return true
  return !!exerciceEnCours && bloc.cle === cleBloc(exerciceEnCours.feuilleId, exerciceEnCours.numero)
}

// Messages publiés d'un exercice regroupés en échanges, du plus ancien au plus
// récent : pour chaque élève, un message de l'élève qui suit un message de
// Vincent (ou le premier) ouvre un nouvel échange. Noms : « Vincent » pour
// l'admin, nomEleve(eleveId) pour l'élève.
export function grouperEchanges(messages: MessageFil[], nomEleve: (eleveId: string) => string): EchangePublie[] {
  const echanges: EchangePublie[] = []
  const ouvert = new Map<string, EchangePublie>()
  const dernierDeVincent = new Map<string, boolean>()
  for (const m of [...messages].sort(parDate)) {
    const deVincent = !deLEleve(m)
    const nom = nomEleve(m.eleveId)
    const publie: MessagePublie = { ...m, nom: deVincent ? 'Vincent' : nom, deVincent }
    let e = ouvert.get(m.eleveId)
    // Nouvel échange : premier message, ou l'élève reprend après Vincent.
    if (!e || (!deVincent && dernierDeVincent.get(m.eleveId))) {
      e = { id: m.id, eleveId: m.eleveId, nomEleve: nom, messages: [] }
      ouvert.set(m.eleveId, e)
      echanges.push(e)
    }
    e.messages.push(publie)
    dernierDeVincent.set(m.eleveId, deVincent)
  }
  return echanges
}
