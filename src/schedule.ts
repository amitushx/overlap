/** A calendar day as a count of days since 1970-01-01. Wall-clock only, so no time zones or DST. */
export type Day = number

export interface Shift {
  day: Day
  /** Minutes after midnight on `day`. `end` passes 1440 when the shift runs past midnight. */
  start: number
  end: number
  /** Set when it came from a calendar rather than a work schedule. */
  event?: true
}

export const DAY_MINUTES = 1440

export const toDay = (y: number, m: number, d: number): Day => Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
export const fromDay = (day: Day): Date => new Date(day * 86_400_000)
/** 0 is Sunday. */
export const weekday = (day: Day): number => fromDay(day).getUTCDay()
export const sundayOf = (day: Day): Day => day - weekday(day)

export function today(): Day {
  const now = new Date()
  return toDay(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export const dayToIso = (day: Day): string => fromDay(day).toISOString().slice(0, 10)
export function isoToDay(iso: string): Day | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso)
  return m ? toDay(+m[1]!, +m[2]!, +m[3]!) : null
}

export function makeShift(day: Day, start: number, end: number): Shift {
  return { day, start, end: end <= start ? end + DAY_MINUTES : end }
}

/** Whether a shift goes on after midnight, rather than ending at it. */
export const endsNextDay = (shift: Shift): boolean => shift.end > DAY_MINUTES
/** Longer than this overnight is more likely a wrong hour than a shift. */
export const LONG_SHIFT = 16 * 60

export function clock(minutes: number): string {
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export const sortShifts = (shifts: Shift[]): Shift[] =>
  shifts.toSorted((a, b) => a.day - b.day || a.start - b.start || a.end - b.end)

export const sameShift = (a: Shift, b: Shift): boolean => a.day === b.day && a.start === b.start && a.end === b.end

/** Drops exact repeats, which happen when a screenshot shows the same shift twice. */
export const uniqueShifts = (shifts: Shift[]): Shift[] =>
  sortShifts(shifts).filter((s, i, all) => i === 0 || !sameShift(s, all[i - 1]!))

/** A time as people type it: 9, 930, 0930, 9:30 or 9.30. */
export function typedTime(text: string): number | null {
  const [, h, m] = /^\s*(\d{1,2})(?:\s*[:.,]?\s*(\d{2}))?\s*$/.exec(text) ?? []
  if (h === undefined) return null
  const [hour, minute] = [Number(h), Number(m ?? 0)]
  if (hour === 24 && minute === 0) return 0
  return hour < 24 && minute < 60 ? hour * 60 + minute : null
}

const dayFromUtc = (year: number, month: number, date: number): Day => Date.UTC(year, month, date) / 86_400_000

export function monthStart(day: Day): Day {
  const date = fromDay(day)
  return dayFromUtc(date.getUTCFullYear(), date.getUTCMonth(), 1)
}

/** Six whole weeks around the month of a day, so every month is as tall. */
export const monthDays = (day: Day): Day[] => Array.from({ length: 42 }, (_, i) => sundayOf(monthStart(day)) + i)

/** The same date in the month after or before, or that month's last day when it is shorter. */
export function nextMonth(day: Day, by: 1 | -1): Day {
  const date = fromDay(day)
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth() + by]
  return Math.min(dayFromUtc(year, month, date.getUTCDate()), dayFromUtc(year, month + 1, 0))
}
