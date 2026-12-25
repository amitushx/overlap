/** Everything the app remembers, kept in this browser's localStorage. */
import { parseTable, type TableText } from './parse.ts'
import type { Day, Shift } from './schedule.ts'

export interface Schedule {
  weekStart: Day
  shifts: Shift[]
  /** Days with work whose hours could not be read, until the user settles them. */
  unclear: Day[]
  image?: string
  /** OCR result of a table, kept so a different name can be picked later. */
  table?: TableText
}

export interface Person {
  name: string
  schedule: Schedule | null
}

export interface State {
  people: [Person, Person]
  minLength: number
  buffer: number
}

const KEY = 'overlap:v1'

export const emptyState = (): State => ({
  people: [
    { name: '', schedule: null },
    { name: '', schedule: null },
  ],
  minLength: 120,
  buffer: 30,
})

/**
 * Schedules saved before 0.1.1 did not record their unread days, so read them from the table again.
 * Days where the user has since added a shift are settled.
 */
export function findUnclear(schedule: Omit<Schedule, 'unclear'>, name: string): Day[] {
  const week = schedule.table && parseTable(schedule.table, [name], schedule.weekStart)
  if (!week) return []
  // The user may have corrected the week, which moves every day with it.
  const moved = schedule.weekStart - week.weekStart
  const countOn = (shifts: Shift[], day: Day) => shifts.filter((s) => s.day === day).length
  return week.unclear
    .filter((day) => countOn(schedule.shifts, day + moved) <= countOn(week.shifts, day))
    .map((day) => day + moved)
}

export function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    if (saved?.people?.length !== 2) return emptyState()
    for (const { name, schedule } of saved.people) if (schedule) schedule.unclear ??= findUnclear(schedule, name)
    return { ...emptyState(), ...saved }
  } catch {
    return emptyState()
  }
}

/** Returns false when the browser refused to store it, for example because storage is full. */
export function save(state: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}
