import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/requireAdmin'
import EnTeteSuivi from '../../../components/EnTeteSuivi'
import { chargerBilan, type Periode } from './chargerBilan'
import SelecteurPeriode from './SelecteurPeriode'

// Bilan d'un élève (admin), ouvert depuis la vue Situation de /suivi :
// jours avec session / jours observés, exercices travaillés, temps
// travaillé, score global, puis courbe des jours actifs cumulés face à
// l'idéal (une session par jour). Période via ?periode= (30 par défaut).
// Calculs : chargerBilan.ts.

const VIOLET = '#6D28D9'

function duree(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`
}

function Courbe({ cumul }: { cumul: number[] }) {
  const n = cumul.length
  const L = 600
  const H = 200
  const g = 28
  const b = 22
  const max = Math.max(n, 1)
  const x = (i: number) => g + (n <= 1 ? (L - g) / 2 : (i * (L - g - 4)) / (n - 1))
  const y = (v: number) => H - b - (v * (H - b - 8)) / max
  const reel = cumul.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  const ideal = cumul.map((_, i) => `${x(i)},${y(i + 1)}`).join(' ')
  const graduations = Array.from(new Set([0, Math.round(max / 2), max]))

  return (
    <svg viewBox={`0 0 ${L} ${H}`} className="h-auto w-full" role="img" aria-label={`Jours avec session cumulés : ${cumul[n - 1] ?? 0} contre ${n} dans l'idéal`}>
      {graduations.map((v) => (
        <g key={v}>
          <line x1={g} x2={L} y1={y(v)} y2={y(v)} stroke="#ECECEF" strokeWidth={1} />
          <text x={g - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#5B5D6E">
            {v}
          </text>
        </g>
      ))}
      <text x={x(0)} y={H - 4} fontSize={11} fill="#5B5D6E" textAnchor={n <= 1 ? 'middle' : 'start'}>
        J1
      </text>
      {n > 1 && (
        <text x={x(n - 1)} y={H - 4} fontSize={11} fill="#5B5D6E" textAnchor="end">
          J{n}
        </text>
      )}
      <polyline points={ideal} fill="none" stroke="#9A9CAB" strokeWidth={1.5} strokeDasharray="6 4" />
      <polyline points={reel} fill="none" stroke={VIOLET} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {n === 1 && <circle cx={x(0)} cy={y(cumul[0])} r={3} fill={VIOLET} />}
    </svg>
  )
}

export default async function BilanElevePage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { periode?: string | string[] }
}) {
  await requireAdmin()
  const brut = Array.isArray(searchParams.periode) ? searchParams.periode[0] : searchParams.periode
  const periode: Periode = brut === '7' || brut === 'tout' ? brut : '30'
  const b = await chargerBilan(params.id, periode)

  const lignes: [string, string][] = [
    ['Exercices travaillés', String(b.exercices)],
    ['Temps travaillé', duree(b.minutes)],
    ['Score global', b.score === null ? '—' : `${b.score} %`],
  ]

  return (
    <div className="flex h-full flex-col">
      <EnTeteSuivi page="suivi" />
      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-[560px] rounded-[14px] border border-[#ECECEF] bg-white px-6 py-5">
          <div className="flex items-center justify-between text-sm text-[#5B5D6E]">
            <Link href="/suivi?vue=situation" className="hover:text-[#1E2233]">
              ← Situation
            </Link>
            <SelecteurPeriode id={params.id} periode={periode} />
          </div>

          <h1 className="mt-5 text-xl font-bold text-[#1E2233]">{b.nom}</h1>

          {b.erreur ? (
            <p role="alert" className="mt-6 text-sm text-[#B8472A]">
              Bilan illisible : {b.erreur}
            </p>
          ) : (
            <>
              <p className="mt-6 text-[52px] font-semibold leading-none tabular-nums text-[#1E2233]">
                {b.joursActifs}
                <span className="text-2xl font-normal text-[#9A9CAB]"> / {b.joursObserves}</span>
              </p>
              <p className="mt-2 text-sm text-[#5B5D6E]">jours avec session</p>

              <dl className="mt-6 text-[15px]">
                {lignes.map(([libelle, valeur]) => (
                  <div key={libelle} className="flex justify-between border-t border-[#ECECEF] py-3 last:border-b">
                    <dt className="text-[#5B5D6E]">{libelle}</dt>
                    <dd className="tabular-nums text-[#1E2233]">{valeur}</dd>
                  </div>
                ))}
              </dl>

              <div className="mb-2 mt-6 flex gap-5 text-xs text-[#5B5D6E]">
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4" style={{ background: VIOLET }} />
                  Réel
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-4 border-t-[1.5px] border-dashed border-[#9A9CAB]" />
                  Idéal, une session par jour
                </span>
              </div>
              <Courbe cumul={b.cumul} />
            </>
          )}
        </div>
      </main>
    </div>
  )
}
