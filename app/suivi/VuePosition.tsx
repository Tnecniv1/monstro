import { chargerPositionAction } from './suiviActions'

// Vue Position de /suivi : avancée des élèves dans les 7 premières étapes
// (calcul dans suiviActions.ts, chargerPositionAction), relue à chaque
// chargement de la vue. Même carte que la vue Situation : en-tête (noms des
// étapes, « Bloqué depuis »), puis une ligne par élève : nom, inscription et
// plan, 7 cases (pleine : étape franchie, date au survol), « N j » depuis le
// dernier franchissement (rouge au-delà de 3 jours) ou « Terminé ».
// Au-dessus de l'en-tête : taux de passage de chaque étape, sur les
// inscrits du nouvel onboarding, dans la même grille.
// Défile horizontalement sous 880 px.

const ETAPES = [
  'Moment fixé',
  'Objectif',
  'QCM de positionnement',
  'Référent',
  'Script #1',
  '1er entraînement',
  '1re session',
  'Séance au moment fixé',
  '1er entraînement validé',
]
const COLONNES = `200px repeat(${ETAPES.length}, minmax(64px, 1fr)) 120px`
const FUSEAU = 'Europe/Paris'

const PLANS: Record<string, string> = { abonne: 'Abonné', essai: 'Essai', classe: 'Classe', gratuit: 'Gratuit' }

// Moment fixé (étape 0) : « 19/12/2026 à 18h45 » (« à 9h05 »), heure de Paris.
function dateEtape(valeur: string, i: number): string {
  if (i !== 0) return dateLongue(valeur)
  const heure = new Date(valeur).toLocaleTimeString('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' })
  const [h, mi] = heure.split(':')
  return `${dateLongue(valeur)} à ${Number(h)}h${mi}`
}

// « 28/11/2026 » ; une date seule (session) est affichée telle quelle.
function dateLongue(valeur: string): string {
  const m = valeur.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  return new Date(valeur).toLocaleDateString('fr-FR', { timeZone: FUSEAU })
}

function dateCourte(valeur: string): string {
  return new Date(valeur).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: FUSEAU })
}

export default async function VuePosition() {
  const { eleves, taux, erreur } = await chargerPositionAction()

  return (
    <div className="h-full overflow-y-auto px-4 py-6">
      <div className="mx-auto max-w-[1120px] overflow-x-auto rounded-[14px] border border-[#ECECEF] bg-white">
        <div className="min-w-[880px]">
          {/* Taux de passage */}
          <div
            className="grid items-center gap-2 border-b border-[#ECECEF] px-5 py-3"
            style={{ gridTemplateColumns: COLONNES }}
          >
            <p className="pr-3 text-xs text-[#5B5D6E]">
              {taux.inscrits} inscrit{taux.inscrits > 1 ? 's' : ''}
            </p>
            {ETAPES.map((e, i) => {
              const n = taux.franchis[i]
              return (
                <div key={e} className="text-center">
                  <p className="text-base font-extrabold text-[#6D28D9]">
                    {taux.inscrits > 0 ? `${Math.round((n / taux.inscrits) * 100)} %` : '–'}
                  </p>
                  <p className="text-xs text-[#5B5D6E]">
                    {n}/{taux.inscrits}
                  </p>
                </div>
              )
            })}
            <span />
          </div>

          <div
            className="grid items-end gap-2 border-b border-[#ECECEF] px-5 py-3 text-xs font-bold leading-4 text-[#5B5D6E]"
            style={{ gridTemplateColumns: COLONNES }}
          >
            <span />
            {ETAPES.map((e) => (
              <span key={e} className="text-center">
                {e}
              </span>
            ))}
            <span className="text-right">Bloqué depuis</span>
          </div>

          {erreur ? (
            <p role="alert" className="px-5 py-8 text-center text-sm text-[#B8472A]">
              Position illisible : {erreur}
            </p>
          ) : eleves.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-[#5B5D6E]">Aucun élève.</p>
          ) : (
            <ul>
              {eleves.map((e) => (
                <li
                  key={e.id}
                  className="grid items-center gap-2 border-b border-[#ECECEF] px-5 py-2.5 last:border-b-0"
                  style={{ gridTemplateColumns: COLONNES }}
                >
                  <span className="min-w-0 pr-3">
                    <span className="block truncate text-[15px] font-bold text-[#1E2233]">{e.nom}</span>
                    <span className="block truncate text-xs text-[#5B5D6E]">
                      {e.inscritLe ? `Inscrit le ${dateCourte(e.inscritLe)} · ` : ''}
                      {PLANS[e.plan] ?? e.plan}
                    </span>
                  </span>
                  {e.etapes.map((date, i) => (
                    <span key={ETAPES[i]} className="flex justify-center">
                      <span
                        title={date ? `${ETAPES[i]} : ${dateEtape(date, i)}` : undefined}
                        aria-label={date ? `${ETAPES[i]} : ${dateEtape(date, i)}` : `${ETAPES[i]} : non fait`}
                        className={`h-[22px] w-full max-w-[64px] rounded-[6px] ${date ? 'bg-[#6D28D9]' : 'border border-[#D9D9E0] bg-white'}`}
                      />
                    </span>
                  ))}
                  <span
                    className="text-right text-sm font-bold"
                    style={{ color: e.termine ? '#16784C' : e.bloqueDepuis > 3 ? '#B8472A' : '#1E2233' }}
                  >
                    {e.termine ? 'Terminé' : `${e.bloqueDepuis} j`}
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
