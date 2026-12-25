/** Reads a schedule screenshot on this device. Nothing is uploaded. */
import { createWorker, PSM, type Worker } from 'tesseract.js'
import { detectGrid, type Rect } from './grid.ts'
import type { TableText } from './parse.ts'

export type ReadResult = { kind: 'table'; table: TableText } | { kind: 'list'; text: string }

const DIGITS = '0123456789:-./'
const MAX_SIDE = 3000
/** Keeps two screenshots comfortably inside the usual 5 MB localStorage limit. */
const MAX_STORED_BYTES = 1_000_000

const ocrPath = new URL('ocr/', document.baseURI).href

interface Reading {
  text: string
  confidence: number
}

type Mode = 'hebrew' | 'digits' | 'latin'

async function startWorker(mode: Mode): Promise<Worker> {
  const worker = await createWorker(mode === 'hebrew' ? 'heb' : 'eng', 1, {
    workerPath: `${ocrPath}worker.min.js`,
    corePath: ocrPath.replace(/\/$/, ''),
    langPath: ocrPath.replace(/\/$/, ''),
    workerBlobURL: false,
  })
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    user_defined_dpi: '150',
    ...(mode === 'digits' ? { tessedit_char_whitelist: DIGITS } : {}),
  })
  return worker
}

/** Runs OCR over the images with a few workers, keeping results in order. */
async function recognizeAll(mode: Mode, images: HTMLCanvasElement[], onEach: () => void): Promise<Reading[]> {
  const results = Array.from<Reading>({ length: images.length })
  const size = Math.min(images.length, 3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  let next = 0
  await Promise.all(
    Array.from({ length: size }, async () => {
      const worker = await startWorker(mode)
      try {
        while (next < images.length) {
          const i = next++
          const { text, confidence } = (await worker.recognize(images[i]!)).data
          results[i] = { text: text.trim(), confidence }
          onEach()
        }
      } finally {
        await worker.terminate()
      }
    }),
  )
  return results
}

const SAMPLE = 24

/**
 * Picks the language of a table's names by reading some cells each way. Reading everything
 * in both languages at once is no substitute: it garbles some Hebrew names.
 */
async function detectLanguage(crops: HTMLCanvasElement[]): Promise<'hebrew' | 'latin'> {
  const step = Math.max(1, crops.length / SAMPLE)
  const sample = Array.from({ length: Math.min(SAMPLE, crops.length) }, (_, i) => crops[Math.floor(i * step)]!)
  const certainty = async (mode: Mode) => {
    const words = (await recognizeAll(mode, sample, () => {})).filter((r) => /\p{L}.*\p{L}/su.test(r.text))
    return words.reduce((sum, r) => sum + r.confidence, 0) / (words.length || 1)
  }
  const hebrew = await certainty('hebrew')
  return hebrew >= (await certainty('latin')) ? 'hebrew' : 'latin'
}

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width)
  canvas.height = Math.round(height)
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!]
}

/** Cuts out one cell, enlarged and with a margin, which Tesseract needs for small text. */
function cropCell(source: HTMLCanvasElement, cell: Rect, scale: number): HTMLCanvasElement {
  const inset = 3
  const margin = 12
  const w = cell.w - inset * 2
  const h = cell.h - inset * 2
  const [canvas, ctx] = newCanvas(w * scale + margin * 2, h * scale + margin * 2)
  const [r, g, b] = source.getContext('2d')!.getImageData(cell.x + inset, cell.y + inset, 1, 1).data
  ctx.fillStyle = `rgb(${r} ${g} ${b})`
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, cell.x + inset, cell.y + inset, w, h, margin, margin, w * scale, h * scale)
  return canvas
}

async function toCanvas(image: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(image)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const [canvas, ctx] = newCanvas(bitmap.width * scale, bitmap.height * scale)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

export async function readSchedule(image: Blob, onProgress: (fraction: number) => void): Promise<ReadResult> {
  const canvas = await toCanvas(image)
  const { width, height } = canvas
  const grid = detectGrid(canvas.getContext('2d')!.getImageData(0, 0, width, height))
  if (!grid) {
    // Limiting a whole page to digits would turn its words into stray numbers.
    const [page] = await recognizeAll('latin', [canvas], () => onProgress(1))
    return { kind: 'list', text: page!.text }
  }

  const columns = grid.cells[0]!.length
  const scale = Math.min(4, Math.max(1, 3200 / width))
  const crops = grid.cells.flat().map((cell) => cropCell(canvas, cell, scale))
  const language = await detectLanguage(crops)
  onProgress(0.15)
  let done = 0
  const text = (await recognizeAll(language, crops, () => onProgress(0.15 + (++done / crops.length) * 0.5))).map(
    (r) => r.text,
  )

  // Only cells where the first pass saw a number need the more careful digit pass.
  const numeric = crops.flatMap((_, i) => (/\d/.test(text[i]!) ? [i] : []))
  done = 0
  const read = await recognizeAll('digits', numeric.map((i) => crops[i]!), () =>
    onProgress(0.65 + (++done / numeric.length) * 0.35),
  )
  const digits = text.map(() => '')
  numeric.forEach((cell, i) => (digits[cell] = read[i]!.text))

  const rows = (flat: string[]) => grid.cells.map((_, r) => flat.slice(r * columns, (r + 1) * columns))
  return { kind: 'table', table: { text: rows(text), digits: rows(digits) } }
}

export async function toStoredImage(image: Blob): Promise<string> {
  if (image.size <= MAX_STORED_BYTES) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(image)
    })
  }
  const canvas = await toCanvas(image)
  for (let quality = 0.85; ; quality -= 0.2) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= MAX_STORED_BYTES * 1.37 || quality < 0.3) return url
  }
}
