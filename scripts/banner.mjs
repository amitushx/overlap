// Draws the README's banner, docs/banner.png, from the built app with made-up people. Run it when the design changes.
// Uses Chrome, or CHROME_PATH for another Chromium-based browser.
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { preview } from 'vite'

/** A Saturday, so the week in the pictures is the next one. Fixed, so that only a new design changes them. */
const NOW = new Date('2027-01-02T12:00:00Z')
const SUNDAY = NOW.getTime() / 86_400_000 + 0.5
/** Shifts as [day of the week, start hour, end hour]. */
const HOURS = [
  [[0, 9, 17], [1, 9, 17], [3, 12, 20], [4, 9, 17]],
  [[0, 15, 23], [1, 8, 16], [2, 8, 14], [4, 14, 22]],
  [[0, 10, 18], [2, 9, 17], [3, 9, 17], [5, 9, 14]],
  [[1, 14, 22], [2, 8, 15], [3, 15, 23], [6, 10, 18]],
]

const executablePath = process.env.CHROME_PATH
const server = await preview({ base: '/overlap/', preview: { port: 4197, strictPort: true } })
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })

async function phone(language, colorScheme, names) {
  const people = names.map((name, i) => ({
    name,
    shots: [],
    weeks: [{ weekStart: SUNDAY, days: 7, unclear: [], shifts: HOURS[i].map(([d, start, end]) => ({ day: SUNDAY + d, start: start * 60, end: end * 60 })) }],
  }))
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, colorScheme, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.clock.setFixedTime(NOW)
  await page.addInitScript((state) => localStorage.setItem('overlap:v1', state), JSON.stringify({ people, minLength: 120, buffer: 30, language }))
  await page.goto('http://localhost:4197/overlap/')
  await page.waitForSelector('.best')
  await page.evaluate(() => document.fonts.ready)
  const picture = await page.screenshot()
  await context.close()
  return `data:image/png;base64,${picture.toString('base64')}`
}

try {
  const english = await phone('en', 'light', ['Maya', 'Rob'])
  const hebrew = await phone('he', 'dark', ['מאיה', 'רון', 'נועה', 'תום'])
  const icon = await readFile('public/icon.svg', 'base64')
  const font = await readFile('node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2', 'base64')
  const page = await browser.newPage({ viewport: { width: 1280, height: 560 }, deviceScaleFactor: 1.5 })
  await page.setContent(`<style>
    @font-face { font-family: Fredoka; src: url(data:font/woff2;base64,${font}); font-weight: 300 700; }
    body { margin: 0; height: 560px; position: relative; overflow: hidden; background: #fdf0f3; color: #3c0f22; font-family: Fredoka; }
    .words { position: absolute; left: 80px; top: 165px; }
    h1 { display: flex; align-items: center; gap: 12px; margin: 0; font-size: 76px; font-weight: 600; line-height: 1.2; }
    h1 img { width: 84px; margin-inline-start: -13px; }
    p { margin: 22px 0 0; font-size: 34px; line-height: 1.3; color: #7a4a5b; }
    .phone { position: absolute; width: 280px; height: 600px; border: 9px solid #3c0f22; border-radius: 34px; overflow: hidden; background: #3c0f22; }
    .phone img { display: block; width: 100%; }
  </style>
  <div class="words"><h1><img src="data:image/svg+xml;base64,${icon}">Overlap</h1><p>Different work schedules.<br>One time that suits everyone.</p></div>
  <div class="phone" style="left: 610px; top: 90px"><img src="${english}"></div>
  <div class="phone" style="left: 926px; top: 45px"><img src="${hebrew}"></div>`)
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]))
  await sharp(await page.screenshot()).png({ palette: true, quality: 95 }).toFile('docs/banner.png')
  console.log('Drew docs/banner.png.')
} finally {
  await browser.close()
  await server.close()
}
