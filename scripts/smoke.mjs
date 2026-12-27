// Opens the site in a browser and uses it: names people, reads two made-up screenshots and checks the result.
// Tests the build in dist/, or a live site: `smoke.mjs https://example.com/overlap/`.
// Uses Chrome, or CHROME_PATH for another Chromium-based browser. With --safari it is Safari's engine, as an iPhone.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const DAY = 86_400_000
/** Next week's Sunday, so nothing in the test has passed. */
const now = new Date()
const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
const sunday = today + (7 - new Date(today).getUTCDay()) * DAY
const date = (offset) => {
  const [y, m, d] = new Date(sunday + offset * DAY).toISOString().slice(0, 10).split('-')
  return `${d}/${m}/${y.slice(2)}`
}

/** Draws a screenshot in the page, with the app's own font so it looks the same everywhere. */
async function draw(page, { width, height, lines = [], texts }) {
  const url = await page.evaluate(
    async ({ width, height, lines, texts }) => {
      await document.fonts.load("30px 'Fredoka Variable'", 'aא')
      const canvas = document.createElement('canvas')
      Object.assign(canvas, { width, height })
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = '#000'
      for (const [x, y, w, h, colour = '#000'] of lines) {
        ctx.fillStyle = colour
        ctx.fillRect(x, y, w, h)
      }
      ctx.fillStyle = '#000'
      for (const { text, x, y, size } of texts) {
        ctx.font = `${size}px 'Fredoka Variable'`
        ctx.fillText(text, x, y)
      }
      return canvas.toDataURL('image/png')
    },
    { width, height, lines, texts },
  )
  return Buffer.from(url.split(',')[1], 'base64')
}

/** A list of shifts: a date, then its hours. */
const list = (page, lines) =>
  draw(page, {
    width: 800,
    height: 700,
    texts: lines.map((text, i) => ({
      text, x: 60, y: 80 + i * 95, size: 36,
    })),
  })

/** A ruled rota of nine days, so it runs into a second week. */
function rota(page, [one, two] = ['Robert', 'Daniel']) {
  const [w, h, days] = [190, 90, 9]
  const rows = [
    Array.from({ length: days }, (_, c) => [date(c)]),
    Array.from({ length: days }, (_, c) => [c % 2 ? two : one, '09:00-15:00']),
    Array.from({ length: days }, (_, c) => [c % 2 ? one : two, '15:00-22:00']),
  ]
  const [width, height] = [w * days + 3, h * rows.length + 3]
  return draw(page, {
    width,
    height,
    lines: [
      ...Array.from({ length: days + 1 }, (_, c) => [c * w, 0, 3, height]),
      ...Array.from({ length: rows.length + 1 }, (_, r) => [0, r * h, width, 3]),
    ],
    texts: rows.flatMap((row, r) =>
      row.flatMap((cell, c) => cell.map((text, i) => ({ text, x: c * w + 18, y: r * h + 38 + i * 34, size: 25 }))),
    ),
  })
}

/** A calendar week from 09:00 to 17:00, with an event on Sunday and one on Thursday. */
function calendar(page) {
  const [left, top, wide, hour] = [110, 170, 180, 60]
  const names = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
  const [width, height] = [left + wide * 7, top + hour * 9]
  const title = new Date(sunday).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return draw(page, {
    width,
    height,
    lines: [
      ...names.map((_, c) => [left + c * wide, 130, 1, height, '#dadce0']),
      ...Array.from({ length: 9 }, (_, r) => [left - 10, top + r * hour, width, 1, '#dadce0']),
      [left + 1, top + hour, wide - 14, hour * 2 - 1, '#039be5'],
      [left + 4 * wide + 1, top + hour * 5, wide - 14, hour - 1, '#33b679'],
    ],
    texts: [
      { text: title, x: left, y: 36, size: 26 },
      ...names.flatMap((text, c) => [
        { text, x: left + c * wide + 70, y: 74, size: 16 },
        { text: String(new Date(sunday + c * DAY).getUTCDate()), x: left + c * wide + 74, y: 112, size: 28 },
      ]),
      ...Array.from({ length: 9 }, (_, r) => ({ text: `${String(9 + r).padStart(2, '0')}:00`, x: 40, y: top + r * hour + 6, size: 18 })),
    ],
  })
}

async function upload(page, who, buffer) {
  const chooser = page.waitForEvent('filechooser')
  await page.click(`.person [data-act="sources"][data-who="${who}"]`)
  await page.click('.drop [data-act="upload"]')
  await (await chooser).setFiles([buffer].flat().map((one, i) => ({ name: `schedule ${i + 1}.png`, mimeType: 'image/png', buffer: one })))
  await page.waitForSelector('#sheet .reading', { state: 'detached', timeout: 120_000 })
}

/** Holds files over something, then lets go. A paste happens at once. */
const give = (page, kind, selector, files) =>
  page.evaluate(({ kind, selector, files }) => {
    const data = new DataTransfer()
    for (const { name, type, bytes } of files) data.items.add(new File([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], name, { type }))
    const target = document.querySelector(selector)
    const send = (event) => target.dispatchEvent(event)
    if (kind === 'paste') return send(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    send(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }))
    const lit = document.querySelector('.over')?.dataset.drop
    send(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
    return lit
  }, { kind, selector, files: files.map(({ buffer, name = 'picture.png', type = 'image/png' }) => ({ name, type, bytes: buffer.toString('base64') })) })
/** Drags a finger down the page. Safari's engine can't make real touches, so these only look like them. */
const pull = (page, far, act = 'touchend') =>
  page.evaluate(({ far, act }) => {
    const send = (type, y) => {
      const touches = type === act ? [] : [{ clientX: 200, clientY: y }]
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches })
      document.querySelector('h1').dispatchEvent(event)
      return event.defaultPrevented
    }
    send('touchstart', 100)
    const taken = [far / 4, far / 2, far].map((moved) => send('touchmove', 100 + moved)).every(Boolean)
    send(act, 0)
    return taken
  }, { far, act })
const pullSays = (page, text) => page.waitForFunction((t) => document.querySelector('#pull.said p')?.textContent === t, text)
/** The page is back in its place, and can be pulled again. */
const pullRests = (page) => page.waitForFunction(() => !document.querySelector('.released') && !document.querySelector('#app').style.transform)
const doneReading = (page) => page.waitForSelector('#sheet .reading', { state: 'detached', timeout: 120_000 })

const saved = (page, who) =>
  page.evaluate((i) => JSON.parse(localStorage.getItem('overlap:v1')).people[i].weeks, who)
/** Shifts as [days after the first Sunday, start hour, end hour]. */
const shifts = (weeks) => weeks.map((w) => w.shifts.map((s) => [s.day - sunday / DAY, s.start / 60, s.end / 60]))

export async function smoke(page, url) {
  const problems = []
  page.on('pageerror', (error) => problems.push(`Error on the page: ${error.message}`))
  page.on('console', (message) => message.type() === 'error' && problems.push(`Console: ${message.text()}`))
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText
    // Chrome drops what is still loading when the page is reloaded. A missing or blocked file has another reason.
    if (reason === 'net::ERR_ABORTED') return
    problems.push(`Failed to load: ${request.url()} (${reason})`)
  })
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} for ${r.url()}`))
  page.on('request', (request) => {
    const { protocol, origin } = new URL(request.url())
    if (/^(https?|wss?):$/.test(protocol) && origin !== new URL(url).origin) problems.push(`Left the site: ${request.url()}`)
  })

  await page.goto(url)
  assert.equal(await page.textContent('h1'), 'Who’s meeting?')
  const icon = await page.evaluate(async () => {
    const response = await fetch(document.querySelector('link[rel="apple-touch-icon"]').href)
    const { width, height } = await createImageBitmap(await response.blob())
    return [response.headers.get('content-type'), width, height]
  })
  assert.deepEqual(icon, ['image/png', 180, 180], 'iPhone icon')
  await page.fill('[data-row="0"]', 'Maya')
  await page.fill('[data-row="1"]', 'Rob')
  await page.click('[data-act="savepeople"]')
  assert.equal(await page.textContent('h1'), 'When are we both free?')

  // Offline, a screenshot can't be read until the reader has been used once.
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  const offline = (off) => page.context().setOffline(off)
  // Pulling the page down looks for a new version. A short pull or one upwards doesn't.
  assert.equal(await pull(page, -200), false, 'scrolling is left alone')
  assert.equal(await pull(page, 60), true)
  assert.equal(await page.locator('#pull.checking').count(), 0)
  await pullRests(page)
  await pull(page, 300)
  await page.waitForSelector('#pull.checking', { state: 'attached' })
  await pullSays(page, 'Up to date')
  assert.equal(await page.locator('#pull.good').count(), 1)
  await pullRests(page)
  await offline(true)
  const soFar = problems.length
  await pull(page, 300)
  await pullSays(page, 'No connection')
  assert.equal(await page.locator('#pull.good').count(), 0)
  await pullRests(page)
  problems.length = soFar
  await page.click('.person [data-act="sources"][data-who="0"]')
  assert.equal(await pull(page, 300), false, 'not under an open window')
  assert.equal(await page.textContent('.drop.off small'), 'Needs a connection the first time')
  await offline(false)
  await page.waitForSelector('.drop [data-act="upload"]:enabled')
  await page.click('[data-act="close"]')

  // A picture without hours never opens a week, which would look free.
  await upload(page, 0, await list(page, ['Hello there']))
  assert.match(await page.textContent('#sheet .notice'), /^I couldn’t find any hours/)
  assert.equal(await page.locator('#sheet .days, #sheet [data-act="save"]').count(), 0)
  await page.click('#sheet .shot summary')
  assert.equal(await page.evaluate(() => { const s = document.querySelector('#sheet'); return s.scrollWidth > s.clientWidth }), false, 'a wide picture scrolls inside its own box')
  await page.click('[data-act="typein"]')
  await page.waitForSelector('#sheet .days')
  await page.click('[data-act="close"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  await upload(page, 0, await list(page, [date(1), '09:00-17:00', date(8), '10:00-18:00', date(10), '16:00-23:00']))
  await page.click('[data-act="save"]')
  assert.deepEqual(shifts(await saved(page, 0)), [[[1, 9, 17]], [[8, 10, 18], [10, 16, 23]]], 'shift list')

  // A second screenshot adds to the first, and repeats nothing.
  await upload(page, 0, await list(page, [date(1), '09:00-17:00', date(2), '18:00-21:00']))
  assert.match(await page.textContent('[data-summary]'), /^2 shifts here, 1 new\./)
  await page.click('[data-mode="replace"]')
  assert.equal(await page.textContent('[data-act="save"]'), 'Replace and save')
  await page.click('[data-mode="add"]')
  await page.click('[data-act="save"]')
  assert.deepEqual(shifts(await saved(page, 0)), [[[1, 9, 17], [2, 18, 21]], [[8, 10, 18], [10, 16, 23]]], 'added list')

  // Several at once become one schedule. One that can't be read is marked, and doesn't stop the others.
  await upload(page, 1, [
    await list(page, [date(1), '09:00-17:00', date(2), '18:00-21:00']),
    await list(page, ['Hello there']),
    await list(page, [date(2), '18:00-21:00', date(3), '10:00-14:00']),
  ])
  assert.equal(await page.locator('.thumb.read').count(), 2)
  assert.equal(await page.locator('.thumb.failed').count(), 1)
  assert.match(await page.textContent('#sheet .notice'), /I couldn’t read screenshot 2/)
  assert.match(await page.textContent('#sheet .shots ~ .hint'), /^3 shifts from 2 screenshots/)
  assert.deepEqual(await page.locator('#sheet .shot summary').allTextContents(), ['Show screenshot 1', 'Show screenshot 3'], 'numbered as in the strip')
  // Another one can be pasted. The same picture again is left out.
  const more = await list(page, [date(4), '12:00-16:00'])
  await give(page, 'paste', '#sheet .bar', [{ buffer: more }, { buffer: more }])
  await page.waitForSelector('#sheet .reading')
  await doneReading(page)
  assert.equal(await page.locator('.thumb.read').count(), 3)
  assert.match(await page.textContent('#sheet .notice'), /already here/)
  assert.match(await page.textContent('#sheet .shots ~ .hint'), /^4 shifts from 3 screenshots/)
  assert.equal((await saved(page, 1)).length, 0, 'nothing is saved before it is checked')
  await page.click('[data-act="close"]')
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })
  assert.equal((await saved(page, 1)).length, 0)

  // A file dropped the moment the window closes goes to the card, not to what was closed.
  await give(page, 'drop', '.person[data-drop="1"] h2', [{ buffer: more }])
  await page.waitForSelector('#sheet[open] .reading')
  await doneReading(page)
  await page.click('[data-act="close"]')
  await page.waitForSelector('#question[open]')
  const reopened = await page.evaluate(async () => {
    const sheet = document.querySelector('#sheet')
    document.querySelector('#question [value="yes"]').click()
    for (let i = 0; i < 20 && sheet.open; i++) await Promise.resolve()
    if (sheet.open) return 'still open'
    const data = new DataTransfer()
    data.items.add(new File(['notes'], 'notes.txt', { type: 'text/plain' }))
    document.querySelector('.person[data-drop="0"]').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
    await new Promise((done) => setTimeout(done, 600))
    return sheet.open && document.querySelector('#sheet-title').textContent
  })
  assert.equal(reopened, 'Add to Maya’s schedule')
  await page.click('[data-act="close"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  // Dropping on a card opens the window for that person. Other files are named and left out.
  const lit = await give(page, 'drop', '.person[data-drop="1"] h2', [{ buffer: Buffer.from('notes'), name: 'notes.docx', type: 'application/msword' }])
  assert.equal(lit, '1')
  assert.match(await page.textContent('#sheet .notice'), /“notes.docx” was left out/)
  await page.click('[data-act="close"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })
  await give(page, 'drop', '.person[data-drop="1"] h2', [{ buffer: await rota(page) }])
  await page.waitForSelector('#sheet[open] .reading')
  await doneReading(page)
  await page.click('[data-act="pick"][data-name="Robert"]')
  // Corrections stay with the name they were made for: Robert is on Sunday morning, and Daniel in the evening.
  const sundays = () => page.locator('.days > li').first().locator('.shift input').evaluateAll((all) => all.map((input) => input.value).filter(Boolean))
  const morning = page.locator('.days > li').first().locator('[data-edge="start"]')
  await morning.fill('10:00')
  await morning.press('Tab')
  await page.click('[data-act="pick"][data-name="Daniel"]')
  assert.deepEqual(await sundays(), ['10:00', '15:00', '15:00', '22:00'], 'another name keeps corrections')
  await page.click('[data-act="pick"][data-name="Robert"]')
  assert.deepEqual(await sundays(), ['15:00', '22:00'], 'and doesn’t get those of someone else')
  await page.click('[data-act="pick"][data-name="Daniel"]')
  await page.click('[data-act="pick"][data-name="Robert"]')
  assert.deepEqual(await sundays(), ['10:00', '15:00'], 'they come back with the name')
  await morning.fill('09:00')
  await morning.press('Tab')
  await page.click('[data-act="save"]')
  const robert = Array.from({ length: 9 }, (_, c) => (c % 2 ? [c, 15, 22] : [c, 9, 15]))
  assert.deepEqual(shifts(await saved(page, 1)), [robert.slice(0, 7), robert.slice(7)], 'rota')

  // The same goes for a saved schedule, whose dates may have been moved too.
  await page.click('[data-act="edit"][data-who="1"]')
  await morning.fill('10:00')
  await morning.press('Tab')
  const weekStart = page.locator('#sheet [data-field="week"]')
  const later = new Date(sunday + 28 * DAY).toISOString().slice(0, 10)
  await weekStart.evaluate((input, date) => {
    input.value = date
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, later)
  await page.click('[data-act="pick"][data-name="Daniel"]')
  assert.deepEqual(await sundays(), ['10:00', '15:00', '15:00', '22:00'], 'a saved schedule keeps corrections')
  assert.equal(await weekStart.inputValue(), later, 'and its dates')
  await page.click('[data-act="close"]')
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  // What's new has a dot for someone who used an earlier version, until it is opened.
  const dots = () => page.locator('.version .dot').count()
  assert.equal(await dots(), 0, 'nothing is news to a new visitor')
  await page.evaluate(() => {
    const older = JSON.parse(localStorage.getItem('overlap:v1'))
    delete older.seenNews
    localStorage.setItem('overlap:v1', JSON.stringify(older))
  })
  await page.reload()
  assert.match(await page.textContent('.version'), /^Version \d+\.\d+\.\d+ /)
  assert.equal(await dots(), 1, 'an update shows a dot')
  await page.click('[data-act="news"]')
  assert.equal(await page.locator('.news li').count(), 5)
  await page.click('[data-act="allnews"]')
  assert.ok((await page.locator('.news li').count()) > 5, 'all versions')
  await page.click('#sheet [data-act="close"]')
  // The page is drawn again a moment after the window closes. This fails if the dot never goes.
  await page.waitForSelector('.version .dot', { state: 'detached' })

  // Everything is saved, and the arrows move between the two weeks.
  await page.reload()
  assert.equal(await dots(), 0, 'the dot stays away')
  assert.equal(await page.textContent('.best h1'), 'Sunday evening')
  const first = await page.textContent('.weeks strong')
  await page.click('.weeks [data-side="next"]')
  assert.notEqual(await page.textContent('.weeks strong'), first)
  // The bars and digits that were moving leave nothing behind.
  const settled = () => page.waitForFunction(() => !document.querySelector('.piece, .rolling, .leaving, .ghost, .popup'))
  await settled()
  const drawnBars = () => page.locator('.week .track i').evaluateAll((bars) => bars.map((bar) => `${bar.className} ${bar.getAttribute('style')}`))
  /** Sliding back must not change how something is laid out. */
  const layout = (selector) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, selector)
  const bars = await drawnBars()
  await page.reload()
  await page.click('.weeks [data-side="next"]')
  await page.click('.weeks [data-side="back"]')
  await page.click('.weeks [data-side="next"]')
  await settled()
  assert.deepEqual(await drawnBars(), bars, 'the bars end where they belong')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.click('.weeks [data-side="back"]')
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0, 'reduced motion')
  await page.emulateMedia({ reducedMotion: null })

  // A wide window shows the week beside the answer, and a phone shows it below.
  const beside = () => page.evaluate(() => {
    const [answer, week] = ['.likings', '.week'].map((selector) => document.querySelector(selector).getBoundingClientRect())
    return week.left > answer.right && Math.abs(week.top - answer.top) < 20
  })
  assert.equal(await beside(), false)
  const phone = page.viewportSize() ?? { width: 390, height: 844 }
  await page.setViewportSize({ width: 1280, height: 800 })
  assert.equal(await beside(), true)
  await page.setViewportSize(phone)

  // The best time is picked for the calendar, and schedules can join it in one file.
  const ticked = () => page.locator('.check[aria-checked="true"] strong').allTextContents()
  let fileNamed = ''
  const calendarFile = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="getfile"]')])
    fileNamed = file.suggestedFilename()
    const text = await readFile(await file.path(), 'utf8')
    return [...text.matchAll(/^SUMMARY:(.*)\r\nTRANSP:(.*)\r$/gm)].map(([, title, blocks]) => `${title}, ${blocks}`)
  }
  await page.click('.best [data-act="export"]')
  assert.deepEqual(await ticked(), ['Sunday evening'])
  assert.deepEqual(await calendarFile(), ['Free: Maya and Rob, TRANSPARENT'], 'best time in a calendar file')
  assert.match(fileNamed, /^overlap-\d{4}-\d\d-\d\d\.ics$/)
  assert.match(await page.textContent('#sheet [role="status"]'), /^Your calendar file is ready/)
  await page.click('.check:has(.p0)')
  assert.equal(await page.textContent('#sheet [role="status"]'), '')
  await page.click('.check:has(.p1)')
  const events = await calendarFile()
  assert.equal(events.filter((e) => e === 'Work, OPAQUE').length, 2, 'own shifts')
  assert.equal(events.filter((e) => e === 'Rob: work, TRANSPARENT').length, 7, 'another person’s shifts')
  assert.equal(events.length, 10)
  // A schedule on its own names the file. The name is typed over, and kept for next time.
  for (const box of await page.locator('.check[aria-checked="true"]').elementHandles()) await box.click()
  await page.click('.check:has(.p0)')
  const named = page.locator('[data-calendar="0"]')
  assert.equal(await named.inputValue(), 'Work')
  assert.equal(await page.textContent('.filename bdi'), 'Work.ics')
  await named.fill('Night shifts')
  assert.equal(await page.textContent('.titles [data-named="0"]'), 'Night shifts')
  assert.equal(await page.textContent('.filename bdi'), 'Night shifts.ics')
  assert.deepEqual([...new Set(await calendarFile())], ['Night shifts, OPAQUE'])
  // Some browsers save a space as an underscore.
  assert.match(fileNamed, /^Night[ _]shifts\.ics$/)
  await page.click('[data-act="close"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })
  await page.reload()
  await page.click('.best [data-act="export"]')
  await page.click('.check:has(.p0)')
  assert.equal(await named.inputValue(), 'Night shifts', 'the name is kept')
  await named.fill('')
  await named.press('Enter')
  assert.equal(await named.inputValue(), 'Work', 'an empty name is the usual one')
  for (const box of await page.locator('.check[aria-checked="true"]').elementHandles()) await box.click()
  assert.equal(await page.locator('[data-act="getfile"]:disabled').count(), 1)
  assert.equal(await page.locator('.titles li:not(.off)').count(), 0)
  await page.click('[data-act="close"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  // Hebrew runs from the right, fits the screen and is remembered.
  await page.click('[data-act="language"]')
  await page.reload()
  assert.equal(await page.getAttribute('html', 'dir'), 'rtl')
  assert.equal(await page.textContent('.best h1'), 'יום ראשון בערב')
  const hebrew = await page.evaluate(() => {
    const x = (selector) => document.querySelector(selector).getBoundingClientRect().x
    const root = document.documentElement
    return { morningOnRight: x('.ticks span:first-child') > x('.ticks span:last-child'), spills: root.scrollWidth > root.clientWidth }
  })
  assert.deepEqual(hebrew, { morningOnRight: true, spills: false })
  await page.click('[data-act="language"]')
  assert.equal(await page.textContent('.best h1'), 'Sunday evening')

  // A third person gets the group view, and removing them brings back the pair.
  await page.click('[data-act="people"]')
  await page.click('[data-act="addrow"]')
  await page.fill('[data-row="2"]', 'Noa')
  await page.click('[data-act="savepeople"]')
  assert.equal(await page.textContent('h1'), 'One more to go')
  // Her calendar has a class twice a week, and a free day that isn't work.
  await page.click('.person [data-act="sources"][data-who="2"]')
  const chooser = page.waitForEvent('filechooser')
  await page.click('.source[data-act="calendar"]')
  const day = (offset) => new Date(sunday + offset * DAY).toISOString().slice(0, 10).replaceAll('-', '')
  await (await chooser).setFiles({ name: 'noa.ics', mimeType: 'text/calendar', buffer: Buffer.from([
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT', `DTSTART:${day(1)}T100000`, `DTEND:${day(1)}T120000`, 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3', 'SUMMARY:Pottery', 'END:VEVENT',
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${day(0)}`, 'TRANSP:TRANSPARENT', 'SUMMARY:Birthday', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')) })
  await page.click('[data-act="save"]')
  assert.deepEqual(shifts(await saved(page, 2)), [[[1, 10, 12], [3, 10, 12]], [[8, 10, 12]]], 'calendar file')
  assert.equal(await page.textContent('.best p'), 'Best time for all 3')
  await page.click('[data-act="day"]')
  await page.waitForSelector('[aria-expanded="true"] + .each .track')
  // Offline from here to the end: the app opens again and still reads screenshots.
  await offline(true)
  await page.reload()
  assert.equal(await page.textContent('.best p'), 'Best time for all 3')
  // A calendar screenshot adds events, and hours outside it aren't taken as free.
  await upload(page, 2, await calendar(page))
  assert.match(await page.textContent('[data-summary]'), /^2 events here, 2 new\./)
  await page.click('[data-mode="replace"]')
  assert.match(await page.textContent('#sheet'), /doesn’t show 17:00 to midnight/)
  await page.click('[data-act="save"]')
  assert.deepEqual(shifts(await saved(page, 2)), [[[0, 10, 12], [4, 14, 15]], [[8, 10, 12]]], 'calendar screenshot')
  await page.click('[data-act="people"]')
  await page.click('[data-act="droprow"][data-row="2"]')
  assert.equal(await page.textContent('[data-act="savepeople"]'), 'Save and delete 1 schedule')
  await page.click('[data-act="savepeople"]')
  assert.equal(await page.textContent('.best p'), 'Best time together')

  // Times are typed or picked, always in 24 hours.
  await page.click('.person [data-act="edit"][data-who="0"]')
  const start = page.locator('#sheet [data-edge="start"]').first()
  assert.equal(await start.inputValue(), '09:00')
  await start.click()
  await page.click('.popup [data-value="10:30"]')
  assert.equal(await start.inputValue(), '10:30')
  await start.fill('815')
  await start.press('Enter')
  assert.equal(await start.inputValue(), '08:15')
  await start.fill('99')
  await start.press('Enter')
  assert.equal(await start.inputValue(), '08:15', 'not a time')
  // Esc closes the list and not the schedule. The arrows move from where it was.
  await start.press('ArrowDown')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.popup:not(.closing)').count(), 0)
  assert.equal(await page.locator('#sheet[open]').count(), 1)
  await start.press('ArrowDown')
  await start.press('ArrowDown')
  await start.press('ArrowDown')
  await start.press('Enter')
  assert.equal(await start.inputValue(), '08:30')
  // A shift into the next day says so, and one that is nearly a day long asks to be checked.
  const note = page.locator('#sheet .overnight').first()
  const type = async (time) => {
    await start.fill(time)
    await start.press('Enter')
  }
  await type('18:00')
  assert.equal(await note.textContent(), 'That’s 23 h, until the next day. Check the hours.')
  await type('08:30')
  assert.equal(await note.textContent(), '')
  // Removing a shift leaves nothing of it behind.
  const rows = await page.locator('#sheet .shift').count()
  await page.click('#sheet [data-act="add"]')
  assert.equal(await page.locator('#sheet .shift').count(), rows + 1)
  await page.locator('#sheet [data-act="remove"]').first().click()
  await page.waitForSelector('.ghost', { state: 'detached' })
  assert.equal(await page.locator('#sheet .shift').count(), rows)
  // The calendar moves the week, and the shifts go with it.
  await page.click('#sheet [data-picker="date"]')
  await page.click('[data-month="1"]')
  await page.click('[data-month="-1"]')
  assert.equal(await layout('.month.back'), 'grid', 'an earlier month')
  await page.focus('.month .first')
  assert.equal(await page.locator('.calendar .in').count(), 7)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.match(await page.textContent('#sheet .notice'), /already covers those dates/)
  await page.click('[data-act="close"]')
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })
  await page.click('[data-setting="minLength"] + button')
  await page.click('.popup [data-value="240"]')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('overlap:v1')).minLength), 240)
  assert.equal(await page.textContent('#minLength-value'), '4 h')
  assert.equal(await page.locator('#sheet .sheet').count(), 0, 'a closed schedule is cleared')

  // The hours people like to meet in come first, and stay chosen.
  await page.click('[data-setting="minLength"] + button')
  await page.click('.popup [data-value="120"]')
  await settled()
  const likes = () => page.textContent('.likings [aria-pressed="true"]')
  assert.equal(await likes(), 'Evening')
  const evening = await page.textContent('.best')
  const times = () => page.locator('.best .when, .options span').allTextContents().then((all) => all.map((text) => text.replace(/^.*, /, '')).sort())
  const possible = await times()
  await page.click('[data-liking="morning"]')
  assert.equal(await page.evaluate(() => document.activeElement.matches(':focus-visible')), false, 'no ring after a tap')
  await settled()
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('overlap:v1')).liking), 'morning')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.liking), 'morning', 'the choice keeps the focus')
  assert.notEqual(await page.textContent('.best'), evening)
  assert.deepEqual(await times(), possible, 'nothing is left out')
  await page.reload()
  assert.equal(await likes(), 'Morning')
  await page.click('[data-liking="any"]')
  assert.equal(await page.locator('.track .liked:not(.leaving)').count(), 0)
  await page.click('[data-liking="evening"]')
  await settled()
  assert.equal(await page.textContent('.best'), evening)

  // Another tab's changes show up here, and saving here keeps them.
  const other = await page.context().newPage()
  await other.goto(url)
  await other.click('[data-act="people"]')
  await other.click('[data-act="addrow"]')
  await other.fill('[data-row="2"]', 'Dana')
  await other.click('[data-act="savepeople"]')
  await page.waitForSelector('.person:nth-of-type(3)')
  await page.click('[data-act="language"]')
  await page.click('[data-act="language"]')
  const names = () => page.evaluate(() => JSON.parse(localStorage.getItem('overlap:v1')).people.map((p) => p.name))
  assert.deepEqual(await names(), ['Maya', 'Rob', 'Dana'])
  // Editing goes on when someone else is removed.
  await page.click('.person [data-act="edit"][data-who="1"]')
  await page.click('#sheet [data-act="add"]')
  const open = await page.locator('#sheet .shift').count()
  await other.click('[data-act="people"]')
  await other.click('[data-act="droprow"][data-row="2"]')
  await other.click('[data-act="savepeople"]')
  await other.close()
  await page.waitForSelector('.person:nth-of-type(3)', { state: 'detached' })
  assert.equal(await page.locator('#sheet .shift').count(), open, 'the edit stays open')
  await page.click('[data-act="close"]')
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  // A page left open for a month doesn't go on suggesting a time that has passed.
  const month = (ahead) => page.evaluate((ahead) => {
    window.RealDate ??= Date
    const Real = window.RealDate
    const now = () => Real.now() + (ahead ? 30 * 86_400_000 : 0)
    window.Date = class extends Real {
      constructor(...parts) { super(...(parts.length ? parts : [now()])) }
      static now() { return now() }
    }
    document.dispatchEvent(new Event('visibilitychange'))
  }, ahead)
  await month(true)
  assert.equal(await page.textContent('.hero h1'), 'That week is over')
  await month(false)

  // Closing asks only when something would be lost.
  const title = () => page.textContent('#question[open] h2')
  await page.click('.person [data-act="edit"][data-who="0"]')
  await page.click('[data-act="close"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })
  await page.click('.person [data-act="edit"][data-who="0"]')
  const before = await page.locator('#sheet .shift').count()
  await page.click('#sheet [data-act="add"]')
  await page.click('[data-act="close"]')
  assert.equal(await title(), 'Discard your changes?')
  await page.click('#question [value="no"]')
  assert.equal(await page.locator('#sheet .shift').count(), before + 1, 'kept editing')
  await page.keyboard.press('Escape')
  assert.equal(await title(), 'Discard your changes?')
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })
  assert.equal((await saved(page, 0))[0].shifts.length, 2, 'discarded')

  // Asking again right after "Keep editing" still takes the second answer.
  await page.click('.person [data-act="edit"][data-who="0"]')
  await page.click('#sheet [data-act="add"]')
  await page.evaluate(() => {
    const press = (selector) => document.querySelector(selector).click()
    press('[data-act="close"]')
    press('#question [value="no"]')
    press('[data-act="close"]')
  })
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  // Hebrew first names are read as Hebrew, even beside hours that only the English reader understands.
  await upload(page, 0, await rota(page, ['רוני', 'דניאל']))
  const hebrewNames = await page.locator('[data-act="pick"]').allTextContents()
  for (const name of ['דניאל', 'רוני']) assert.ok(hebrewNames.includes(name), `${name} is missing from ${hebrewNames}`)
  // Browsers draw letters a little differently, so a second spelling is fine. English letters aren't.
  assert.ok(!hebrewNames.some((name) => /[a-z]/i.test(name)), `Hebrew names read as English: ${hebrewNames}`)
  await page.click('[data-act="close"]')
  await page.click('#question [value="yes"]')
  await page.waitForSelector('#sheet:not([open])', { state: 'attached' })

  // A second group shares its people with the first, and each keeps its own meeting hours.
  const cards = () => page.locator('.person h2').allTextContents()
  const atFirst = await cards()
  const mayaWeeks = await saved(page, 0)
  assert.equal(await page.locator('.switch').count(), 0, 'no menu for one group')
  await page.click('[data-act="newgroup"]')
  assert.equal(await page.textContent('h1'), 'Who’s in the new group?')
  assert.deepEqual(await page.locator('[data-act="known"]').evaluateAll((all) => all.map((b) => b.getAttribute('aria-pressed'))), ['true', 'false'])
  await page.click('[data-act="savepeople"]')
  assert.equal(await page.textContent('[role="alert"]'), 'Add at least two names.')
  await page.fill('[data-row="0"]', 'Dana')
  await page.fill('[data-groupname]', 'Crew')
  await page.click('[data-act="savepeople"]')
  assert.equal(await page.textContent('.switch button'), 'Crew')
  assert.equal(await page.getAttribute('.switch button', 'aria-label'), 'Group: Crew')
  assert.deepEqual(await saved(page, 0), mayaWeeks, 'the schedule came along')
  assert.match(await page.textContent('.person:first-of-type'), /Also in another group/)
  await page.click('.switch > button')
  assert.deepEqual(await page.locator('.menu strong').allTextContents(), ['Rob', 'Crew'])
  assert.ok(await page.locator('.menu').evaluate((menu) => menu.getBoundingClientRect().right <= innerWidth), 'the menu fits')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.menu', { state: 'detached' })
  assert.equal(await page.evaluate(() => document.activeElement.dataset.act), 'groups', 'the focus goes back')
  // Another tab can show another group, and this one stays where it is.
  const beside2 = await page.context().newPage()
  await beside2.goto(url)
  await beside2.click('.switch > button')
  await beside2.click('.menu [data-group="1"]')
  assert.equal(await beside2.textContent('.switch > button'), 'Rob')
  await beside2.close()
  await page.click('[data-act="language"]')
  await page.click('[data-act="language"]')
  assert.equal(await page.textContent('.switch > button'), 'Crew')
  // Typing the name of someone in another group means them.
  await page.click('[data-act="people"]')
  await page.click('[data-act="addrow"]')
  await page.fill('[data-row="2"]', 'rob')
  assert.match(await page.textContent('[data-brings]'), /^Rob is already in another group/)
  await page.fill('[data-groupname]', 'Everyone from the evening shift crew')
  await page.click('[data-act="savepeople"]')
  assert.ok(await page.locator('header [data-act="language"]').evaluate((button) => button.getBoundingClientRect().right <= innerWidth), 'a long group name fits')
  assert.equal((await saved(page, 2)).length, 2, 'with the same schedule')
  // Someone who leaves one group stays in the other, so nothing is deleted.
  await page.click('[data-act="people"]')
  await page.click('[data-act="droprow"][data-row="2"]')
  await page.fill('[data-groupname]', 'Crew')
  assert.equal(await page.textContent('[data-act="savepeople"]'), 'Save')
  await page.click('[data-act="savepeople"]')
  await page.click('[data-act="people"]')
  await page.click('[data-act="deletegroup"]')
  assert.equal(await title(), 'Delete “Crew”?')
  assert.match(await page.textContent('#question'), /deletes Dana .* Maya stays/)
  await page.click('#question [value="yes"]')
  await page.waitForSelector('.person')
  assert.deepEqual([await page.locator('.switch').count(), await cards()], [0, atFirst], 'back to one group')
  assert.deepEqual(await saved(page, 0), mayaWeeks)

  // Deleting one schedule keeps the person and everyone else.
  await page.click('.person [data-act="edit"][data-who="0"]')
  await page.click('[data-act="deleteschedule"]')
  await page.click('#question [value="yes"]')
  assert.equal(await page.textContent('h1'), 'One more to go')
  assert.deepEqual([(await saved(page, 0)).length, (await saved(page, 1)).length], [0, 2])
  await page.click('[data-act="deleteall"]')
  await page.click('#question [value="yes"]')
  assert.equal(await page.textContent('h1'), 'Who’s meeting?')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  assert.equal(await layout('form.turn.back'), 'grid', 'the names after deleting everything')

  // One rota fills in everyone in the group who is in it.
  await page.fill('[data-row="0"]', 'Robert')
  await page.fill('[data-row="1"]', 'Daniel')
  await page.click('[data-act="addrow"]')
  await page.fill('[data-row="2"]', 'Danielle')
  await page.click('[data-act="savepeople"]')
  await upload(page, 0, await rota(page))
  assert.equal(await page.textContent('#sheet-title'), 'Who’s in this rota?')
  assert.deepEqual(await page.locator('.names-picked').allTextContents(), ['Robert', 'Daniel', 'Not in the table'])
  // A shift removed while checking stays removed, and nothing is saved yet.
  await page.click('[data-act="check"][data-who="1"]')
  await page.locator('#sheet [data-act="remove"]').first().click()
  await page.click('#sheet .save')
  assert.equal(await layout('.sheet.back'), 'grid', 'back to the rota')
  assert.deepEqual(await page.locator('.result small').allTextContents(), ['9 shifts', '8 shifts'])
  assert.equal((await saved(page, 0)).length, 0)
  // Names already used by someone else can't be picked again.
  await page.click('[data-act="names"][data-who="2"]')
  assert.equal(await page.locator('[data-act="spelling"][data-who="2"]:disabled').count(), 2)
  assert.equal(await page.textContent('[data-act="saverota"]'), 'Save 2 schedules')
  await page.click('[data-act="saverota"]')
  const daniel = Array.from({ length: 9 }, (_, c) => (c % 2 ? [c, 9, 15] : [c, 15, 22]))
  assert.deepEqual(shifts(await saved(page, 0)), [robert.slice(0, 7), robert.slice(7)], 'first from the list')
  assert.deepEqual(shifts(await saved(page, 1)), [daniel.slice(1, 7), daniel.slice(7)], 'second from the list')
  assert.equal((await saved(page, 2)).length, 0)
  // Rotas and someone's own list can come together, and what they add is joined.
  await upload(page, 2, [await rota(page), await list(page, [date(1), '18:00-21:00'])])
  assert.equal(await page.textContent('#sheet-title'), 'Who’s in this rota?')
  assert.deepEqual(await page.locator('.result .line small').allTextContents(), ['Nothing new', '9 shifts, 1 new', '1 shift'])
  await page.click('[data-act="saverota"]')
  assert.deepEqual(shifts(await saved(page, 2)), [[[1, 18, 21]]], 'own list beside a rota')
  assert.deepEqual(shifts(await saved(page, 0)), [robert.slice(0, 7), robert.slice(7)], 'the others stay')
  const reached = (path) => page.evaluate((p) => fetch(p, { cache: 'no-store' }).then((r) => r.ok, () => false), path)
  assert.equal(await reached('./ocr/heb.traineddata.gz'), true, 'Hebrew is kept too')
  const known = problems.length
  assert.equal(await reached('./sw.js'), false, 'the test really was offline')
  problems.length = known

  assert.deepEqual(problems, [])
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { chromium, devices, webkit } = await import('playwright-core')
  const { preview } = await import('vite')
  const safari = process.argv.includes('--safari')
  const site = process.argv.slice(2).find((argument) => !argument.startsWith('--'))
  // The live site sits in a folder, so the test does too.
  const server = site ? null : await preview({ base: '/overlap/', preview: { port: 4199, strictPort: true } })
  const executablePath = process.env.CHROME_PATH
  const browser = await (safari ? webkit.launch() : chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' }))
  try {
    // A context of its own, so the test can open a second tab beside the first.
    const context = await browser.newContext({ ...(safari && devices['iPhone 15']), locale: 'en-GB', viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    await smoke(page, site ?? 'http://localhost:4199/overlap/')
    console.log(`The page works in ${safari ? 'Safari’s engine' : 'Chrome'}.`)
  } finally {
    await browser.close()
    await server?.close()
  }
}
