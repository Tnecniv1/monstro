'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { NIVEAUX, NIVEAUX_SCOLAIRES } from '@/lib/niveaux'
import { normaliserTelephone } from '@/lib/telephone'
import SelectListe from '@/app/components/SelectListe'

const CLASSE_SELECT =
  'w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent'

interface Props {
  userId: string
  email: string
  pseudo: string
  nom: string
  prenom: string
  avatarUrl: string | null
  telephone: string
  dateNaissance: string
  ville: string
  // '' quand la valeur est null en base (comptes créés avant ces champs)
  niveauScolaire: string
  niveau: string
  confidentiel: boolean
  rappelsEleveActifs: boolean
  rapportEleveActif: boolean
}

type ReglageWhatsApp = 'rappels_eleve_actifs' | 'rapport_eleve_actif'

interface CommuneSuggestion {
  nom: string
  code: string
}

function Avatar({ url, pseudo, size }: { url: string | null; pseudo: string; size: number }) {
  const initial = pseudo ? pseudo[0].toUpperCase() : '?'
  if (url) {
    return (
      <img
        src={url}
        alt={pseudo}
        width={size}
        height={size}
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <div
      className="rounded-full bg-surface-2 flex items-center justify-center font-semibold text-text-secondary"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {initial}
    </div>
  )
}

export default function ProfilClient({
  userId, email, pseudo: initPseudo, nom: initNom, prenom: initPrenom,
  avatarUrl: initAvatarUrl, telephone: initTelephone,
  dateNaissance: initDateNaissance, ville: initVille,
  niveauScolaire: initNiveauScolaire, niveau: initNiveau,
  confidentiel: initConfidentiel,
  rappelsEleveActifs: initRappels, rapportEleveActif: initRapport,
}: Props) {
  const router = useRouter()
  const supabase = createClient()
  const fileRef = useRef<HTMLInputElement>(null)

  const [pseudo, setPseudo] = useState(initPseudo)
  const [nom, setNom] = useState(initNom)
  const [prenom, setPrenom] = useState(initPrenom)
  const [telephone, setTelephone] = useState(initTelephone)
  const [dateNaissance, setDateNaissance] = useState(initDateNaissance)
  const [ville, setVille] = useState(initVille)
  const [niveauScolaire, setNiveauScolaire] = useState(initNiveauScolaire)
  const [niveau, setNiveau] = useState(initNiveau)
  const [confidentiel, setConfidentiel] = useState(initConfidentiel)
  const [confidentielLoading, setConfidentielLoading] = useState(false)
  const [confidentielError, setConfidentielError] = useState<string | null>(null)
  const [reglages, setReglages] = useState<Record<ReglageWhatsApp, boolean>>({
    rappels_eleve_actifs: initRappels,
    rapport_eleve_actif: initRapport,
  })
  const [reglageLoading, setReglageLoading] = useState<ReglageWhatsApp | null>(null)
  const [reglageError, setReglageError] = useState<string | null>(null)
  const [suggestionsVille, setSuggestionsVille] = useState<CommuneSuggestion[]>([])
  const [showSuggestionsVille, setShowSuggestionsVille] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initAvatarUrl)
  const [newEmail, setNewEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [avatarLoading, setAvatarLoading] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const todayStr = new Date().toISOString().split('T')[0]

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  function handleVilleChange(value: string) {
    setVille(value)
    setShowSuggestionsVille(true)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!value.trim()) {
      setSuggestionsVille([])
      return
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(value)}&fields=nom,code&boost=population&limit=10`
        )
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as CommuneSuggestion[]
        setSuggestionsVille(data)
      } catch (err) {
        console.error('[ProfilClient] erreur autocomplétion ville:', err)
        setSuggestionsVille([])
      }
    }, 300)
  }

  function selectionnerVille(nom: string) {
    setVille(nom)
    setSuggestionsVille([])
    setShowSuggestionsVille(false)
  }

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  async function handleAvatarChange(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0]
    if (!file) return
    setAvatarLoading(true)
    setError(null)

    const ext = file.name.split('.').pop()
    const path = `${userId}/avatar.${ext}`

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(path, file, { upsert: true })

    if (uploadError) {
      setError(uploadError.message)
      setAvatarLoading(false)
      return
    }

    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path)
    const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`

    const { error: updateError } = await supabase
      .from('user_profile')
      .update({ avatar_url: urlData.publicUrl })
      .eq('id', userId)

    if (updateError) {
      setError(updateError.message)
    } else {
      setAvatarUrl(publicUrl)
      router.refresh()
    }
    setAvatarLoading(false)
  }

  async function handleSaveProfile(ev: React.FormEvent) {
    ev.preventDefault()
    if (!dateNaissance || !ville) {
      setError('Date de naissance et ville sont obligatoires.')
      return
    }
    // Même règle qu'à l'inscription : stocké sous la forme 33 + 9 chiffres (messages WhatsApp)
    const tel = telephone.trim() ? normaliserTelephone(telephone) : null
    if (tel && !tel.ok) {
      setError(tel.erreur)
      return
    }
    setLoading(true)
    setError(null)

    const { error: err } = await supabase
      .from('user_profile')
      .update({
        pseudo, nom, prenom, telephone: tel?.ok ? tel.numero : null, date_naissance: dateNaissance, ville,
        niveau_scolaire: niveauScolaire || null, niveau: niveau || null,
      })
      .eq('id', userId)

    if (err) {
      setError(err.message)
    } else {
      showToast('Profil mis à jour')
      router.refresh()
    }
    setLoading(false)
  }

  // Enregistré dès le clic, indépendamment du bouton « Enregistrer ».
  // .select('id') : une mise à jour bloquée par la RLS renvoie 0 ligne sans
  // erreur ; on la traite comme un échec et l'interrupteur revient en arrière.
  async function handleToggleConfidentiel() {
    const valeur = !confidentiel
    setConfidentiel(valeur)
    setConfidentielLoading(true)
    setConfidentielError(null)

    const { data, error: err } = await supabase
      .from('user_profile')
      .update({ confidentiel: valeur })
      .eq('id', userId)
      .select('id')

    if (err || !data || data.length === 0) {
      setConfidentiel(!valeur)
      setConfidentielError(err?.message ?? "Le réglage n'a pas pu être enregistré.")
    } else {
      showToast(valeur ? 'Confidentialité activée' : 'Confidentialité désactivée')
      router.refresh()
    }
    setConfidentielLoading(false)
  }

  // Même principe que la confidentialité : enregistré dès le clic, retour arrière en cas d'échec.
  async function handleToggleReglage(cle: ReglageWhatsApp) {
    const valeur = !reglages[cle]
    setReglages((r) => ({ ...r, [cle]: valeur }))
    setReglageLoading(cle)
    setReglageError(null)

    const { data, error: err } = await supabase
      .from('user_profile')
      .update({ [cle]: valeur })
      .eq('id', userId)
      .select('id')

    if (err || !data || data.length === 0) {
      setReglages((r) => ({ ...r, [cle]: !valeur }))
      setReglageError(err?.message ?? "Le réglage n'a pas pu être enregistré.")
    } else {
      showToast(valeur ? 'Activé' : 'Désactivé')
      router.refresh()
    }
    setReglageLoading(null)
  }

  async function handleChangeEmail(ev: React.FormEvent) {
    ev.preventDefault()
    if (!newEmail) return
    setLoading(true)
    setError(null)

    const { error: err } = await supabase.auth.updateUser({ email: newEmail })

    if (err) {
      setError(err.message)
    } else {
      showToast('Email de confirmation envoyé')
      setNewEmail('')
    }
    setLoading(false)
  }

  return (
    <div className="space-y-8">
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-sm px-4 py-2 rounded-full shadow-lg z-50">
          {toast}
        </div>
      )}

      {/* Avatar */}
      <div className="flex flex-col items-center gap-4">
        <button
          onClick={() => fileRef.current?.click()}
          className="relative group"
          disabled={avatarLoading}
        >
          <Avatar url={avatarUrl} pseudo={pseudo} size={96} />
          <div className="absolute inset-0 rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <span className="text-white text-xs font-medium">
              {avatarLoading ? '…' : 'Changer'}
            </span>
          </div>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleAvatarChange}
        />
      </div>

      {/* Infos profil */}
      <form onSubmit={handleSaveProfile} className="space-y-4">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-text-muted">Pseudo</label>
          <input
            type="text"
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-text-muted">Téléphone</label>
          <input
            type="tel"
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            placeholder="06 12 34 56 78"
            className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-text-muted">Date de naissance</label>
          <input
            type="date"
            value={dateNaissance}
            onChange={(e) => setDateNaissance(e.target.value)}
            max={todayStr}
            required
            className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
        <div className="space-y-1 relative">
          <label className="block text-xs font-medium text-text-muted">Ville</label>
          <input
            type="text"
            value={ville}
            onChange={(e) => handleVilleChange(e.target.value)}
            onFocus={() => setShowSuggestionsVille(true)}
            onBlur={() => setTimeout(() => setShowSuggestionsVille(false), 150)}
            required
            autoComplete="off"
            className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
          {showSuggestionsVille && suggestionsVille.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full rounded-lg border border-border bg-surface shadow-md max-h-48 overflow-y-auto text-sm">
              {suggestionsVille.map((s) => (
                <li key={s.code}>
                  <button
                    type="button"
                    onClick={() => selectionnerVille(s.nom)}
                    className="w-full text-left px-3 py-2 text-text-primary hover:bg-surface-2"
                  >
                    {s.nom}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex gap-3">
          <div className="flex-1 space-y-1">
            <label className="block text-xs font-medium text-text-muted">Prénom</label>
            <input
              type="text"
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
              className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <div className="flex-1 space-y-1">
            <label className="block text-xs font-medium text-text-muted">Nom</label>
            <input
              type="text"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        </div>
        <div className="flex gap-3">
          <div className="flex-1 space-y-1">
            <label className="block text-xs font-medium text-text-muted">Classe</label>
            <SelectListe
              options={NIVEAUX_SCOLAIRES}
              value={niveauScolaire}
              onChange={setNiveauScolaire}
              placeholder="À compléter"
              className={CLASSE_SELECT}
            />
          </div>
          <div className="flex-1 space-y-1">
            <label className="block text-xs font-medium text-text-muted">Niveau</label>
            <SelectListe
              options={NIVEAUX}
              value={niveau}
              onChange={setNiveau}
              placeholder="À compléter"
              className={CLASSE_SELECT}
            />
          </div>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={loading || !dateNaissance || !ville}
          className="w-full rounded-lg bg-accent text-bg py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {loading ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>

      {/* Confidentialité */}
      <div className="border-t border-border pt-6 space-y-2">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p id="confidentialite-label" className="text-sm font-medium text-text-primary">Confidentialité</p>
            <p className="text-xs text-text-muted">
              Tu n&apos;apparais plus dans le classement ni sur le Forum. Seuls les admins voient tes questions.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={confidentiel}
            aria-labelledby="confidentialite-label"
            onClick={handleToggleConfidentiel}
            disabled={confidentielLoading}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
              confidentiel ? 'bg-accent' : 'bg-surface-2'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-text-primary shadow transition-transform ${
                confidentiel ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        {confidentielError && <p className="text-xs text-red-600">{confidentielError}</p>}
      </div>

      {/* Messages WhatsApp reçus par l'élève */}
      <div className="border-t border-border pt-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p id="rapport_eleve_actif-label" className="text-sm font-medium text-text-primary">Recevoir mon rapport du dimanche</p>
            <p className="text-xs text-text-muted">Chaque dimanche, ton bilan de la semaine sur WhatsApp. Tes proches continuent de recevoir le leur.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={reglages.rapport_eleve_actif}
            aria-labelledby="rapport_eleve_actif-label"
            onClick={() => handleToggleReglage('rapport_eleve_actif')}
            disabled={reglageLoading !== null}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
              reglages.rapport_eleve_actif ? 'bg-accent' : 'bg-surface-2'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-text-primary shadow transition-transform ${
                reglages.rapport_eleve_actif ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p id="rappels_eleve_actifs-label" className="text-sm font-medium text-text-primary">Recevoir mes rappels</p>
            <p className="text-xs text-text-muted">Un message sur WhatsApp quand tu n&apos;as pas fait de session depuis 2 jours.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={reglages.rappels_eleve_actifs}
            aria-labelledby="rappels_eleve_actifs-label"
            onClick={() => handleToggleReglage('rappels_eleve_actifs')}
            disabled={reglageLoading !== null}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
              reglages.rappels_eleve_actifs ? 'bg-accent' : 'bg-surface-2'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-text-primary shadow transition-transform ${
                reglages.rappels_eleve_actifs ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        {reglageError && <p className="text-xs text-red-600">{reglageError}</p>}
      </div>

      {/* Changement d'email */}
      <div className="border-t border-border pt-6">
        <form onSubmit={handleChangeEmail} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-text-muted">
              Email actuel
            </label>
            <p className="text-sm text-text-secondary">{email}</p>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-text-muted">
              Nouvel email
            </label>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nouveau@email.com"
              className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !newEmail}
            className={`w-full rounded-lg py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
              newEmail
                ? 'bg-surface-2 border border-border-strong text-text-primary hover:bg-surface'
                : 'bg-surface-2 text-text-muted'
            }`}
          >
            Changer l&apos;email
          </button>
        </form>
      </div>
    </div>
  )
}
