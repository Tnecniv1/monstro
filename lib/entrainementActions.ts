import { createClient } from '@/lib/supabase/client'
import { CLES_ERREURS, compteursVides, type CompteursErreurs } from '@/lib/erreurs'

// Écritures d'un entraînement pour l'écran Exercice (en test,
// lib/featureFlags.ts), copiées de /entrainement (à factoriser plus tard ;
// les deux doivent rester identiques) :
// - creerEntrainement : handleCommencer() de NouvelEntrainementModal ;
// - ajouterSession : handleAjouterSession() de CarteEntrainement ;
// - terminerEntrainement : handleTerminer() de CarteEntrainement ;
// - lireErreurs / enregistrerErreurs : ErreurModal.
// Même logique que monstro-expo lib/entrainementActions.ts. Chaque fonction
// renvoie un message d'erreur, ou null si tout s'est bien passé : jamais
// d'échec silencieux. Une exception (réseau…) devient un message, et chaque
// écriture vérifie qu'une ligne a bien été écrite (une règle RLS qui écarte
// la ligne d'un update ne renvoie pas d'erreur, seulement 0 ligne).

const ECHEC_RESEAU = 'Connexion impossible. Vérifie ta connexion et réessaie.'

async function essayer(ecriture: () => Promise<string | null>): Promise<string | null> {
  try {
    return await ecriture()
  } catch (e) {
    console.error('[entrainementActions]', e)
    return ECHEC_RESEAU
  }
}

// Date du jour, heure locale (comme todayISO() de CarteEntrainement).
export function dateDuJour(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function creerEntrainement(userId: string, feuilleId: string, exo: number): Promise<string | null> {
  return essayer(async () => {
    const supabase = createClient()
    const { data: e, error: errInsert } = await supabase
      .from('entrainement')
      .insert({ user_id: userId, feuille_id: feuilleId, ref_exo: exo, statut: 'en_cours' })
      .select('id')
      .single()
    if (errInsert || !e) return errInsert?.message ?? 'Erreur lors de la création.'
    // /entrainement ignore cette erreur ; ici elle est signalée.
    const { error: errObs } = await supabase.from('observation').insert({ entrainement_id: e.id, etat: null })
    return errObs ? errObs.message : null
  })
}

export async function ajouterSession(entrainementId: string, minutes: number, date: string): Promise<string | null> {
  if (!minutes || minutes < 1) return 'Durée invalide'
  return essayer(async () => {
    const { data, error } = await createClient()
      .from('session')
      .insert({ entrainement_id: entrainementId, date, temps_min: minutes })
      .select('id')
    if (error) return error.message
    return data?.length ? null : 'La session n’a pas été enregistrée.'
  })
}

// Le trigger refuse de terminer un entraînement sans session (même message
// que CarteEntrainement).
function messageTerminer(message: string): string {
  if (message.toLowerCase().includes('sans au moins une session')) {
    return 'Impossible de terminer : ajoute au moins une session avant.'
  }
  return message
}

export async function terminerEntrainement(entrainementId: string, etat: 'succes' | 'echec'): Promise<string | null> {
  return essayer(async () => {
    const supabase = createClient()
    const { data: obs, error: e1 } = await supabase
      .from('observation')
      .update({ etat, updated_at: new Date().toISOString() })
      .eq('entrainement_id', entrainementId)
      .select('id')
    if (e1) return e1.message
    if (!obs?.length) return 'Le résultat n’a pas été enregistré.'
    const { data: ent, error: e2 } = await supabase
      .from('entrainement')
      .update({ statut: 'termine' })
      .eq('id', entrainementId)
      .select('id')
    if (e2) return messageTerminer(e2.message)
    return ent?.length ? null : 'L’exercice n’a pas été terminé.'
  })
}

// Lecture en maybeSingle (12 compteurs à 0 sans ligne). Si elle échoue,
// l'appelant ne doit pas écrire (on n'écrase pas une ligne qu'on n'a pas pu lire).
export async function lireErreurs(entrainementId: string): Promise<{ compteurs: CompteursErreurs } | { erreur: string }> {
  try {
    return await lireErreursBrut(entrainementId)
  } catch (e) {
    console.error('[entrainementActions]', e)
    return { erreur: ECHEC_RESEAU }
  }
}

async function lireErreursBrut(entrainementId: string): Promise<{ compteurs: CompteursErreurs } | { erreur: string }> {
  const { data, error } = await createClient()
    .from('erreur')
    .select(CLES_ERREURS.join(', '))
    .eq('entrainement_id', entrainementId)
    .maybeSingle()
  if (error) return { erreur: error.message }
  const compteurs = compteursVides()
  if (data) {
    const ligne = data as unknown as Partial<Record<keyof CompteursErreurs, number | null>>
    for (const k of CLES_ERREURS) compteurs[k] = ligne[k] ?? 0
  }
  return { compteurs }
}

export async function enregistrerErreurs(entrainementId: string, compteurs: CompteursErreurs): Promise<string | null> {
  return essayer(async () => {
    const { data, error } = await createClient()
      .from('erreur')
      .upsert({ entrainement_id: entrainementId, ...compteurs }, { onConflict: 'entrainement_id' })
      .select('entrainement_id')
    if (error) return error.message
    return data?.length ? null : 'Les erreurs n’ont pas été enregistrées.'
  })
}
