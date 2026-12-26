/** Finds and ranks the times when everyone is free. */
import type { DayPart } from './text.ts'
import { DAY_MINUTES, type Day, type Shift } from './schedule.ts'
import { sharedDays, type Week } from './weeks.ts'

/** The part of the day people like to meet in. */
export type Liking = 'any' | 'morning' | 'afternoon' | 'evening'

export interface Options {
  /** Shortest meeting worth suggesting, in minutes. */
  minLength: number
  /** Time kept clear on each side of a shift for travel, in minutes. */
  buffer: number
  /** Puts these hours first, without leaving out the others. */
  liking: Liking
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

/** A time that suits everyone but one person. */
export interface NearMiss extends Window {
  /** Position of the person who is busy. */
  without: number
}

export const DAY_START = 9 * 60
export const DAY_END = DAY_MINUTES
export const EVENING_START = 18 * 60
/** After a shift that ends in the small hours, leave time to sleep. */
const REST = 8 * 60
const LATE_UNTIL = 6 * 60

/** What each part of the day covers. */
export const LIKED: Record<Exclude<Liking, 'any'>, Span> = {
  morning: [DAY_START, 12 * 60],
  afternoon: [12 * 60, EVENING_START],
  evening: [EVENING_START, 23 * 60],
}

/** For people who like evenings, hours count more the closer they are to a proper one together. */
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

/** Hours of `day` that a screenshot didn't show. */
export const hiddenSpans = (weeks: Week[], day: Day): Span[] =>
  weeks.flatMap((w) => w.hidden ?? []).filter((s) => s.day === day).map((s): Span => [s.start, s.end])

/** The part of `day` that can't be suggested: work, events and hidden hours. */
export function takenSpans(weeks: Week[], day: Day, buffer: number): Span[] {
  // Shifts of other weeks count too: a Saturday night shift reaches into Sunday.
  return [...busySpans(weeks.flatMap((w) => w.shifts), day, buffer), ...hiddenSpans(weeks, day)]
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

const within = (start: number, end: number, [from, to]: Span) => Math.max(0, Math.min(end, to) - Math.max(start, from))

function score(start: number, end: number, liking: Liking): number {
  if (liking === 'any') return end - start
  if (liking === 'evening') return VALUE.reduce((sum, v) => sum + within(start, end, [v.from, v.to]) * v.perMinute, 0)
  // Any more of the liked hours wins. The whole length only settles a tie.
  return within(start, end, LIKED[liking]) * DAY_MINUTES + end - start
}

/** Whether a time has enough of the liked hours to meet in them. After 23:00 is still evening. */
export function suits({ start, end }: Pick<Window, 'start' | 'end'>, { liking, minLength }: Pick<Options, 'liking' | 'minLength'>): boolean {
  if (liking === 'any') return true
  const [from, to] = LIKED[liking]
  return within(start, end, [from, liking === 'evening' ? DAY_END : to]) >= Math.min(minLength, 120)
}

/** Someone works this day but the hours are unknown, so it can't be suggested. */
export const isUnclear = (weeks: Week[], day: Day): boolean => weeks.some((w) => w.unclear.includes(day))

function earliest(day: Day, now: Options['now']): number {
  if (!now || day > now.day) return 0
  return day < now.day ? Infinity : Math.ceil(now.minute / 15) * 15
}

const byScore = (x: Window, y: Window) => y.score - x.score || x.day - y.day

/** Shared free windows of `group` in the week starting on `page`, on days known for `everyone`. */
function windowsFor(group: Week[][], everyone: Week[][], page: Day, options: Options): Window[] {
  return sharedDays(everyone, page)
    .filter((day) => !everyone.some((weeks) => isUnclear(weeks, day)))
    .flatMap((day) =>
      freeSpans([...group.flatMap((weeks) => takenSpans(weeks, day, options.buffer)), ...everyone.flatMap((weeks) => hiddenSpans(weeks, day))])
        .map(([start, end]): Span => [Math.max(start, earliest(day, options.now)), end])
        .filter(([start, end]) => end - start >= options.minLength)
        .map(([start, end]) => ({ day, start, end, score: score(start, end, options.liking) })),
    )
}

/** Times when everyone is free in the week starting on `page`, best first. */
export const rankWindows = (everyone: Week[][], page: Day, options: Options): Window[] =>
  windowsFor(everyone, everyone, page, options).sort(byScore)

/**
 * Times in a group of three or more that suit everyone but one, best first. Leaves out any that
 * overlap a time for everyone, and days when someone's hours are unknown rather than busy.
 */
export function nearMisses(everyone: Week[][], page: Day, options: Options): NearMiss[] {
  if (everyone.length < 3) return []
  const shared = rankWindows(everyone, page, options)
  return everyone
    .flatMap((_, without) =>
      windowsFor(everyone.toSpliced(without, 1), everyone, page, options).map((w) => ({ ...w, without })),
    )
    .filter((w) => !shared.some((s) => s.day === w.day && s.start < w.end && w.start < s.end))
    .sort(byScore)
}

/** Splits the day wherever the number of free people changes. */
export function freeCounts(busy: Span[][]): { span: Span; count: number }[] {
  const inside = busy.flat(2).filter((minute) => minute > DAY_START && minute < DAY_END)
  const edges = [...new Set([DAY_START, ...inside, DAY_END])].sort((a, b) => a - b)
  const parts: { span: Span; count: number }[] = []
  edges.slice(0, -1).forEach((start, i) => {
    const end = edges[i + 1]!
    const count = busy.filter((spans) => !spans.some(([from, to]) => from < end && start < to)).length
    const last = parts.at(-1)
    if (last?.count === count) last.span[1] = end
    else parts.push({ span: [start, end], count })
  })
  return parts
}

/** A long time goes by the part of it people like, so a free morning and afternoon is a morning to those who asked for one. */
export function describeWindow({ start, end }: Pick<Window, 'start' | 'end'>, liking: Liking): DayPart {
  if (start <= 10 * 60 && end >= 23 * 60) return 'all day'
  if ((liking === 'morning' || liking === 'afternoon') && within(start, end, LIKED[liking]) >= 120) return liking
  if (end - Math.max(start, EVENING_START) >= 120) return start >= 21 * 60 ? 'late evening' : 'evening'
  if (start >= 20 * 60) return 'late evening'
  if (start >= 12 * 60) return 'afternoon'
  return end <= 13 * 60 ? 'morning' : 'daytime'
}
