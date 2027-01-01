/**
 * Reads a screenshot of a calendar app: a week or day drawn against the hours, or a list of events.
 * Pure text and pixel maths. Anything it can't place is reported as unread, never as free.
 */
import type { Pixels, Rect } from './grid.ts'
import { DAY_MINUTES, fromDay, makeShift, toDay, uniqueShifts, weekday, type Day, type Shift } from './schedule.ts'
import { dayRange, WEEK_DAYS, type Week } from './weeks.ts'

/** A word and where it is in the picture. */
export interface Word {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface CalendarView {
  weeks: Week[]
  /** The month wasn't written anywhere it could be read, so the nearest one was taken. */
  guessedMonth: boolean
}

const MONTHS: [RegExp, number][] = [
  'jan|ינואר', 'feb|פברואר', 'mar|מרץ|מרס', 'apr|אפריל', 'may|מאי', 'jun|יוני', 'jul|יולי', 'aug|אוגוסט', 'sep|ספטמבר', 'oct|אוקטובר', 'nov|נובמבר', 'dec|דצמבר',
].map((names, i) => [new RegExp(`^[בל]?(?:${names})`, 'i'), i + 1])
const ENGLISH_MONTH = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i
const WEEKDAY = /^(sun|mon|tue|wed|thu|fri|sat)(s?day|nesday|rsday|urday|s|rs?)?$/i
const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const letters = (text: string) => text.replace(/[^\p{L}]/gu, '')
function monthOf(text: string): number | null {
  const word = letters(text)
  if (/^[a-z]+$/i.test(word) && !ENGLISH_MONTH.test(word)) return null
  return MONTHS.find(([name]) => name.test(word))?.[1] ?? null
}
function weekdayOf(text: string): number | null {
  const m = WEEKDAY.exec(letters(text))
  return m ? SHORT_DAYS.indexOf(m[1]!.toLowerCase()) : null
}
const yearOf = (text: string) => /(?<!\d)(20\d\d)(?!\d)/.exec(text)?.[1]
const dateNumber = (text: string): number | null => {
  const m = /^\D{0,3}(\d{1,2})\D{0,2}$/.exec(text)
  return m && !/[:.]\d|am|pm/i.test(text) && +m[1]! >= 1 && +m[1]! <= 31 ? +m[1]! : null
}
const midX = (w: Word) => (w.x0 + w.x1) / 2
const midY = (w: Word) => (w.y0 + w.y1) / 2
const tall = (w: Word) => w.y1 - w.y0
const dayOfMonth = (day: Day) => fromDay(day).getUTCDate()
const monthNumber = (day: Day) => fromDay(day).getUTCMonth() + 1

// ---- Hours down the side ----

interface HourLabel extends Word {
  /** Hours it can stand for: midnight is both the start and the end of a day, and 1:00 may be 1 PM. */
  hours: number[]
  /** Nothing beside it tells morning from afternoon. */
  vague?: boolean
}

const HALF = /^([ap])\.?m\.?$/i

/** The AM or PM written after a label, or in small letters below it. */
function halfOf(w: Word, words: Word[]): Word | undefined {
  const beside = (s: Word) => s.x0 >= w.x1 - 2 && s.x0 - w.x1 < tall(w) * 1.5 && Math.abs(midY(s) - midY(w)) < tall(w) * 0.6
  const below = (s: Word) => midX(s) > w.x0 && midX(s) < w.x1 && s.y0 >= w.y1 - 2 && s.y0 - w.y1 < tall(w) * 1.2
  const halves = words.filter((s) => HALF.test(s.text))
  return halves.find(beside) ?? halves.find(below)
}

/** Hour labels such as 09:00, 9 AM or Noon. Other times are left out. */
function hourLabels(words: Word[]): HourLabel[] {
  return words.flatMap((w) => {
    if (/^noon$/i.test(w.text)) return [{ ...w, hours: [12] }]
    const m = /^(\d{1,2})([:.]00)?\s*([ap])?\.?(?:m\.?)?$/i.exec(w.text)
    if (!m) return []
    const beside = m[3] ? undefined : halfOf(w, words)
    const half = (m[3] ?? beside?.text[0])?.toLowerCase()
    if (!half && !m[2]) return []
    const hour = +m[1]!
    const x1 = Math.max(w.x1, beside?.x1 ?? 0)
    if (half) {
      if (hour < 1 || hour > 12) return []
      const from = (hour % 12) + (half === 'p' ? 12 : 0)
      return [{ ...w, x1, hours: from === 0 ? [0, 24] : [from] }]
    }
    if (hour > 24) return []
    if (hour === 0) return [{ ...w, hours: [0, 24] }]
    // Many calendars write AM and PM only once, or never: 11:00, 12:00, 1:00.
    if (hour <= 12) return [{ ...w, hours: hour === 12 ? [12, 0, 24] : [hour, hour + 12], vague: !w.text.startsWith('0') }]
    return [{ ...w, hours: [hour] }]
  })
}

interface Axis {
  /** Height in the picture of midnight at the start of the day, and of one hour. */
  top: number
  hour: number
  first: number
  last: number
  x0: number
  x1: number
}

/** Finds the column of labels that are evenly spaced, hour by hour. */
function findAxis(words: Word[]): Axis | null {
  const labels = hourLabels(words).sort((a, b) => midY(a) - midY(b))
  let best: { label: HourLabel; hour: number }[] = []
  const aligned = (a: Word, b: Word) =>
    Math.min(Math.abs(a.x0 - b.x0), Math.abs(a.x1 - b.x1), Math.abs(midX(a) - midX(b))) < Math.max(tall(a), tall(b)) * 0.8
  for (const a of labels) {
    for (const b of labels) {
      if (midY(b) <= midY(a) || !aligned(a, b)) continue
      for (const from of a.hours) for (const to of b.hours) {
        const size = (midY(b) - midY(a)) / (to - from)
        if (!(size >= 14)) continue
        const seen = new Map<number, HourLabel>()
        for (const label of labels) {
          if (!aligned(a, label)) continue
          const hour = label.hours.find((h) => Math.abs(midY(label) - midY(a) - (h - from) * size) < size * 0.1)
          if (hour !== undefined && !seen.has(hour)) seen.set(hour, label)
        }
        if (seen.size > best.length) best = [...seen].map(([hour, label]) => ({ hour, label }))
      }
    }
  }
  if (best.length < 3) return null
  // 1:00 to 6:00 and nothing more may be night or afternoon, and a guess could call busy hours free.
  if (best.every((b) => b.label.vague) && Math.min(...best.map((b) => b.hour)) < 6 && Math.max(...best.map((b) => b.hour)) < 12) return null
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
  const [hours, heights] = [mean(best.map((b) => b.hour)), mean(best.map((b) => midY(b.label)))]
  const hour =
    best.reduce((sum, b) => sum + (b.hour - hours) * (midY(b.label) - heights), 0) /
    best.reduce((sum, b) => sum + (b.hour - hours) ** 2, 0)
  return {
    top: heights - hours * hour,
    hour,
    first: Math.min(...best.map((b) => b.hour)),
    last: Math.max(...best.map((b) => b.hour)),
    x0: Math.min(...best.map((b) => b.label.x0)),
    x1: Math.max(...best.map((b) => b.label.x1)),
  }
}

// ---- Dates across the top ----

const SEARCH_DAYS = 200

/** A date number read above a column, counted from the first day. */
interface DateRead {
  offset: number
  date: number
  word: Word
}

/** Words above the hours, with the column each one is over. */
function headingOf(words: Word[], columns: Strip[], top: number): { word: Word; offset: number }[] {
  return words.filter((w) => midY(w) < top).map((word) => ({ word, offset: columns.findIndex((c) => midX(word) >= c.x0 && midX(word) <= c.x1) }))
}

/** The date of the first column: the one that suits the numbers, weekdays and month best, then the nearest. */
function firstDate(words: Word[], columns: Strip[], top: number, near: Day): { day: Day; guessed: boolean; read: DateRead[] } | null {
  const heading = headingOf(words, columns, top)
  const months = new Set(heading.map((h) => monthOf(h.word.text)).filter((m) => m !== null))
  const years = new Set(heading.map((h) => yearOf(h.word.text)).filter((y) => y !== undefined).map(Number))
  const above = heading.filter((h) => h.offset >= 0)
  const numbers = above.flatMap(({ word, offset }): DateRead[] => {
    const date = dateNumber(word.text)
    return date === null ? [] : [{ word, offset, date }]
  })
  const named = above.flatMap(({ word, offset }) => {
    const name = weekdayOf(word.text)
    return name === null ? [] : [{ word, name, offset }]
  })
  let best: { day: Day; score: number; guessed: boolean; read: DateRead[] } | null = null
  for (const a of numbers) {
    const row = numbers.filter((n) => Math.abs(midY(n.word) - midY(a.word)) < tall(a.word) * 0.8)
    const labels = named.filter((n) => Math.abs(midY(n.word) - midY(a.word)) < tall(a.word) * 4)
    for (let day = near - SEARCH_DAYS; day <= near + SEARCH_DAYS; day++) {
      const read = row.filter((r) => dayOfMonth(day + r.offset) === r.date)
      const seen = new Set(read.map((r) => r.offset)).size
      const weekdays = labels.filter((n) => weekday(day + n.offset) === n.name).length
      // Two dates are enough when the weekdays agree with them.
      if (seen < 2 || seen + Math.min(weekdays, 2) < 3 || read.length < row.length * 0.6 || weekdays < labels.length * 0.6) continue
      const month = columns.some((_, i) => months.has(monthNumber(day + i)))
      const year = columns.some((_, i) => years.has(fromDay(day + i).getUTCFullYear()))
      const score = seen * 3 + weekdays * 2 + (month ? 4 : 0) + (year ? 2 : 0) - Math.abs(day - near) / 1000
      if (!best || score > best.score) best = { day, score, read, guessed: !month && weekdays < 2 }
    }
  }
  return best
}

/** The single date written above a day view, such as "Monday, 28 December 2026". */
function singleDate(words: Word[], above: number, near: Day): Day | null {
  const heading = words.filter((w) => midY(w) < above)
  const found = new Set<Day>()
  for (const w of heading) {
    const month = monthOf(w.text)
    if (month === null) continue
    const beside = heading
      .filter((o) => o !== w && Math.abs(midY(o) - midY(w)) < tall(w) * 0.6)
      .map((o) => ({ date: dateNumber(o.text), gap: Math.max(o.x0 - w.x1, w.x0 - o.x1) }))
      .filter((o) => o.date !== null && o.gap < tall(w) * 1.2)
    const year = Number(heading.map((o) => yearOf(o.text)).find((y) => y !== undefined))
    for (const { date } of beside) found.add(nearestYear(month, date!, near, year || undefined))
  }
  return found.size === 1 ? [...found][0]! : null
}

function nearestYear(month: number, date: number, near: Day, year?: number): Day {
  if (year) return toDay(year, month, date)
  const now = fromDay(near).getUTCFullYear()
  return [now - 1, now, now + 1].map((y) => toDay(y, month, date)).reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a))
}

// ---- Pixels ----

/** How far a pixel is compared on each side to tell a thin line from the edge of a shape. */
const LINE_REACH = 4

class Picture {
  readonly width: number
  readonly height: number
  private readonly data: Pixels['data']
  /** Buttons that float over the calendar. They hide what's under them. */
  private buttons: Rect[] = []
  constructor(pixels: Pixels) {
    this.width = pixels.width
    this.height = pixels.height
    this.data = pixels.data
  }

  private light(x: number, y: number): number {
    const p = (y * this.width + x) * 4
    return this.data[p]! * 0.3 + this.data[p + 1]! * 0.59 + this.data[p + 2]! * 0.11
  }

  /** Whether a thin line passes here: both sides are lighter, or both darker. */
  private isLine(x: number, y: number, dx: number, dy: number): boolean {
    const [ax, ay, bx, by] = [x - dx, y - dy, x + dx, y + dy]
    if (ax < 0 || ay < 0 || bx >= this.width || by >= this.height) return false
    const here = this.light(x, y)
    const [a, b] = [here - this.light(ax, ay), here - this.light(bx, by)]
    return Math.min(Math.abs(a), Math.abs(b)) >= 4 && a > 0 === b > 0
  }

  /** How much of a stretch is a thin line, from 0 to 1, allowing a pixel either way. */
  verticalLine(x: number, y0: number, y1: number): number {
    return this.lineShare(y0, y1, (y, off) => this.isLine(Math.round(x) + off, y, LINE_REACH, 0))
  }
  horizontalLine(y: number, x0: number, x1: number): number {
    return this.lineShare(x0, x1, (x, off) => this.isLine(x, Math.round(y) + off, 0, LINE_REACH))
  }
  private lineShare(from: number, to: number, test: (at: number, off: number) => boolean): number {
    let best = 0
    for (const off of [-1, 0, 1]) {
      let hits = 0
      let count = 0
      for (let at = Math.ceil(from); at < to; at += 2) {
        count++
        if (test(at, off)) hits++
      }
      best = Math.max(best, hits / (count || 1))
    }
    return best
  }

  /** The most common colour in an area, roughly. */
  background(x0: number, y0: number, x1: number, y1: number): [number, number, number] {
    const counts = new Map<number, number>()
    for (let y = Math.ceil(y0); y < y1; y += 5) {
      for (let x = Math.ceil(x0); x < x1; x += 5) {
        const p = (y * this.width + x) * 4
        const key = ((this.data[p]! >> 3) << 10) | ((this.data[p + 1]! >> 3) << 5) | (this.data[p + 2]! >> 3)
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
    const key = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0x7fff
    return [((key >> 10) & 31) * 8 + 4, ((key >> 5) & 31) * 8 + 4, (key & 31) * 8 + 4]
  }

  private isVivid(p: number, [r, g, b]: [number, number, number]): boolean {
    const [red, green, blue] = [this.data[p]!, this.data[p + 1]!, this.data[p + 2]!]
    return Math.max(red, green, blue) - Math.min(red, green, blue) >= 20 && Math.abs(red - r) + Math.abs(green - g) + Math.abs(blue - b) >= 28
  }

  private underButton(x: number, y: number): boolean {
    return this.buttons.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)
  }

  /**
   * Finds round buttons, such as the one that adds an event or goes back to today, and leaves them out from here on.
   * They are as tall as they are wide, in one flat colour, and much rounder than an event.
   */
  findButtons(top: number, ground: [number, number, number]): Rect[] {
    const { width, height, data } = this
    const side = Math.min(width, height)
    /** Which shape each pixel belongs to, counted from 1. */
    const shape = new Int32Array(width * height)
    let id = 0
    const found: Rect[] = []
    const step = Math.max(4, Math.round(side * 0.03))
    for (let sy = Math.max(0, Math.ceil(top)); sy < height; sy += step) {
      for (let sx = 0; sx < width; sx += step) {
        const seed = sy * width + sx
        if (shape[seed] || !this.isVivid(seed * 4, ground)) continue
        const alike = (i: number) => Math.abs(data[i * 4]! - data[seed * 4]!) + Math.abs(data[i * 4 + 1]! - data[seed * 4 + 1]!) + Math.abs(data[i * 4 + 2]! - data[seed * 4 + 2]!) < 40
        let [x0, y0, x1, y1] = [sx, sy, sx, sy]
        const filled = [seed]
        shape[seed] = ++id
        // The list grows while it is walked through.
        for (const i of filled) {
          const [x, y] = [i % width, Math.floor(i / width)]
          ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
          for (const [next, inside] of [[i - 1, x > 0], [i + 1, x < width - 1], [i - width, y > 0], [i + width, y < height - 1]] as const) {
            if (!inside || shape[next] || !alike(next)) continue
            shape[next] = id
            filled.push(next)
          }
        }
        const [w, h] = [x1 - x0 + 1, y1 - y0 + 1]
        if (Math.min(w, h) < side * 0.08 || Math.max(w, h) > side * 0.25 || Math.abs(w - h) > Math.max(w, h) * 0.08) continue
        const inset = Math.round(w * 0.07)
        const corners = [[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], [x0 + inset, y1 - inset], [x1 - inset, y1 - inset]] as const
        // What's left of the shape is mostly full, apart from its sign.
        if (corners.some(([x, y]) => shape[y * width + x] === id) || filled.length < w * h * 0.55) continue
        found.push({ x: x0 - 3, y: y0 - 3, w: w + 6, h: h + 6 })
      }
    }
    this.buttons = found
    return found
  }

  /** The share of a row, between two columns, that is coloured in. Greys are shading, not events. */
  coloured(y: number, x0: number, x1: number, ground: [number, number, number]): number {
    let hits = 0
    for (let x = x0; x < x1; x++) if (this.isVivid((y * this.width + x) * 4, ground) && !this.underButton(x, y)) hits++
    return hits / Math.max(1, x1 - x0)
  }

  /** The share of a row that stands out from the background as text does. Grid lines and shading don't. */
  ink(y: number, x0: number, x1: number, [r, g, b]: [number, number, number]): number {
    const ground = r * 0.3 + g * 0.59 + b * 0.11
    let hits = 0
    for (let x = x0; x < x1; x++) if (Math.abs(this.light(x, y) - ground) > 55 && !this.underButton(x, y)) hits++
    return hits / Math.max(1, x1 - x0)
  }
}

/** Moves the hours onto the lines drawn for them: some apps write a label beside its line, some below it. */
function alignHours(axis: Axis, picture: Picture, x0: number, x1: number): Axis {
  let best = { score: 0.15, shift: 0 }
  const reach = Math.round(axis.hour * 0.35)
  for (let shift = -reach; shift <= reach; shift++) {
    let sum = 0
    for (let h = axis.first; h <= axis.last; h++) sum += picture.horizontalLine(axis.top + h * axis.hour + shift, x0, x1)
    const score = sum / (axis.last - axis.first + 1) - (Math.abs(shift) / axis.hour) * 0.2
    if (score > best.score) best = { score, shift }
  }
  return { ...axis, top: axis.top + best.shift }
}

/** A stretch of the picture from left to right. */
interface Strip {
  x0: number
  x1: number
}
interface Column extends Strip {
  day: Day
}

/** Finds the days of a week from the evenly spaced lines between them, first day first. */
function findColumns(picture: Picture, axis: Axis): Strip[] {
  const [y0, y1] = [axis.top + axis.first * axis.hour, Math.min(picture.height, axis.top + axis.last * axis.hour)]
  const onLeft = (axis.x0 + axis.x1) / 2 < picture.width / 2
  const [from, to] = onLeft ? [axis.x1 + 1, picture.width] : [0, axis.x0 - 1]
  const lines: { x: number; share: number }[] = []
  for (let x = Math.ceil(from); x < to; x++) {
    const share = picture.verticalLine(x, y0, y1)
    if (share < 0.25) continue
    const last = lines.at(-1)
    if (!last || x - last.x > 6) lines.push({ x, share })
    else if (share > last.share) Object.assign(last, { x, share })
  }
  let best: { first: number; pitch: number; hits: number; steps: number } | null = null
  for (const a of lines) {
    for (const b of lines) {
      let pitch = b.x - a.x
      if (pitch < Math.max(30, (to - from) * 0.09)) continue
      let hits = 1
      let steps = 0
      // A fully booked day hides the line beside it, so one or two may be missing.
      for (let step = 1; step <= steps + 3; step++) {
        const next = lines.find((l) => Math.abs(l.x - a.x - step * pitch) <= Math.max(2, pitch * 0.03))
        if (!next) continue
        // Measuring from further away each time keeps rounding from adding up.
        pitch = (next.x - a.x) / step
        steps = step
        hits++
      }
      if (hits >= 3 && (!best || hits > best.hits)) best = { first: a.x, pitch, hits, steps }
    }
  }
  if (!best) return []
  const { first, pitch } = best
  const edges = Array.from({ length: best.steps + 1 }, (_, i) => first + i * pitch)
  // A day at the edge of the picture has no line on that side.
  if (Math.abs(to - edges.at(-1)! - pitch) < pitch * 0.08) edges.push(to)
  if (Math.abs(edges[0]! - from - pitch) < pitch * 0.08) edges.unshift(from)
  if (edges.length > WEEK_DAYS + 1) return []
  const strips = edges.slice(1).map((x, i) => ({ x0: Math.max(0, Math.round(edges[i]!) + 3), x1: Math.min(picture.width, Math.round(x) - 2) }))
  return onLeft ? strips : strips.reverse()
}

/**
 * Where the dates of a week should be, one box per day and line of text. Small numbers on their own
 * are easily missed in a whole page, so these are worth reading one by one.
 */
export function dateBoxes(words: Word[], pixels: Pixels): Rect[] {
  const axis = findAxis(words)
  if (!axis) return []
  const picture = new Picture(pixels)
  const columns = findColumns(picture, axis)
  if (columns.length < 2) return []
  const top = Math.floor(axis.top + axis.first * axis.hour)
  const ground = picture.background(columns[0]!.x0, 0, columns.at(-1)!.x1, top)
  const bands: [number, number][] = []
  for (let y = 0; y < top; y++) {
    const inked = columns.filter((c) => {
      const share = picture.ink(y, c.x0, c.x1, ground)
      return share > 0 && share < 0.9
    }).length
    if (inked < columns.length * 0.6) continue
    const last = bands.at(-1)
    if (last && y - last[1] <= 2) last[1] = y + 1
    else bands.push([y, y + 1])
  }
  const readable = bands.filter(([from, to]) => to - from >= 6).slice(-3)
  return readable.flatMap(([from, to]) => columns.map(({ x0, x1 }) => ({ x: x0, y: Math.max(0, from - 2), w: x1 - x0, h: to - from + 4 })))
}

// ---- Events ----

/** Events start and end on round times: quarters first, else five minutes. */
function roundTime(minutes: number): number {
  const quarter = Math.round(minutes / 15) * 15
  const rounded = Math.abs(minutes - quarter) <= 4 ? quarter : Math.round(minutes / 5) * 5
  return Math.max(0, Math.min(DAY_MINUTES, rounded))
}

/** Reads the coloured blocks of one day. `headingEnd` is where the dates above stop. */
function readColumn(column: Column, picture: Picture, axis: Axis, headingEnd: number, ground: [number, number, number]) {
  const yOf = (hour: number) => axis.top + hour * axis.hour
  const [top, bottom] = [yOf(axis.first), yOf(axis.last)]
  const end = Math.min(picture.height, Math.floor(yOf(axis.last + 1)))
  const minSize = Math.max(4, axis.hour * 0.12)
  const blocks: [number, number][] = []
  for (let y = Math.max(0, Math.ceil(headingEnd)); y < end; y++) {
    if (picture.coloured(y, column.x0, column.x1, ground) < 0.12) continue
    const last = blocks.at(-1)
    if (last && y - last[1] <= Math.max(3, axis.hour * 0.05)) last[1] = y + 1
    else blocks.push([y, y + 1])
  }
  const solid = blocks.filter(([from, to]) => to - from >= minSize)
  const timed = solid.filter(([, to]) => to > top + minSize)
  // A colour over the whole day may be a highlight, and one above the hours an all-day event.
  const covered = timed.some(([from, to]) => from <= top + 2 && to >= bottom - 2)
  // Grey and outlined events have no colour, but their text or edge still shows.
  const marks: { from: number; to: number; line: boolean }[] = []
  for (let y = Math.max(0, Math.ceil(top) + 3); y < Math.min(end, bottom - 3); y++) {
    if (timed.some(([from, to]) => y >= from - 3 && y <= to + 3)) continue
    const share = picture.ink(y, column.x0, column.x1, ground)
    const line = share > 0.9 || picture.coloured(y, column.x0, column.x1, ground) > 0.8
    if (share * (column.x1 - column.x0) < 2 && !line) continue
    const last = marks.at(-1)
    if (last && y - last.to <= 2) Object.assign(last, { to: y, line: last.line || line })
    else marks.push({ from: y, to: y, line })
  }
  // The line that shows the time now is thin, with a dot at its end.
  const stray = marks.some((m) => m.to - m.from >= 3 && !(m.line && m.to - m.from < axis.hour * 0.4))
  const minutes = (y: number) => roundTime(((y - axis.top) / axis.hour) * 60)
  const shifts = covered ? [] : timed.flatMap(([from, to]): Shift[] => {
    const [start, finish] = [minutes(from), minutes(to)]
    return finish > start ? [{ day: column.day, start, end: finish, event: true }] : []
  })
  return { shifts, unread: covered || stray || solid.length > timed.length }
}

/** Reads a week or a day drawn against the hours. Returns null when the picture isn't one. */
export function readCalendarView(words: Word[], pixels: Pixels, near: Day): CalendarView | null {
  const rough = findAxis(words)
  if (!rough) return null
  const picture = new Picture(pixels)
  const above = rough.top + rough.first * rough.hour
  const strips = findColumns(picture, rough)
  const dated = strips.length > 1 ? firstDate(words, strips, above, near) : null
  let columns: Column[]
  let headingEnd: number
  if (dated) {
    columns = strips.map((strip, i) => ({ ...strip, day: dated.day + i }))
    headingEnd = Math.max(...dated.read.map((r) => r.word.y1 + tall(r.word)))
  } else {
    // Several days whose dates can't be read mustn't pass for one.
    const day = strips.length > 1 ? null : singleDate(words, above, near)
    if (day === null) return null
    const onRight = rough.x0 > picture.width / 2
    columns = [{ day, x0: onRight ? 0 : Math.ceil(rough.x1 + 4), x1: onRight ? Math.floor(rough.x0 - 4) : picture.width }]
    headingEnd = Math.max(0, ...words.filter((w) => midY(w) < above - rough.hour * 0.1 && (monthOf(w.text) ?? weekdayOf(w.text)) !== null).map((w) => w.y1 + tall(w)))
  }
  const [left, right] = [Math.min(...columns.map((c) => c.x0)), Math.max(...columns.map((c) => c.x1))]
  const axis = alignHours(rough, picture, left, right)
  // Labels are sometimes missed at the top, but the lines beside them still show the hours.
  const isDrawn = (hour: number) => picture.horizontalLine(axis.top + hour * axis.hour, left, right) > 0.6
  while (axis.first > 0 && axis.top + (axis.first - 1) * axis.hour > headingEnd && isDrawn(axis.first - 1)) axis.first--
  const yOf = (hour: number) => axis.top + hour * axis.hour
  const ground = picture.background(left, yOf(axis.first), right, Math.min(picture.height, yOf(axis.last)))
  // The last hour has no label below it, only its line.
  const last = axis.last < 24 && picture.horizontalLine(yOf(axis.last + 1), left, right) > 0.4 ? axis.last + 1 : axis.last

  const buttons = picture.findButtons(Math.max(headingEnd, yOf(axis.first)), ground)

  const week: Week = { weekStart: columns[0]!.day, days: columns.length, shifts: [], unclear: [], hidden: [] }
  for (const column of columns) {
    const { shifts, unread } = readColumn(column, picture, axis, headingEnd, ground)
    week.shifts.push(...shifts)
    if (unread) week.unclear.push(column.day)
    if (axis.first > 0) week.hidden!.push({ day: column.day, start: 0, end: axis.first * 60 })
    for (const b of buttons) {
      // An event beside a button still shows. One under it may not.
      const covered = Math.min(column.x1, b.x + b.w) - Math.max(column.x0, b.x)
      const quarter = (y: number, round: (n: number) => number) => round(((y - axis.top) / axis.hour) * 4) * 15
      const [start, end] = [Math.max(axis.first * 60, quarter(b.y, Math.floor)), Math.min(last * 60, quarter(b.y + b.h, Math.ceil))]
      if (covered > (column.x1 - column.x0) * 0.5 && start < end) week.hidden!.push({ day: column.day, start, end })
    }
    if (last < 24) week.hidden!.push({ day: column.day, start: last * 60, end: DAY_MINUTES })
  }
  return { weeks: [week], guessedMonth: dated?.guessed ?? false }
}

// ---- Lists of events ----

const CLOCK = String.raw`(\d{1,2})(?:[:.]([0-5]\d))?\s*([ap]\.?m\.?)?`
const TIME_RANGE = new RegExp(String.raw`(?<![\d/])${CLOCK}\s*(?:[-–—]|to)\s*${CLOCK}(?![\d/])`, 'i')
const LONE_TIME = /(?<!\d)\d{1,2}(?::[0-5]\d|\s*[ap]\.?m\b)/i

function rangeIn(line: string): [number, number] | null {
  const m = TIME_RANGE.exec(line)
  // "3 - 4" could be anything, so ask for minutes or am/pm.
  if (!m || (!m[2] && !m[3] && !m[5] && !m[6])) return null
  const minutes = (h: string, min: string | undefined, half: string | undefined): number | null => {
    if (+h > 24 || (half && (+h < 1 || +h > 12))) return null
    return (half ? (+h % 12) + (/^p/i.test(half) ? 12 : 0) : +h % 24) * 60 + +(min ?? 0)
  }
  const end = minutes(m[4]!, m[5], m[6])
  let start = minutes(m[1]!, m[2], m[3] ?? m[6])
  if (start === null || end === null) return null
  // "11 - 1 PM" starts in the morning.
  if (!m[3] && m[6] && start >= end) start = (start + DAY_MINUTES / 2) % DAY_MINUTES
  return [start, end]
}

/** A date written with its month or weekday: "Mon 28 Dec", "December 28", "28 MON". */
function dateIn(line: string, near: Day): Day | null {
  const words = line.split(/[\s,]+/).filter(Boolean)
  for (let i = 0; i < words.length; i++) {
    const date = /^\d{1,2}(st|nd|rd|th)?\.?$/i.test(words[i]!) ? parseInt(words[i]!) : 0
    if (date < 1 || date > 31) continue
    const beside = [words[i - 1], words[i + 1]].filter((w) => w !== undefined)
    const month = beside.map(monthOf).find((m) => m !== null)
    if (month) return nearestYear(month, date, near, Number(yearOf(line)) || undefined)
    const name = beside.map(weekdayOf).find((d) => d !== null)
    if (name === undefined || name === null) continue
    let best: Day | null = null
    for (let day = near - SEARCH_DAYS; day <= near + SEARCH_DAYS; day++) {
      if (dayOfMonth(day) === date && weekday(day) === name && (best === null || Math.abs(day - near) < Math.abs(best - near))) best = day
    }
    if (best !== null) return best
  }
  return null
}

/**
 * Reads a calendar's list of events. A date that couldn't be read looks just like an empty day, so days
 * without events stay unread. So do the last day, which may go on below the picture, and a day with
 * loose times or times out of order, which may hold the events of a date that was missed.
 */
export function readEventList(text: string, near: Day): Week[] | null {
  const shifts: Shift[] = []
  const settled = new Map<Day, boolean>()
  let day: Day | null = null
  for (const line of text.split('\n')) {
    const dated = dateIn(line, near)
    const name = weekdayOf(line.trim().split(/\s+/)[0]!)
    if (dated !== null) day = dated
    else if (day !== null && name !== null && name !== weekday(day)) {
      // A weekday without a readable number still starts a new day.
      day += (name - weekday(day) + WEEK_DAYS) % WEEK_DAYS
      settled.set(day, false)
    }
    if (day === null) continue
    if (!settled.has(day)) settled.set(day, true)
    const range = rangeIn(line)
    if (range) {
      const before = shifts.at(-1)
      if (before?.day === day && range[0] < before.start) settled.set(day, false)
      shifts.push({ ...makeShift(day, ...range), event: true })
    } else if (LONE_TIME.test(line) || /\ball[ -]?day\b/i.test(line)) settled.set(day, false)
  }
  if (!shifts.length) return null
  const days = [...settled.keys()].sort((a, b) => a - b)
  const [first, last] = [days[0]!, days.at(-1)!]
  // Dates far apart mean one was misread.
  if (last - first > 60) return null
  const unread = dayRange(first, last - first + 1).filter((d) => d === last || !settled.get(d) || !shifts.some((s) => s.day === d))
  const weeks: Week[] = []
  for (let start = first; start <= last; start += WEEK_DAYS) {
    const end = Math.min(last, start + WEEK_DAYS - 1)
    const within = (d: Day) => d >= start && d <= end
    weeks.push({ weekStart: start, days: end - start + 1, shifts: uniqueShifts(shifts.filter((s) => within(s.day))), unclear: unread.filter(within) })
  }
  return weeks
}
