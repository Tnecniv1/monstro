'use client'

import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode, type RefObject } from 'react'
import { SECTIONS_ERREURS, CLES_ERREURS, type CleErreur, type CompteursErreurs } from '@/lib/erreurs'
import {
  ajouterSession,
  dateDuJour,
  enregistrerErreurs,
  lireErreurs,
  terminerEntrainement,
} from '@/lib/entrainementActions'
import { formatDuree, libelleErreurs, type SessionCourte } from './donnees'
import FenetreBas, { type FenetreBasRef } from './FenetreBas'

// Suivi de l'entraînement en cours : menu flottant ancré au-dessus du + du
// champ de question (360 px, fond blanc, bordure #ECECEF, rayon 16, ombre ;
// hauteur maximale 70 % de la fenêtre). Port de monstro-expo
// components/exercice/MenuSuivi.tsx et ContenuSuivi.tsx.
// Vue principale : titre « Exo N » et « 25 min · 2 erreurs », trois lignes
// (Sessions : sélecteur de minutes ; Erreurs : vue grille ; Envoyer une
// photo), puis Échec / Succès (désactivés sans session, comme /entrainement).
// Vue Erreurs : la grille C1…R4 avec un compteur par code, enregistrée au
// retour ou à la fermeture (en échec, le menu reste ouvert sur la grille).
// Fermeture : clic à l'extérieur (hors du +, qui bascule lui-même), Échap.
// Version étroite (feuille) : feuille qui monte du bas (FenetreBas), fermée
// par le fond, Échap ou en la glissant vers le bas.

const MINUTES_DEFAUT = 20
const MINUTES_MIN = 1
const MINUTES_MAX = 600
// Appui maintenu sur − / + : première répétition après 400 ms, puis toutes
// les 120 ms, et toutes les 40 ms passée ~1 s d'appui.
const REPETITION_DELAI = 400
const REPETITION_LENTE = 120
const REPETITION_RAPIDE = 40
const REPETITION_ACCELERE_APRES = 1000

const ECHEC = '#B8472A'
const SUCCES = '#16784C'

// Ce qui suit la fermeture : 'succes' / 'echec' : entraînement terminé.
export type SuiteFermeture = 'aucune' | 'succes' | 'echec'

type Vue = 'principale' | 'erreurs'

function borner(n: number): number {
  return Math.min(MINUTES_MAX, Math.max(MINUTES_MIN, Math.round(n)))
}

function somme(c: CompteursErreurs): number {
  return CLES_ERREURS.reduce((s, k) => s + c[k], 0)
}

function mouvementsReduits(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function MenuSuivi({
  titre,
  entrainementId,
  sessions,
  totalErreurs,
  plusRef,
  demandeFermeture,
  feuille = false,
  onModifie,
  onPhoto,
  onFermer,
}: {
  titre: string
  entrainementId: string
  sessions: SessionCourte[]
  totalErreurs: number
  // Le + : un clic dessus n'est pas un clic extérieur (le parent demande la
  // fermeture par demandeFermeture, qui enregistre d'abord les erreurs).
  plusRef: RefObject<HTMLElement>
  // Rempli ici : le parent demande la fermeture (clic sur le +).
  demandeFermeture: MutableRefObject<() => void>
  // Version étroite (< 900 px) : feuille du bas au lieu du menu flottant.
  feuille?: boolean
  // Session ajoutée ou erreurs enregistrées : le parent relit l'entraînement.
  onModifie: () => void
  // « Envoyer une photo » : appelé pendant le clic (le sélecteur de fichier
  // ne s'ouvre que dans un geste de l'utilisateur), le menu se ferme.
  onPhoto: () => void
  onFermer: (suite: SuiteFermeture) => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const fenetreRef = useRef<FenetreBasRef>(null)
  const vueRef = useRef<HTMLDivElement>(null)
  const fermeture = useRef(false)
  const [vue, setVue] = useState<Vue>('principale')

  const [ajout, setAjout] = useState(false)
  const [minutes, setMinutes] = useState(MINUTES_DEFAUT)
  const [enCours, setEnCours] = useState<null | 'session' | 'succes' | 'echec' | 'erreurs'>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  // Session confirmée par la base : affichée tout de suite, sans attendre le
  // rechargement des données (remplacée par la vraie liste dès son arrivée).
  const [ajoutees, setAjoutees] = useState<{ avant: SessionCourte[]; liste: SessionCourte[] } | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)

  // Erreurs : null tant que non lues ; lecture en échec → pas d'écriture.
  const [compteurs, setCompteurs] = useState<CompteursErreurs | null>(null)
  const [lectureErreurs, setLectureErreurs] = useState<'aucune' | 'chargement' | 'ok' | 'echec'>('aucune')
  const [erreurGrille, setErreurGrille] = useState<string | null>(null)
  const modifie = useRef(false)

  async function enregistrerSiModifie(): Promise<string | null> {
    if (!modifie.current || lectureErreurs !== 'ok' || !compteurs) return null
    setEnCours('erreurs')
    const err = await enregistrerErreurs(entrainementId, compteurs)
    setEnCours(null)
    if (err) return err
    modifie.current = false
    onModifie()
    return null
  }

  async function fermer(suite: SuiteFermeture = 'aucune') {
    if (fermeture.current) return
    fermeture.current = true
    const err = await enregistrerSiModifie()
    if (err) {
      fermeture.current = false
      setErreurGrille(`Erreurs non enregistrées : ${err}`)
      return
    }
    await fenetreRef.current?.fermer()
    onFermer(suite)
  }
  const fermerRef = useRef(fermer)
  fermerRef.current = fermer
  demandeFermeture.current = () => fermerRef.current()

  // Apparition : monte de 8 px en fondu (150 ms) ; la feuille s'anime seule.
  useEffect(() => {
    if (feuille || mouvementsReduits()) return
    menuRef.current?.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 150, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Clic extérieur (hors du +) et Échap : fermeture.
  useEffect(() => {
    function clic(e: MouseEvent) {
      const cible = e.target as Node
      if (menuRef.current?.contains(cible) || plusRef.current?.contains(cible)) return
      // Feuille : la poignée (hors du menu) sert à glisser, pas à fermer.
      if ((cible as Element).closest?.('[role="dialog"]')) return
      fermerRef.current()
    }
    function touche(e: KeyboardEvent) {
      if (e.key === 'Escape') fermerRef.current()
    }
    document.addEventListener('mousedown', clic)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', clic)
      document.removeEventListener('keydown', touche)
    }
  }, [plusRef])

  // Nouvelle vue : elle entre par la droite (Erreurs) ou par la gauche (retour).
  const sens = useRef(0)
  function changerVue(v: Vue) {
    sens.current = v === 'erreurs' ? 1 : -1
    setVue(v)
  }
  useLayoutEffect(() => {
    if (!sens.current || mouvementsReduits()) return
    vueRef.current?.animate(
      [{ transform: `translateX(${sens.current * 40}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 220, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' },
    )
  }, [vue])

  async function ouvrirErreurs() {
    setErreur(null)
    setErreurGrille(null)
    changerVue('erreurs')
    if (lectureErreurs === 'ok') return
    setLectureErreurs('chargement')
    const lu = await lireErreurs(entrainementId)
    if ('erreur' in lu) {
      setLectureErreurs('echec')
      setErreurGrille(lu.erreur)
      return
    }
    setCompteurs(lu.compteurs)
    setLectureErreurs('ok')
  }

  async function retourPrincipale() {
    setErreurGrille(null)
    const err = await enregistrerSiModifie()
    if (err) {
      setErreurGrille(`Erreurs non enregistrées : ${err}`)
      return
    }
    changerVue('principale')
  }

  function changerCompteur(k: CleErreur, delta: number) {
    setCompteurs((c) => {
      if (!c) return c
      const n = Math.max(0, c[k] + delta)
      if (n === c[k]) return c
      modifie.current = true
      return { ...c, [k]: n }
    })
  }

  async function validerSession() {
    setEnCours('session')
    setErreur(null)
    setConfirmation(null)
    const date = dateDuJour()
    const err = await ajouterSession(entrainementId, minutes, date)
    setEnCours(null)
    if (err) {
      setErreur(`Session non ajoutée : ${err}`)
      return
    }
    setAjoutees((a) => ({
      avant: sessions,
      liste: [...(a && a.avant === sessions ? a.liste : []), { temps_min: minutes, date }],
    }))
    setConfirmation(`Session de ${formatDuree(minutes)} ajoutée.`)
    setAjout(false)
    setMinutes(MINUTES_DEFAUT)
    onModifie()
  }

  async function terminer(etat: 'succes' | 'echec') {
    setEnCours(etat)
    setErreur(null)
    const err = await terminerEntrainement(entrainementId, etat)
    if (err) {
      setEnCours(null)
      setErreur(err)
      return
    }
    fermer(etat)
  }

  const occupe = enCours !== null
  // Sessions affichées : celles des données, plus celles ajoutées ici tant que
  // le rechargement n'est pas arrivé.
  const toutes = ajoutees && ajoutees.avant === sessions ? [...sessions, ...ajoutees.liste] : sessions
  const sansSession = toutes.length === 0
  const minutesTotal = toutes.reduce((s, x) => s + x.temps_min, 0)
  // Total : celui de la grille si elle a été lue (à jour avant le rechargement du parent).
  const total = compteurs ? somme(compteurs) : totalErreurs

  const principale = (
    <>
      <div className="pb-3 pt-4 text-center">
        <p className="text-lg font-extrabold text-[#1E2233]">{titre}</p>
        <p className="mt-0.5 text-[13px] font-semibold text-[#6B6D80]">
          {formatDuree(minutesTotal)} · {libelleErreurs(total)}
        </p>
      </div>

      <LigneAction
        icone={<IconeSessions />}
        libelle="Sessions"
        valeur={toutes.length ? `${toutes.length} · ${formatDuree(minutesTotal)}` : 'Aucune'}
        onClick={() => {
          setConfirmation(null)
          setAjout((a) => !a)
        }}
        desactive={occupe}
        ouverte={ajout}
      />

      {ajout && (
        <div className="space-y-3 pb-3.5">
          <SelecteurMinutes valeur={minutes} onChange={setMinutes} desactive={occupe} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAjout(false)}
              disabled={occupe}
              className="min-h-[36px] px-3.5 text-sm font-semibold text-[#6B6D80] hover:text-[#1E2233]"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={validerSession}
              disabled={occupe}
              className="min-h-[36px] rounded-full bg-[#6D28D9] px-4 text-sm font-bold text-white disabled:opacity-40"
            >
              {enCours === 'session' ? 'Ajout…' : 'Ajouter'}
            </button>
          </div>
        </div>
      )}

      <LigneAction icone={<IconeErreurs />} libelle="Erreurs" valeur={String(total)} onClick={ouvrirErreurs} desactive={occupe} />

      <LigneAction icone={<IconePhoto />} libelle="Envoyer une photo" valeur="" onClick={onPhoto} desactive={occupe} />

      {erreur && (
        <p role="alert" className="py-1.5 text-[13px] text-danger">
          {erreur}
        </p>
      )}
      {confirmation && !erreur && (
        <p role="status" className="py-1.5 text-[13px] font-semibold text-[#16784C]">
          {confirmation}
        </p>
      )}

      <div className="border-t border-[#ECECEF] pt-3.5">
        <div className="flex gap-2.5">
          {(['echec', 'succes'] as const).map((etat) => (
            <button
              key={etat}
              type="button"
              onClick={() => terminer(etat)}
              disabled={occupe || sansSession}
              className="flex h-[52px] flex-1 items-center justify-center rounded-[14px] text-base font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              style={{ background: etat === 'echec' ? ECHEC : SUCCES }}
            >
              {enCours === etat ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : etat === 'echec' ? (
                'Échec'
              ) : (
                'Succès'
              )}
            </button>
          ))}
        </div>
        {sansSession && <p className="mt-2 text-center text-xs text-[#6B6D80]">Ajoute au moins une session avant de terminer.</p>}
      </div>
    </>
  )

  const grille = (
    <>
      <div className="flex items-center gap-2 pb-3 pt-4">
        <button
          type="button"
          onClick={retourPrincipale}
          disabled={enCours === 'erreurs'}
          aria-label="Retour"
          className="-ml-2 flex h-10 w-10 items-center justify-center rounded-[10px] hover:bg-[#F4F4F6]"
        >
          {enCours === 'erreurs' ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1E2233]/30 border-t-[#1E2233]" />
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E2233" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 18l-6-6 6-6" />
            </svg>
          )}
        </button>
        <p className="min-w-0 flex-1 truncate text-[17px] font-extrabold text-[#1E2233]">Erreurs · {titre}</p>
        <span className="text-[17px] font-extrabold text-[#6D28D9]">{total}</span>
      </div>

      {erreurGrille && (
        <p role="alert" className="py-1.5 text-[13px] text-danger">
          {erreurGrille}
        </p>
      )}

      {lectureErreurs === 'chargement' ? (
        <div className="flex justify-center py-8">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#6D28D9] border-t-transparent" />
        </div>
      ) : lectureErreurs === 'ok' && compteurs ? (
        <div>
          {SECTIONS_ERREURS.map((section) => (
            <section key={section.titre} className="border-t border-[#ECECEF] pb-1 pt-3">
              <h3 className="mb-1 text-xs font-bold uppercase tracking-[0.05em] text-[#6B6D80]">{section.titre}</h3>
              {section.items.map((item) => (
                <div key={item.cle} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-[#1E2233]">{item.code}</p>
                    <p className="mt-px text-xs leading-4 text-[#6B6D80]">{item.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <BoutonRond
                      onClick={() => changerCompteur(item.cle, -1)}
                      desactive={compteurs[item.cle] === 0 || enCours === 'erreurs'}
                      label={`Retirer une erreur ${item.code}`}
                    >
                      −
                    </BoutonRond>
                    <span
                      className={`min-w-[24px] text-center text-base font-bold tabular-nums ${
                        compteurs[item.cle] > 0 ? 'text-[#6D28D9]' : 'text-[#6B6D80]'
                      }`}
                    >
                      {compteurs[item.cle]}
                    </span>
                    <BoutonRond
                      onClick={() => changerCompteur(item.cle, 1)}
                      desactive={enCours === 'erreurs'}
                      label={`Ajouter une erreur ${item.code}`}
                    >
                      +
                    </BoutonRond>
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : null}
    </>
  )

  const defilement = (
    <div className="min-h-0 overflow-y-auto overflow-x-hidden px-5 pb-4">
      <div ref={vueRef}>{vue === 'principale' ? principale : grille}</div>
    </div>
  )

  if (feuille) {
    return (
      <FenetreBas
        ref={fenetreRef}
        centre={false}
        label={`Suivi · ${titre}`}
        onDemandeFermeture={() => fermerRef.current()}
        fermetureParContenu
      >
        <div ref={menuRef} className="flex min-h-0 flex-col">
          {defilement}
        </div>
      </FenetreBas>
    )
  }

  return (
    <div
      ref={menuRef}
      role="dialog"
      aria-label={`Suivi · ${titre}`}
      className="absolute bottom-full left-0 z-20 mb-2 flex w-[360px] max-w-full flex-col overflow-hidden rounded-2xl border border-[#ECECEF] bg-white shadow-[0_12px_32px_rgba(30,34,51,0.14)]"
      style={{ maxHeight: '70vh' }}
    >
      {defilement}
    </div>
  )
}

// Ligne de la vue principale : icône dans un carré gris de 36 px, libellé,
// valeur à droite, chevron (vers le bas quand la ligne est dépliée).
function LigneAction({
  icone,
  libelle,
  valeur,
  onClick,
  desactive,
  ouverte = false,
}: {
  icone: ReactNode
  libelle: string
  valeur: string
  onClick: () => void
  desactive: boolean
  ouverte?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={desactive}
      aria-expanded={libelle === 'Sessions' ? ouverte : undefined}
      className="flex min-h-[56px] w-full items-center gap-3 border-t border-[#ECECEF] py-2.5 text-left disabled:opacity-50"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EEEEF1]">{icone}</span>
      <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-[#1E2233]">{libelle}</span>
      {valeur && <span className="max-w-[45%] truncate text-sm font-semibold text-[#6B6D80]">{valeur}</span>}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B6D80" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={ouverte ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
      </svg>
    </button>
  )
}

function BoutonRond({
  onClick,
  desactive,
  label,
  children,
}: {
  onClick: () => void
  desactive: boolean
  label: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={desactive}
      aria-label={label}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-[#ECECEF] text-lg font-semibold leading-none text-[#1E2233] hover:bg-[#F4F4F6] disabled:opacity-40"
    >
      {children}
    </button>
  )
}

const TRAIT = { fill: 'none', stroke: '#1E2233', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function IconeSessions() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...TRAIT} aria-hidden>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M9 2h6" />
    </svg>
  )
}

function IconeErreurs() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...TRAIT} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5v.01" />
    </svg>
  )
}

function IconePhoto() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" {...TRAIT} aria-hidden>
      <rect x="3" y="6" width="18" height="14" rx="3" />
      <path d="M8.5 6l1.5-2.5h4L15.5 6" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

// Minutes d'une session, de 1 à 600 : − / + par pas de 1 (appui maintenu :
// répétition qui accélère après ~1 s) ; clic sur la valeur pour la saisir.
function SelecteurMinutes({
  valeur,
  onChange,
  desactive,
}: {
  valeur: number
  onChange: (n: number) => void
  desactive: boolean
}) {
  const [saisie, setSaisie] = useState<string | null>(null)
  const valeurRef = useRef(valeur)
  valeurRef.current = valeur
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null)

  function arreter() {
    if (minuterie.current) clearTimeout(minuterie.current)
    minuterie.current = null
  }
  useEffect(() => arreter, [])

  // Faux si la valeur est déjà à la borne (la répétition s'arrête alors).
  function pas(delta: number): boolean {
    const n = borner(valeurRef.current + delta)
    if (n === valeurRef.current) return false
    valeurRef.current = n
    onChange(n)
    return true
  }

  function demarrer(delta: number) {
    arreter()
    if (!pas(delta)) return
    const debut = Date.now()
    const repeter = () => {
      if (!pas(delta)) {
        arreter()
        return
      }
      const rapide = Date.now() - debut > REPETITION_ACCELERE_APRES
      minuterie.current = setTimeout(repeter, rapide ? REPETITION_RAPIDE : REPETITION_LENTE)
    }
    minuterie.current = setTimeout(repeter, REPETITION_DELAI)
  }

  function validerSaisie() {
    const n = parseInt(saisie ?? '', 10)
    if (Number.isFinite(n)) onChange(borner(n))
    setSaisie(null)
  }

  const auMin = valeur <= MINUTES_MIN
  const auMax = valeur >= MINUTES_MAX
  const classePas =
    'flex h-11 w-11 select-none items-center justify-center rounded-full border border-[#ECECEF] text-[22px] font-semibold leading-none text-[#1E2233] hover:bg-[#F4F4F6] disabled:opacity-40'

  return (
    <div className="flex items-center justify-center gap-5">
      <button
        type="button"
        onPointerDown={(e) => {
          if (e.button === 0) demarrer(-1)
        }}
        onPointerUp={arreter}
        onPointerLeave={arreter}
        onPointerCancel={arreter}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pas(-1))}
        disabled={auMin || desactive}
        aria-label="Moins 1 minute"
        className={classePas}
      >
        −
      </button>

      <div className="min-w-[110px] text-center">
        {saisie !== null ? (
          <input
            value={saisie}
            onChange={(e) => setSaisie(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
            onBlur={validerSaisie}
            onKeyDown={(e) => {
              if (e.key === 'Enter') validerSaisie()
              if (e.key === 'Escape') {
                e.stopPropagation()
                setSaisie(null)
              }
            }}
            inputMode="numeric"
            autoFocus
            onFocus={(e) => e.target.select()}
            aria-label="Durée en minutes"
            className="w-20 rounded-lg border border-[#6D28D9] px-2 py-0.5 text-center text-[22px] font-extrabold text-[#1E2233] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => !desactive && setSaisie(String(valeur))}
            aria-label={`${valeur} minutes. Cliquer pour saisir`}
            className="text-[22px] font-extrabold text-[#1E2233] underline decoration-[#ECECEF] underline-offset-4"
          >
            {valeur} min
          </button>
        )}
        <p className="text-xs text-[#6B6D80]">Aujourd’hui</p>
      </div>

      <button
        type="button"
        onPointerDown={(e) => {
          if (e.button === 0) demarrer(1)
        }}
        onPointerUp={arreter}
        onPointerLeave={arreter}
        onPointerCancel={arreter}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pas(1))}
        disabled={auMax || desactive}
        aria-label="Plus 1 minute"
        className={classePas}
      >
        +
      </button>
    </div>
  )
}
