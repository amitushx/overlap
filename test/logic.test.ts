import { describe, expect, it } from 'vitest'
import { detectGrid } from '../src/grid.ts'
import { busySpans, describeWindow, rankWindows, sharedDays } from '../src/overlap.ts'
import { parseList, parseTable, sameName, tableNames, type TableText } from '../src/parse.ts'
import { findUnclear } from '../src/store.ts'
import { clock, dayToIso, toDay } from '../src/schedule.ts'

const near = toDay(2026, 12, 25)
const sunday = toDay(2026, 12, 27)
const show = (shifts: { day: number; start: number; end: number }[]) =>
  shifts.map((s) => `${dayToIso(s.day)} ${clock(s.start)}-${clock(s.end)}`)

describe('list screenshots', () => {
  it('pairs each date with the hours under it', () => {
    const week = parseList('22:29\n27/12/26\n28/12/26 ,2\n: 19:00-03:00 21\n01/01/27 ,1\n12:00-21:00', near)!
    expect(show(week.shifts)).toEqual(['2026-12-28 19:00-03:00', '2027-01-01 12:00-21:00'])
    expect(week.weekStart).toBe(sunday)
  })
  it('ignores digits OCR invents after a date or time', () => {
    expect(show(parseList('28/12/262\n: 19:00-03:0021', near)!.shifts)).toEqual(['2026-12-28 19:00-03:00'])
  })
  it('gives up when there are no hours', () => expect(parseList('22:29\n28/12/26', near)).toBeNull())
})

describe('table screenshots', () => {
  const ltr: TableText = {
    text: [['Hall', 'Sun', 'Mon', 'Tue', 'Wed'], ['1', 'Tamar', 'Gil', 'Tamar + Gil', 'Tamar'], ['Desk 9.00', 'x', 'Tamar', 'x', 'Tamar']],
    digits: [['', '27/12', '28/12', '9/12', '30/12'], ['1', '10:30-13:30', '09:00-12:00', '17:00-00:10', ''], ['9.00-15.00', '', '', '', '11:00']],
  }
  it('reads shifts, side-column hours, late starts and cells without hours', () => {
    const week = parseTable(ltr, ['tamar'], near)!
    expect(show(week.shifts)).toEqual([
      '2026-12-27 10:30-13:30',
      '2026-12-28 09:00-15:00',
      '2026-12-29 17:00-00:10', // its header was misread as 9/12
      '2026-12-30 11:00-15:00',
    ])
    expect(week.unclear.map(dayToIso)).toEqual(['2026-12-30'])
  })
  it('keeps an edge column whose slash was misread', () => {
    const digits = ltr.digits.with(0, ['', '27112', '28/12', '29/12', '30/12'])
    expect(parseTable({ ...ltr, digits }, ['Tamar'], near)).toEqual(parseTable(ltr, ['Tamar'], near))
  })
  it('needs a row of dates', () => {
    expect(parseTable({ text: ltr.text.slice(1), digits: ltr.digits.slice(1) }, ['Tamar'], near)).toBeNull()
  })
  it('lists people but not weekday headers', () => expect(tableNames(ltr, near).slice(0, 2)).toEqual(['Tamar', 'Gil']))
  it('reads right-to-left columns', () => {
    const rtl: TableText = {
      text: ltr.text.map((r) => r.toReversed()),
      digits: ltr.digits.map((r) => r.toReversed()),
    }
    expect(parseTable(rtl, ['Tamar'], near)).toEqual(parseTable(ltr, ['Tamar'], near))
  })
})

describe('unread days in schedules saved before 0.1.1', () => {
  const table: TableText = {
    text: [['', 'Sun', 'Mon', 'Tue'], ['1', 'Tamar', 'Tamar', 'Gil']],
    digits: [['', '27/12', '28/12', '29/12'], ['1', '', '09:00-12:00', '']],
  }
  const { weekStart, shifts } = parseTable(table, ['Tamar'], near)!
  it('finds them again', () => expect(findUnclear({ weekStart, shifts, table }, 'Tamar')).toEqual([sunday]))
  it('skips a day the user has filled in', () => {
    const filled = [{ day: sunday, start: 540, end: 1020 }, ...shifts]
    expect(findUnclear({ weekStart, shifts: filled, table }, 'Tamar')).toEqual([])
  })
  it('follows a corrected week', () => {
    const moved = shifts.map((s) => ({ ...s, day: s.day + 7 }))
    expect(findUnclear({ weekStart: weekStart + 7, shifts: moved, table }, 'Tamar')).toEqual([sunday + 7])
  })
  it('has none without a table', () => expect(findUnclear({ weekStart, shifts }, 'Tamar')).toEqual([]))
})

describe('names', () => {
  it('forgives final-letter mixups', () => expect(sameName('איתן', 'איתו')).toBe(true))
  it('keeps similar names apart', () => {
    expect(sameName('תמר', 'תמי')).toBe(false)
    expect(sameName('דורי', 'דודי')).toBe(false)
  })
  it('keeps longer full names apart', () => expect(sameName('גלעד', 'גלעד לוי')).toBe(false))
})

describe('ranking', () => {
  const options = { minLength: 120, buffer: 30 }
  const week = (...shifts: [number, number, number][]) => ({
    weekStart: sunday,
    shifts: shifts.map(([d, s, e]) => ({ day: sunday + d, start: s * 60, end: e * 60 })),
  })
  it('puts a shared evening ahead of a longer daytime', () => {
    const everyOther = [2, 3, 4, 5, 6].map((d) => [d, 0, 24] as [number, number, number])
    const best = rankWindows(week([0, 18, 24], ...everyOther), week([1, 9, 17], ...everyOther), options)
    expect(best.map((w) => [w.day - sunday, w.start / 60, w.end / 60])).toEqual([[1, 17.5, 23.5], [0, 9, 17.5]])
  })
  it('leaves out times that have passed', () => {
    const now = { day: sunday + 6, minute: 14 * 60 + 5 }
    const left = rankWindows(week(), week(), { ...options, now })
    expect(left.map((w) => [w.day - sunday, w.start])).toEqual([[6, 14 * 60 + 15]])
  })
  it('leaves time to sleep after a night shift', () => {
    expect(busySpans([{ day: sunday, start: 19 * 60, end: 27 * 60 }], sunday + 1, 30)).toEqual([[0, 11 * 60]])
  })
  it('treats a shift ending at midnight as a normal end', () => {
    expect(busySpans([{ day: sunday, start: 960, end: 1440 }], sunday + 1, 30)).toEqual([[0, 30]])
  })
  it('only compares days both schedules cover', () => {
    expect(sharedDays(week(), { weekStart: sunday + 5, shifts: [] })).toEqual([sunday + 5, sunday + 6])
    expect(sharedDays(week(), { weekStart: sunday + 7, shifts: [] })).toEqual([])
  })
  it('never suggests a day with unread hours, whoever it belongs to', () => {
    const unread = { ...week(), unclear: [sunday, sunday + 3] }
    const days = (a: typeof unread, b: typeof unread) => rankWindows(a, b, options).map((w) => w.day - sunday)
    const clear = { ...week(), unclear: [] }
    expect(days(unread, clear)).toEqual([1, 2, 4, 5, 6])
    expect(days(clear, unread)).toEqual([1, 2, 4, 5, 6])
  })
  it('names windows the way people do', () => {
    const name = (s: number, e: number) => describeWindow({ start: s * 60, end: e * 60 })
    expect([name(9, 24), name(17.5, 24), name(22, 24), name(9, 17), name(14, 18)]).toEqual(['all day', 'evening', 'late evening', 'daytime', 'afternoon'])
  })
})

it('finds the cells of a ruled table and ignores plain images', () => {
  const width = 200, height = 120
  const data = new Uint8Array(width * height * 4).fill(255)
  const plain = { data: data.slice(), width, height }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (x % 40 < 2 || y % 30 < 2) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3)
  const grid = detectGrid({ data, width, height })!
  expect([grid.cells.length, grid.cells[0]!.length]).toEqual([4, 5])
  expect(grid.cells[1]![1]).toEqual({ x: 42, y: 32, w: 38, h: 28 })
  expect(detectGrid(plain)).toBeNull()
})
