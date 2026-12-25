/** Finds and ranks the times when two people are both free. */
import { DAY_MINUTES, type Day, type Shift } from './schedule.ts'

export interface Week {
  weekStart: Day
  shifts: Shift[]
  /** Days with work whose hours could not be read. */
  unclear?: Day[]
}

export interface Options {
  /** Shortest meeting worth suggesting, in minutes. */
  minLength: number
  /** Time kept clear on each side of a shift for travel, in minutes. */
  buffer: number
  /** Leaves out anything before this moment. */
  now?: { day: Day; minute: number }
}

/** Minutes after midnight on some day. */
export type Span = [start: number, end: number]

export interface Window {
  day: Day
  start: number
  end: number
  score: number
}

export const WEEK_DAYS = 7
export const DAY_START = 9 * 60
export const DAY_END = DAY_MINUTES
export const EVENING_START = 18 * 60
/** After a shift that ends in the small hours, leave time to sleep. */
const REST = 8 * 60
const LATE_UNTIL = 6 * 60

/** Hours count more the closer they are to a proper evening together. */
const VALUE: { from: number; to: number; perMinute: number }[] = [
  { from: DAY_START, to: 12 * 60, perMinute: 0.5 },
  { from: 12 * 60, to: EVENING_START, perMinute: 1 },
  { from: EVENING_START, to: 23 * 60, perMinute: 4 },
  { from: 23 * 60, to: DAY_END, perMinute: 1 },
]

/** The part of `day` this person can't meet, including travel and sleep. */
export function busySpans(shifts: Shift[], day: Day, buffer: number): Span[] {
  const spans: Span[] = []
  for (const s of shifts) {
    const offset = (s.day - day) * DAY_MINUTES
    const endClock = s.end % DAY_MINUTES
    const endsLate = s.end >= DAY_MINUTES && endClock > 0 && endClock <= LATE_UNTIL
    const start = offset + s.start - buffer
    const end = offset + s.end + (endsLate ? Math.max(REST, buffer) : buffer)
    if (end > 0 && start < DAY_MINUTES) spans.push([Math.max(0, start), Math.min(DAY_MINUTES, end)])
  }
  return spans.sort((a, b) => a[0] - b[0])
}

export function freeSpans(busy: Span[], from = DAY_START, to = DAY_END): Span[] {
  const free: Span[] = []
  let cursor = from
  for (const [start, end] of busy.toSorted((a, b) => a[0] - b[0])) {
    if (start > cursor) free.push([cursor, Math.min(start, to)])
    cursor = Math.max(cursor, end)
    if (cursor >= to) break
  }
  if (cursor < to) free.push([cursor, to])
  return free
}

function score(start: number, end: number): number {
  return VALUE.reduce(
    (sum, v) => sum + Math.max(0, Math.min(end, v.to) - Math.max(start, v.from)) * v.perMinute,
    0,
  )
}

/** Days both schedules cover. A day missing from one of them is unknown, not free. */
export function sharedDays(a: Week, b: Week): Day[] {
  const from = Math.max(a.weekStart, b.weekStart)
  const to = Math.min(a.weekStart, b.weekStart) + WEEK_DAYS
  return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i)
}

/** Someone works this day but the hours are unknown, so it can't be suggested. */
export const isUnclear = (week: Week, day: Day): boolean => week.unclear?.includes(day) ?? false

function earliest(day: Day, now: Options['now']): number {
  if (!now || day > now.day) return 0
  return day < now.day ? Infinity : Math.ceil(now.minute / 15) * 15
}

/** Shared free windows, best first. */
export function rankWindows(a: Week, b: Week, options: Options): Window[] {
  return sharedDays(a, b)
    .filter((day) => !isUnclear(a, day) && !isUnclear(b, day))
    .flatMap((day) =>
      freeSpans([...busySpans(a.shifts, day, options.buffer), ...busySpans(b.shifts, day, options.buffer)])
        .map(([start, end]): Span => [Math.max(start, earliest(day, options.now)), end])
        .filter(([start, end]) => end - start >= options.minLength)
        .map(([start, end]) => ({ day, start, end, score: score(start, end) })),
    )
    .sort((x, y) => y.score - x.score || x.day - y.day)
}

export function describeWindow({ start, end }: Pick<Window, 'start' | 'end'>): string {
  if (start <= 10 * 60 && end >= 23 * 60) return 'all day'
  if (end - Math.max(start, EVENING_START) >= 120) return start >= 21 * 60 ? 'late evening' : 'evening'
  if (start >= 20 * 60) return 'late evening'
  if (start >= 12 * 60) return 'afternoon'
  return end <= 13 * 60 ? 'morning' : 'daytime'
}
