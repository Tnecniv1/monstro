import type { createClient } from '@/lib/supabase/client'
import { grouperEchanges } from './regles'
import { COLONNES_FIL, type EchangePublie, type EnvoiFil, type LigneFil, type MessageFil } from './types'

// Lecture et écriture du fil (table fil_message), avec le client Supabase du
// navigateur. Droits (RLS de fil_message) : lecture de son fil, de tout pour
// l'admin, et des messages publiés ; insertion par l'élève dans son fil, par
// l'admin partout (auteur_id = soi, lu_at et publie_at nuls).

type Client = ReturnType<typeof createClient>

export const MAX_PHOTOS_FIL = 6

// Bucket public (lecture par URL publique), comme les photos du forum.
const BUCKET = 'forum-images'

export function versMessage(l: LigneFil): MessageFil {
  return {
    id: l.id,
    clientId: l.client_id,
    eleveId: l.eleve_id,
    auteurId: l.auteur_id,
    feuilleId: l.feuille_id,
    numero: l.numero_exercice,
    contenu: l.contenu ?? '',
    imageUrls: l.image_urls ?? [],
    luAt: l.lu_at,
    publieAt: l.publie_at,
    createdAt: l.created_at,
    envoi: 'envoye',
  }
}

// Tout le fil d'un élève, du plus ancien au plus récent.
export async function chargerFil(supabase: Client, eleveId: string): Promise<MessageFil[]> {
  const { data, error } = await supabase
    .from('fil_message')
    .select(COLONNES_FIL)
    .eq('eleve_id', eleveId)
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as LigneFil[]).map(versMessage)
}

// Échanges publiés sous un exercice. Nom de l'élève : son pseudo, « Un
// élève » s'il est confidentiel (RPC est_confidentiel : profil_public cache
// les confidentiels aux élèves, mais pas à l'admin) ; Vincent pour l'admin.
export async function chargerPublies(supabase: Client, feuilleId: string, numero: number): Promise<EchangePublie[]> {
  const { data, error } = await supabase
    .from('fil_message')
    .select(COLONNES_FIL)
    .not('publie_at', 'is', null)
    .eq('feuille_id', feuilleId)
    .eq('numero_exercice', numero)
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  const messages = ((data ?? []) as LigneFil[]).map(versMessage)
  const eleves = Array.from(new Set(messages.map((m) => m.eleveId)))
  if (eleves.length === 0) return []

  const [profils, confidentiels] = await Promise.all([
    supabase.from('profil_public').select('id, pseudo').in('id', eleves),
    Promise.all(
      eleves.map(async (id) => {
        const { data: c, error: e } = await supabase.rpc('est_confidentiel', { p_uid: id })
        // Dans le doute (erreur), anonyme.
        return [id, e ? true : c === true] as const
      }),
    ),
  ])
  const pseudos = new Map(((profils.data ?? []) as { id: string; pseudo: string | null }[]).map((p) => [p.id, p.pseudo]))
  const confidentiel = new Map(confidentiels)
  return grouperEchanges(messages, (id) =>
    confidentiel.get(id) ? 'Un élève' : pseudos.get(id)?.trim() || 'Un élève',
  )
}

// Identifiant anti-doublon, généré une fois avant le premier essai.
export function nouveauClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Contexte non sécurisé (http hors localhost) : UUID v4 à la main.
  const o = new Uint8Array(16)
  crypto.getRandomValues(o)
  o[6] = (o[6] & 0x0f) | 0x40
  o[8] = (o[8] & 0x3f) | 0x80
  const h = Array.from(o, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function preparerEnvoi(p: Omit<EnvoiFil, 'clientId' | 'creeLe'>): EnvoiFil {
  return { ...p, clientId: nouveauClientId(), creeLe: new Date().toISOString() }
}

function extension(f: File): string {
  const depuisNom = f.name.includes('.') ? f.name.split('.').pop() ?? '' : ''
  const ext = (depuisNom || f.type.split('/')[1] || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  return ext || 'jpg'
}

// Chemin d'une photo : fil/<eleve_id>/<auteur_id>-<client_id>-<i>.<ext>.
// Le nom du fichier commence par l'id de l'auteur : la règle d'insertion du
// bucket (forum_images_insert_own) l'exige. Le même envoi donne toujours les
// mêmes chemins : une nouvelle tentative retrouve les photos déjà envoyées.
export function cheminPhoto(envoi: EnvoiFil, i: number, f: File): string {
  return `fil/${envoi.eleveId}/${envoi.auteurId}-${envoi.clientId}-${i}.${extension(f)}`
}

function dejaPresent(error: { message?: string; statusCode?: string | number }): boolean {
  return String(error.statusCode) === '409' || /exist|duplicate/i.test(error.message ?? '')
}

// Envoi : photos puis message. Peut être rappelé avec le même envoi (même
// client_id) après une erreur ou deux fois de suite : photo déjà présente et
// message déjà inséré (contrainte unique sur client_id) comptent comme
// réussis, et le message renvoyé est celui déjà en base.
export async function envoyer(supabase: Client, envoi: EnvoiFil): Promise<MessageFil> {
  if (!envoi.contenu.trim() && envoi.fichiers.length === 0) throw new Error('Message vide.')
  if ((envoi.feuilleId === null) !== (envoi.numero === null)) throw new Error('Exercice incomplet (feuille et numéro).')
  if (envoi.fichiers.length > MAX_PHOTOS_FIL) throw new Error(`${MAX_PHOTOS_FIL} photos maximum.`)

  const urls = await Promise.all(
    envoi.fichiers.map(async (f, i) => {
      const chemin = cheminPhoto(envoi, i, f)
      const { error } = await supabase.storage.from(BUCKET).upload(chemin, f, { upsert: false, contentType: f.type || undefined })
      if (error && !dejaPresent(error as { message?: string; statusCode?: string })) {
        throw new Error(`Photo non envoyée : ${error.message}`)
      }
      return supabase.storage.from(BUCKET).getPublicUrl(chemin).data.publicUrl
    }),
  )

  const { data, error } = await supabase
    .from('fil_message')
    .insert({
      client_id: envoi.clientId,
      eleve_id: envoi.eleveId,
      auteur_id: envoi.auteurId,
      feuille_id: envoi.feuilleId,
      numero_exercice: envoi.numero,
      contenu: envoi.contenu.trim(),
      image_urls: urls,
    })
    .select(COLONNES_FIL)
    .single()
  if (!error && data) return versMessage(data as LigneFil)

  // Doublon : le message est déjà en base (essai précédent arrivé au serveur).
  if (error?.code === '23505') {
    const { data: existant, error: e } = await supabase
      .from('fil_message')
      .select(COLONNES_FIL)
      .eq('client_id', envoi.clientId)
      .maybeSingle()
    if (existant) return versMessage(existant as LigneFil)
    throw new Error(e?.message ?? 'Message déjà envoyé, mais illisible.')
  }
  throw new Error(error?.message ?? "Erreur lors de l'envoi du message.")
}

// Marque lus les messages des autres (RPC fil_marquer_lus : ignore ceux
// qu'on a écrits soi-même et ceux déjà lus).
export async function marquerLus(supabase: Client, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase.rpc('fil_marquer_lus', { p_ids: ids })
  if (error) throw new Error(error.message)
}

// Titres des feuilles (« Livret quatre »…), pour nommer les blocs.
export async function chargerTitresFeuilles(supabase: Client, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await supabase.from('feuille_entrainement').select('id, titre').in('id', ids)
  if (error) throw new Error(error.message)
  return new Map(
    ((data ?? []) as { id: string; titre: string | null }[]).filter((f) => f.titre).map((f) => [f.id, f.titre as string]),
  )
}
