'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import MathText from '../../components/MathText'
import { useFilContexte } from '../../components/FilProvider'
import { chargerPublies, envoyer, MAX_PHOTOS_FIL, preparerEnvoi } from '@/lib/fil/donnees'
import { blocDeplie, cleBloc, CLE_GENERAL, deLEleve, estNonLu, filAttend, nonLusParExercice } from '@/lib/fil/regles'
import type { EchangePublie, MessageFil } from '@/lib/fil/types'
import { useFil } from '@/lib/fil/useFil'
import { useMarquerLuQuandVisible } from '@/lib/fil/useMarquerLuQuandVisible'

// Page de test TEMPORAIRE (ACT-127, étape a), sans mise en forme soignée :
// fil brut d'un élève, envoi (texte, photos), double envoi avec le même
// client_id, blocs et leur état, marquage lu à l'affichage, échanges publiés.

export type EleveDebug = { id: string; pseudo: string; messages: number }
type FeuilleDebug = { id: string; titre: string }

function heure(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Paris' })
}

export default function DebugFil({
  moiId,
  role,
  eleves,
  feuilles,
}: {
  moiId: string
  role: string | null
  eleves: EleveDebug[]
  feuilles: FeuilleDebug[]
}) {
  const contexte = useFilContexte()
  const { activer } = contexte
  useEffect(() => {
    activer(moiId, role)
  }, [activer, moiId, role])

  const [eleveId, setEleveId] = useState(moiId)
  const fil = useFil(eleveId, moiId)
  const titreFeuille = useMemo(() => new Map(feuilles.map((f) => [f.id, f.titre])), [feuilles])
  const nomBloc = (feuilleId: string | null, numero: number | null) =>
    feuilleId ? `${titreFeuille.get(feuilleId) ?? feuilleId} · n° ${numero}` : 'Général'

  // Rattachement de l'envoi (et « exercice en cours » pour blocDeplie).
  const [feuilleId, setFeuilleId] = useState('')
  const [numero, setNumero] = useState('1')
  const exercice = feuilleId && Number(numero) > 0 ? { feuilleId, numero: Number(numero) } : null
  const [texte, setTexte] = useState('')
  const [fichiers, setFichiers] = useState<File[]>([])
  const [journal, setJournal] = useState<string[]>([])
  const [occupe, setOccupe] = useState(false)
  const [marquageAuto, setMarquageAuto] = useState(false)
  const [brut, setBrut] = useState(false)

  function noter(ligne: string) {
    setJournal((j) => [`${new Date().toLocaleTimeString('fr-FR')} — ${ligne}`, ...j].slice(0, 30))
  }

  const refLu = useMarquerLuQuandVisible((ids) => {
    noter(`marquerLus(${ids.length}) : ${ids.map((i) => i.slice(0, 8)).join(', ')}`)
    fil.marquerLus(ids)
  })

  const autreEleve = eleveId !== moiId
  function confirmerEcriture(): boolean {
    return (
      !autreEleve ||
      confirm('Ce message sera écrit pour de vrai dans le fil de cet élève (il le verra à la bascule). Continuer ?')
    )
  }

  async function envoyerUneFois() {
    if (!confirmerEcriture()) return
    setOccupe(true)
    const err = await fil.envoyer({
      feuilleId: exercice?.feuilleId ?? null,
      numero: exercice?.numero ?? null,
      contenu: texte,
      fichiers,
    })
    setOccupe(false)
    noter(err ? `envoi en erreur : ${err}` : 'envoi confirmé')
    if (!err) {
      setTexte('')
      setFichiers([])
    }
  }

  // Deux envois simultanés du MÊME envoi (même client_id) : un seul message
  // doit exister en base, les deux appels renvoient le même id.
  async function envoyerEnDouble() {
    if (!confirmerEcriture()) return
    setOccupe(true)
    const envoi = preparerEnvoi({
      eleveId,
      auteurId: moiId,
      feuilleId: exercice?.feuilleId ?? null,
      numero: exercice?.numero ?? null,
      contenu: texte || `Test double envoi ${new Date().toLocaleTimeString('fr-FR')}`,
      fichiers,
    })
    const supabase = createClient()
    const resultats = await Promise.allSettled([envoyer(supabase, envoi), envoyer(supabase, envoi)])
    const texteResultat = resultats
      .map((r) => (r.status === 'fulfilled' ? `id ${r.value.id.slice(0, 8)}` : `erreur ${(r.reason as Error).message}`))
      .join(' / ')
    noter(`double envoi client_id ${envoi.clientId.slice(0, 8)} → ${texteResultat}`)
    // Puis un 3e essai, après coup (cas « réponse perdue, nouvel essai »).
    try {
      const m = await envoyer(supabase, envoi)
      noter(`3e essai même client_id → id ${m.id.slice(0, 8)}`)
    } catch (e) {
      noter(`3e essai → erreur ${(e as Error).message}`)
    }
    setOccupe(false)
    setTexte('')
    setFichiers([])
    fil.recharger()
  }

  // Échanges publiés de l'exercice choisi.
  const [publies, setPublies] = useState<EchangePublie[] | null>(null)
  async function lirePublies() {
    if (!exercice) return
    try {
      setPublies(await chargerPublies(createClient(), exercice.feuilleId, exercice.numero))
    } catch (e) {
      noter(`chargerPublies : ${(e as Error).message}`)
    }
  }

  const nonLusBlocs = useMemo(() => nonLusParExercice(fil.messages, moiId), [fil.messages, moiId])

  return (
    <main className="mx-auto max-w-[960px] space-y-6 p-4 text-sm text-[#1E2233]">
      <header className="space-y-1">
        <h1 className="text-xl font-extrabold">Debug fil (ACT-127, étape a) — page temporaire</h1>
        <p className="text-[#5B5D6E]">
          FilProvider (ton propre fil) : {contexte.actif ? 'actif' : 'inactif'} · {contexte.messages.length} messages ·{' '}
          {contexte.nonLus} non lus · Realtime {contexte.realtime}
        </p>
      </header>

      <section className="space-y-2 rounded-lg border border-[#ECECEF] bg-white p-3">
        <label className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Fil de l’élève</span>
          <select value={eleveId} onChange={(e) => setEleveId(e.target.value)} className="rounded border px-2 py-1">
            <option value={moiId}>Moi (mon propre fil, pour tester)</option>
            {eleves
              .filter((e) => e.id !== moiId)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.pseudo} ({e.messages})
                </option>
              ))}
          </select>
          <button type="button" onClick={() => fil.recharger()} className="rounded border px-2 py-1">
            Relire
          </button>
        </label>
        <p>
          Realtime : <b>{fil.realtime}</b> · {fil.chargement ? 'chargement…' : `${fil.messages.length} messages`} · non
          lus (pour moi) : <b>{fil.nonLus}</b> · filAttend : <b>{String(filAttend(fil.messages))}</b>
          {fil.erreur && <span className="text-red-700"> · erreur : {fil.erreur}</span>}
        </p>
      </section>

      <section className="space-y-2 rounded-lg border border-[#ECECEF] bg-white p-3">
        <h2 className="font-bold">Envoyer</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select value={feuilleId} onChange={(e) => setFeuilleId(e.target.value)} className="max-w-[320px] rounded border px-2 py-1">
            <option value="">Général</option>
            {feuilles.map((f) => (
              <option key={f.id} value={f.id}>
                {f.titre}
              </option>
            ))}
          </select>
          {feuilleId && (
            <label>
              n°{' '}
              <input
                type="number"
                min={1}
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                className="w-16 rounded border px-2 py-1"
              />
            </label>
          )}
          <span className="text-[#5B5D6E]">(aussi « exercice en cours » pour l’état déplié)</span>
        </div>
        <textarea
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          rows={3}
          placeholder="Texte ($...$ pour les maths)"
          className="w-full rounded border px-2 py-1"
        />
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            setFichiers(Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS_FIL))
            e.target.value = ''
          }}
        />
        {fichiers.length > 0 && <p>{fichiers.length} photo(s) jointe(s)</p>}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={occupe || (!texte.trim() && fichiers.length === 0)}
            onClick={envoyerUneFois}
            className="rounded bg-[#6D28D9] px-3 py-1.5 font-bold text-white disabled:opacity-40"
          >
            Envoyer
          </button>
          <button type="button" disabled={occupe} onClick={envoyerEnDouble} className="rounded border px-3 py-1.5 font-bold disabled:opacity-40">
            Envoyer en double (même client_id) + 3e essai
          </button>
          <button type="button" disabled={!exercice} onClick={lirePublies} className="rounded border px-3 py-1.5 disabled:opacity-40">
            Lire les échanges publiés de cet exercice
          </button>
        </div>
      </section>

      {publies && (
        <section className="space-y-2 rounded-lg border border-[#ECECEF] bg-white p-3">
          <h2 className="font-bold">
            {publies.length} échange(s) publié(s) sur {exercice ? nomBloc(exercice.feuilleId, exercice.numero) : '—'}
          </h2>
          {publies.map((e) => (
            <div key={e.id} className="rounded border p-2">
              <p className="font-bold">{e.nomEleve}</p>
              {e.messages.map((m) => (
                <p key={m.id}>
                  <b>{m.nom}</b> : <MathText text={m.contenu} />
                </p>
              ))}
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="font-bold">Blocs ({fil.blocs.length}), du plus ancien au plus récent</h2>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={marquageAuto} onChange={(e) => setMarquageAuto(e.target.checked)} />
            Marquer lu à l’affichage (50 %, 1 s, onglet visible)
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={brut} onChange={(e) => setBrut(e.target.checked)} />
            Lignes brutes
          </label>
        </div>
        {fil.blocs.map((b) => {
          const deplie = blocDeplie(b, exercice)
          return (
            <div key={b.cle} className="rounded-lg border border-[#ECECEF] bg-white p-3">
              <p className="font-bold">
                {nomBloc(b.feuilleId, b.numero)}{' '}
                <span className="font-normal text-[#5B5D6E]">
                  · {b.messages.length} msg · non lus {b.nonLus} (carte : {nonLusBlocs.get(b.cle) ?? 0}) · attend Vincent{' '}
                  {String(b.attendVincent)} · {deplie ? 'DÉPLIÉ' : 'replié'} · dernier {heure(b.dernierAt)}
                  {b.cle !== CLE_GENERAL && b.cle !== cleBloc(b.feuilleId, b.numero) && ' · clé incohérente !'}
                </span>
              </p>
              <ul className="mt-2 space-y-2">
                {b.messages.map((m) => (
                  <LigneMessage
                    key={m.id}
                    m={m}
                    moiId={moiId}
                    brut={brut}
                    refLu={marquageAuto && estNonLu(m, moiId) ? refLu(m.id) : undefined}
                    onReessayer={() => fil.reessayer(m.clientId).then((err) => noter(err ? `nouvel essai : ${err}` : 'nouvel essai confirmé'))}
                    onAbandonner={() => fil.abandonner(m.clientId)}
                  />
                ))}
              </ul>
            </div>
          )
        })}
      </section>

      <section className="rounded-lg border border-[#ECECEF] bg-white p-3">
        <h2 className="font-bold">Journal</h2>
        <ul className="font-mono text-xs">
          {journal.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function LigneMessage({
  m,
  moiId,
  brut,
  refLu,
  onReessayer,
  onAbandonner,
}: {
  m: MessageFil
  moiId: string
  brut: boolean
  refLu?: (el: Element | null) => void
  onReessayer: () => void
  onAbandonner: () => void
}) {
  const nonLu = estNonLu(m, moiId)
  return (
    <li ref={refLu} className={`rounded border p-2 ${nonLu ? 'border-[#6D28D9] bg-[#F3EEFD]' : ''}`}>
      <p className="text-xs text-[#5B5D6E]">
        <b className="text-[#1E2233]">{deLEleve(m) ? 'Élève' : 'Vincent'}</b> · {heure(m.createdAt)} · {m.envoi}
        {m.envoi === 'envoye' && <> · {m.luAt ? `lu ${heure(m.luAt)}` : 'non lu'}</>}
        {m.publieAt && <> · publié {heure(m.publieAt)}</>} · client_id {m.clientId.slice(0, 8)}
        {m.nbPhotosEnAttente ? ` · ${m.nbPhotosEnAttente} photo(s) en envoi` : ''}
      </p>
      <div className="whitespace-pre-wrap break-words">
        <MathText text={m.contenu} />
      </div>
      {m.imageUrls.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {m.imageUrls.map((u) => (
            <a key={u} href={u} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" className="h-20 w-20 rounded object-cover" />
            </a>
          ))}
        </div>
      )}
      {m.envoi === 'erreur' && (
        <p className="mt-1 text-red-700">
          {m.erreur}{' '}
          <button type="button" onClick={onReessayer} className="underline">
            Réessayer (même client_id)
          </button>{' '}
          <button type="button" onClick={onAbandonner} className="underline">
            Abandonner
          </button>
        </p>
      )}
      {brut && <pre className="mt-1 overflow-x-auto bg-[#FAFAFA] p-1 text-[11px]">{JSON.stringify(m, null, 1)}</pre>}
    </li>
  )
}
