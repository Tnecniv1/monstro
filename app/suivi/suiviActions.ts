'use server'

// Élèves suivis par le suiveur de chaque numéro, avec l'initiale du nom
// (« Nathan B. »), pour le sous-titre « Mère de Nathan B. » de /suivi.
// chargerConversationsAction (app/forum/suivi) ne lit que le prénom : cette
// action complète sans la modifier, avec la même règle de rattachement :
// suiveur du dernier message du fil (fil du numéro, sans eleve_id) qui porte
// un referent_id, sinon premier suiveur ayant ce numéro une fois normalisé.
import { requireAdmin } from '@/lib/admin/requireAdmin'
import { createClient } from '@/lib/supabase/server'
import { normaliserTelephone } from '@/lib/twilio/telephone'

const PAGE = 1000

type LigneSuiveur = {
  id: string
  telephone: string | null
  referent_eleve: { actif: boolean; eleve: { prenom: string | null; nom: string | null; pseudo: string | null } | null }[]
}

// « Nathan B. » ; sans prénom, le pseudo ; sinon rien.
function nomCourt(e: { prenom: string | null; nom: string | null; pseudo: string | null }): string {
  const prenom = e.prenom?.trim()
  const nom = e.nom?.trim()
  if (prenom) return nom ? `${prenom} ${nom[0].toUpperCase()}.` : prenom
  return e.pseudo?.trim() ?? ''
}

/** Numéro (33612345678) → élèves suivis par son suiveur (« Nathan B. »). */
export async function chargerElevesSuivisAction(): Promise<{ parTelephone: Record<string, string[]>; erreur: string | null }> {
  await requireAdmin()
  const supabase = createClient()

  const { data: suiveursData, error: errSuiveurs } = await supabase
    .from('referent')
    .select('id, telephone, referent_eleve(actif, eleve:user_profile(prenom, nom, pseudo))')
  if (errSuiveurs) return { parTelephone: {}, erreur: errSuiveurs.message }
  const suiveurs = (suiveursData ?? []) as unknown as LigneSuiveur[]
  const suiveurParId = new Map(suiveurs.map((s) => [s.id, s]))
  const suiveurParTelephone = new Map<string, LigneSuiveur>()
  for (const s of suiveurs) {
    const tel = normaliserTelephone(s.telephone ?? '')
    if (tel && !suiveurParTelephone.has(tel)) suiveurParTelephone.set(tel, s)
  }

  // Dernier referent_id de chaque fil de numéro (ordre chronologique).
  const dernierSuiveur = new Map<string, string>()
  const telephones = new Set<string>()
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await supabase
      .from('whatsapp_message')
      .select('telephone, referent_id')
      .is('eleve_id', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(debut, debut + PAGE - 1)
    if (error) return { parTelephone: {}, erreur: error.message }
    for (const l of (data ?? []) as { telephone: string; referent_id: string | null }[]) {
      telephones.add(l.telephone)
      if (l.referent_id) dernierSuiveur.set(l.telephone, l.referent_id)
    }
    if ((data?.length ?? 0) < PAGE) break
  }

  const parTelephone: Record<string, string[]> = {}
  for (const tel of Array.from(telephones)) {
    const id = dernierSuiveur.get(tel)
    const s = (id ? suiveurParId.get(id) : undefined) ?? suiveurParTelephone.get(tel)
    if (!s) continue
    parTelephone[tel] = s.referent_eleve
      .filter((l) => l.actif && l.eleve)
      .map((l) => (l.eleve ? nomCourt(l.eleve) : ''))
      .filter(Boolean)
  }
  return { parTelephone, erreur: null }
}
