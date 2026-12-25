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

export function clock(minutes: number): string {
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function parseClock(value: string): number | null {
  const m = /^(\d{1,2}):(\d\d)$/.exec(value)
  return m && +m[1]! < 24 && +m[2]! < 60 ? +m[1]! * 60 + +m[2]! : null
}

export const sortShifts = (shifts: Shift[]): Shift[] =>
  shifts.toSorted((a, b) => a.day - b.day || a.start - b.start || a.end - b.end)

export const sameShift = (a: Shift, b: Shift): boolean => a.day === b.day && a.start === b.start && a.end === b.end

/** Drops exact repeats, which happen when a screenshot shows the same shift twice. */
export const uniqueShifts = (shifts: Shift[]): Shift[] =>
  sortShifts(shifts).filter((s, i, all) => i === 0 || !sameShift(s, all[i - 1]!))
