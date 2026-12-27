/** Everything the app remembers, kept in this browser's localStorage. */
import { allPeople, keepOpen, repair, type Group } from './groups.ts'
import { newest } from './news.ts'
import type { Liking } from './overlap.ts'
import { parseTable, sameName, tableNames, type TableText } from './parse.ts'
import type { Day, Shift } from './schedule.ts'
import type { Language } from './text.ts'
import { shotsOf, WEEK_DAYS, type Week } from './weeks.ts'

/** A screenshot some weeks were read from. */
export interface Shot {
  id: number
  /** The day it was read, which decides the year of dates written without one. */
  readOn: Day
  image?: string
  /** OCR result of a table, kept so a different name can be picked later. */
  table?: TableText
  picked: string[]
}

export interface Person {
  /** Tells which groups they are in. Missing until there is a second group. */
  id?: number
  name: string
  /** In date order, never overlapping. */
  weeks: Week[]
  shots: Shot[]
  /** What their shifts are called in a calendar, when the user chose a name. */
  calendarName?: string
}

export interface State {
  /** Everyone in the open group: between two and `MAX_PEOPLE`. */
  people: Person[]
  /** People who are only in other groups. */
  others: Person[]
  /** Every group, the open one too, or none while there is only one. `groups.ts` keeps them. */
  groups: Group[]
  /** The id of the open group. */
  open: number
  minLength: number
  buffer: number
  /** Of the open group. Evenings when it was saved before 0.19.0, which is how times were ranked then. */
  liking: Liking
  /** Chosen by the user. Without it, the browser's language decides. */
  language?: Language
  /** The newest version whose news was opened. Missing when it was saved before 0.17.0. */
  seenNews?: string
}

export const KEY = 'overlap:v1'
/** What was stored when this tab last read or wrote it. */
let seen: string | null = null

export const MAX_PEOPLE = 6
export const emptyPerson = (name = ''): Person => ({ name, weeks: [], shots: [] })
/** Nothing is news to someone who is new. */
export const emptyState = (): State => ({ people: [emptyPerson(), emptyPerson()], others: [], groups: [], open: 1, minLength: 120, buffer: 30, liking: 'evening', seenNews: newest })

/** How a person was saved before 0.2.0: one week, and before 0.1.1 without its unread days. */
export interface OldPerson {
  name: string
  schedule: { weekStart: Day; shifts: Shift[]; unclear?: Day[]; image?: string; table?: TableText } | null
}

/** Reads the table again for its unread days. Days where the user has since added a shift are settled. */
function findUnclear({ name, schedule }: OldPerson): Day[] {
  const week = schedule?.table && parseTable(schedule.table, [name], schedule.weekStart)?.[0]
  if (!week) return []
  // The user may have corrected the week, which moves every day with it.
  const moved = schedule.weekStart - week.weekStart
  const countOn = (shifts: Shift[], day: Day) => shifts.filter((s) => s.day === day).length
  return week.unclear
    .filter((day) => countOn(schedule.shifts, day + moved) <= countOn(week.shifts, day))
    .map((day) => day + moved)
}

export function upgrade(person: Person | OldPerson): Person {
  if ('weeks' in person) return person
  const { name, schedule } = person
  if (!schedule) return emptyPerson(name)
  const { weekStart, shifts, image, table } = schedule
  const week: Week = { weekStart, days: WEEK_DAYS, shifts, unclear: schedule.unclear ?? findUnclear(person) }
  if (!image && !table) return { name, weeks: [week], shots: [] }
  const picked = table ? tableNames(table, weekStart).filter((n) => sameName(n, name)) : []
  return { name, weeks: [{ ...week, shot: 1 }], shots: [{ id: 1, readOn: weekStart, image, table, picked }] }
}

/** A picture several people were added from is stored once. The others say whose it is: a person and a screenshot. */
type StoredShot = Shot & { imageOf?: [who: number, shot: number] }

function shareImages(people: Person[]): Person[] {
  const first = new Map<string, [number, number]>()
  return people.map((person, who) => ({
    ...person,
    shots: person.shots.map((shot): StoredShot => {
      if (!shot.image) return shot
      const { image, ...rest } = shot
      const imageOf = first.get(image)
      if (imageOf) return { ...rest, imageOf }
      first.set(image, [who, shot.id])
      return shot
    }),
  }))
}

function findImages(people: Person[]): Person[] {
  return people.map((person) => ({
    ...person,
    shots: person.shots.map((shot: StoredShot) => {
      if (!shot.imageOf) return shot
      const { imageOf: [who, id], ...rest } = shot
      const image = people[who]?.shots.find((s) => s.id === id)?.image
      return image ? { ...rest, image } : rest
    }),
  }))
}

export function load(): State {
  try {
    seen = localStorage.getItem(KEY)
    const saved = JSON.parse(seen ?? 'null')
    if (!Array.isArray(saved?.people) || saved.people.length < 2) return emptyState()
    const state: State = { ...emptyState(), seenNews: undefined, ...saved }
    const everyone = findImages([...saved.people.map(upgrade), ...state.others])
    state.people = everyone.slice(0, saved.people.length)
    state.others = everyone.slice(saved.people.length)
    repair(state)
    return state
  } catch {
    return emptyState()
  }
}

/** Whether another tab has saved or deleted something since. */
export function changedElsewhere(): boolean {
  try {
    return localStorage.getItem(KEY) !== seen
  } catch {
    return false
  }
}

/** Deletes everything the app has stored. Returns false when the browser refused. */
export function clear(): boolean {
  try {
    localStorage.removeItem(KEY)
    seen = null
    return true
  } catch {
    return false
  }
}

/** The picture whose weeks are furthest in the past, wherever it is used. */
function oldestImage(people: Person[]): string | undefined {
  const lastDay = (person: Person, shot: Shot) =>
    Math.max(...person.weeks.filter((w) => shotsOf(w).includes(shot.id)).map((w) => w.weekStart))
  const last = new Map<string, Day>()
  for (const person of people) {
    for (const shot of person.shots) {
      if (shot.image) last.set(shot.image, Math.max(last.get(shot.image) ?? -Infinity, lastDay(person, shot)))
    }
  }
  return [...last].sort(([, a], [, b]) => a - b)[0]?.[0]
}

/**
 * When storage is full, gives up the oldest screenshots to keep every shift.
 * Returns false when the browser still refused.
 */
export function save(state: State): boolean {
  if (state.groups.length) keepOpen(state)
  const everyone = structuredClone(allPeople(state))
  const count = state.people.length
  for (;;) {
    try {
      const shared = shareImages(everyone)
      const text = JSON.stringify({ ...state, people: shared.slice(0, count), others: shared.slice(count) })
      localStorage.setItem(KEY, text)
      seen = text
      state.people = everyone.slice(0, count)
      state.others = everyone.slice(count)
      return true
    } catch {
      const oldest = oldestImage(everyone)
      if (!oldest) return false
      for (const shot of everyone.flatMap((p) => p.shots)) if (shot.image === oldest) delete shot.image
    }
  }
}
