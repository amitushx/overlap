import { describe, expect, it } from 'vitest'
import { dayToIso, isoToDay, monthDays, nextMonth, typedTime } from '../src/schedule.ts'

describe('typed times', () => {
  it('takes the ways people write a time', () => {
    expect(['9', '09', '930', '0930', '9:30', '9.30', ' 21:05 ', '24:00'].map(typedTime)).toEqual([540, 540, 570, 570, 570, 570, 1265, 0])
  })
  it('refuses what isn’t a time', () => {
    expect(['', '25', '9:75', '2460', 'noon', '9:3', '12345'].map(typedTime)).toEqual(Array(7).fill(null))
  })
})

describe('calendar', () => {
  const day = (iso: string) => isoToDay(iso)!
  it('shows six whole weeks from a Sunday', () => {
    const days = monthDays(day('2026-12-27'))
    expect([days.length, dayToIso(days[0]!), dayToIso(days[41]!)]).toEqual([42, '2026-11-29', '2027-01-09'])
  })
  it('stays inside shorter months, and crosses years', () => {
    expect(dayToIso(nextMonth(day('2027-01-31'), 1))).toBe('2027-02-28')
    expect(dayToIso(nextMonth(day('2026-12-27'), 1))).toBe('2027-01-27')
    expect(dayToIso(nextMonth(day('2027-01-05'), -1))).toBe('2026-12-05')
  })
})
