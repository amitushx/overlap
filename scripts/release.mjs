// Tags every version in the change log that has no tag yet, and releases the newest one on GitHub when people would
// notice a change since the last release. Safe to run again. With --dry-run it only says what it would do.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const SITE = 'https://amitushx.github.io/overlap/'
const REPO = 'https://github.com/amitushx/overlap'

/** The versions of the change log, newest first, with what people would notice in each. Developers' notes are left out. */
export function versions(log) {
  return log.split(/^## /m).slice(1).map((entry) => {
    const [heading, ...lines] = entry.split('\n')
    return { version: heading.split(' ')[0], text: lines.join('\n').split(/^(?:### )?For developers/m)[0].trim() }
  })
}

/** What to say about the versions after `last`, or nothing when only developers would notice. */
export function notes(log, last) {
  const all = versions(log)
  const at = all.findIndex(({ version }) => version === last)
  if (at < 0) throw new Error(`The last release, ${last}, is not in the change log.`)
  const news = all.slice(0, at).filter(({ text }) => text)
  if (!news.length) return ''
  const changes = news.length === 1 ? news[0].text : news.map(({ version, text }) => `### ${version}\n\n${text}`).join('\n\n')
  return `${changes}\n\n**[Open Overlap](${SITE})** · [Change log](${REPO}/blob/v${all[0].version}/CHANGELOG.md)\n`
}

function release(dry) {
  const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim()
  const change = (command, ...args) => (dry ? console.log('Would run:', command, ...args) : run(command, ...args))
  const versionAt = (commit) => JSON.parse(run('git', 'show', `${commit}:package.json`)).version

  const log = readFileSync('CHANGELOG.md', 'utf8')
  const newest = versions(log)[0].version
  const tagged = new Set(run('git', 'ls-remote', '--tags', 'origin').match(/(?<=refs\/tags\/v)[\d.]+$/gm))
  const missing = new Set(versions(log).map(({ version }) => version).filter((version) => !tagged.has(version)))
  // Each goes on the commit that brought it. One a merge brought is found last, on the merge.
  const commits = missing.size ? run('git', 'rev-list', '--reverse', '--topo-order', '--no-merges', 'HEAD', '--', 'package.json').split('\n') : []
  for (const commit of [...commits, 'HEAD']) {
    const version = versionAt(commit)
    if (!missing.delete(version)) continue
    change('git', 'tag', '--force', '-a', `v${version}`, '-m', `Overlap ${version}`, commit)
    change('git', 'push', 'origin', `refs/tags/v${version}`)
    if (!dry) console.log(`Tagged ${version}.`)
  }
  if (missing.size) throw new Error(`No commit has version ${[...missing].join(', ')}.`)

  const last = run('gh', 'release', 'view', '--json', 'tagName', '--jq', '.tagName').replace(/^v/, '')
  const text = notes(log, last)
  if (!text) return console.log(`No release: people would notice nothing new since ${last}.`)
  change('gh', 'release', 'create', `v${newest}`, '--verify-tag', '--latest', '--title', `Overlap ${newest}`, '--notes', text)
  if (!dry) console.log(`Released ${newest}.`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) release(process.argv.includes('--dry-run'))
