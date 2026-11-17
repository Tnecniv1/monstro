// Envoi d'un modèle WhatsApp approuvé (Twilio Content API) depuis l'expéditeur Monstro.
// Unique point d'appel à Twilio pour les envois sortants : rapport hebdomadaire et relances.
// Serveur uniquement : les identifiants Twilio ne quittent jamais le serveur.
import twilio from 'twilio'

// texte : message tel que reçu (modèle avec les variables remplacées), null s'il n'a pas pu être lu
export type EnvoiModeleResult = { ok: true; sid: string; texte: string | null } | { ok: false; erreur: string }

// Messages lisibles pour les erreurs Twilio courantes (https://www.twilio.com/docs/api/errors).
// Les autres codes sont affichés avec le message d'origine de Twilio.
const ERREURS_TWILIO: Record<number, string> = {
  20003: 'Identifiants Twilio refusés (vérifier TWILIO_ACCOUNT_SID et TWILIO_AUTH_TOKEN).',
  20429: 'Trop de requêtes envoyées à Twilio : réessaie dans quelques instants.',
  21211: 'Numéro du destinataire invalide.',
  21408: "L'envoi vers le pays de ce numéro n'est pas autorisé sur le compte Twilio.",
  21606: "Le numéro d'envoi (TWILIO_WHATSAPP_FROM) ne peut pas envoyer ce message.",
  21610: 'Ce destinataire a refusé les messages (STOP).',
  63007: "Aucun expéditeur WhatsApp trouvé pour TWILIO_WHATSAPP_FROM sur le compte Twilio.",
  63018: "Limite d'envoi WhatsApp atteinte : réessaie plus tard.",
}

export function lireEnv(nom: string): string {
  const valeur = process.env[nom]
  if (!valeur) throw new Error(`Configuration manquante : variable d'environnement ${nom}.`)
  return valeur
}

// Corps des modèles, lus une fois par process (ils ne changent pas une fois validés par WhatsApp)
const corpsModeles = new Map<string, string | null>()

/** Corps brut du modèle (« Bonjour {{1}}… »), ou null s'il est illisible. Ne lève jamais. */
async function corpsModele(contentSid: string): Promise<string | null> {
  if (corpsModeles.has(contentSid)) return corpsModeles.get(contentSid) ?? null
  try {
    const contenu = await twilio(lireEnv('TWILIO_ACCOUNT_SID'), lireEnv('TWILIO_AUTH_TOKEN'))
      .content.v1.contents(contentSid)
      .fetch()
    const types = contenu.types as Record<string, { body?: unknown }>
    // twilio/text d'abord, sinon le premier type qui a un corps (twilio/media, call-to-action…)
    const corps = [types['twilio/text'], ...Object.values(types)].find((t) => typeof t?.body === 'string')?.body
    const valeur = typeof corps === 'string' ? corps : null
    corpsModeles.set(contentSid, valeur)
    return valeur
  } catch (e) {
    // Non mis en cache : nouvelle tentative au prochain envoi
    console.error('[whatsapp] modèle illisible', contentSid, (e as Error).message)
    return null
  }
}

/** Texte du modèle tel que reçu par le destinataire, variables {{1}}, {{2}}… remplacées. */
export async function texteModele(contentSid: string, variables: Record<string, string>): Promise<string | null> {
  const corps = await corpsModele(contentSid)
  return corps === null ? null : corps.replace(/\{\{\s*(\w+)\s*\}\}/g, (brut, cle: string) => variables[cle] ?? brut)
}

/**
 * Envoie le modèle `contentSid` au numéro `numero` (33612345678, sans « + ») avec les variables
 * {{1}}, {{2}}… Ne lève jamais : toute erreur (configuration, Twilio) est renvoyée lisible.
 * En cas de succès, renvoie aussi le texte reçu, pour l'historique de la messagerie.
 */
export async function envoyerModeleWhatsApp(m: {
  numero: string
  contentSid: string
  variables: Record<string, string>
}): Promise<EnvoiModeleResult> {
  let config: { accountSid: string; authToken: string; from: string }
  try {
    config = {
      accountSid: lireEnv('TWILIO_ACCOUNT_SID'),
      authToken: lireEnv('TWILIO_AUTH_TOKEN'),
      from: lireEnv('TWILIO_WHATSAPP_FROM'),
    }
  } catch (e) {
    return { ok: false, erreur: (e as Error).message }
  }
  // Twilio exige le préfixe « whatsapp: » sur l'expéditeur et le destinataire
  const from = config.from.startsWith('whatsapp:') ? config.from : `whatsapp:${config.from}`

  try {
    const message = await twilio(config.accountSid, config.authToken).messages.create({
      from,
      to: `whatsapp:+${m.numero}`,
      contentSid: m.contentSid,
      contentVariables: JSON.stringify(m.variables),
    })
    return { ok: true, sid: message.sid, texte: await texteModele(m.contentSid, m.variables) }
  } catch (e) {
    const err = e as { code?: number; status?: number; message?: string }
    console.error('[whatsapp] échec Twilio', { code: err.code, status: err.status, message: err.message })
    const lisible = err.code ? ERREURS_TWILIO[err.code] : undefined
    return {
      ok: false,
      erreur: lisible ?? `Twilio a refusé l'envoi${err.code ? ` (code ${err.code})` : ''} : ${err.message ?? 'erreur inconnue'}`,
    }
  }
}
