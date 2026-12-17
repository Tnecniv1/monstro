import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { chargerParcoursEleve } from '@/lib/parcours/charger'
import { calculerProgression } from '@/lib/parcours/progression'
import { etapeDeReprise, feuillesAjoutables } from '@/lib/parcours/consolidation'

// POST /api/parcours/consolidation { feuilleId }
// L'élève ajoute une feuille à son parcours (plein écran de /parcours) : elle
// se fera avant l'étape en cours (règle C, progression.ts), sans retrait
// possible. L'élève est identifié par sa session, jamais par le corps de la
// requête. Tout est revérifié ici : parcours assigné et non terminé, feuille
// ajoutable (lib/parcours/consolidation.ts). L'élève n'a que la lecture sur
// parcours_eleve_consolidation : l'écriture passe par le client service role,
// une fois ces vérifications faites.
//
// Réponses : 201 { ok: true } ; 400 requete_invalide ; 401 non_connecte ;
// 404 pas_de_parcours ; 409 parcours_termine | feuille_non_ajoutable | deja_ajoutee ;
// 500 erreur_serveur.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const supabase = createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'non_connecte' }, { status: 401 })

  let feuilleId: unknown
  try {
    feuilleId = ((await request.json()) as { feuilleId?: unknown } | null)?.feuilleId
  } catch {
    return NextResponse.json({ error: 'requete_invalide' }, { status: 400 })
  }
  if (typeof feuilleId !== 'string' || !UUID.test(feuilleId)) {
    return NextResponse.json({ error: 'requete_invalide' }, { status: 400 })
  }

  try {
    const parcours = await chargerParcoursEleve(supabase, user.id)
    if (!parcours) return NextResponse.json({ error: 'pas_de_parcours' }, { status: 404 })

    const progression = calculerProgression(parcours.etapes, parcours.exercices, parcours.etapeDepartId)
    const reprise = etapeDeReprise(parcours, progression)
    if (progression.termine || !reprise) {
      return NextResponse.json({ error: 'parcours_termine' }, { status: 409 })
    }

    const groupes = await feuillesAjoutables(supabase, parcours)
    if (!groupes.some((g) => g.feuilles.some((f) => f.id === feuilleId))) {
      return NextResponse.json({ error: 'feuille_non_ajoutable' }, { status: 409 })
    }

    const admin = createAdminClient()
    // Ordre d'ajout : suite des consolidations de l'élève sur ce parcours,
    // relue sans RLS (toutes ses lignes). Deux ajouts simultanés : la
    // contrainte unique (user_id, parcours_id, ordre) refuse le second.
    const { data: parcoursEleve, error: errPe } = await admin
      .from('parcours_eleve')
      .select('parcours_id')
      .eq('user_id', user.id)
      .single()
    if (errPe || !parcoursEleve) throw new Error(`parcours_eleve : ${errPe?.message ?? 'introuvable'}`)
    const { data: derniere, error: errOrdre } = await admin
      .from('parcours_eleve_consolidation')
      .select('ordre')
      .eq('user_id', user.id)
      .eq('parcours_id', parcoursEleve.parcours_id)
      .order('ordre', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (errOrdre) throw new Error(`ordre : ${errOrdre.message}`)

    const { error } = await admin.from('parcours_eleve_consolidation').insert({
      user_id: user.id,
      parcours_id: parcoursEleve.parcours_id,
      feuille_id: feuilleId,
      avant_etape_id: reprise.id,
      ordre: (derniere?.ordre ?? 0) + 1,
      ajoute_par: 'eleve',
    })
    if (error) {
      if (error.code === '23505') return NextResponse.json({ error: 'deja_ajoutee' }, { status: 409 })
      throw new Error(`insertion : ${error.message}`)
    }
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (e) {
    console.error('[api/parcours/consolidation]', (e as Error).message)
    return NextResponse.json({ error: 'erreur_serveur' }, { status: 500 })
  }
}
