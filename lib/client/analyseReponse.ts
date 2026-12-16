// ACT-128 : lecture par l'IA de la réponse du client à A1 (« quand votre enfant fera-t-il sa
// première séance ? »). API Anthropic appelée par fetch (comme Sauron), sortie structurée garantie
// par output_config.format. L'IA ne fait que lire : conversion de l'heure de Paris en UTC et
// contrôle « dans le futur » sont faits ici, jamais par l'IA.
// Serveur uniquement (ANTHROPIC_API_KEY).

const MODELE_PAR_DEFAUT = 'claude-sonnet-5-5'
const DELAI_IA_MS = 10_000
const FUSEAU = 'Europe/Paris'

export type CasReponse = 'moment_precis' | 'date_sans_heure' | 'autre'

export type AnalyseReponse =
  | { cas: 'moment_precis'; moment: Date; motif: string }
  | { cas: 'date_sans_heure'; date: string; motif: string }
  | { cas: 'autre'; motif: string }

export type MessageFil = { sens: 'entrant' | 'sortant'; contenu: string; le: string }

const SCHEMA = {
  type: 'object',
  properties: {
    cas: { type: 'string', enum: ['moment_precis', 'date_sans_heure', 'autre'] },
    date: { type: 'string', description: 'AAAA-MM-JJ (heure de Paris), ou chaîne vide' },
    heure: { type: 'string', description: 'HH:MM sur 24 h (heure de Paris), ou chaîne vide' },
    motif: { type: 'string', description: 'Explication courte, une phrase' },
  },
  required: ['cas', 'date', 'heure', 'motif'],
  additionalProperties: false,
}

const CONSIGNES = `Tu lis la réponse d'un parent, client d'un service de soutien scolaire, à qui on a demandé sur WhatsApp à quel moment son enfant fera sa première séance de travail.
Classe UNIQUEMENT le dernier message du parent, en t'aidant des messages précédents pour le comprendre (par exemple une heure seule qui répond à « À quelle heure exactement ? » complète la date donnée juste avant).
- moment_precis : le parent fixe UN seul moment, avec un jour et une heure sans ambiguïté. Remplis date et heure.
- date_sans_heure : le parent fixe UN seul jour, sans aucune heure. Remplis date, heure vide.
- autre : tout le reste (question, plusieurs options ou une fourchette, « vers 18h-19h », refus, report, « je vous redis », moment vague comme « ce week-end » ou « dans la soirée », message sans rapport). date et heure vides.
Les dates relatives (« demain », « samedi », « mercredi prochain ») se calculent à partir de la date de réception indiquée. Un jour de la semaine seul désigne sa prochaine occurrence (aujourd'hui inclus si l'heure n'est pas encore passée).
Ne devine jamais : en cas de doute, réponds autre.`

const pad = (n: number) => String(n).padStart(2, '0')

/** Date, heure et jour de la semaine à Paris, pour l'IA : « mercredi 16/12/2026 à 14:05 (2026-12-16) ». */
export function repereParis(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('fr-FR', {
      timeZone: FUSEAU,
      weekday: 'long',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return `${p.weekday} ${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute} (${p.year}-${p.month}-${p.day})`
}

/** Décalage de Paris par rapport à UTC (ms) à l'instant `t`. */
function decalageParis(t: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: FUSEAU,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(t))
      .map((x) => [x.type, Number(x.value)]),
  )
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000
}

/** « 2026-12-19 » + « 18:45 » (heure de Paris) → instant UTC ; null si l'heure n'existe pas (passage à l'heure d'été). */
export function parisVersUtc(date: string, heure: string): Date | null {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = heure.split(':').map(Number)
  const local = Date.UTC(y, mo - 1, d, h, mi)
  let t = local - decalageParis(local)
  t = local - decalageParis(t)
  const verif = new Date(t + decalageParis(t))
  if (verif.getUTCHours() !== h || verif.getUTCMinutes() !== mi || verif.getUTCDate() !== d) return null
  return new Date(t)
}

function dateValide(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const d = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date
}

const heureValide = (heure: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(heure)

/** Jour civil à Paris (AAAA-MM-JJ). */
export function jourParis(d: Date): string {
  return d.toLocaleDateString('fr-CA', { timeZone: FUSEAU })
}

/**
 * Analyse le dernier message du client. `fil` : messages échangés avec lui depuis A1, dans l'ordre,
 * dernier message inclus. Ne lève jamais : toute erreur donne « autre ».
 */
export async function analyserReponseClient(fil: MessageFil[], recuLe: Date): Promise<AnalyseReponse> {
  const cle = process.env.ANTHROPIC_API_KEY
  if (!cle) return { cas: 'autre', motif: 'ANTHROPIC_API_KEY non configurée' }
  const modele = process.env.ANTHROPIC_MODEL || MODELE_PAR_DEFAUT

  const historique = fil
    .map((m) => `[${repereParis(new Date(m.le))}] ${m.sens === 'sortant' ? 'Monstro' : 'Parent'} : ${m.contenu}`)
    .join('\n\n')
  const question = `Message reçu le ${repereParis(recuLe)} (heure de Paris).\n\nConversation depuis notre premier message, du plus ancien au plus récent ; le dernier message du parent est celui à classer :\n\n${historique}`

  let corps: { stop_reason?: string; content?: { type: string; text?: string }[] }
  try {
    const rep = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cle, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({
        model: modele,
        max_tokens: 400,
        system: CONSIGNES,
        messages: [{ role: 'user', content: question }],
        output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      }),
      signal: AbortSignal.timeout(DELAI_IA_MS),
    })
    if (!rep.ok) return { cas: 'autre', motif: `API Anthropic HTTP ${rep.status} : ${(await rep.text()).slice(0, 200)}` }
    corps = await rep.json()
  } catch (e) {
    return { cas: 'autre', motif: `API Anthropic injoignable : ${(e as Error).message}` }
  }
  if (corps.stop_reason !== 'end_turn') return { cas: 'autre', motif: `réponse IA interrompue (${corps.stop_reason})` }

  let sortie: { cas: string; date: string; heure: string; motif: string }
  try {
    sortie = JSON.parse(corps.content?.find((b) => b.type === 'text')?.text ?? '')
  } catch {
    return { cas: 'autre', motif: 'réponse IA illisible' }
  }
  const cas = sortie.cas?.toLowerCase()
  const motif = `${sortie.motif ?? ''} [IA : ${cas} ${sortie.date ?? ''} ${sortie.heure ?? ''}]`.trim()

  if (cas === 'moment_precis') {
    if (!dateValide(sortie.date) || !heureValide(sortie.heure)) return { cas: 'autre', motif: `moment illisible — ${motif}` }
    const moment = parisVersUtc(sortie.date, sortie.heure)
    if (!moment) return { cas: 'autre', motif: `heure inexistante à Paris — ${motif}` }
    if (moment.getTime() <= recuLe.getTime()) return { cas: 'autre', motif: `moment passé — ${motif}` }
    return { cas: 'moment_precis', moment, motif }
  }
  if (cas === 'date_sans_heure') {
    if (!dateValide(sortie.date)) return { cas: 'autre', motif: `date illisible — ${motif}` }
    if (sortie.date < jourParis(recuLe)) return { cas: 'autre', motif: `date passée — ${motif}` }
    return { cas: 'date_sans_heure', date: sortie.date, motif }
  }
  return { cas: 'autre', motif }
}

/** « samedi 12/12 à 18h45 », « lundi 04/01 à 9h05 » (heure de Paris, heure sans zéro initial). */
export function formaterMoment(moment: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('fr-FR', {
      timeZone: FUSEAU,
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(moment)
      .map((x) => [x.type, x.value]),
  )
  return `${p.weekday} ${p.day}/${p.month} à ${Number(p.hour)}h${pad(Number(p.minute))}`
}
