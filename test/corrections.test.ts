import { describe, expect, it } from 'vitest'
import { correctionsIn, moveCorrection, movedBy, readCorrected, type Correction } from '../src/corrections.ts'
import { gather, weeksOf, type Reading } from '../src/gather.ts'
import { makeShift, toDay, uniqueShifts, type Shift } from '../src/schedule.ts'
import { shiftWeek, type Week } from '../src/weeks.ts'

const sunday = toDay(2026, 12, 27)
const at = (day: number, from: number, to: number) => makeShift(sunday + day, from * 60, to * 60)
const blank = (more: Partial<Week> = {}): Week => ({ weekStart: sunday, days: 7, shifts: [], unclear: [], ...more })

// Dana is on Sunday, and on Monday without hours. Dina is on Tuesday, and on Sunday too. Rob is on Sunday, like Dana.
const says: Record<string, Partial<Week>> = {
  Dana: { shifts: [at(0, 9, 17)], unclear: [sunday + 1] },
  Dina: { shifts: [at(2, 9, 17)] },
  Rob: { shifts: [at(0, 9, 17), at(3, 9, 17)], unclear: [sunday + 1] },
}
const second = blank({ weekStart: sunday + 7 })
const table = (names: string[]): Week[] =>
  names.length ? [blank({ shifts: uniqueShifts(names.flatMap((n) => says[n]!.shifts ?? [])), unclear: [...new Set(names.flatMap((n) => says[n]!.unclear ?? []))] }), second] : []
const readers = { all: table, tables: table }

/** Corrects what `from` says, then picks other names one after another. */
function pick(from: string[], fix: (weeks: Week[]) => Week[] | void, ...then: string[][]) {
  let names = from
  let weeks = structuredClone(table(from))
  weeks = fix(weeks) ?? weeks
  let asleep: Correction[] = []
  for (const next of then) {
    ;({ weeks, asleep } = readCorrected(readers, next, [...correctionsIn(table(names), weeks, names), ...asleep]))
    names = next
  }
  return { weeks, shifts: weeks.flatMap((w) => w.shifts) as Shift[], unclear: weeks.flatMap((w) => w.unclear.map((day) => day - sunday)) }
}
const change = ([week]: Week[]) => void (week!.shifts = [at(0, 10, 17)])

describe('another spelling', () => {
  it('keeps changed, removed and typed shifts', () => {
    expect(pick(['Dana'], change, ['Dana', 'Dina']).shifts).toEqual([at(0, 10, 17), at(2, 9, 17)])
    expect(pick(['Dana'], ([w]) => void (w!.shifts = []), ['Dana', 'Dina']).shifts).toEqual([at(2, 9, 17)])
    expect(pick(['Dana'], ([w]) => void w!.shifts.push(at(4, 18, 22)), ['Dana', 'Dina']).shifts).toEqual([at(0, 9, 17), at(2, 9, 17), at(4, 18, 22)])
  })
  it('keeps a day that was settled, and a week that was removed', () => {
    const settled = pick(['Dana'], ([w]) => void (w!.unclear = []), ['Dana', 'Dina'])
    expect(settled.unclear).toEqual([])
    expect(pick(['Dana'], ([w]) => [w!], ['Dana', 'Dina']).weeks.map((w) => w.weekStart)).toEqual([sunday])
  })
  it('changes nothing when nothing was corrected', () => {
    expect(pick(['Dana'], () => {}, ['Dana', 'Dina']).weeks).toEqual(table(['Dana', 'Dina']))
  })
  it('keeps corrections through several names, and forgets one that was undone', () => {
    expect(pick(['Dana'], change, ['Dana', 'Dina'], ['Dana', 'Dina', 'Rob'], ['Dana']).shifts).toEqual([at(0, 10, 17)])
    const undone = readCorrected(readers, ['Dana', 'Dina'], correctionsIn(table(['Dana']), table(['Dana']), ['Dana']))
    expect(undone).toEqual({ weeks: table(['Dana', 'Dina']), asleep: [] })
  })
})

describe('another person', () => {
  it('leaves their hours alone', () => {
    for (const steps of [[[], ['Rob']], [['Rob']]]) {
      expect(pick(['Dana'], change, ...steps).shifts).toEqual(says.Rob!.shifts)
      expect(pick(['Dana'], ([w]) => void (w!.shifts = []), ...steps).shifts).toEqual(says.Rob!.shifts)
      expect(pick(['Dana'], ([w]) => void w!.shifts.push(at(4, 18, 22)), ...steps).shifts).toEqual(says.Rob!.shifts)
      expect(pick(['Dana'], ([w]) => void (w!.unclear = []), ...steps).unclear).toEqual([1])
      expect(pick(['Dana'], ([w]) => [w!], ...steps).weeks).toHaveLength(2)
    }
  })
  it('gives corrections back with the name they were made for', () => {
    expect(pick(['Dana'], change, [], ['Dana']).shifts).toEqual([at(0, 10, 17)])
    expect(pick(['Dana'], change, ['Rob'], ['Dana']).shifts).toEqual([at(0, 10, 17)])
    expect(pick(['Dana'], ([w]) => [w!], [], ['Dana']).weeks).toHaveLength(1)
  })
  it('never hides what a name added later says', () => {
    expect(pick(['Dana'], change, ['Dana', 'Rob']).shifts).toEqual([at(0, 9, 17), at(0, 10, 17), at(3, 9, 17)])
    expect(pick(['Dana'], ([w]) => void (w!.shifts = []), ['Dana', 'Rob']).shifts).toEqual(says.Rob!.shifts)
    expect(pick(['Dana'], ([w]) => void (w!.unclear = []), ['Dana', 'Rob']).unclear).toEqual([1])
  })
})

it('keeps corrections to a screenshot of their own, whichever name is picked in a rota', () => {
  const hidden = [{ day: sunday + 5, start: 1200, end: 1440 }]
  const own: Reading = { readOn: sunday, names: [], weeks: [blank({ shifts: [at(5, 9, 12)], hidden })], moved: 0 }
  const rows = [['27/12/26', '28/12/26', '29/12/26'], ['Rob\n09:00-15:00', 'Maya\n09:00-15:00', 'Maya\n09:00-15:00']]
  const rota: Reading = { readOn: sunday, names: ['Rob', 'Maya'], weeks: [], moved: 0, table: { text: rows, digits: rows } }
  const tables = (names: string[]) => weeksOf(rota, names, 1)
  const all = (names: string[]) => gather([tables(names), weeksOf(own, names, 2)])
  const mine = structuredClone(all([]))
  mine[0]!.shifts = []
  delete mine[0]!.hidden
  const { weeks } = readCorrected({ all, tables }, ['Rob'], correctionsIn(all([]), mine, []))
  expect(weeks.flatMap((w) => w.shifts)).toEqual([at(0, 9, 15)])
  expect(weeks.flatMap((w) => w.hidden ?? [])).toEqual([])
})

describe('dates that were moved', () => {
  const read = table(['Dana'])
  it('are found from the saved weeks', () => {
    expect(movedBy(read, read)).toBe(0)
    expect(movedBy(read, read.map((w) => shiftWeek(w, 14)))).toBe(14)
    expect(movedBy(read, [second])).toBe(0)
    expect(movedBy(read, [])).toBeNull()
    expect(movedBy([read[0]!], [blank({ days: 9 })])).toBeNull()
  })
  it('take the waiting corrections with them', () => {
    const [c] = correctionsIn(read, [blank({ shifts: [at(0, 10, 17)], unclear: [sunday + 1] }), second], ['Dana'])
    expect(moveCorrection(c!, 7)).toMatchObject({ day: sunday + 7, was: at(7, 9, 17), now: at(7, 10, 17) })
  })
})
