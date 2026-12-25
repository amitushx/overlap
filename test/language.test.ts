import { describe, expect, it } from 'vitest'
import { nameCertainty, type ReadWord } from '../src/language.ts'

const words = (...read: [string, number][]): ReadWord[] => read.map(([text, confidence]) => ({ text, confidence }))

describe('the language of the names in a table', () => {
  // As read from cells with "רוני", "דניאל" and "אורי" over their hours.
  it('is Hebrew for first names whose hours only the English reader understood', () => {
    const hebrew = words(['רוני', 90], ['0]=', 35], ['>=', 20], ['דניאל', 90], ['0', 12], ['אורי', 92])
    const english = words(['IN', 4], ['09:00-15:00', 96], ['INIT', 68], ['09:00-15:00', 96], ['MIN', 89], ['27/12/26', 96])
    expect(nameCertainty(hebrew)).toBeGreaterThan(nameCertainty(english))
  })
  it('is English for names the Hebrew reader took for its own letters', () => {
    expect(nameCertainty(words(['ואסד', 90], ['האוא', 82], ['אהו', 50]))).toBeLessThan(nameCertainty(words(['TOM', 94], ['NINA', 95], ['IAN', 95])))
  })
  it('is unknown without any names', () => {
    expect(nameCertainty(words(['09:00', 96], ['x', 90]))).toBe(0)
  })
})
