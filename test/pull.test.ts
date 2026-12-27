import { describe, expect, it } from 'vitest'
import { apart, follow, HOLD, runs, untilTogether } from '../src/pull.ts'

describe('pulling the page down', () => {
  it('follows the finger less and less, and never up', () => {
    expect(follow(-40)).toBe(0)
    expect(follow(10)).toBeGreaterThan(8)
    expect(follow(200) - follow(190)).toBeLessThan(3)
    expect(follow(5000)).toBeLessThanOrEqual(130)
    expect(follow(130)).toBeGreaterThan(HOLD)
  })
  it('brings the halves together just when letting go refreshes', () => {
    expect(apart(0)).toBe(30)
    expect(apart(HOLD / 2)).toBe(15)
    expect(apart(HOLD)).toBe(0)
    expect(apart(HOLD * 1.5)).toBe(0)
  })
  it('shows the result only when the halves meet', () => {
    expect(untilTogether(0)).toBe(950)
    expect(untilTogether(1000)).toBe(900)
    expect(untilTogether(1900)).toBe(0)
  })
})

it('tells a new version by the script its page runs', () => {
  const page = '<script type="module" crossorigin src="./assets/index-Ab12.js"></script>'
  expect(runs(page, 'https://example.com/overlap/assets/index-Ab12.js')).toBe(true)
  expect(runs(page, 'https://example.com/overlap/assets/index-Cd34.js')).toBe(false)
})
