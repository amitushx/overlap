/** Rules for keeping what someone corrected when a screenshot is read again for other names. */
import { namesAmong } from './gather.ts'
import { sameShift, uniqueShifts, type Day, type Shift } from './schedule.ts'
import { covers, daysOf, isKnown, shiftWeek, withoutDays, type Week } from './weeks.ts'

/** Something the user changed on a day. */
export interface Correction {
  /** Hours of a shift changed, unread hours were settled, hidden ones marked as free, or the day's week was removed. */
  kind: 'shift' | 'settled' | 'revealed' | 'dropped'
  /** The names that were picked then. */
  names: string[]
  day: Day
  /** What the screenshot says about a shift. Missing when the user added it. */
  was?: Shift | undefined
  /** What the user made of it. Missing when it was removed. */
  now?: Shift | undefined
}

const shiftsOn = (weeks: Week[], day: Day): Shift[] => weeks.flatMap((w) => w.shifts).filter((s) => s.day === day)
const without = (shifts: Shift[], others: Shift[]) => shifts.filter((s) => !others.some((other) => sameShift(s, other)))
const isUnread = (weeks: Week[], day: Day) => weeks.some((w) => w.unclear.includes(day))
const isHidden = (weeks: Week[], day: Day) => weeks.some((w) => w.hidden?.some((s) => s.day === day))

/** What the user changed in `mine` since the screenshots were `read` for `names`. */
export function correctionsIn(read: Week[], mine: Week[], names: string[]): Correction[] {
  return read.flatMap(daysOf).flatMap((day): Correction[] => {
    const about = { names, day }
    if (!isKnown(mine, day)) return [{ ...about, kind: 'dropped' }]
    const [before, after] = [shiftsOn(read, day), shiftsOn(mine, day)]
    const [gone, added] = [without(before, after), without(after, before)]
    return [
      ...Array.from({ length: Math.max(gone.length, added.length) }, (_, i): Correction => ({ ...about, kind: 'shift', was: gone[i], now: added[i] })),
      ...(isUnread(read, day) && !isUnread(mine, day) ? [{ ...about, kind: 'settled' as const }] : []),
      ...(isHidden(read, day) && !isHidden(mine, day) ? [{ ...about, kind: 'revealed' as const }] : []),
    ]
  })
}

/** What the screenshots say for some names: all of them, or only the tables, which say something else for each name. */
interface Readers {
  all: (names: string[]) => Week[]
  tables: (names: string[]) => Week[]
}

/**
 * Reads the screenshots for `names` and corrects what they say. A correction belongs to what it corrected: one
 * made for another name waits in `asleep`, for when that name is picked again. What a new name says is never
 * changed or hidden by a correction made before it was picked.
 */
export function readCorrected({ all, tables }: Readers, names: string[], corrections: Correction[]): { weeks: Week[]; asleep: Correction[] } {
  const weeks = structuredClone(all(names))
  const asleep: Correction[] = []
  const dropped: Correction[] = []
  for (const c of corrections) {
    const week = weeks.find((w) => covers(w, c.day))
    const known = namesAmong(names, c.names)
    /** What was only typed, or removed whole, goes with the names. Without any, it is someone's own screenshot. */
    const theirs = !names.length || !c.names.length || known.length > 0
    const others = names.filter((name) => !known.includes(name))
    const newlySaid = others.length ? tables(others) : []
    const add = (shift: Shift) => (week!.shifts = uniqueShifts([...week!.shifts, { ...shift }]))
    if (!week) asleep.push(c)
    else if (c.kind === 'dropped') (theirs ? dropped : asleep).push(c)
    else if (c.kind === 'settled') {
      if (isUnread([week], c.day) && !isUnread(newlySaid, c.day)) week.unclear = week.unclear.filter((day) => day !== c.day)
      else asleep.push(c)
    } else if (c.kind === 'revealed') {
      if (isHidden([week], c.day)) week.hidden = week.hidden!.filter((s) => s.day !== c.day)
      else asleep.push(c)
    } else if (!c.was) {
      if (theirs && c.now) add(c.now)
      else asleep.push(c)
    } else {
      const { was, now } = c
      const isThere = week.shifts.some((s) => sameShift(s, was))
      const saidAgain = shiftsOn(newlySaid, c.day).some((s) => sameShift(s, was))
      if (isThere && !saidAgain) {
        week.shifts = without(week.shifts, [was])
        if (now) add(now)
      } else if (isThere && theirs && now) {
        // Both are shown while the other name is picked. After that, only the corrected one.
        add(now)
        asleep.push({ ...c, now: undefined })
      } else asleep.push(c)
    }
  }
  const left = withoutDays(weeks, (day) => dropped.some((c) => c.day === day))
  // Something has to be left to look at.
  return left.length || !weeks.length ? { weeks: left, asleep } : { weeks, asleep: [...asleep, ...dropped] }
}

/** The same correction on another date. */
export function moveCorrection(c: Correction, by: number): Correction {
  const move = (shift: Shift | undefined) => shift && { ...shift, day: shift.day + by }
  return { ...c, day: c.day + by, was: move(c.was), now: move(c.now) }
}

/** How far the user moved the weeks of a screenshot from the dates in it, or null when they don't match. */
export function movedBy(read: Week[], mine: Week[]): number | null {
  const [first] = mine
  if (!first) return null
  const steps = [0, ...read.map((w) => first.weekStart - w.weekStart)].sort((a, b) => Math.abs(a) - Math.abs(b))
  return steps.find((by) => {
    const moved = read.map((w) => shiftWeek(w, by))
    return mine.flatMap(daysOf).every((day) => isKnown(moved, day))
  }) ?? null
}
