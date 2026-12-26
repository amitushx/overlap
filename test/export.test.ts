import { describe, expect, it } from 'vitest'
import { parseCalendar } from '../src/calendar.ts'
import { fileName, weekOf, writeCalendar, type Entry } from '../src/export.ts'
import { toDay } from '../src/schedule.ts'
import type { Week } from '../src/weeks.ts'

const sunday = toDay(2027, 1, 3)
const home = 'Asia/Jerusalem'
const entry = (more: Partial<Entry> = {}): Entry => ({ day: sunday + 1, start: 540, end: 1020, title: 'Work', of: 'Maya', busy: true, ...more })
const write = (...entries: Entry[]) => writeCalendar(entries, Date.UTC(2027, 0, 1), home)
const lineOf = (text: string, name: string) => text.split('\r\n').find((line) => line.startsWith(`${name}:`))

describe('calendar export', () => {
  it('writes clock times as UTC, also past midnight and in summer', () => {
    const night = write(entry({ start: 1320, end: 1800 }))
    expect([lineOf(night, 'DTSTART'), lineOf(night, 'DTEND')]).toEqual(['DTSTART:20270104T200000Z', 'DTEND:20270105T040000Z'])
    expect(lineOf(write(entry({ day: toDay(2027, 7, 5) })), 'DTSTART')).toBe('DTSTART:20270705T060000Z')
  })
  it('gives back the same hours when Overlap reads it, without the free ones', () => {
    const text = write(entry({ end: 1440 }), entry({ day: sunday, start: 1320, end: 1800 }), entry({ day: sunday + 3, busy: false }))
    expect(parseCalendar([text], sunday, 1, home)!.weeks[0]!.shifts).toEqual([
      { day: sunday, start: 1320, end: 1800, event: true },
      { day: sunday + 1, start: 540, end: 1440, event: true },
    ])
  })
  it('escapes names and keeps every line within 75 bytes', () => {
    const title = `${'מאיה, '.repeat(12)}; \\ Rob\nEND:VEVENT`
    const text = write(entry({ title }))
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    const whole = text.replaceAll('\r\n ', '')
    expect(lineOf(whole, 'SUMMARY')).toBe(`SUMMARY:${'מאיה\\, '.repeat(12)}\\; \\\\ Rob END:VEVENT`)
    expect(whole.match(/^END:VEVENT\r$/gm)).toHaveLength(1)
  })
  it('knows an event again after it was renamed, and tells different ones apart', () => {
    const uid = (more?: Partial<Entry>) => lineOf(write(entry(more)), 'UID')
    expect(uid()).toBe(uid({ title: 'Shifts' }))
    expect(new Set([uid(), uid({ of: 'Rob' }), uid({ start: 600 })]).size).toBe(3)
  })
  it('names the file, or uses the week when the name can’t be used', () => {
    expect(['Work', 'עבודה', ' Rob: work ', '../a/b', 'Work.', '', '..', '???'].map((name) => fileName(name, sunday))).toEqual([
      'Work.ics', 'עבודה.ics', 'Rob work.ics', 'a b.ics', 'Work.ics', 'overlap-2027-01-03.ics', 'overlap-2027-01-03.ics', 'overlap-2027-01-03.ics',
    ])
  })
  it('takes one week of a schedule, and says what isn’t known', () => {
    const week = (weekStart: number, more: Partial<Week> = {}): Week => ({ weekStart, days: 7, shifts: [{ day: weekStart, start: 540, end: 600 }], unclear: [], ...more })
    const weeks = [week(sunday, { unclear: [sunday + 2] }), week(sunday + 7, { hidden: [{ day: sunday + 8, start: 0, end: 540 }] })]
    expect(weekOf(weeks, sunday)).toEqual({ shifts: weeks[0]!.shifts, unread: [sunday + 2], hidden: false })
    expect(weekOf(weeks, sunday + 7)).toEqual({ shifts: weeks[1]!.shifts, unread: [], hidden: true })
  })
})
