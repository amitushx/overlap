/** Finds the ruled cells of a table screenshot. Pure pixel maths, so it runs in the browser and in Node. */

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array // RGBA
  width: number
  height: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** cells[row][column], columns ordered left to right as they appear in the image. */
export interface Grid {
  cells: Rect[][]
}

const DARK = 90
const MIN_LINE_COVERAGE = 0.5
const MAX_GAP = 2

function longestDarkRun(isDark: (i: number) => boolean, length: number): number {
  let best = 0
  let start = -1
  let last = -1
  for (let i = 0; i < length; i++) {
    if (!isDark(i)) continue
    if (start < 0 || i - last > MAX_GAP + 1) start = i
    last = i
    best = Math.max(best, last - start + 1)
  }
  return best
}

/** Collapses neighbouring line pixels, then returns the gaps between lines as [start, size]. */
function spansBetween(isLine: boolean[], minSize: number): [number, number][] {
  const spans: [number, number][] = []
  let start = 0
  for (let i = 0; i <= isLine.length; i++) {
    if (i < isLine.length && !isLine[i]) continue
    if (i - start >= minSize) spans.push([start, i - start])
    start = i + 1
  }
  return spans
}

export function detectGrid(img: Pixels): Grid | null {
  const { data, width, height } = img
  const dark = new Uint8Array(width * height)
  for (let i = 0; i < dark.length; i++) {
    const p = i * 4
    dark[i] = data[p]! * 0.3 + data[p + 1]! * 0.59 + data[p + 2]! * 0.11 < DARK ? 1 : 0
  }
  const rowLines = Array.from(
    { length: height },
    (_, y) => longestDarkRun((x) => dark[y * width + x] === 1, width) >= width * MIN_LINE_COVERAGE,
  )
  const colLines = Array.from(
    { length: width },
    (_, x) => longestDarkRun((y) => dark[y * width + x] === 1, height) >= height * MIN_LINE_COVERAGE,
  )
  const rows = spansBetween(rowLines, Math.max(10, height * 0.012))
  const cols = spansBetween(colLines, Math.max(16, width * 0.03))
  if (rows.length < 3 || cols.length < 4) return null
  return { cells: rows.map(([y, h]) => cols.map(([x, w]) => ({ x, y, w, h }))) }
}
