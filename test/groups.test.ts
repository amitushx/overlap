import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addGroup, elsewhere, findOther, hasGroups, removeGroup, setPeople, switchTo } from '../src/groups.ts'
import { makeShift, toDay } from '../src/schedule.ts'
import { emptyPerson, emptyState, load, save, type Person, type State } from '../src/store.ts'

const sunday = toDay(2026, 12, 27)
const person = (name: string, more: Partial<Person> = {}): Person => ({
  ...emptyPerson(name), weeks: [{ weekStart: sunday, days: 7, shifts: [makeShift(sunday, 540, 1020)], unclear: [] }], ...more,
})
const names = (people: Person[]) => people.map((p) => p.name)
/** Maya with Rob, then a crew of Maya, Dana and Tom, which is open. */
function two(): State {
  const state = { ...emptyState(), people: [person('Maya'), person('Rob')] }
  addGroup(state, [state.people[0]!, person('Dana'), person('Tom')], 'Crew')
  return state
}

let stored: string | null = null
let limit = Infinity
beforeEach(() => {
  stored = null
  limit = Infinity
  vi.stubGlobal('localStorage', {
    getItem: () => stored,
    setItem: (_: string, value: string) => {
      if (value.length > limit) throw new Error('full')
      stored = value
    },
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('groups', () => {
  it('change nothing for someone with one group', () => {
    const state = { ...emptyState(), people: [person('Maya'), person('Rob')] }
    save(state)
    expect([hasGroups(state), state.groups, state.people[0]!.id]).toEqual([false, [], undefined])
  })
  it('open one at a time', () => {
    const state = two()
    expect([names(state.people), names(state.others), state.groups.length]).toEqual([['Maya', 'Dana', 'Tom'], ['Rob'], 2])
    switchTo(state, 1)
    expect([names(state.people), names(state.others)]).toEqual([['Maya', 'Rob'], ['Dana', 'Tom']])
  })
  it('share one schedule for each person', () => {
    const state = two()
    // The app replaces a person when their schedule is saved.
    state.people[0] = { ...state.people[0]!, name: 'Maya L', weeks: [] }
    switchTo(state, 1)
    expect(state.people[0]).toMatchObject({ name: 'Maya L', weeks: [] })
    expect(elsewhere(state, state.people[0]!).map((g) => g.name)).toEqual(['Crew'])
    expect(elsewhere(state, state.people[1]!)).toEqual([])
  })
  it('have their own meeting hours', () => {
    const state = two()
    state.liking = 'morning'
    switchTo(state, 1)
    expect(state.liking).toBe('evening')
    switchTo(state, 2)
    expect(state.liking).toBe('morning')
  })
})

describe('changing who is in a group', () => {
  it('keeps someone who is still in another, and lets the rest go', () => {
    const state = two()
    setPeople(state, state.people.slice(1, 2).concat(findOther(state, 'rob ')!))
    expect([names(state.people), names(state.others)]).toEqual([['Dana', 'Rob'], ['Maya']])
    switchTo(state, 1)
    expect([names(state.people), names(state.others)]).toEqual([['Maya', 'Rob'], ['Dana']])
  })
  it('knows someone whose name changed', () => {
    const state = two()
    setPeople(state, state.people.map((p) => ({ ...p, name: `${p.name}!` })))
    expect([names(state.people), names(state.others)]).toEqual([['Maya!', 'Dana!', 'Tom!'], ['Rob']])
  })
})

describe('deleting a group', () => {
  it('takes only the people who are in no other', () => {
    const state = two()
    removeGroup(state)
    expect([names(state.people), names(state.others), state.groups.length, state.open]).toEqual([['Maya', 'Rob'], [], 1, 1])
    removeGroup(state)
    expect(names(state.people)).toEqual(['Maya', 'Rob'])
  })
  it('never gives a new group the people of a deleted one', () => {
    const state = two()
    switchTo(state, 1)
    addGroup(state, [person('Lior'), person('Gal')], '')
    switchTo(state, 2)
    removeGroup(state)
    expect(names(state.people)).toEqual(['Lior', 'Gal'])
    expect(new Set([...state.people, ...state.others].map((p) => p.id)).size).toBe(4)
  })
})

describe('saving groups', () => {
  it('brings everything back', () => {
    const state = two()
    save(state)
    expect(load()).toEqual(state)
  })
  it('stores a picture once for people in different groups, and gives it up when storage is full', () => {
    const state = two()
    const shot = { id: 1, readOn: sunday, image: 'x'.repeat(1000), picked: [] }
    for (const p of [state.people[1]!, state.others[0]!]) Object.assign(p, { shots: [shot], weeks: [{ ...p.weeks[0]!, shot: 1 }] })
    save(state)
    expect(stored!.split('x'.repeat(1000))).toHaveLength(2)
    expect(load().others[0]!.shots[0]!.image).toHaveLength(1000)
    limit = stored!.length - 500
    expect(save(state)).toBe(true)
    expect([load().others[0]!.shots[0]!.image, load().others[0]!.weeks.length]).toEqual([undefined, 1])
  })
  it('opens what an older version saved, which knows only the open group', () => {
    const state = two()
    save(state)
    const older = JSON.parse(stored!)
    older.people = [older.people[1], { name: 'Lior', weeks: [], shots: [] }]
    stored = JSON.stringify(older)
    const opened = load()
    expect(names(opened.people)).toEqual(['Dana', 'Lior'])
    expect(opened.groups).toHaveLength(1)
    expect(new Set([...opened.people, ...opened.others].map((p) => p.id)).size).toBe(3)
  })
})
