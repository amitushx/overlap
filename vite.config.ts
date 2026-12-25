import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

const sha = (data: string | Buffer) => createHash('sha256').update(data)

/** Writes sw.js, listing what was built so that a changed file always means a new version. */
function offline(): Plugin {
  let out = ''
  return {
    name: 'offline',
    apply: 'build',
    configResolved: (config) => void (out = config.build.outDir),
    closeBundle() {
      const built = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => `${entry.parentPath}/${entry.name}`.slice(out.length + 1).replaceAll('\\', '/'))
        .filter((path) => path !== 'sw.js')
        .sort()
      const hash = (path: string) => `sha256-${sha(readFileSync(`${out}/${path}`)).digest('base64')}`
      const isReader = (path: string) => path.startsWith('ocr/')
      const files = Object.fromEntries(built.filter((path) => !isReader(path)).map((path) => [path === 'index.html' ? './' : `./${path}`, hash(path)]))
      const version = (value: unknown) => sha(JSON.stringify(value)).digest('hex').slice(0, 12)
      const worker = readFileSync('src/sw.js', 'utf8')
        .replace('__FILES__', JSON.stringify(files))
        .replace('__APP__', version(files))
        .replace('__READER__', version(built.filter(isReader).map((path) => [path, hash(path)])))
      writeFileSync(`${out}/sw.js`, worker)
    },
  }
}

// Relative base, so the build works from any path, including a GitHub Pages project site.
export default defineConfig({ base: './', plugins: [offline()] })
