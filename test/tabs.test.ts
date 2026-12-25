import { afterEach, describe, expect, it, vi } from 'vitest'
import { endsNextDay, makeShift, toDay } from '../src/schedule.ts'
import { changedElsewhere, clear, emptyPerson, load, save, type Person } from '../src/store.ts'
import { follow, mergeRows } from '../src/tabs.ts'

const sunday = toDay(2026, 12, 27)
const person = (name: string, start?: number): Person => ({
  ...emptyPerson(name),
  weeks: start === undefined ? [] : [{ weekStart: sunday, days: 7, shifts: [makeShift(sunday, start * 60, (start + 8) * 60)], unclear: [] }],
})
const [tamar, gil, noa] = [person('Tamar', 8), person('Gil', 9), person('Noa', 10)]

describe('following people between tabs', () => {
  it('finds people who moved, and misses those who were removed', () => {
    expect(follow([tamar, gil, noa], [noa, tamar])).toEqual([1, undefined, 0])
  })
  it('knows a renamed person by their schedule', () => {
    expect(follow([tamar, gil], [person('Tami', 8), gil])).toEqual([0, 1])
  })
  it('never takes someone else for a removed person', () => {
    expect(follow([tamar, person('Gil')], [tamar, person('Noa')])).toEqual([0, undefined])
    expect(follow([tamar, person('Gil', 8)], [person('Gil', 8), noa])).toEqual([undefined, 0])
  })
})

describe('a list of people edited in two tabs', () => {
  it('keeps what was typed and adds who is new', () => {
    const rows = [{ name: 'Tami', from: 0 }, { name: 'Gil', from: 1 }, { name: 'Dan' }]
    expect(mergeRows(rows, [tamar, gil], [gil, tamar, noa])).toEqual([
      { name: 'Tami', from: 1 }, { name: 'Gil', from: 0 }, { name: 'Dan' }, { name: 'Noa', from: 2 },
    ])
  })
  it('joins the same name typed in both', () => {
    expect(mergeRows([{ name: 'Tamar', from: 0 }, { name: 'noa ' }], [tamar], [tamar, noa])).toEqual([{ name: 'Tamar', from: 0 }, { name: 'noa ', from: 1 }])
  })
  it('leaves out people removed in either', () => {
    expect(mergeRows([{ name: 'Tamar', from: 0 }, { name: 'Noa', from: 2 }], [tamar, gil, noa], [tamar, gil])).toEqual([{ name: 'Tamar', from: 0 }, { name: '' }])
  })
})

describe('noticing another tab', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('tells its own changes from others', () => {
    let stored: string | null = null
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      removeItem: () => { stored = null },
      setItem: (_: string, value: string) => { stored = value },
    })
    const state = load()
    expect(changedElsewhere()).toBe(false)
    save(state)
    expect(changedElsewhere()).toBe(false)
    stored = JSON.stringify({ people: [tamar, gil] })
    expect(changedElsewhere()).toBe(true)
    expect(load().people).toEqual([tamar, gil])
    expect(changedElsewhere()).toBe(false)
    clear()
    expect(changedElsewhere()).toBe(false)
  })
})

describe('shifts past midnight', () => {
  it('counts only those that go on after it', () => {
    expect([[22, 6], [18, 17], [9, 9], [16, 24], [16, 0], [9, 17]].map(([from, to]) => endsNextDay(makeShift(sunday, from! * 60, to! * 60))))
      .toEqual([true, true, true, false, false, false])
  })
})
