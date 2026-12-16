// Webhook Twilio des messages WhatsApp reçus (réponses des parents et des élèves au numéro Monstro).
// Sans session : authentifié par la signature X-Twilio-Signature, calculée par Twilio sur l'URL
// publique ci-dessous (et non sur l'URL interne derrière le proxy Render).
// ACT-128 : un message nouveau du référent client est ensuite lu par l'IA (lib/client/reponseClient.ts),
// sans être attendu : Twilio reçoit sa réponse tout de suite, et aucune erreur n'y remonte.
import { NextResponse, type NextRequest } from 'next/server'
import twilio from 'twilio'
import { traiterReponseClient } from '@/lib/client/reponseClient'
import { createAdminClient } from '@/lib/supabase/admin'
import { normaliserTelephone } from '@/lib/twilio/telephone'
import { chargerIndexContacts, enregistrerMessageEntrant } from '@/lib/twilio/whatsappMessage'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const URL_PUBLIQUE = 'https://www.monstro.fr/api/twilio/whatsapp-entrant'

// TwiML vide : aucune réponse automatique au parent
function twimlVide() {
  return new NextResponse('<Response></Response>', { status: 200, headers: { 'Content-Type': 'text/xml' } })
}

export async function POST(req: NextRequest) {
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!authToken) {
    console.error('[whatsapp entrant] TWILIO_AUTH_TOKEN non configuré')
    return new NextResponse('Configuration manquante', { status: 500 })
  }

  const params: Record<string, string> = {}
  ;(await req.formData()).forEach((valeur, cle) => {
    if (typeof valeur === 'string') params[cle] = valeur
  })
  const signature = req.headers.get('x-twilio-signature') ?? ''
  if (!twilio.validateRequest(authToken, signature, URL_PUBLIQUE, params)) {
    return new NextResponse('Signature invalide', { status: 403 })
  }

  const { From, Body, MessageSid, MediaUrl0, MediaContentType0 } = params
  if (!From || !MessageSid) return twimlVide()

  try {
    const supabase = createAdminClient()
    const recuLe = new Date()
    const nouveau = await enregistrerMessageEntrant(supabase, {
      from: From,
      body: Body ?? null,
      sid: MessageSid,
      media: Number(params.NumMedia ?? 0) > 0 && MediaUrl0 ? { url: MediaUrl0, contentType: MediaContentType0 ?? null } : null,
      index: await chargerIndexContacts(supabase),
    })
    if (nouveau) void traiterReponseClient(supabase, { telephone: normaliserTelephone(From), texte: Body ?? null, recuLe, sid: MessageSid })
  } catch (e) {
    console.error('[whatsapp entrant]', MessageSid, (e as Error).message)
    return new NextResponse('Erreur serveur', { status: 500 })
  }
  return twimlVide()
}
