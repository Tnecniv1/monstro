'use client'

import type { ReactNode } from 'react'
import type { Relation, SuiveurSaisi } from '@/lib/agora/suiveur'

// Champs d'un suiveur (prénom, nom, relation, téléphone), contrôlés. Partagés
// par la page /agora (apparence « agora » : rendu d'origine, inchangé) et par
// l'étape « Ton Agora » de l'onboarding (apparence « onboarding »).
// La validation et l'enregistrement restent à l'écran qui les utilise.
export default function ChampsSuiveur({
  valeur,
  onChange,
  options,
  apparence = 'agora',
  aideTelephone,
  erreur,
}: {
  valeur: SuiveurSaisi
  onChange: (modif: Partial<SuiveurSaisi>) => void
  // Relations proposées (avec ou sans « Moi »).
  options: { value: Relation; label: string }[]
  apparence?: 'agora' | 'onboarding'
  // Sous le téléphone (Agora : aide du suiveur « Moi »).
  aideTelephone?: ReactNode
  // Onboarding : message sous les champs.
  erreur?: string | null
}) {
  if (apparence === 'onboarding') {
    const champ =
      'h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm text-text-primary outline-none focus:border-accent'
    const etiquette = 'text-[11px] font-semibold uppercase tracking-wide text-text-muted'
    return (
      <div className="space-y-3">
        <div className="flex gap-2.5">
          <label className="min-w-0 flex-1 space-y-1">
            <span className={etiquette}>Prénom</span>
            <input
              type="text"
              value={valeur.prenom}
              onChange={(e) => onChange({ prenom: e.target.value })}
              placeholder="Jean"
              autoComplete="off"
              className={champ}
            />
          </label>
          <label className="min-w-0 flex-1 space-y-1">
            <span className={etiquette}>Nom</span>
            <input
              type="text"
              value={valeur.nom}
              onChange={(e) => onChange({ nom: e.target.value })}
              placeholder="Dupont"
              autoComplete="off"
              className={champ}
            />
          </label>
        </div>
        <label className="block space-y-1">
          <span className={etiquette}>Relation</span>
          <select
            value={valeur.relation}
            onChange={(e) => onChange({ relation: e.target.value as Relation })}
            className={`${champ} ${valeur.relation ? '' : 'text-text-muted'}`}
          >
            <option value="" disabled>
              Choisis la relation
            </option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className={etiquette}>Téléphone (WhatsApp)</span>
          <input
            type="tel"
            value={valeur.telephone}
            onChange={(e) => onChange({ telephone: e.target.value })}
            placeholder="06 12 34 56 78"
            autoComplete="off"
            className={champ}
          />
          {aideTelephone}
        </label>
        {erreur && <p className="text-sm text-danger">{erreur}</p>}
      </div>
    )
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Prénom
          </label>
          <input
            type="text"
            value={valeur.prenom}
            onChange={(e) => onChange({ prenom: e.target.value })}
            placeholder="Jean"
            style={{
              fontSize: 14,
              color: '#111827',
              background: '#fff',
              border: '1px solid #d1d5db',
              borderRadius: 8,
              padding: '8px 12px',
              outline: 'none',
            }}
          />
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Nom
          </label>
          <input
            type="text"
            value={valeur.nom}
            onChange={(e) => onChange({ nom: e.target.value })}
            placeholder="Dupont"
            style={{
              fontSize: 14,
              color: '#111827',
              background: '#fff',
              border: '1px solid #d1d5db',
              borderRadius: 8,
              padding: '8px 12px',
              outline: 'none',
            }}
          />
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Relation
        </label>
        <select
          value={valeur.relation}
          onChange={(e) => onChange({ relation: e.target.value as Relation })}
          style={{
            fontSize: 14,
            color: '#111827',
            background: '#fff',
            border: '1px solid #d1d5db',
            borderRadius: 8,
            padding: '8px 12px',
            outline: 'none',
          }}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          Téléphone (numéro français)
        </label>
        <input
          type="tel"
          value={valeur.telephone}
          onChange={(e) => onChange({ telephone: e.target.value })}
          placeholder="06 12 34 56 78"
          style={{
            fontSize: 14,
            color: '#111827',
            background: '#fff',
            border: '1px solid #d1d5db',
            borderRadius: 8,
            padding: '8px 12px',
            outline: 'none',
          }}
        />
        {aideTelephone}
      </div>
    </>
  )
}
