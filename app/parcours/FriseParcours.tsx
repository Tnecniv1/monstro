import type { ChaotiqueFrise, EtapeFrise, Frise } from './frise'
import {
  BORDURE,
  CONSOLIDATION_FOND,
  CONSOLIDATION_TEXTE,
  couleurSegment,
  SARCELLE,
  SARCELLE_FOND,
  TEXTE,
  VIOLET,
  VIOLET_FOND,
} from './couleursFrise'
import { jakarta } from './police'
import PleinEcranParcours, { type Ajout } from './PleinEcranParcours'

// Bloc « Parcours » de /parcours, pour un élève qui a un parcours : frise
// verticale du départ (positionnement) à l'arrivée (objectif), une ligne par
// étape, sans cadre (seule l'étape en cours a un fond). Les feuilles
// chaotiques précèdent la frise, sous « En parallèle », sur leur propre piste
// sarcelle, dans la même colonne que la frise mais séparée d'elle.
// Données : construireFrise (frise.ts).

const ORANGE = '#B8472A'
const VERT = '#16784C'

// Largeur de la frise (colonne de gauche) ; la ligne verticale est centrée
// sur le rond de départ (20px).
const LARGEUR_FRISE = 40
const AXE = 9 // left de la ligne de 2px : centre à 10px

const COLONNES = 'grid grid-cols-[minmax(0,1fr)_140px_72px_88px_96px] items-center gap-3'

export default function FriseParcours({ frise, ajout }: { frise: Frise; ajout: Ajout }) {
  const { objectif, etapes, termine, chaotiques } = frise
  const versArrivee = couleurSegment('arrivee', termine)

  return (
    <section
      className={`${jakarta.className} space-y-3 rounded-2xl border bg-white p-5`}
      style={{ borderColor: BORDURE, color: TEXTE }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate text-sm font-semibold uppercase tracking-wide text-text-muted">
          Parcours · {objectif}
        </h2>
        {etapes.length > 0 && <PleinEcranParcours frise={frise} ajout={ajout} />}
      </div>

      {etapes.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-muted">Ce parcours n&apos;a pas encore d&apos;étape.</p>
      ) : (
        <div className="max-h-[560px] overflow-auto">
          <div className="min-w-[620px]">
            {/* En-têtes de colonnes, décalés de la largeur de la frise */}
            <div
              className={`${COLONNES} sticky top-0 z-10 bg-white px-4 pb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted`}
              style={{ marginLeft: LARGEUR_FRISE }}
            >
              <span>Feuille</span>
              <span>Progression</span>
              <span>Réussite</span>
              <span>Correction</span>
              <span>Temps total</span>
            </div>

            {/* Feuilles chaotiques : mêmes colonnes, sur leur plage, toutes dates. */}
            {chaotiques.length > 0 && (
              <div className="mb-6">
                <p
                  className="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted"
                  style={{ marginLeft: LARGEUR_FRISE }}
                >
                  En parallèle
                </p>
                <ul>
                  {chaotiques.map((c) => (
                    <LigneChaotique key={c.id} chaotique={c} />
                  ))}
                </ul>
              </div>
            )}

            <ol>
              {/* Départ */}
              <li className="relative flex items-center">
                <div className="relative self-stretch shrink-0" style={{ width: LARGEUR_FRISE }}>
                  <span
                    aria-hidden
                    className="absolute bottom-0 top-1/2 w-[2px]"
                    style={{ left: AXE, background: couleurSegment(etapes[0].statut) }}
                  />
                  <span
                    aria-hidden
                    className="absolute left-0 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full"
                    style={{ background: VIOLET, boxShadow: `0 0 0 5px ${VIOLET_FOND}` }}
                  />
                </div>
                <p className="py-2 text-sm">
                  <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Départ</span>
                  <span className="text-text-muted"> · </span>
                  <span className="font-semibold">Positionnement</span>
                </p>
              </li>

              {etapes.map((e, i) => (
                <LigneEtape
                  key={e.id}
                  etape={e}
                  segmentBas={etapes[i + 1] ? couleurSegment(etapes[i + 1].statut) : versArrivee}
                />
              ))}

              {/* Arrivée */}
              <li className="relative flex items-center">
                <div className="relative self-stretch shrink-0" style={{ width: LARGEUR_FRISE }}>
                  <span
                    aria-hidden
                    className="absolute bottom-1/2 top-0 w-[2px]"
                    style={{ left: AXE, background: versArrivee }}
                  />
                  <span
                    aria-hidden
                    className="absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border-2 bg-white"
                    style={{ left: 2, borderColor: VIOLET }}
                  />
                </div>
                <p className="py-2 text-sm">
                  <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Arrivée</span>
                  <span className="text-text-muted"> · </span>
                  <span className="font-semibold">Objectif {objectif}</span>
                </p>
              </li>
            </ol>

          </div>
        </div>
      )}
    </section>
  )
}

// Une étape : demi-segments haut (son statut) et bas (statut suivant), trait
// horizontal vers sa ligne.
function LigneEtape({ etape, segmentBas }: { etape: EtapeFrise; segmentBas: string }) {
  const couleur = couleurSegment(etape.statut)
  const courante = etape.statut === 'en_cours'
  return (
    <li className="relative flex">
      <div aria-hidden className="relative shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span className="absolute top-0 h-1/2 w-[2px]" style={{ left: AXE, background: couleur }} />
        <span className="absolute bottom-0 top-1/2 w-[2px]" style={{ left: AXE, background: segmentBas }} />
        <span
          className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2"
          style={{ left: AXE, background: couleur }}
        />
      </div>
      <div className="min-w-0 flex-1 py-1">
        <div
          className={`${COLONNES} rounded-xl px-4 py-3 text-sm`}
          style={{ background: courante ? VIOLET_FOND : undefined }}
          aria-current={courante ? 'step' : undefined}
        >
          <Feuille
            titre={etape.titre}
            gras={courante}
            deuxLignes={etape.examen}
            badge={
              etape.examen
                ? { texte: 'Examen', couleur: VIOLET, fond: VIOLET_FOND }
                : etape.consolidation
                  ? { texte: 'Consolidation', couleur: CONSOLIDATION_TEXTE, fond: CONSOLIDATION_FOND }
                  : null
            }
            plage={etape.plage}
          />
          <Colonnes ligne={etape} />
        </div>
      </div>
    </li>
  )
}

// Une feuille parallèle : piste sarcelle continue, trait horizontal vers sa ligne.
function LigneChaotique({ chaotique }: { chaotique: ChaotiqueFrise }) {
  return (
    <li className="relative flex">
      <div aria-hidden className="relative shrink-0" style={{ width: LARGEUR_FRISE }}>
        <span className="absolute bottom-0 top-0 w-[2px]" style={{ left: AXE, background: SARCELLE }} />
        <span
          className="absolute right-0 top-1/2 h-[2px] -translate-y-1/2"
          style={{ left: AXE, background: SARCELLE }}
        />
      </div>
      <div className={`${COLONNES} min-w-0 flex-1 px-4 py-3 text-sm`}>
        <Feuille
          titre={chaotique.titre}
          gras={false}
          deuxLignes={false}
          badge={{ texte: `1 problème sur ${chaotique.rythme}`, couleur: SARCELLE, fond: SARCELLE_FOND }}
          plage={chaotique.plage}
        />
        <Colonnes ligne={chaotique} couleurBarre={SARCELLE} />
      </div>
    </li>
  )
}

function Feuille({
  titre,
  gras,
  deuxLignes,
  badge,
  plage,
}: {
  titre: string
  gras: boolean
  // Titres d'examen : jusqu'à 2 lignes ; les autres sur une ligne.
  deuxLignes: boolean
  badge: { texte: string; couleur: string; fond: string } | null
  plage: string | null
}) {
  return (
    <div className="min-w-0">
      <span
        className={`${deuxLignes ? 'line-clamp-2' : 'block truncate'} ${gras ? 'font-bold' : 'font-medium'}`}
        title={titre}
      >
        {titre}
      </span>
      {(badge || plage) && (
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {badge && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={{ color: badge.couleur, background: badge.fond }}
            >
              {badge.texte}
            </span>
          )}
          {plage && <span className="text-xs text-text-muted">{plage}</span>}
        </span>
      )}
    </div>
  )
}

function Colonnes({
  ligne,
  couleurBarre = VIOLET,
}: {
  ligne: Omit<EtapeFrise, 'id' | 'titre' | 'examen' | 'consolidation' | 'plage' | 'statut'>
  couleurBarre?: string
}) {
  return (
    <>
      <div className="space-y-1.5">
        <span className="block text-xs text-text-secondary">
          {ligne.faits} / {ligne.total} exercices
        </span>
        <div className="h-[5px] w-full overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full" style={{ width: `${ligne.pct}%`, background: couleurBarre }} />
        </div>
      </div>
      <span
        className="font-bold"
        style={{ color: ligne.taux === null ? undefined : ligne.taux >= 80 ? VERT : ORANGE }}
      >
        {ligne.taux === null ? <span className="font-semibold text-text-muted">—</span> : `${ligne.taux} %`}
      </span>
      <span className={`whitespace-nowrap ${ligne.correction ? 'text-text-secondary' : 'text-text-muted'}`}>
        {ligne.correction ?? '—'}
      </span>
      <span className={`whitespace-nowrap ${ligne.temps ? 'text-text-secondary' : 'text-text-muted'}`}>
        {ligne.temps ?? '—'}
      </span>
    </>
  )
}
