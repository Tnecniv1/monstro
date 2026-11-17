// Import de l'historique WhatsApp Twilio dans whatsapp_message : messages reçus sur notre numéro et
// messages envoyés depuis celui-ci. Relançable : les twilio_sid déjà présents sont ignorés, sauf
// les messages automatiques enregistrés avec un simple libellé, dont le texte est remplacé par
// celui que Twilio a gardé.
// Partagé par scripts/import-whatsapp-historique.ts et le bouton « Synchroniser avec Twilio » du
// Suivi. Serveur uniquement, avec le client service role.
import type { SupabaseClient } from '@supabase/supabase-js'
import twilio from 'twilio'
import { normaliserTelephone } from './telephone'
import {
  LIBELLES_AUTOMATIQUES,
  chargerIndexContacts,
  enregistrerMessageEntrant,
  insererMessageWhatsApp,
  type Attribution,
} from './whatsappMessage'

// Envois qui ne sont jamais arrivés : pas dans l'historique de conversation
const STATUTS_ECHEC = new Set(['failed', 'undelivered', 'canceled'])

export type ResumeImport = {
  recus: number
  entrantsImportes: number
  envoyes: number
  sortantsImportes: number
  echecsIgnores: number
  libellesRemplaces: number
}

function lireEnv(nom: string): string {
  const valeur = process.env[nom]
  if (!valeur) throw new Error(`Variable d'environnement manquante : ${nom}`)
  return valeur
}

export async function importerHistoriqueWhatsApp(supabase: SupabaseClient): Promise<ResumeImport> {
  const accountSid = lireEnv('TWILIO_ACCOUNT_SID')
  const client = twilio(accountSid, lireEnv('TWILIO_AUTH_TOKEN'))
  const brut = lireEnv('TWILIO_WHATSAPP_FROM')
  const notreNumero = brut.startsWith('whatsapp:') ? brut : `whatsapp:${brut}`

  const index = await chargerIndexContacts(supabase)

  // Destinataire de chaque envoi automatique déjà journalisé, retrouvé par son SID Twilio
  const [{ data: journal, error }, { data: relances, error: errRelances }, { data: libelles, error: errLibelles }] =
    await Promise.all([
      supabase.from('rapport_envoi_log').select('twilio_sid, rapport_id, referent_id').not('twilio_sid', 'is', null),
      supabase.from('relance').select('twilio_sid, eleve_id, referent_id').not('twilio_sid', 'is', null),
      supabase
        .from('whatsapp_message')
        .select('id, twilio_sid')
        .eq('sens', 'sortant')
        .in('contenu', Object.values(LIBELLES_AUTOMATIQUES))
        .not('twilio_sid', 'is', null),
    ])
  if (error) throw new Error(`rapport_envoi_log illisible : ${error.message}`)
  if (errRelances) throw new Error(`relance illisible : ${errRelances.message}`)
  if (errLibelles) throw new Error(`whatsapp_message illisible : ${errLibelles.message}`)
  const rapportParSid = new Map(
    (journal ?? []).map((l) => [l.twilio_sid as string, { rapport_id: l.rapport_id as string, referent_id: l.referent_id as string | null }]),
  )
  // Relance au référent → fil du référent ; relance à l'élève (sans référent) → fil de l'élève
  const relanceParSid = new Map<string, Attribution>(
    (relances ?? []).map((r) => [
      r.twilio_sid as string,
      r.referent_id ? { referent_id: r.referent_id as string, eleve_id: null } : { referent_id: null, eleve_id: r.eleve_id as string },
    ]),
  )
  const libelleParSid = new Map((libelles ?? []).map((l) => [l.twilio_sid as string, l.id as string]))

  // Envoyés d'abord : une réponse reçue sur un numéro partagé va dans le fil du dernier message
  // envoyé à ce numéro, qui doit donc déjà être en base
  const envoyes = await client.messages.list({ from: notreNumero })
  let sortantsImportes = 0
  let echecsIgnores = 0
  let libellesRemplaces = 0
  for (const m of envoyes) {
    if (STATUTS_ECHEC.has(m.status)) {
      echecsIgnores++
      continue
    }
    const idLibelle = libelleParSid.get(m.sid)
    if (idLibelle) {
      if (m.body) {
        const { error: errMaj } = await supabase.from('whatsapp_message').update({ contenu: m.body }).eq('id', idLibelle)
        if (errMaj) throw new Error(`whatsapp_message : ${errMaj.message}`)
        libellesRemplaces++
      }
      continue
    }
    const telephone = normaliserTelephone(m.to)
    const date = (m.dateSent ?? m.dateCreated).toISOString()
    const rapport = rapportParSid.get(m.sid)
    const eleves = index.eleves(telephone)
    const referent = index.referent(telephone)
    const fil: Attribution =
      relanceParSid.get(m.sid) ??
      (rapport
        ? { referent_id: rapport.referent_id ?? referent, eleve_id: null }
        : !referent && eleves.length === 1
          ? { referent_id: null, eleve_id: eleves[0] }
          : { referent_id: referent, eleve_id: null })
    const nouveau = await insererMessageWhatsApp(supabase, {
      telephone,
      ...fil,
      sens: 'sortant',
      contenu: m.body || null,
      media_path: null,
      media_type: null,
      rapport_id: rapport?.rapport_id ?? null,
      twilio_sid: m.sid,
      lu_le: date,
      created_at: date,
    })
    if (nouveau) sortantsImportes++
  }

  // Twilio liste du plus récent au plus ancien : on importe dans l'ordre chronologique, pour que
  // chaque réponse soit rattachée au fil du message envoyé juste avant elle
  const recus = (await client.messages.list({ to: notreNumero })).reverse()
  let entrantsImportes = 0
  for (const m of recus) {
    let media: { url: string; contentType: string | null } | null = null
    if (Number(m.numMedia) > 0) {
      const [premier] = await client.messages(m.sid).media.list({ limit: 1 })
      if (premier) {
        media = {
          url: `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages/${m.sid}/Media/${premier.sid}`,
          contentType: premier.contentType,
        }
      }
    }
    const date = (m.dateSent ?? m.dateCreated).toISOString()
    if (await enregistrerMessageEntrant(supabase, { from: m.from, body: m.body, sid: m.sid, media, index, createdAt: date })) {
      entrantsImportes++
    }
  }

  return { recus: recus.length, entrantsImportes, envoyes: envoyes.length, sortantsImportes, echecsIgnores, libellesRemplaces }
}
