'use server'

// Admin : exclusion manuelle d'un élève des relances WhatsApp (lib/relances/relances.ts).
// Écriture par le client service role, après vérification du rôle admin : la colonne est
// protégée en base contre toute modification par l'élève lui-même.
import { requireAdmin } from '@/lib/admin/requireAdmin'
import { createAdminClient } from '@/lib/supabase/admin'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function definirRelancesExclues(
  userId: string,
  exclu: boolean,
): Promise<{ ok: true; exclu: boolean } | { ok: false; erreur: string }> {
  await requireAdmin()
  if (!UUID.test(userId) || typeof exclu !== 'boolean') return { ok: false, erreur: 'Paramètres invalides.' }

  const { data, error } = await createAdminClient()
    .from('user_profile')
    .update({ relances_exclues: exclu })
    .eq('id', userId)
    .select('relances_exclues')
    .maybeSingle()
  if (error) return { ok: false, erreur: error.message }
  if (!data) return { ok: false, erreur: 'Élève introuvable.' }
  return { ok: true, exclu: data.relances_exclues as boolean }
}
