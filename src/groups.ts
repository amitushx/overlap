/**
 * Rules for several groups that share people. The open group's people are in `people`, and those who are only in
 * other groups wait in `others`, so everyone has one schedule wherever they are. With one group, `groups` is empty
 * until a second is made.
 */
import type { Liking } from './overlap.ts'
import type { Person, State } from './store.ts'

export interface Group {
  id: number
  /** Empty when it goes by its people. */
  name: string
  liking: Liking
  /** The people in it by id, in order. */
  members: number[]
}

const nextId = (ids: (number | undefined)[]) => Math.max(0, ...ids.map((id) => id ?? 0)) + 1
export const allPeople = (state: State): Person[] => [...state.people, ...state.others]
export const hasGroups = (state: State): boolean => state.groups.length > 1
export const openGroup = (state: State): Group | undefined => state.groups.find((g) => g.id === state.open)

/** Writes what changed in the open group into the list of groups. */
export function keepOpen(state: State): void {
  for (const person of allPeople(state)) person.id ??= nextId(allPeople(state).map((p) => p.id))
  const group = openGroup(state)
  const members = state.people.map((p) => p.id!)
  if (group) Object.assign(group, { members, liking: state.liking })
  else {
    state.open = nextId(state.groups.map((g) => g.id))
    state.groups.push({ id: state.open, name: '', liking: state.liking, members })
  }
}

export function switchTo(state: State, id: number): void {
  keepOpen(state)
  const group = state.groups.find((g) => g.id === id)
  if (!group) return
  const all = allPeople(state)
  state.open = id
  state.liking = group.liking
  state.people = group.members.flatMap((member) => all.filter((p) => p.id === member))
  state.others = all.filter((p) => !state.people.includes(p))
}

/** Makes a group of people from other groups and new ones, and opens it. */
export function addGroup(state: State, people: Person[], name: string): void {
  keepOpen(state)
  state.others.push(...people.filter((p) => !allPeople(state).includes(p)))
  keepOpen(state)
  const id = nextId(state.groups.map((g) => g.id))
  state.groups.push({ id, name, liking: 'evening', members: people.map((p) => p.id!) })
  switchTo(state, id)
}

/** The groups a person is in, besides the open one. */
export const elsewhere = (state: State, person: Person): Group[] =>
  person.id === undefined ? [] : state.groups.filter((g) => g.id !== state.open && g.members.includes(person.id!))

/** Changes who is in the open group. Those who leave stay only if they are in another. */
export function setPeople(state: State, people: Person[]): void {
  const same = (person: Person) => people.some((p) => p === person || (p.id !== undefined && p.id === person.id))
  state.others = allPeople(state).filter((p) => !same(p) && elsewhere(state, p).length > 0)
  state.people = people
}

/** Deletes the open group with the people who are in no other, and opens the one next to it. */
export function removeGroup(state: State): void {
  keepOpen(state)
  const at = state.groups.findIndex((g) => g.id === state.open)
  const next = state.groups[at + 1] ?? state.groups[at - 1]
  if (!next) return
  const gone = state.people.filter((p) => !elsewhere(state, p).length)
  switchTo(state, next.id)
  state.groups.splice(at, 1)
  state.others = state.others.filter((p) => !gone.includes(p))
}

/** Someone who is only in other groups, by name. */
export const findOther = (state: State, name: string): Person | undefined =>
  state.others.find((p) => p.name && p.name.toLowerCase() === name.trim().toLowerCase())

/** Leaves out what a version from before groups may have lost: people who are gone, and groups left without them. */
export function repair(state: State): void {
  if (!state.groups.length) return
  keepOpen(state)
  const ids = allPeople(state).map((p) => p.id)
  for (const group of state.groups) group.members = group.members.filter((id) => ids.includes(id))
  state.groups = state.groups.filter((g) => g.id === state.open || g.members.length > 1)
}
