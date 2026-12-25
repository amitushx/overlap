/** Rules for when another tab changed the people while this one was open. */
import type { Person } from './store.ts'

/** A line in the list of people. `from` is the saved person it stands for, by position. */
export interface Row {
  name: string
  from?: number
}

const fold = (name: string) => name.trim().toLowerCase()

/**
 * Where each person is now, or undefined when they were removed. People are told apart by name.
 * Someone who was renamed is known by their schedule.
 */
export function follow(before: Person[], after: Person[]): (number | undefined)[] {
  const isNew = (person: Person) => !person.name || !before.some((b) => fold(b.name) === fold(person.name))
  return before.map(({ name, weeks }) => {
    let at = name ? after.findIndex((a) => fold(a.name) === fold(name)) : -1
    if (at < 0 && weeks.length) {
      const schedule = JSON.stringify(weeks)
      at = after.findIndex((a) => isNew(a) && JSON.stringify(a.weeks) === schedule)
    }
    return at < 0 ? undefined : at
  })
}

/** Keeps what was typed in the list of people, and takes in what the other tab changed. */
export function mergeRows(rows: Row[], before: Person[], after: Person[]): Row[] {
  const places = follow(before, after)
  const merged = rows.flatMap(({ name, from }): Row[] => {
    const to = from === undefined ? undefined : places[from]
    const typed = from === undefined || name !== before[from]!.name
    if (to !== undefined) return [{ name: typed ? name : after[to]!.name, from: to }]
    return typed && name.trim() ? [{ name }] : []
  })
  after.forEach((person, at) => {
    // Someone left out here was removed on purpose, unless they are new.
    if (!person.name || places.includes(at)) return
    const same = merged.find((row) => row.from === undefined && fold(row.name) === fold(person.name))
    if (same) same.from = at
    else merged.push({ name: person.name, from: at })
  })
  while (merged.length < 2) merged.push({ name: '' })
  return merged
}
