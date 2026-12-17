// ACT-128 : réponse du client à A1, reçue par le webhook WhatsApp (app/api/twilio/whatsapp-entrant),
// après l'enregistrement normal du message.
// Si l'expéditeur est le référent client (est_client) d'exactement UN élève en attente (A1 envoyé,
// premiere_session_at vide), sa réponse est lue par l'IA (lib/client/analyseReponse.ts) :
// - un moment précis dans le futur → premiere_session_at, puis A3 ;
// - une date sans heure, précision pas encore demandée → demande de précision, precision_demandee_at ;
// - tout le reste → rien : le message attend Vincent dans /suivi > Messages.
// Réponses en texte libre (fenêtre de 24 h ouverte par le message du client), enregistrées dans le
// fil du référent. Chaque date est réservée en base (« where … is null ») avant l'envoi, et remise à
// null si l'envoi échoue : jamais deux envois pour un même client. Le message du client est marqué lu
// quand A3 ou la demande de précision est partie ; dans tous les autres cas il reste non lu.
// ACT128_ACTIF différent de « true » : analyse faite et journalisée, ni écriture ni envoi.
// Serveur uniquement : `supabase` doit être le client service role.
import type { SupabaseClient } from '@supabase/supabase-js'
import { act128Actif } from '@/lib/client/clientA1'
import { analyserReponseClient, formaterMoment, type MessageFil } from '@/lib/client/analyseReponse'
import { memeNumero } from '@/lib/relances/eleveLuiMeme'
import { envoyerTexteWhatsApp } from '@/lib/twilio/envoi'
import { insererMessageWhatsApp } from '@/lib/twilio/whatsappMessage'

export const TEXTE_PRECISION = 'Merci ! À quelle heure exactement ?'

export function texteA3(moment: string): string {
  return `Parfait, c'est noté pour ${moment} !
En attendant, pouvez-vous faire faire le QCM d'évaluation à votre enfant sur l'application ? Elle prend quelques minutes et est nécessaire pour correctement structurer son parcours d'apprentissage.`
}

// Messages du fil donnés à l'IA comme contexte (les plus récents depuis A1)
const MESSAGES_CONTEXTE = 20

type LienClient = {
  eleve_id: string
  referent: { id: string; telephone: string | null } | { id: string; telephone: string | null }[] | null
}
type ProfilAttente = { id: string; a1_envoye_at: string | null; premiere_session_at: string | null; precision_demandee_at: string | null }

function log(telephone: string, texte: string) {
  console.log(`[réponse client] …${telephone.slice(-4)} ${texte}`)
}

/**
 * Traite un message reçu (déjà enregistré). `telephone` : numéro normalisé (33612345678).
 * Ne lève jamais.
 */
export async function traiterReponseClient(
  supabase: SupabaseClient,
  m: { telephone: string; texte: string | null; recuLe: Date; sid: string },
): Promise<void> {
  try {
    await traiter(supabase, m)
  } catch (e) {
    console.error('[réponse client]', `…${m.telephone.slice(-4)}`, (e as Error).message)
  }
}

async function traiter(supabase: SupabaseClient, m: { telephone: string; texte: string | null; recuLe: Date; sid: string }) {
  if (!m.texte?.trim()) return

  // Liens client dont le référent a ce numéro
  const { data: liens, error: errLiens } = await supabase
    .from('referent_eleve')
    .select('eleve_id, referent(id, telephone)')
    .eq('est_client', true)
  if (errLiens) throw new Error(`liens client illisibles : ${errLiens.message}`)
  const candidats = ((liens ?? []) as LienClient[])
    .map((l) => ({ eleveId: l.eleve_id, referent: Array.isArray(l.referent) ? l.referent[0] : l.referent }))
    .filter((l) => l.referent && memeNumero(l.referent.telephone, m.telephone))
  if (candidats.length === 0) return // pas un client : cas courant, silencieux

  const { data: profils, error: errProfils } = await supabase
    .from('user_profile')
    .select('id, a1_envoye_at, premiere_session_at, precision_demandee_at')
    .in('id', candidats.map((c) => c.eleveId))
    .not('a1_envoye_at', 'is', null)
    .is('premiere_session_at', null)
  if (errProfils) throw new Error(`profils illisibles : ${errProfils.message}`)
  const enAttente = (profils ?? []) as ProfilAttente[]
  if (enAttente.length === 0) return
  if (enAttente.length > 1) {
    log(m.telephone, `${enAttente.length} élèves en attente pour ce numéro : rien d'automatique`)
    return
  }
  const profil = enAttente[0]
  const referentId = candidats.find((c) => c.eleveId === profil.id)!.referent!.id
  const eleve = profil.id.slice(0, 8)

  // Contexte : messages échangés avec ce numéro depuis A1 (dernier message inclus)
  const { data: lignes, error: errFil } = await supabase
    .from('whatsapp_message')
    .select('sens, contenu, created_at')
    .eq('telephone', m.telephone)
    .gte('created_at', profil.a1_envoye_at!)
    .order('created_at', { ascending: false })
    .limit(MESSAGES_CONTEXTE)
  if (errFil) throw new Error(`fil illisible : ${errFil.message}`)
  const fil: MessageFil[] = ((lignes ?? []) as { sens: 'entrant' | 'sortant'; contenu: string | null; created_at: string }[])
    .filter((l) => l.contenu)
    .reverse()
    .map((l) => ({ sens: l.sens, contenu: l.contenu!, le: l.created_at }))
  if (fil.length === 0 || fil[fil.length - 1].sens !== 'entrant') {
    fil.push({ sens: 'entrant', contenu: m.texte!, le: m.recuLe.toISOString() })
  }

  const analyse = await analyserReponseClient(fil, m.recuLe)
  const actif = act128Actif()
  const prefixe = `élève ${eleve} : ${analyse.cas}`

  if (analyse.cas === 'moment_precis') {
    const moment = formaterMoment(analyse.moment)
    if (!actif) return log(m.telephone, `${prefixe} → simulation : premiere_session_at = ${analyse.moment.toISOString()}, A3 « ${moment} » — ${analyse.motif}`)
    await reserverPuisEnvoyer(supabase, {
      eleveId: profil.id,
      colonne: 'premiere_session_at',
      valeur: analyse.moment.toISOString(),
      telephone: m.telephone,
      referentId,
      sidRecu: m.sid,
      texte: texteA3(moment),
      journal: `${prefixe} → A3 « ${moment} » — ${analyse.motif}`,
    })
    return
  }
  if (analyse.cas === 'date_sans_heure') {
    if (profil.precision_demandee_at) {
      return log(m.telephone, `${prefixe} → précision déjà demandée le ${profil.precision_demandee_at} : rien — ${analyse.motif}`)
    }
    if (!actif) return log(m.telephone, `${prefixe} → simulation : demande de précision — ${analyse.motif}`)
    await reserverPuisEnvoyer(supabase, {
      eleveId: profil.id,
      colonne: 'precision_demandee_at',
      valeur: new Date().toISOString(),
      telephone: m.telephone,
      referentId,
      sidRecu: m.sid,
      texte: TEXTE_PRECISION,
      journal: `${prefixe} → demande de précision — ${analyse.motif}`,
    })
    return
  }
  log(m.telephone, `${prefixe} → rien, message laissé pour /suivi — ${analyse.motif}`)
}

/** Réserve la date (si encore vide), envoie le texte, annule la réservation si l'envoi échoue. */
async function reserverPuisEnvoyer(
  supabase: SupabaseClient,
  r: {
    eleveId: string
    colonne: 'premiere_session_at' | 'precision_demandee_at'
    valeur: string
    telephone: string
    referentId: string
    /** MessageSid du message du client, marqué lu une fois la réponse partie. */
    sidRecu: string
    texte: string
    journal: string
  },
) {
  const { data: reserve, error: errReserve } = await supabase
    .from('user_profile')
    .update({ [r.colonne]: r.valeur })
    .eq('id', r.eleveId)
    .is(r.colonne, null)
    .is('premiere_session_at', null)
    .select('id')
  if (errReserve) throw new Error(`réservation de ${r.colonne} impossible : ${errReserve.message}`)
  if (!reserve?.length) return log(r.telephone, `${r.journal} : déjà traité par un autre passage`)

  const res = await envoyerTexteWhatsApp({ numero: r.telephone, texte: r.texte })
  if (!res.ok) {
    const { error } = await supabase.from('user_profile').update({ [r.colonne]: null }).eq('id', r.eleveId)
    if (error) console.error(`[réponse client] ${r.colonne} NON annulée : remettre à null à la main`, r.eleveId, error.message)
    console.error(`[réponse client] …${r.telephone.slice(-4)} ${r.journal} : envoi refusé — ${res.erreur}`)
    return
  }
  try {
    await insererMessageWhatsApp(supabase, {
      telephone: r.telephone,
      referent_id: r.referentId,
      eleve_id: null,
      sens: 'sortant',
      contenu: r.texte,
      media_path: null,
      media_type: null,
      rapport_id: null,
      twilio_sid: res.sid,
      lu_le: new Date().toISOString(),
    })
  } catch (e) {
    console.error('[réponse client] historique non enregistré', (e as Error).message)
  }
  const { error: errLu } = await supabase
    .from('whatsapp_message')
    .update({ lu_le: new Date().toISOString() })
    .eq('twilio_sid', r.sidRecu)
    .is('lu_le', null)
  if (errLu) console.error('[réponse client] message du client non marqué lu', r.sidRecu, errLu.message)
  log(r.telephone, `${r.journal} : envoyé`)
}
