import { createClient } from '@/lib/supabase/server'
import { voitNouvelEcranExercice } from '@/lib/featureFlags'
import BarreOnglets from './BarreOnglets'
import BarreLaterale from '../exercice/BarreLaterale'

// userId : seulement pour l'interrupteur du nouvel écran Exercice ; absent,
// la barre d'onglets habituelle.
type ProfilBarre = { role: string | null; confidentiel: boolean | null; userId?: string }

// Pages élève principales (/, /parcours, /entrainement, /bibliotheque,
// /forum, /classement et leurs sous-pages) : barre d'onglets en bas et padding bas du
// contenu pour qu'elle ne masque rien. Sans utilisateur connecté, rien n'est
// ajouté. profil : déjà chargé par l'appelant (accueil) ; sinon lu ici.
// Comptes du nouvel écran Exercice (lib/featureFlags.ts) : barre latérale à
// gauche (BarreLaterale) au lieu de la barre d'onglets, sans padding bas.
export default async function AvecBarreOnglets({
  children,
  profil,
}: {
  children: React.ReactNode
  profil?: ProfilBarre | null
}) {
  let p = profil
  if (p === undefined) {
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return <>{children}</>
    const { data } = await supabase.from('user_profile').select('role, confidentiel').eq('id', user.id).single()
    p = data ? { ...(data as ProfilBarre), userId: user.id } : null
  }

  // Même règle que l'accueil : un élève confidentiel n'a pas le Classement (les admins si).
  const afficherClassement = !(p?.confidentiel === true && p?.role !== 'admin')

  if (p?.userId && voitNouvelEcranExercice(p.userId)) {
    return (
      <div className="grand:flex">
        <BarreLaterale userId={p.userId} isAdmin={p.role === 'admin'} afficherClassement={afficherClassement} />
        <div className="min-w-0 flex-1 bg-bg">{children}</div>
      </div>
    )
  }

  return (
    <>
      <div className="bg-bg pb-[calc(56px+env(safe-area-inset-bottom))]">{children}</div>
      <BarreOnglets afficherClassement={afficherClassement} />
    </>
  )
}
