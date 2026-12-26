import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { notes, versions } from '../scripts/release.mjs'

const log = `# Change log

## 1.2.1 - 2026-01-04

### For developers

- Faster tests.

## 1.2.0 - 2026-01-03

- Dark colours.

### For developers

- Colours are variables.

## 1.1.0 - 2026-01-02

- A calendar.

## 1.0.0 - 2026-01-01

- First version.
`

describe('release notes', () => {
  it('hold what people would notice, without the notes for developers', () => {
    expect(notes(log, '1.1.0')).toMatch(/^- Dark colours\.\n\n\*\*\[Open Overlap\]/)
    expect(notes(log, '1.1.0')).not.toMatch(/variables|tests/)
  })
  it('cover every version since the last release, by name', () => {
    expect(notes(log, '1.0.0')).toMatch(/^### 1\.2\.0\n\n- Dark colours\.\n\n### 1\.1\.0\n\n- A calendar\.\n/)
    expect(notes(log, '1.0.0')).toContain('/blob/v1.2.1/CHANGELOG.md')
  })
  it('are empty when only developers would notice, so nothing is released', () => {
    expect(notes(log, '1.2.0')).toBe('')
    expect(notes(log, '1.2.1')).toBe('')
  })
  it('stop at a release the change log does not know', () => {
    expect(() => notes(log, '0.9.0')).toThrow('0.9.0')
  })
  it('read the real change log', () => {
    const all = versions(readFileSync('CHANGELOG.md', 'utf8'))
    expect(all.at(-1)).toMatchObject({ version: '0.1.0' })
    expect(all.find(({ version }) => version === '0.2.1').text).toBe('')
  })
})
