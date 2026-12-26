import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const notices = readFileSync('public/licenses.txt', 'utf8')

// What ships with the site, by its name in the notices. A new version may bundle other projects or change its license.
it.each([
  ['Fredoka', '@fontsource-variable/fredoka'],
  ['Tesseract.js', 'tesseract.js'],
  ['tesseract.js-core', 'tesseract.js-core'],
  ['Tesseract language data, English and Hebrew', '@tesseract.js-data/eng'],
  ['Tesseract language data, English and Hebrew', '@tesseract.js-data/heb'],
])('licenses.txt is up to date for %s (%s)', (name, path) => {
  expect(notices).toContain(`\n${name} ${lock[`node_modules/${path}`].version}\n`)
})

it('covers every dependency', () => {
  expect(Object.keys(lock[''].dependencies).sort()).toEqual(['@fontsource-variable/fredoka', 'tesseract.js'])
})

it('opens with the license of Overlap itself', () => {
  expect(notices).toContain(readFileSync('LICENSE', 'utf8').trim())
})
