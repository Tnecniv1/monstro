'use client'

import { useState } from 'react'
import { definirRelancesExclues } from './relancesActions'

// Admin : interrupteur « Exclu des relances » (bienvenue, relance J+2, alerte J+3, reprise).
export default function RelancesAdmin({ userId, excluInitial }: { userId: string; excluInitial: boolean }) {
  const [exclu, setExclu] = useState(excluInitial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function basculer() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await definirRelancesExclues(userId, !exclu)
      if (res.ok) setExclu(res.exclu)
      else setError(res.erreur)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <div className="space-y-2 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900">Exclu des relances</h2>
        <button
          type="button"
          role="switch"
          aria-checked={exclu}
          aria-label="Exclu des relances"
          onClick={basculer}
          disabled={busy}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
            exclu ? 'bg-accent' : 'bg-gray-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
              exclu ? 'translate-x-[22px]' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
      <p className="text-xs text-gray-400">
        {exclu
          ? 'Aucun message automatique : ni bienvenue, ni relance J+2, ni alerte J+3 ou reprise aux suiveurs.'
          : 'Relances WhatsApp automatiques actives pour cet élève.'}
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  )
}
