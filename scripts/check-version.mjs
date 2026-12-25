// Checks that package.json, the lock file and the change log agree on the version.
// With a git ref (`check-version.mjs origin/main`), also that it is higher than the one there.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const fail = (message) => {
  console.error(message)
  process.exit(1)
}
const parts = (version) => version.split('.').map(Number)
const isHigher = (a, b) => {
  const [x, y] = [parts(a), parts(b)]
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`package.json has "${version}", which is not a version like 1.2.3.`)

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
if (lock.version !== version || lock.packages[''].version !== version) {
  fail(`package-lock.json does not say ${version}. Run "npm install".`)
}

const logged = /^## (\S+) - \d{4}-\d\d-\d\d$/m.exec(readFileSync('CHANGELOG.md', 'utf8'))?.[1]
if (logged !== version) fail(`The newest entry in CHANGELOG.md is ${logged}, but package.json has ${version}.`)

const base = process.argv[2]
if (base) {
  const before = JSON.parse(execFileSync('git', ['show', `${base}:package.json`], { encoding: 'utf8' })).version
  if (!isHigher(version, before)) fail(`${version} is not higher than ${before}, the version on ${base}.`)
}
console.log(`Version ${version} is consistent.`)
