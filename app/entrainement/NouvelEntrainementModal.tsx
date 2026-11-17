'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type NoeudBase = { id: string; nom: string; parent_id: string | null }
type Noeud = NoeudBase & {
  parent: (NoeudBase & { grandparent: NoeudBase | null }) | null
}
type Feuille = {
  id: string
  titre: string
  volume: number
  ordre: number
  noeud: Noeud | null
}

type Step = 'feuille' | 'exercice'

function cheminFeuille(feuille: Feuille): string {
  const n = feuille.noeud
  const parts: string[] = []
  if (n?.parent?.grandparent?.nom) parts.push(n.parent.grandparent.nom)
  if (n?.parent?.nom) parts.push(n.parent.nom)
  if (n?.nom) parts.push(n.nom)
  return parts.join(' › ')
}

// feuilleInitialeId / exoInitial (optionnels) : la modale s'ouvre directement
// sur le choix de l'exercice, pré-rempli (S'ENTRAÎNER de l'accueil parcours, ou ✦).
// suggere : feuille et exercice choisis par Monstro. Mode suggestion tant que la
// feuille initiale n'a pas été remplacée par un choix à la main (même identique).
export default function NouvelEntrainementModal({
  userId,
  onClose,
  feuilleInitialeId,
  exoInitial,
  suggere = false,
}: {
  userId: string
  onClose: () => void
  feuilleInitialeId?: string
  exoInitial?: number
  suggere?: boolean
}) {
  const router = useRouter()
  const supabase = createClient()

  const [step, setStep] = useState<Step>(feuilleInitialeId ? 'exercice' : 'feuille')
  const [feuilles, setFeuilles] = useState<Feuille[]>([])
  const [focusIds, setFocusIds] = useState<Set<string>>(new Set())
  const [showFocusOnly, setShowFocusOnly] = useState(false)
  const [recherche, setRecherche] = useState('')
  const [feuille, setFeuille] = useState<Feuille | null>(null)
  const [refExo, setRefExo] = useState<number>(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Feuille choisie à la main dans la liste : fin du mode suggestion.
  const [choixManuel, setChoixManuel] = useState(false)
  // Numéro modifié par l'utilisateur : la pastille « suggéré » disparaît.
  const [numeroModifie, setNumeroModifie] = useState(false)

  useEffect(() => {
    Promise.all([
      supabase
        .from('feuille_entrainement')
        .select(`
          id, titre, volume, ordre,
          noeud:noeud_id (
            id, nom, parent_id,
            parent:parent_id (
              id, nom, parent_id,
              grandparent:parent_id ( id, nom )
            )
          )
        `)
        .order('ordre'),
      supabase.from('feuille_focus').select('feuille_id').eq('user_id', userId),
    ]).then(([{ data: f }, { data: focus }]) => {
      const liste = (f as unknown as Feuille[]) ?? []
      setFeuilles(liste)
      setFocusIds(new Set(focus?.map((x) => x.feuille_id) ?? []))
      if (feuilleInitialeId) {
        const initiale = liste.find((x) => x.id === feuilleInitialeId)
        if (initiale) {
          setFeuille(initiale)
          setRefExo(exoInitial ?? 1)
        } else {
          setStep('feuille')
        }
      }
    })
  }, [userId])

  const feuillesFiltrees = useMemo(() => {
    const base = showFocusOnly ? feuilles.filter((f) => focusIds.has(f.id)) : feuilles
    const q = recherche.toLowerCase()
    if (!q) return base
    return base.filter((f) => {
      const chemin = cheminFeuille(f).toLowerCase()
      return f.titre.toLowerCase().includes(q) || chemin.includes(q)
    })
  }, [feuilles, focusIds, showFocusOnly, recherche])

  const modeSuggestion = suggere && !choixManuel && !!feuille && feuille.id === feuilleInitialeId

  function choisirFeuille(f: Feuille) {
    setFeuille(f)
    setRefExo(1)
    setError(null)
    setChoixManuel(true)
    setStep('exercice')
  }

  async function handleCommencer() {
    if (!feuille) return
    setLoading(true)
    setError(null)

    const { data: e, error: errInsert } = await supabase
      .from('entrainement')
      .insert({ user_id: userId, feuille_id: feuille.id, ref_exo: refExo, statut: 'en_cours' })
      .select('id')
      .single()

    if (errInsert || !e) {
      setError(errInsert?.message ?? 'Erreur lors de la création.')
      setLoading(false)
      return
    }

    await supabase.from('observation').insert({ entrainement_id: e.id, etat: null })

    onClose()
    router.refresh()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <h2 className="font-semibold text-gray-900">
            {step === 'feuille' ? 'Choisir une feuille' : feuille?.titre}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors text-2xl leading-none p-2 -mr-2"
          >
            ×
          </button>
        </div>

        {/* Étape 1 : choisir la feuille */}
        {step === 'feuille' && (
          <>
            <div className="px-6 pt-4 space-y-3 shrink-0">
              <input
                type="text"
                placeholder="Rechercher par titre ou chemin…"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                autoFocus
                className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-black"
              />
              <button
                onClick={() => setShowFocusOnly((v) => !v)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  showFocusOnly
                    ? 'bg-yellow-400 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                • Focus uniquement
              </button>
            </div>

            <ul className="overflow-y-auto flex-1 px-6 py-3 space-y-1">
              {feuillesFiltrees.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-8">
                  {showFocusOnly ? 'Aucune feuille en focus.' : 'Aucune feuille trouvée.'}
                </p>
              )}
              {feuillesFiltrees.map((f) => {
                const chemin = cheminFeuille(f)
                return (
                  <li key={f.id}>
                    <button
                      onClick={() => choisirFeuille(f)}
                      className="w-full text-left rounded-xl px-4 py-4 hover:bg-gray-50 active:bg-gray-100 transition-colors space-y-1"
                    >
                      <p className="text-base font-medium text-gray-900">{f.titre}</p>
                      <p className="text-sm text-gray-400">
                        {chemin && `${chemin} · `}
                        {f.volume} exercice{f.volume > 1 ? 's' : ''}
                      </p>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        {/* Feuille pré-sélectionnée en cours de chargement */}
        {step === 'exercice' && !feuille && (
          <p className="px-6 py-8 text-center text-sm text-gray-400">Chargement…</p>
        )}

        {/* Étape 2 : choisir l'exercice */}
        {step === 'exercice' && feuille && (
          <div className="px-6 py-6 space-y-6 flex-1">
            {modeSuggestion ? (
              <p className="text-xs text-gray-400 uppercase tracking-wide">
                <span className="text-accent">✦</span> Suggéré par Monstro
              </p>
            ) : (
              <div className="space-y-1">
                <p className="text-xs text-gray-400 uppercase tracking-wide">Feuille sélectionnée</p>
                <p className="text-sm text-gray-700">{cheminFeuille(feuille) || '—'}</p>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">
                Numéro d&apos;exercice
                <span className="ml-1 font-normal text-gray-400">(1 – {feuille.volume})</span>
              </label>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={feuille.volume}
                  value={refExo}
                  onChange={(e) => { setRefExo(Number(e.target.value)); setNumeroModifie(true) }}
                  className={`w-full rounded-lg border border-gray-300 px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-black ${
                    modeSuggestion && !numeroModifie ? 'pr-24' : ''
                  }`}
                />
                {modeSuggestion && !numeroModifie && (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
                    suggéré
                  </span>
                )}
              </div>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => { setStep('feuille'); setError(null) }}
                className="flex-1 rounded-xl border border-gray-300 py-4 text-base font-medium text-gray-700 hover:bg-gray-50 active:bg-gray-100 transition-colors"
              >
                ← Retour
              </button>
              <button
                onClick={handleCommencer}
                disabled={loading || refExo < 1 || refExo > feuille.volume}
                className="flex-1 rounded-xl bg-black py-4 text-base font-medium text-white hover:bg-gray-800 active:bg-gray-700 disabled:opacity-50 transition-colors"
              >
                {loading ? 'Création…' : 'S’entraîner'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
