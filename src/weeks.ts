/** Rules for schedules that cover several weeks. */
import { sundayOf, uniqueShifts, weekday, type Day, type Shift } from './schedule.ts'

export const WEEK_DAYS = 7

/** Up to seven days in a row that a schedule covers. Days outside it are unknown, not free. */
export interface Week {
  weekStart: Day
  days: number
  shifts: Shift[]
  /** Days with work whose hours could not be read, until the user settles them. */
  unclear: Day[]
  /** Hours outside a screenshot, which nothing is known about. */
  hidden?: Shift[]
  /** The screenshot it was read from, if any. */
  shot?: number
  /** Set once another schedule was added to this week: the screenshots of the earlier ones. */
  alsoFrom?: number[]
}

export const shotsOf = (week: Week): number[] => [...(week.shot === undefined ? [] : [week.shot]), ...(week.alsoFrom ?? [])]

export const covers = (week: Week, day: Day): boolean => day >= week.weekStart && day < week.weekStart + week.days
export const middleOf = (week: Week): Day => week.weekStart + Math.floor((week.days - 1) / 2)
export const dayRange = (start: Day, days: number): Day[] => Array.from({ length: days }, (_, i) => start + i)
export const daysOf = (week: Week): Day[] => dayRange(week.weekStart, week.days)
/** The same week on other dates. */
export const shiftWeek = (week: Week, by: number): Week => ({
  ...week,
  weekStart: week.weekStart + by,
  shifts: week.shifts.map((s) => ({ ...s, day: s.day + by })),
  unclear: week.unclear.map((day) => day + by),
  ...(week.hidden && { hidden: week.hidden.map((s) => ({ ...s, day: s.day + by })) }),
})
export const sortWeeks = (weeks: Week[]): Week[] => weeks.toSorted((a, b) => a.weekStart - b.weekStart)

/** The part of a week between two days, both included. */
const cut = (week: Week, from: Day, to: Day): Week => ({
  ...week,
  weekStart: from,
  days: to - from + 1,
  shifts: week.shifts.filter((s) => s.day >= from && s.day <= to),
  unclear: week.unclear.filter((d) => d >= from && d <= to),
  ...(week.hidden && { hidden: week.hidden.filter((s) => s.day >= from && s.day <= to) }),
})

/** Sunday to Saturday weeks. A week without shifts is left out: it may be missing, not free. */
export function weeksFromShifts(shifts: Shift[]): Week[] {
  return [...new Set(shifts.map((s) => sundayOf(s.day)))]
    .sort((a, b) => a - b)
    .map((start) => cut({ weekStart: start, days: WEEK_DAYS, shifts, unclear: [] }, start, start + WEEK_DAYS - 1))
}

/** Splits a table running from `first` to `last`. A short table still counts as one whole week. */
export function weeksFromTable(first: Day, last: Day, shifts: Shift[], unclear: Day[]): Week[] {
  const weeks: Week[] = []
  for (let start = first; start <= last; start += WEEK_DAYS) {
    const end = start === first ? start + WEEK_DAYS - 1 : Math.min(last, start + WEEK_DAYS - 1)
    weeks.push(cut({ weekStart: start, days: WEEK_DAYS, shifts, unclear }, start, end))
  }
  return weeks
}

/** The parts of weeks around the days that are left out. */
export const withoutDays = (weeks: Week[], leaveOut: (day: Day) => boolean): Week[] =>
  weeks.flatMap((week) => {
    const days = daysOf(week).filter((day) => !leaveOut(day))
    if (days.length === week.days) return [week]
    const starts = days.filter((day) => !days.includes(day - 1))
    const ends = days.filter((day) => !days.includes(day + 1))
    return starts.map((start, i) => cut(week, start, ends[i]!))
  })

/** Puts weeks into a schedule. They replace the days they cover and leave every other day alone. */
export const mergeWeeks = (saved: Week[], added: Week[]): Week[] =>
  sortWeeks([...withoutDays(saved, (day) => isKnown(added, day)), ...added])

/** Hours that are hidden in both of two schedules for the same day. */
const hiddenInBoth = (a: Shift[], b: Shift[]): Shift[] =>
  a.flatMap((x) => b.flatMap((y) => {
    const [start, end] = [Math.max(x.start, y.start), Math.min(x.end, y.end)]
    return x.day === y.day && start < end ? [{ day: x.day, start, end }] : []
  }))

/**
 * Adds weeks to a schedule and keeps what was there, without repeating the same hours.
 * A day stays unread if either says so: the new hours may not be the missing ones.
 */
export function combineWeeks(saved: Week[], added: Week[]): Week[] {
  const combined = added.map((week) => {
    const before = saved.filter((w) => daysOf(w).some((day) => covers(week, day)))
    if (!before.length) return week
    // Hours stay hidden only while nothing added so far shows them.
    const isNew = (day: Day) => !isKnown(before, day)
    const hidden = week.hidden ?? []
    const stillHidden = [...hidden.filter((s) => isNew(s.day)), ...hiddenInBoth(hidden, before.flatMap((w) => w.hidden ?? []))]
    return {
      ...week,
      ...(week.hidden && { hidden: stillHidden }),
      shifts: uniqueShifts([...before.flatMap((w) => w.shifts).filter((s) => covers(week, s.day)), ...week.shifts]),
      unclear: [...new Set([...week.unclear, ...before.flatMap((w) => w.unclear).filter((day) => covers(week, day))])].sort((a, b) => a - b),
      alsoFrom: [...new Set([...(week.alsoFrom ?? []), ...before.flatMap(shotsOf)])].filter((id) => id !== week.shot),
    }
  })
  return mergeWeeks(saved, combined)
}

export const isKnown = (weeks: Week[], day: Day): boolean => weeks.some((w) => covers(w, day))

/** The days of a page that every schedule covers. */
export const sharedDays = (everyone: Week[][], page: Day): Day[] =>
  dayRange(page, WEEK_DAYS).filter((day) => everyone.every((weeks) => isKnown(weeks, day)))

/**
 * First day of each week worth showing. Weeks start on the day the schedules start on,
 * or on Sunday when they disagree.
 */
export function pageStarts(everyone: Week[][]): Day[] {
  const all = everyone.flat()
  const whole = all.filter((w) => w.days === WEEK_DAYS)
  const firstDays = new Set((whole.length ? whole : all).map((w) => weekday(w.weekStart)))
  const first = firstDays.size === 1 ? [...firstDays][0]! : 0
  const shared = all.flatMap(daysOf).filter((day) => everyone.every((weeks) => isKnown(weeks, day)))
  const pages = [...all.map(middleOf), ...shared].map((day) => day - ((weekday(day) - first + WEEK_DAYS) % WEEK_DAYS))
  return [...new Set(pages)].sort((x, y) => x - y)
}

/** Which week to open for a day, given the day after each one: its own, else the next, else the latest. */
export function indexFor(ends: Day[], day: Day): number {
  const i = ends.findIndex((end) => day < end)
  return i < 0 ? ends.length - 1 : i
}
