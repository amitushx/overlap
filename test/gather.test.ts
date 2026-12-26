import { describe, expect, it } from 'vitest'
import { allNames, gather, sortFiles, weeksOf, type Reading } from '../src/gather.ts'
import { makeShift, toDay } from '../src/schedule.ts'
import type { Week } from '../src/weeks.ts'

const sunday = toDay(2026, 12, 27)
const week = (days: number[], more: Partial<Week> = {}): Week => ({
  weekStart: sunday, days: 7, unclear: [], shifts: days.map((day) => makeShift(sunday + day, 540, 1020)), ...more,
})
const page = (weeks: Week[], moved = 0): Reading => ({ readOn: sunday, names: [], weeks, moved })
const rows = [['27/12/26', '28/12/26', '29/12/26'], ['Rob\n09:00-15:00', 'Maya\n09:00-15:00', 'Maya\n09:00-15:00']]
const table = (moved = 0): Reading => ({ readOn: sunday, names: ['Rob', 'Maya'], weeks: [], moved, table: { text: rows, digits: rows } })

describe('several screenshots', () => {
  it('counts a shift that is in two of them once', () => {
    const [joined, ...rest] = gather([weeksOf(page([week([0, 1])]), [], 1), weeksOf(page([week([1, 2])]), [], 2)])
    expect(rest).toEqual([])
    expect(joined!.shifts.map((s) => s.day - sunday)).toEqual([0, 1, 2])
    expect([joined!.shot, joined!.alsoFrom]).toEqual([2, [1]])
  })

  it('keeps a day unread when any of them says so', () => {
    expect(gather([[week([], { unclear: [sunday + 3] })], [week([3])]])[0]!.unclear).toEqual([sunday + 3])
  })

  it('keeps hours hidden only while no screenshot shows them', () => {
    const hidden = (start: number, end: number) => week([], { hidden: [{ day: sunday, start, end }] })
    expect(gather([[hidden(1020, 1440)], [hidden(540, 1200)]])[0]!.hidden).toEqual([{ day: sunday, start: 1020, end: 1200 }])
  })

  it('takes nothing from a table without a picked name, since the days would look free', () => {
    expect(weeksOf(table(), [], 1)).toEqual([])
    expect(weeksOf(table(), ['Daniel'], 1)).toEqual([])
    expect(weeksOf(table(), ['rob', 'Daniel'], 1)[0]!.shifts).toEqual([makeShift(sunday, 540, 900)])
  })

  it('reads the dates where the user moved them, and leaves the reading alone', () => {
    const reading = page([week([0])], 7)
    const [moved] = weeksOf(reading, [], 1)
    expect([moved!.weekStart, moved!.shifts[0]!.day]).toEqual([sunday + 7, sunday + 7])
    expect(reading.weeks[0]!.weekStart).toBe(sunday)
    expect(weeksOf(table(7), ['Rob'], 1)[0]!.weekStart).toBe(sunday + 7)
  })

  it('lists each name once', () => {
    expect(allNames([table(), page([]), { ...table(), names: ['ROB', 'Dana'] }])).toEqual(['Rob', 'Maya', 'Dana'])
  })
})

it('tells pictures, calendar files and others apart', () => {
  const file = (name: string, type = '') => ({ name, type })
  const sorted = sortFiles([file('a.png', 'image/png'), file('IMG_1.HEIC'), file('work.ics'), file('x', 'text/calendar'), file('Export.zip', 'application/zip'), file('notes.docx')])
  expect(sorted.pictures.map((f) => f.name)).toEqual(['a.png', 'IMG_1.HEIC'])
  expect(sorted.calendars.map((f) => f.name)).toEqual(['work.ics', 'x', 'Export.zip'])
  expect(sorted.others.map((f) => f.name)).toEqual(['notes.docx'])
})
