'use client'

import { useRouter } from 'next/navigation'
import type { Periode } from './chargerBilan'

// Menu discret de la période du bilan : change ?periode= dans l'adresse.

const OPTIONS: { cle: Periode; libelle: string }[] = [
  { cle: '7', libelle: '7 derniers jours' },
  { cle: '30', libelle: '30 derniers jours' },
  { cle: 'tout', libelle: 'Depuis l’inscription' },
]

export default function SelecteurPeriode({ id, periode }: { id: string; periode: Periode }) {
  const router = useRouter()
  return (
    <select
      aria-label="Période du bilan"
      value={periode}
      onChange={(e) => router.push(`/suivi/eleve/${id}?periode=${e.target.value}`)}
      className="cursor-pointer appearance-none bg-transparent pr-1 text-right text-sm text-[#5B5D6E] outline-none hover:text-[#1E2233]"
    >
      {OPTIONS.map((o) => (
        <option key={o.cle} value={o.cle}>
          {o.libelle}
        </option>
      ))}
    </select>
  )
}
