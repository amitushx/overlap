import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { isUnseen, newest, news } from '../src/news.ts'

/** Versions of the change log with something for the people using Overlap. */
const logged = readFileSync('CHANGELOG.md', 'utf8')
  .split(/^## /m)
  .slice(1)
  .filter((entry) => /^- /m.test(entry.split(/^(?:### )?For developers/m)[0]!))
  .map((entry) => entry.split('\n')[0])

it('has every version of the change log that people would notice, in order', () => {
  expect(news.map(({ version, date }) => `${version} - ${date}`)).toEqual(logged)
})

it('says as much in Hebrew as in English', () => {
  for (const { version, text } of news) {
    expect(text.en.length, version).toBeGreaterThan(0)
    expect(text.he.length, version).toBe(text.en.length)
    expect(text.he.join(' ').replace(/Overlap|Safari|iPhone|Google|Apple|Outlook/g, ''), version).not.toMatch(/[a-z]/i)
  }
})

it('is unseen until the newest version was opened', () => {
  expect(isUnseen(undefined)).toBe(true)
  expect(isUnseen('0.1.0')).toBe(true)
  expect(isUnseen(newest)).toBe(false)
})
