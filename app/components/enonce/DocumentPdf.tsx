'use client'

import { useEffect, useRef, useState } from 'react'
import { getSignedPdfUrl } from '@/lib/getSignedPdfUrl'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf'

// Affichage d'un PDF du bucket pdfs, page par page, dessiné avec pdf.js
// (Safari iPhone affiche mal un PDF en iframe). Ce module n'est chargé qu'à
// l'ouverture du panneau (next/dynamic dans EnonceFlottant), et pdf.js
// lui-même seulement au premier document demandé.
//
// Mémoire (iPad : un onglet qui dessinait les 78 pages d'une feuille à
// 3 × la largeur CSS dépassait le plafond de Safari et était rechargé) :
// - seules la page visible et ses voisines ont un canvas, les autres sont des
//   emplacements vides à la bonne hauteur ; un canvas qui sort est libéré
//   (page.cleanup(), canvas à 0 × 0) ;
// - densité plafonnée à 2 pixels par pixel CSS et ~4 Mpx par canvas ;
// - un document est chargé (URL signée comprise) une fois par ouverture du
//   lecteur, et détruit à sa fermeture.

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf')

let pdfjsPromesse: Promise<Pdfjs> | null = null
function chargerPdfjs(): Promise<Pdfjs> {
  if (!pdfjsPromesse) {
    pdfjsPromesse = import('pdfjs-dist/legacy/build/pdf').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.js',
        import.meta.url
      ).toString()
      return pdfjs
    })
  }
  return pdfjsPromesse
}

const MESSAGE_ERREUR = 'Impossible d’afficher la feuille'

// Pixels du canvas par pixel CSS, au plus, et surface maximale d'un canvas.
const DENSITE_MAX = 2
const PIXELS_MAX = 4_000_000

function densiteCanvas(largeurCss: number, hauteurCss: number): number {
  let densite = Math.max(1, Math.min(DENSITE_MAX, window.devicePixelRatio || 1))
  const surface = largeurCss * hauteurCss * densite * densite
  if (surface > PIXELS_MAX) densite *= Math.sqrt(PIXELS_MAX / surface)
  return densite
}

type DocumentOuvert = { promesse: Promise<PDFDocumentProxy>; detruire: () => void }

// Signature de l'URL puis téléchargement, une seule fois par document ouvert.
function ouvrirDocument(pdfUrl: string): DocumentOuvert {
  let detruit = false
  let tache: PDFDocumentLoadingTask | null = null
  const promesse = (async () => {
    const [pdfjs, signee] = await Promise.all([chargerPdfjs(), getSignedPdfUrl(pdfUrl)])
    if (detruit) throw new Error('Document fermé.')
    if (!signee) throw new Error('Lien du document indisponible.')
    tache = pdfjs.getDocument({ url: signee })
    return tache.promise
  })()
  promesse.catch(() => {})
  return {
    promesse,
    detruire: () => {
      detruit = true
      // Détruit le document chargé (pdf.destroy()) ou interrompt le
      // téléchargement en cours, et arrête le worker.
      void tache?.destroy()
    },
  }
}

// Documents d'un lecteur ouvert (panneau, lecteur plein écran) : chacun n'est
// chargé qu'à sa première demande (la correction quand on l'ouvre), gardé
// pendant l'ouverture (Énoncé ↔ Correction, plein écran), et tous sont
// détruits quand le lecteur se ferme. Une erreur reste affichée jusqu'à
// « Réessayer » : jamais de nouvelle tentative automatique.
export function useDocumentPdf(pdfUrl: string | null) {
  const ouverts = useRef(new Map<string, DocumentOuvert>())
  const [etat, setEtat] = useState<{ url: string | null; doc: PDFDocumentProxy | null; erreur: string | null }>({
    url: null,
    doc: null,
    erreur: null,
  })
  const [essai, setEssai] = useState(0)

  useEffect(() => {
    const docs = ouverts.current
    return () => {
      docs.forEach((d) => d.detruire())
      docs.clear()
    }
  }, [])

  useEffect(() => {
    if (!pdfUrl) return
    let actif = true
    let ouvert = ouverts.current.get(pdfUrl)
    if (!ouvert) {
      ouvert = ouvrirDocument(pdfUrl)
      ouverts.current.set(pdfUrl, ouvert)
    }
    ouvert.promesse.then(
      (doc) => {
        if (actif) setEtat({ url: pdfUrl, doc, erreur: null })
      },
      (e: Error) => {
        if (!actif) return
        console.error('[document pdf]', e)
        setEtat({ url: pdfUrl, doc: null, erreur: MESSAGE_ERREUR })
      }
    )
    return () => {
      actif = false
    }
  }, [pdfUrl, essai])

  function reessayer() {
    if (!pdfUrl) return
    ouverts.current.get(pdfUrl)?.detruire()
    ouverts.current.delete(pdfUrl)
    setEtat({ url: null, doc: null, erreur: null })
    setEssai((n) => n + 1)
  }

  const courant = pdfUrl && etat.url === pdfUrl ? etat : null
  return { doc: courant?.doc ?? null, erreur: courant?.erreur ?? null, reessayer }
}

// Largeur disponible d'un élément (suivie au redimensionnement).
function useLargeur<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [largeur, setLargeur] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setLargeur(el.clientWidth))
    ro.observe(el)
    setLargeur(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return { ref, largeur }
}

// Premier ancêtre qui défile (zone de lecture du panneau ou du lecteur).
function conteneurDefilant(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement
  while (p) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return p
    p = p.parentElement
  }
  return null
}

// Une page dessinée dans un canvas à la largeur donnée. Le canvas n'existe
// que tant que ce composant est monté : au démontage (page sortie de l'écran,
// changement de page), dessin annulé, page nettoyée, canvas mis à 0 × 0
// (Safari ne rend sa mémoire qu'à cette condition).
function CanvasPage({
  doc,
  numero,
  largeur,
  hauteur,
  onRatio,
}: {
  doc: PDFDocumentProxy
  numero: number
  largeur: number
  hauteur?: number
  onRatio?: (numero: number, ratio: number) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hauteurMesuree, setHauteurMesuree] = useState<number | null>(null)
  const onRatioRef = useRef(onRatio)
  onRatioRef.current = onRatio

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || largeur <= 0) return
    let annule = false
    let tache: RenderTask | null = null
    let pageChargee: PDFPageProxy | null = null
    doc.getPage(numero).then(
      (page) => {
        if (annule) return
        pageChargee = page
        const base = page.getViewport({ scale: 1 })
        onRatioRef.current?.(numero, base.height / base.width)
        const echelleCss = largeur / base.width
        const hauteurCss = base.height * echelleCss
        setHauteurMesuree(hauteurCss)
        const vue = page.getViewport({ scale: echelleCss * densiteCanvas(largeur, hauteurCss) })
        canvas.width = Math.floor(vue.width)
        canvas.height = Math.floor(vue.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        tache = page.render({ canvasContext: ctx, viewport: vue })
        tache.promise.catch(() => {})
      },
      () => {}
    )
    return () => {
      annule = true
      tache?.cancel()
      // Nettoyage reporté par pdf.js à la fin du dessin s'il est encore en cours.
      pageChargee?.cleanup()
      canvas.width = 0
      canvas.height = 0
    }
  }, [doc, numero, largeur])

  return (
    <canvas
      ref={canvasRef}
      className="block bg-white shadow-sm"
      style={{ width: largeur, height: hauteur ?? hauteurMesuree ?? largeur * 1.414 }}
      aria-label={`Page ${numero}`}
    />
  )
}

// Toutes les pages l'une sous l'autre (panneau, lecteur). Seules les pages
// visibles et leurs voisines immédiates ont un canvas. Légende « page x / N » :
// page la plus visible. pageInitiale : page affichée à l'ouverture (au
// retour du plein écran, celle qu'on y lisait ; sinon la première).
export function PagesDefilantes({
  doc,
  pageInitiale = 1,
  onPageVisible,
}: {
  doc: PDFDocumentProxy
  pageInitiale?: number
  onPageVisible: (page: number) => void
}) {
  const { ref, largeur } = useLargeur<HTMLDivElement>()
  const nbPages = doc.numPages
  const depart = Math.min(Math.max(1, Math.round(pageInitiale)), nbPages)
  // Hauteur / largeur de la page 1, appliquée aux pages pas encore dessinées ;
  // corrigée page par page une fois dessinée si elle diffère.
  const [ratioDefaut, setRatioDefaut] = useState<number | null>(null)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  // Première et dernière page visibles.
  const [visibles, setVisibles] = useState<[number, number]>([depart, depart])
  const pagesRef = useRef<(HTMLDivElement | null)[]>([])
  const pret = largeur > 0 && ratioDefaut !== null

  useEffect(() => {
    let actif = true
    doc.getPage(1).then(
      (page) => {
        const v = page.getViewport({ scale: 1 })
        if (actif) setRatioDefaut(v.height / v.width)
      },
      () => {}
    )
    return () => {
      actif = false
    }
  }, [doc])

  function surRatio(numero: number, ratio: number) {
    if (ratioDefaut !== null && Math.abs(ratio - ratioDefaut) < 0.001) return
    setRatios((r) => (r[numero] === ratio ? r : { ...r, [numero]: ratio }))
  }

  // Ouverture sur pageInitiale (une fois par document, à la première
  // mesure). Déclaré avant l'observateur : il voit la position finale.
  useEffect(() => {
    if (!pret || !ref.current || depart === 1) return
    const page = pagesRef.current[depart - 1]
    const defilant = conteneurDefilant(ref.current)
    if (!page || !defilant) return
    defilant.scrollTop += page.getBoundingClientRect().top - defilant.getBoundingClientRect().top
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pret])

  useEffect(() => {
    if (!pret || !ref.current) return
    const racine = conteneurDefilant(ref.current)
    const ratiosVisibles = new Map<number, number>()
    const io = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          const n = Number((e.target as HTMLElement).dataset.page)
          if (e.isIntersecting) ratiosVisibles.set(n, e.intersectionRatio)
          else ratiosVisibles.delete(n)
        }
        if (ratiosVisibles.size === 0) return
        let meilleure = 1
        let ratio = -1
        let premiere = Infinity
        let derniere = -Infinity
        ratiosVisibles.forEach((r, p) => {
          if (r > ratio) {
            ratio = r
            meilleure = p
          }
          premiere = Math.min(premiere, p)
          derniere = Math.max(derniere, p)
        })
        onPageVisible(meilleure)
        setVisibles((v) => (v[0] === premiere && v[1] === derniere ? v : [premiere, derniere]))
      },
      { root: racine, threshold: [0, 0.25, 0.5, 0.75, 1] }
    )
    pagesRef.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [doc, pret, largeur, onPageVisible, ref])

  return (
    <div ref={ref} className="space-y-3">
      {pret &&
        Array.from({ length: nbPages }, (_, i) => i + 1).map((n) => {
          const hauteur = largeur * (ratios[n] ?? ratioDefaut!)
          const dessinee = n >= visibles[0] - 1 && n <= visibles[1] + 1
          return (
            <div key={n} data-page={n} ref={(el) => { pagesRef.current[n - 1] = el }}>
              {dessinee ? (
                <CanvasPage doc={doc} numero={n} largeur={largeur} hauteur={hauteur} onRatio={surRatio} />
              ) : (
                <div className="bg-white shadow-sm" style={{ width: largeur, height: hauteur }} aria-label={`Page ${n}`} />
              )}
            </div>
          )
        })}
    </div>
  )
}

// Une seule page à la largeur du conteneur (plein écran).
export function PageSeule({ doc, numero }: { doc: PDFDocumentProxy; numero: number }) {
  const { ref, largeur } = useLargeur<HTMLDivElement>()
  return (
    <div ref={ref} className="mx-auto w-full max-w-3xl">
      {largeur > 0 && <CanvasPage key={numero} doc={doc} numero={numero} largeur={largeur} />}
    </div>
  )
}
