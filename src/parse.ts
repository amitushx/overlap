/** Turns OCR text into shifts. */
import { makeShift, toDay, uniqueShifts, fromDay, type Day, type Shift } from './schedule.ts'
import { weeksFromShifts, weeksFromTable, type Week } from './weeks.ts'

/** OCR of a ruled table: the same cells read once as Hebrew text and once as digits only. */
export interface TableText {
  text: string[][]
  digits: string[][]
}

const TIME = String.raw`([01]?\d|2[0-4])[:.]([0-5]\d)`
// No check for digits after the end time: OCR often turns the next word into some.
const RANGE = new RegExp(String.raw`(?<!\d)${TIME}\s*[-–—]\s*${TIME}`)
const SINGLE_TIME = new RegExp(String.raw`(?<!\d)${TIME}`)
const minutes = (h: string, m: string) => (+h % 24) * 60 + +m

function findRange(s: string): [number, number] | null {
  const m = RANGE.exec(s)
  return m ? [minutes(m[1]!, m[2]!), minutes(m[3]!, m[4]!)] : null
}

/** Day-first date. Without a year, picks the one closest to `near`. */
function findDate(s: string, near: Day): Day | null {
  const m = /(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}|\d{2}))?/.exec(s)
  if (!m) return null
  const d = +m[1]!
  const month = +m[2]!
  if (d < 1 || d > 31 || month < 1 || month > 12) return null
  if (m[3]) return toDay(m[3].length === 2 ? 2000 + +m[3] : +m[3], month, d)
  const year = fromDay(near).getUTCFullYear()
  return [year - 1, year, year + 1]
    .map((y) => toDay(y, month, d))
    .reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a))
}

/** A personal shift list: a date, then the hours worked that day. */
export function parseList(text: string, near: Day): Week[] | null {
  const shifts: Shift[] = []
  let day: Day | null = null
  for (const line of text.split('\n')) {
    day = findDate(line, near) ?? day
    const range = findRange(line)
    if (range && day !== null) shifts.push(makeShift(day, ...range))
  }
  return shifts.length ? weeksFromShifts(uniqueShifts(shifts)) : null
}

// ---- Names ----

/** Final Hebrew letters that OCR mixes up with their look-alikes. */
export const foldName = (name: string): string =>
  name.replace(/ן/g, 'ו').replace(/ך/g, 'ר').replace(/\s+/g, ' ').trim().toLowerCase()

/** Repairs the endings that are almost never spelled with a plain vav: ארנוו is ארנון. */
const tidyName = (name: string): string => name.replace(/([וי])ו(?=\s|$)/g, '$1ן')

/**
 * Deliberately strict: דורי and דודי are one letter apart and are different people.
 * When OCR does misspell someone, both spellings are offered and can both be picked.
 */
export const sameName = (a: string, b: string): boolean => foldName(a) === foldName(b)

/**
 * The names in a cell. The Hebrew reader turns hours into signs and stray letters, such as "0 =ד ך=", so a
 * line with "=" counts only when it is all there is: a name must never be lost.
 */
function namesIn(cell: string): string[] {
  const clean = namesOf(cell.split('\n').filter((line) => !line.includes('=')).join('\n'))
  return clean.length ? clean : namesOf(cell)
}

function namesOf(text: string): string[] {
  return text
    .replace(/\([^)]*\)?/g, '\n')
    .split(/[\n+,&]/)
    .map((part) => part.replace(/[^\p{L}\s'"׳״]/gu, ' ').replace(/\s+/g, ' ').trim())
    .filter((part) => (part.match(/\p{L}/gu)?.length ?? 0) >= 2)
    .map(tidyName)
}

// ---- Table ----

/** True for "27112" when 27/12 is expected: OCR tends to read the slash as a digit. */
function resemblesDate(cell: string, expected: Day): boolean {
  const date = fromDay(expected)
  return new RegExp(`^\\D*0?${date.getUTCDate()}\\D?\\d?\\D?0?${date.getUTCMonth() + 1}(?!\\d{3})`).test(cell) && !findRange(cell)
}

/**
 * Works out which date each column stands for. Every date read in the table votes for
 * "column 0 is day X, going up or down", so one misread header can't shift a column.
 */
function columnDays(table: TableText, near: Day): (Day | null)[] | null {
  const votes = new Map<string, { base: Day; step: 1 | -1; columns: Set<number>; count: number }>()
  for (const row of table.digits) {
    row.forEach((cell, c) => {
      if (findRange(cell)) return
      const day = findDate(cell, near)
      if (day === null) return
      for (const step of [1, -1] as const) {
        const base = day - step * c
        const key = `${base}:${step}`
        const vote = votes.get(key) ?? { base, step, columns: new Set<number>(), count: 0 }
        vote.columns.add(c)
        vote.count++
        votes.set(key, vote)
      }
    })
  }
  const best = [...votes.values()].sort((a, b) => b.columns.size - a.columns.size || b.count - a.count)[0]
  if (!best || best.columns.size < 3) return null
  const dayAt = (c: number): Day => best.base + best.step * c
  let first = Math.min(...best.columns)
  let last = Math.max(...best.columns)
  // The edge columns have no neighbour to vouch for them, so accept their date with a misread slash.
  const looksDated = (c: number) => table.digits.some((row) => c in row && resemblesDate(row[c]!, dayAt(c)))
  while (looksDated(first - 1)) first--
  while (looksDated(last + 1)) last++
  return table.digits[0]!.map((_, c) => (c >= first && c <= last ? dayAt(c) : null))
}

/** Every name in the day columns, most frequent first. */
export function tableNames(table: TableText, near: Day): string[] {
  const days = columnDays(table, near)
  if (!days) return []
  const found: { name: string; count: number }[] = []
  for (const row of table.text) {
    // Date header rows hold weekday names, not people.
    if (row.filter((cell, c) => days[c] !== null && findDate(cell, near) !== null).length >= 3) continue
    row.forEach((cell, c) => {
      if (days[c] === null) return
      for (const name of namesIn(cell)) {
        const known = found.find((f) => sameName(f.name, name))
        if (known) known.count++
        else found.push({ name, count: 1 })
      }
    })
  }
  return found.sort((a, b) => b.count - a.count).map((f) => f.name)
}

export function parseTable(table: TableText, names: string[], near: Day): Week[] | null {
  const days = columnDays(table, near)
  if (!days) return null
  const shifts: Shift[] = []
  const unclear = new Set<Day>()
  table.text.forEach((row, r) => {
    // Some rows give their hours once, in a side column, instead of in each cell.
    const rowRange = table.digits[r]!.filter((_, c) => days[c] === null)
      .map(findRange)
      .find((range) => range !== null)
    row.forEach((cell, c) => {
      const day = days[c]
      if (day === null || day === undefined) return
      if (!namesIn(cell).some((found) => names.some((name) => sameName(found, name)))) return
      const digits = table.digits[r]![c]!
      const own = findRange(digits)
      if (own) return void shifts.push(makeShift(day, ...own))
      const from = SINGLE_TIME.exec(digits)
      if (rowRange) {
        const start = from ? minutes(from[1]!, from[2]!) : rowRange[0]
        return void shifts.push(makeShift(day, start, rowRange[1]))
      }
      unclear.add(day)
    })
  })
  const dated = days.filter((d) => d !== null)
  return weeksFromTable(Math.min(...dated), Math.max(...dated), uniqueShifts(shifts), [...unclear].sort((a, b) => a - b))
}
