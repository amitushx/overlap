import { describe, expect, it } from 'vitest'
import { matchNames, similarFirst } from '../src/rota.ts'

describe('people in one rota', () => {
  it('matches only the same name, with each of its spellings', () => {
    expect(matchNames(['Robert', 'דורי', 'Maya', ''], ['ROBERT', 'דודי', 'robert', 'Maia'])).toEqual([['ROBERT', 'robert'], [], [], []])
  })
  it('gives a name to one person only', () => {
    // OCR mixes up the last letters, so both would match.
    expect(matchNames(['דן', 'דו'], ['דן'])).toEqual([['דן'], []])
  })
  it('lists similar names first and keeps the order of the rest', () => {
    expect(similarFirst('Maya', ['Robert', 'Hannah', 'Maia', 'Maya L', 'maya'])).toEqual(['maya', 'Maia', 'Robert', 'Hannah', 'Maya L'])
    expect(similarFirst('', ['Robert', 'Al'])).toEqual(['Robert', 'Al'])
  })
})
