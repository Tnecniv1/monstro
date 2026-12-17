import Link from 'next/link'
import { chargerSituationAction } from './suiviActions'

// Vue Situation de /suivi : régularité des élèves ; le nom ouvre le bilan
// de l'élève (/suivi/eleve/[id]) (calcul dans
// suiviActions.ts, chargerSituationAction), relue à chaque chargement de la
// vue. Une carte : en-tête (initiales des 14 derniers jours, « 10 derniers
// jours »), puis une ligne par élève : nom et dernière activité, 14 cases
// (violet : au moins une session ce jour-là), « Gagnant · 7/10 » ou
// « Perdant · 3/10 ». Défile horizontalement sous 880 px.

const INITIALES = ['D', 'L', 'M', 'M', 'J', 'V', 'S'] // getUTCDay : 0 = dimanche
const COLONNES = '200px repeat(14, minmax(22px, 1fr)) 150px'

function initialeJour(jour: string): string {
  return INITIALES[new Date(`${jour}T00:00:00Z`).getUTCDay()]
}

// « Aujourd'hui », « Hier », « Il y a N j », « Aucune session ».
function derniereActivite(derniere: string | null, aujourdhui: string): string {
  if (!derniere) return 'Aucune session'
  const n = Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${derniere}T00:00:00Z`)) / 86_400_000)
  if (n <= 0) return 'Aujourd’hui'
  if (n === 1) return 'Hier'
  return `Il y a ${n} j`
}

export default async function VueSituation() {
  const { jours, eleves, erreur } = await chargerSituationAction()
  const aujourdhui = jours[jours.length - 1]

  return (
    <div className="h-full overflow-y-auto px-4 py-6">
      <div className="mx-auto max-w-[1120px] overflow-x-auto rounded-[14px] border border-[#ECECEF] bg-white">
        <div className="min-w-[880px]">
          <div
            className="grid items-center gap-1.5 border-b border-[#ECECEF] px-5 py-3 text-xs font-bold text-[#5B5D6E]"
            style={{ gridTemplateColumns: COLONNES }}
          >
            <span />
            {jours.map((j) => (
              <span key={j} className="text-center" title={j}>
                {initialeJour(j)}
              </span>
            ))}
            <span className="text-right">10 derniers jours</span>
          </div>

          {erreur ? (
            <p role="alert" className="px-5 py-8 text-center text-sm text-[#B8472A]">
              Situation illisible : {erreur}
            </p>
          ) : eleves.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-[#5B5D6E]">Aucun élève.</p>
          ) : (
            <ul>
              {eleves.map((e) => (
                <li
                  key={e.id}
                  className="grid items-center gap-1.5 border-b border-[#ECECEF] px-5 py-2.5 last:border-b-0"
                  style={{ gridTemplateColumns: COLONNES }}
                >
                  <span className="min-w-0 pr-3">
                    <Link
                      href={`/suivi/eleve/${e.id}`}
                      className="block truncate text-[15px] font-bold text-[#1E2233] hover:text-[#6D28D9] hover:underline"
                    >
                      {e.nom}
                    </Link>
                    <span className="block truncate text-xs text-[#5B5D6E]">{derniereActivite(e.derniere, aujourdhui)}</span>
                  </span>
                  {e.actifs.map((actif, i) => (
                    <span
                      key={jours[i]}
                      title={`${jours[i]}${actif ? ' · actif' : ''}`}
                      className="h-[22px] rounded-[6px]"
                      style={{ background: actif ? '#6D28D9' : '#EEEEF1' }}
                    />
                  ))}
                  <span className="text-right text-sm font-bold" style={{ color: e.gagnant ? '#16784C' : '#B8472A' }}>
                    {e.gagnant ? 'Gagnant' : 'Perdant'} · {e.score}/10
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
