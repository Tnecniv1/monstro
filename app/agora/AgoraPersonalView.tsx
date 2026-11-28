'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { formaterTelephone, normaliserTelephone } from '@/lib/telephone'
import { RELATION_LABELS, RELATION_OPTIONS, type Relation } from '@/lib/agora/suiveur'
import ChampsSuiveur from './ChampsSuiveur'

export interface PersonalReferent {
  linkId: string   // referent_eleve.id
  referentId: string
  prenom: string
  nom: string
  relation: string
  telephone: string
}

interface Props {
  eleveId: string
  initial: PersonalReferent[]
  /** Profil de l'élève, pour pré-remplir le suiveur « Moi » */
  profil: { prenom: string; nom: string; telephone: string }
}

function referentLabel(r: PersonalReferent): string {
  return [r.prenom, r.nom].filter(Boolean).join(' ') || '—'
}

export default function AgoraPersonalView({ eleveId, initial, profil }: Props) {
  const supabase = createClient()
  const [referents, setReferents] = useState<PersonalReferent[]>(initial)
  const [showForm, setShowForm] = useState(false)
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  const [relation, setRelation] = useState<Relation>('pere')
  const [telephone, setTelephone] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // « Moi » : pré-remplit avec le profil de l'élève les champs encore vides (modifiables ensuite)
  function changerRelation(valeur: Relation) {
    setRelation(valeur)
    if (valeur !== 'moi') return
    if (!telephone.trim() && profil.telephone) setTelephone(profil.telephone)
    if (!prenom.trim() && profil.prenom) setPrenom(profil.prenom)
    if (!nom.trim() && profil.nom) setNom(profil.nom)
  }

  async function recharger() {
    const { data } = await supabase
      .from('referent_eleve')
      .select('id, referent_id, referent(prenom, nom, relation, telephone)')
      .eq('eleve_id', eleveId)
      .eq('actif', true)
    if (data) {
      setReferents(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data.map((r: any) => ({
          linkId: r.id,
          referentId: r.referent_id,
          prenom: r.referent?.prenom ?? '',
          nom: r.referent?.nom ?? '',
          relation: r.referent?.relation ?? 'autre',
          telephone: r.referent?.telephone ?? '',
        })),
      )
    }
  }

  async function handleAjouter() {
    if (!nom.trim() || !telephone.trim()) {
      setError('Nom et téléphone requis.')
      return
    }
    const tel = normaliserTelephone(telephone)
    if (!tel.ok) {
      setError(tel.erreur)
      return
    }
    setLoading(true)
    setError(null)

    // Suiveur + lien avec l'utilisateur connecté (auth.uid()) en une seule
    // opération : la RPC ajouter_suiveur (security definer, mode whatsapp).
    // L'ancien insert referent puis .select('id') échouait pour un élève non
    // admin (la ligne n'est lisible qu'une fois le lien créé).
    const { error: e } = await supabase.rpc('ajouter_suiveur', {
      p_prenom: prenom.trim() || null,
      p_nom: nom.trim(),
      p_relation: relation,
      p_telephone: tel.numero,
    })

    if (e) {
      setError(e.message || 'Erreur lors de la création du suiveur.')
      setLoading(false)
      return
    }

    setPrenom('')
    setNom('')
    setRelation('pere')
    setTelephone('')
    setShowForm(false)
    setLoading(false)
    await recharger()
  }

  async function handleRetirer(linkId: string) {
    setLoading(true)
    await supabase.from('referent_eleve').update({ actif: false }).eq('id', linkId)
    setReferents((prev) => prev.filter((r) => r.linkId !== linkId))
    setLoading(false)
  }

  return (
    <div
      style={{
        background: '#fff',
        borderRadius: 16,
        border: '1px solid #e5e7eb',
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 14, fontWeight: 600, color: '#111827', margin: 0 }}>Mes suiveurs</h2>
        <button
          onClick={() => { setShowForm((v) => !v); setError(null) }}
          style={{
            fontSize: 13,
            fontWeight: 500,
            color: '#374151',
            background: '#f3f4f6',
            border: 'none',
            borderRadius: 8,
            padding: '6px 12px',
            cursor: 'pointer',
          }}
        >
          {showForm ? 'Annuler' : 'Ajouter un suiveur'}
        </button>
      </div>

      <p style={{ fontSize: 13, color: '#9ca3af', margin: 0 }}>
        Les suiveurs reçoivent ton rapport de progression hebdomadaire par WhatsApp ou SMS.
      </p>

      {/* Liste */}
      {referents.length === 0 && !showForm && (
        <p style={{ fontSize: 13, color: '#9ca3af', margin: 0 }}>Aucun suiveur pour le moment.</p>
      )}
      {referents.map((r) => (
        <div
          key={r.linkId}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 8,
            padding: '10px 12px',
            background: '#f9fafb',
            borderRadius: 10,
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>{referentLabel(r)}</div>
            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
              {RELATION_LABELS[r.relation] ?? r.relation} · {formaterTelephone(r.telephone)}
            </div>
          </div>
          <button
            onClick={() => handleRetirer(r.linkId)}
            disabled={loading}
            style={{
              fontSize: 12,
              color: '#ef4444',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '2px 6px',
              borderRadius: 6,
              flexShrink: 0,
            }}
          >
            Retirer
          </button>
        </div>
      ))}

      {/* Formulaire inline */}
      {showForm && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: '14px 16px',
            background: '#fafafa',
            border: '1px solid #e5e7eb',
            borderRadius: 12,
          }}
        >
          <ChampsSuiveur
            valeur={{ prenom, nom, relation, telephone }}
            onChange={(m) => {
              if (m.prenom !== undefined) setPrenom(m.prenom)
              if (m.nom !== undefined) setNom(m.nom)
              if (m.relation) changerRelation(m.relation)
              if (m.telephone !== undefined) setTelephone(m.telephone)
            }}
            options={RELATION_OPTIONS}
            aideTelephone={
              relation === 'moi' && (
                <p style={{ fontSize: 12, color: '#9ca3af', margin: 0 }}>
                  {profil.telephone
                    ? 'Numéro de ton compte pré-rempli : modifie-le si besoin.'
                    : 'Aucun numéro enregistré sur ton compte : saisis-le ici.'}
                </p>
              )
            }
          />

          {error && (
            <p style={{ fontSize: 12, color: '#dc2626', margin: 0 }}>{error}</p>
          )}

          <button
            onClick={handleAjouter}
            disabled={loading}
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: '#fff',
              background: loading ? '#9ca3af' : '#111827',
              border: 'none',
              borderRadius: 8,
              padding: '10px 0',
              cursor: loading ? 'not-allowed' : 'pointer',
              marginTop: 4,
            }}
          >
            {loading ? 'Enregistrement…' : 'Confirmer'}
          </button>
        </div>
      )}
    </div>
  )
}
