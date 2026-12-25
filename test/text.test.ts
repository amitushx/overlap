import { describe, expect, it } from 'vitest'
import { pickLanguage, texts } from '../src/text.ts'

const { he } = texts

describe('languages', () => {
  it('follows the first browser language the app speaks', () => {
    expect(pickLanguage(['fr-FR', 'he-IL', 'en-US'])).toBe('he')
    expect(pickLanguage(['iw'])).toBe('he')
    expect(pickLanguage(['en-GB', 'he'])).toBe('en')
    expect(pickLanguage(['fr'])).toBe('en')
    expect(pickLanguage([])).toBe('en')
  })
  it('leaves no English words in the Hebrew texts', () => {
    const names = /Overlap|Google|Apple|Outlook|iCalendar|ICS|ZIP|PNG|JPEG/g
    const settings = new Set(['locale', 'dir', 'month', 'weekday'])
    const english = Object.entries(he).filter(
      ([key, text]) => !settings.has(key) && typeof text === 'string' && /[a-z]/i.test(text.replace(names, '')),
    )
    expect(english).toEqual([])
    expect(Object.values(he.parts).join('')).not.toMatch(/[a-z]/i)
  })
})

describe('Hebrew', () => {
  it('counts the way people do', () => {
    expect([1, 2, 5].map(he.shifts)).toEqual(['משמרת אחת', '2 משמרות', '5 משמרות'])
    expect([30, 60, 90, 120, 135].map(he.duration)).toEqual(['30 דקות', 'שעה', 'שעה וחצי', 'שעתיים', 'שעתיים ו-15 דקות'])
  })
  it('speaks of a schedule with and without a name', () => {
    expect(he.schedule('תמר')).toBe('הסידור של תמר')
    expect(he.schedule(null)).toBe('הסידור שלך')
    expect(he.savingDeletes(['תמר', 'גיל'])).toContain('הסידורים של תמר וגיל')
  })
})
