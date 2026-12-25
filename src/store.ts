/** Everything the app remembers, kept in this browser's localStorage. */
import type { TableText } from './parse.ts'
import type { Day, Shift } from './schedule.ts'

export interface Schedule {
  weekStart: Day
  shifts: Shift[]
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

export function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null
    return saved?.people?.length === 2 ? { ...emptyState(), ...saved } : emptyState()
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
