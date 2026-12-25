/** Reads a schedule screenshot on this device. Nothing is uploaded. */
import { createWorker, PSM, type Worker } from 'tesseract.js'
import { ocrPath, readerKept } from './offline.ts'
import { nameCertainty, type ReadWord } from './language.ts'
import { detectGrid, type Pixels, type Rect } from './grid.ts'
import { dateBoxes, type Word } from './calview.ts'
import type { TableText } from './parse.ts'

export type ReadResult = { kind: 'table'; table: TableText } | PageRead

/** A picture without a ruled table: its lines, and where each word is. */
export interface PageRead {
  kind: 'page'
  text: string
  words: Word[]
  pixels: Pixels
  /** Reads the top again for a Hebrew month name. */
  hebrewHeading: () => Promise<Word[]>
}

const DIGITS = '0123456789:-./'
const MAX_SIDE = 3000
/** Keeps two screenshots comfortably inside the usual 5 MB localStorage limit. */
const MAX_STORED_BYTES = 1_000_000

/** The reader isn't on the device yet and couldn't be downloaded. */
export class ReaderMissing extends Error {}

interface Reading {
  text: string
  /** Only when asked for. */
  words: ReadWord[]
}

type Mode = 'hebrew' | 'digits' | 'latin'

async function startWorker(mode: Mode): Promise<Worker> {
  const language = mode === 'hebrew' ? 'heb' : 'eng'
  // Tesseract never answers when a language can't be downloaded: it only tells its error handler.
  let fail: (reason: unknown) => void = () => {}
  const failed = new Promise<never>((_, reject) => (fail = reject))
  const starting = createWorker(language, 1, {
    workerPath: `${ocrPath}worker.min.js`,
    corePath: ocrPath.replace(/\/$/, ''),
    langPath: ocrPath.replace(/\/$/, ''),
    // Started directly, several at once, Safari lets only the first use the files sw.js keeps.
    workerBlobURL: true,
    // sw.js keeps the languages, so a second copy would only take up space.
    cacheMethod: 'none',
    errorHandler: (reason: unknown) => fail(reason),
  })
  const worker = await Promise.race([starting, failed]).catch(async (reason) => {
    throw (await readerKept(language)) ? reason : new ReaderMissing(String(reason))
  })
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    user_defined_dpi: '150',
    ...(mode === 'digits' ? { tessedit_char_whitelist: DIGITS } : {}),
  })
  return worker
}

/** Runs OCR over the images with a few workers, keeping results in order. */
async function recognizeAll(mode: Mode, images: HTMLCanvasElement[], onEach: () => void, withWords = false): Promise<Reading[]> {
  const results = Array.from<Reading>({ length: images.length })
  const size = Math.min(images.length, 3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  let next = 0
  await Promise.all(
    Array.from({ length: size }, async () => {
      const worker = await startWorker(mode)
      try {
        while (next < images.length) {
          const i = next++
          const { text, blocks } = (await worker.recognize(images[i]!, {}, { text: true, blocks: withWords })).data
          const words = (blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words)
          results[i] = { text: text.trim(), words }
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
  const certainty = async (mode: Mode) => nameCertainty((await recognizeAll(mode, sample, () => {}, true)).flatMap((r) => r.words))
  const hebrew = await certainty('hebrew')
  return hebrew >= (await certainty('latin')) ? 'hebrew' : 'latin'
}

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width)
  canvas.height = Math.round(height)
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!]
}

const CROP_MARGIN = 12

/** Cuts out one cell, enlarged and with a margin, which Tesseract needs for small text. */
function cropCell(source: HTMLCanvasElement, cell: Rect, scale: number, inset = 3): HTMLCanvasElement {
  const margin = CROP_MARGIN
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

const WORDS_SIDE = 2600

/** Finds words anywhere in a part of the picture, enlarging it when the text is small. */
async function findWords(mode: Mode, source: HTMLCanvasElement, area: Rect, most = 2.5): Promise<Word[]> {
  const scale = Math.min(most, Math.max(1, WORDS_SIDE / Math.max(area.w, area.h)))
  const [canvas, ctx] = newCanvas(area.w * scale, area.h * scale)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, area.x, area.y, area.w, area.h, 0, 0, canvas.width, canvas.height)
  const worker = await startWorker(mode)
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    const { blocks } = (await worker.recognize(canvas, {}, { text: false, blocks: true })).data
    return (blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words).map(({ text, bbox }) => ({
      text: text.trim(), x0: area.x + bbox.x0 / scale, y0: area.y + bbox.y0 / scale, x1: area.x + bbox.x1 / scale, y1: area.y + bbox.y1 / scale,
    }))
  } finally {
    await worker.terminate()
  }
}

/** Reads the dates above a calendar's days one by one, in place of what the whole page gave for them. */
async function readDates(source: HTMLCanvasElement, words: Word[], pixels: Pixels): Promise<Word[]> {
  const boxes = dateBoxes(words, pixels)
  if (!boxes.length) return words
  const worker = await startWorker('latin')
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE })
    const read: Word[] = []
    for (const box of boxes) {
      const scale = Math.min(6, Math.max(1, 48 / box.h))
      const { blocks } = (await worker.recognize(cropCell(source, box, scale, 0), {}, { text: false, blocks: true })).data
      const found = (blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words)
      const across = (x: number) => box.x + (x - CROP_MARGIN) / scale
      read.push(...found.map(({ text, bbox }) => ({ text: text.trim(), x0: across(bbox.x0), x1: across(bbox.x1), y0: box.y, y1: box.y + box.h })))
    }
    const inBox = (w: Word) => boxes.some((b) => {
      const [x, y] = [(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2]
      return x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h
    })
    return [...words.filter((w) => !inBox(w)), ...read]
  } finally {
    await worker.terminate()
  }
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
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  const grid = detectGrid(pixels)
  if (!grid) {
    // Limiting a whole page to digits would turn its words into stray numbers.
    const whole = { x: 0, y: 0, w: width, h: height }
    // The hours of a calendar run down one side, often in tiny letters.
    const side = Math.round(width / 4)
    const [[page], ...found] = await Promise.all([
      recognizeAll('latin', [canvas], () => onProgress(0.5)),
      findWords('latin', canvas, whole),
      findWords('latin', canvas, { ...whole, w: side }, 3),
      findWords('latin', canvas, { ...whole, x: width - side, w: side }, 3),
    ])
    const words = found.flat()
    onProgress(0.8)
    const dated = await readDates(canvas, words, pixels)
    onProgress(1)
    return { kind: 'page', text: page!.text, words: dated, pixels, hebrewHeading: () => findWords('hebrew', canvas, { ...whole, h: Math.round(height / 3) }) }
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
