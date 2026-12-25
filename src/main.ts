import '@fontsource-variable/rubik'
import './style.css'
import { busySpans, DAY_END, DAY_START, describeWindow, freeSpans, isUnclear, rankWindows, sharedDays, WEEK_DAYS, type Span, type Window } from './overlap.ts'
import { parseList, parseTable, sameName, tableNames } from './parse.ts'
import { readSchedule, toStoredImage } from './reader.ts'
import { clock, dayToIso, fromDay, isoToDay, makeShift, parseClock, sortShifts, sundayOf, today, type Day } from './schedule.ts'
import { load, save, type Schedule } from './store.ts'

type Who = 0 | 1

/** The schedule being checked in the sheet, before it is saved. */
interface Draft {
  who: Who
  name: string
  schedule: Schedule
  names: string[]
  picked: string[]
  reading: number | null
  message: string
}

const app = document.querySelector<HTMLElement>('#app')!
const sheet = document.querySelector<HTMLDialogElement>('#sheet')!
const fileInput = document.querySelector<HTMLInputElement>('#file')!

const state = load()
let draft: Draft | null = null
let notice = ''

// ---- Text helpers ----

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const format = (day: Day, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(fromDay(day))
const longDay = (day: Day) => format(day, { weekday: 'long' })
const shortDate = (day: Day) => format(day, { day: 'numeric', month: 'short' })
const weekLabel = (start: Day) => `${shortDate(start)} to ${shortDate(start + WEEK_DAYS - 1)}`
const endClock = (end: number) => (end === DAY_END ? 'midnight' : clock(end))

const nameOf = (who: Who) => state.people[who].name || (who === 0 ? 'You' : 'Partner')
const scheduleOf = (who: Who) => {
  const { name } = state.people[who]
  if (name) return `<bdi>${esc(name)}</bdi>’s schedule`
  return who === 0 ? 'Your schedule' : 'Partner’s schedule'
}

function hours(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')
}

/** Outline icon from Tabler Icons (MIT). */
const alertIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 8v4M12 16h.01"/></svg>'

// ---- Main screen ----

function render(): void {
  const [a, b] = [state.people[0].schedule, state.people[1].schedule]
  app.innerHTML = `
    <header><img src="./icon.svg" alt="" width="28" height="28"><span>Overlap</span></header>
    ${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}
    ${a && b ? results(a, b) : intro()}
    <section class="people" aria-label="Schedules">${personCard(0)}${personCard(1)}</section>
    <p class="privacy">Screenshots are read and kept on this device. Nothing is uploaded.</p>`
}

function intro(): string {
  const added = state.people.some((p) => p.schedule)
  return `<section class="hero">
    <h1>${added ? 'One more to go' : 'When are we both free?'}</h1>
    <p>${added ? 'Add the other schedule to see your times together.' : 'Add a screenshot of each work schedule to find your best time together.'}</p>
  </section>`
}

function personCard(who: Who): string {
  const { schedule } = state.people[who]
  const swatch = `<i class="swatch p${who}"></i>`
  if (!schedule) {
    return `<div class="person">
      <h2>${swatch}${scheduleOf(who)}</h2>
      <div class="actions">
        <button class="primary" data-act="upload" data-who="${who}">Add screenshot</button>
        <button class="quiet" data-act="manual" data-who="${who}">Type it in</button>
      </div>
    </div>`
  }
  const count = schedule.shifts.length
  return `<div class="person">
    <h2>${swatch}${scheduleOf(who)}</h2>
    <p>${weekLabel(schedule.weekStart)}, ${count} ${count === 1 ? 'shift' : 'shifts'}</p>
    <div class="actions">
      <button class="quiet" data-act="edit" data-who="${who}">Check or edit</button>
      <button class="quiet" data-act="upload" data-who="${who}">New screenshot</button>
    </div>
  </div>`
}

function results(a: Schedule, b: Schedule): string {
  const days = sharedDays(a, b)
  if (days.length === 0) {
    return `<section class="hero"><h1>Different weeks</h1>
      <p>${scheduleOf(0)} covers ${weekLabel(a.weekStart)}. ${scheduleOf(1)} covers ${weekLabel(b.weekStart)}. Add screenshots of the same week.</p></section>`
  }
  const clockNow = new Date()
  const now = { day: today(), minute: clockNow.getHours() * 60 + clockNow.getMinutes() }
  const windows = rankWindows(a, b, { minLength: state.minLength, buffer: state.buffer, now })
  const [best, ...others] = windows
  let hero: string
  if (best) {
    hero = `<section class="hero best">
      <p>Best time together</p>
      <h1>${longDay(best.day)} ${describeWindow(best)}</h1>
      <p class="when">${shortDate(best.day)}, ${clock(best.start)} to ${endClock(best.end)}</p>
    </section>`
  } else if (days.at(-1)! < now.day) {
    hero = `<section class="hero"><h1>That week is over</h1><p>Add new screenshots to plan the next one.</p></section>`
  } else if (days.some((day) => day >= now.day && (isUnclear(a, day) || isUnclear(b, day)))) {
    hero = `<section class="hero"><h1>Some hours are missing</h1><p>Check the striped days below to see your times together.</p></section>`
  } else {
    hero = `<section class="hero"><h1>No shared time this long</h1><p>Try a shorter meeting or less travel time below.</p></section>`
  }
  return `${hero}
    ${others.length ? `<section><h2>Also possible</h2><ul class="options">${others.map(option).join('')}</ul></section>` : ''}
    ${weekView(a, b, days)}
    <section class="settings" aria-label="Preferences">
      ${select('minLength', 'At least', [60, 120, 180, 240], state.minLength)}
      ${select('buffer', 'Travel time around shifts', [0, 15, 30, 45, 60, 90], state.buffer)}
    </section>`
}

const option = (w: Window) => `<li>
  <strong>${longDay(w.day)} ${describeWindow(w)}</strong>
  <span>${clock(w.start)} to ${endClock(w.end)}</span>
  <small>${shortDate(w.day)}</small><small>${hours(w.end - w.start)}</small>
</li>`

const select = (key: string, label: string, values: number[], current: number) => `<label>${label}
  <select data-setting="${key}">${values
    .map((v) => `<option value="${v}"${v === current ? ' selected' : ''}>${v ? hours(v) : 'None'}</option>`)
    .join('')}</select></label>`

function weekView(a: Schedule, b: Schedule, days: Day[]): string {
  const range = DAY_END - DAY_START
  const bar = (kind: string) => ([start, end]: Span) =>
    `<i class="${kind}" style="left:${((start - DAY_START) / range) * 100}%;width:${((end - start) / range) * 100}%"></i>`
  const spoken = (spans: Span[]) => spans.map(([s, e]) => `${clock(s)} to ${endClock(e)}`).join(', ') || 'none'
  const rows = days.map((day) => {
    const label = `<span class="day">${format(day, { weekday: 'short' })} <small>${fromDay(day).getUTCDate()}</small></span>`
    const unread = ([0, 1] as const).find((who) => isUnclear(who === 0 ? a : b, day))
    if (unread !== undefined) {
      return `<li>${label}<button class="unread" data-act="edit" data-who="${unread}" data-day="${day}" aria-label="Check hours on ${longDay(day)}, ${esc(nameOf(unread))}">
        <span class="track"><span class="tag">${alertIcon}Check hours</span></span></button></li>`
    }
    const busy = [busySpans(a.shifts, day, state.buffer), busySpans(b.shifts, day, state.buffer)] as const
    const both = freeSpans([...busy[0], ...busy[1]])
    return `<li>${label}
      <span class="track" role="img" aria-label="Both free: ${spoken(both)}">
        ${freeSpans(busy[0]).map(bar('p0')).join('')}${freeSpans(busy[1]).map(bar('p1')).join('')}${both.map(bar('both')).join('')}
      </span></li>`
  })
  const ticks = [9, 12, 15, 18, 21, 24].map(
    (h) => `<span style="left:${((h * 60 - DAY_START) / range) * 100}%">${h === 24 ? '00' : String(h).padStart(2, '0')}</span>`,
  )
  return `<section class="week"><h2>The week</h2>
    <p class="legend"><span><i class="swatch p0"></i><bdi>${esc(nameOf(0))}</bdi> free</span><span><i class="swatch p1"></i><bdi>${esc(nameOf(1))}</bdi> free</span><span><i class="swatch both"></i>Both</span></p>
    <ul>${rows.join('')}</ul><div class="ticks" aria-hidden="true">${ticks.join('')}</div></section>`
}

// ---- Schedule sheet ----

function openDraft(who: Who, schedule: Schedule): Draft {
  const table = schedule.table
  draft = {
    who,
    name: state.people[who].name,
    schedule: structuredClone(schedule),
    names: table ? tableNames(table, today()) : [],
    picked: [],
    reading: null,
    message: '',
  }
  draft.picked = draft.names.filter((n) => draft!.name && sameName(n, draft!.name))
  renderSheet()
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  return draft
}

/** Starts on the other person's week when there is one, since the two have to match. */
const blankSchedule = (who: Who): Schedule => ({
  weekStart: state.people[who === 0 ? 1 : 0].schedule?.weekStart ?? sundayOf(today()),
  shifts: [],
  unclear: [],
})

function applyPicked(d: Draft): void {
  const week = parseTable(d.schedule.table!, d.picked, today())
  if (!week) return
  d.schedule.weekStart = week.weekStart
  d.schedule.shifts = week.shifts
  d.schedule.unclear = week.unclear
}

async function readInto(who: Who, file: Blob): Promise<void> {
  const d = openDraft(who, blankSchedule(who))
  d.reading = 0
  renderSheet()
  try {
    d.schedule.image = await toStoredImage(file)
    const result = await readSchedule(file, (fraction) => {
      d.reading = fraction
      const bar = draft === d ? sheet.querySelector('progress') : null
      if (bar) bar.value = fraction
    })
    if (result.kind === 'table') {
      d.names = tableNames(result.table, today())
      if (d.names.length) {
        d.schedule.table = result.table
        d.picked = d.names.filter((n) => d.name && sameName(n, d.name))
        applyPicked(d)
      } else d.message = 'I couldn’t find the dates in this table. You can add the shifts by hand.'
    } else {
      const week = parseList(result.text, today())
      if (week) Object.assign(d.schedule, week)
      else d.message = 'I couldn’t find any shifts in this image. You can add them by hand.'
    }
  } catch (error) {
    console.error(error)
    d.message = 'I couldn’t read this image. Try a PNG or JPEG screenshot, or add the shifts by hand.'
  }
  d.reading = null
  if (draft === d) renderSheet()
}

function renderSheet(): void {
  const d = draft
  if (!d) return
  const { schedule } = d
  const image = schedule.image
    ? `<details class="shot"><summary>Show screenshot</summary><div><img src="${esc(schedule.image)}" alt="Uploaded schedule"></div></details>`
    : ''
  const needsName = d.names.length > 0 && d.picked.length === 0
  let body: string
  if (d.reading !== null) {
    body = `<div class="reading" role="status"><p>Reading the screenshot. A big table can take up to a minute on a phone.</p>
      <progress max="1" value="${d.reading}"></progress></div>`
  } else {
    body = `
      ${d.message ? `<p class="notice">${esc(d.message)}</p>` : ''}
      ${d.names.length ? namePicker(d) : ''}
      ${needsName ? '' : `<label class="field">Name <input data-field="name" value="${esc(d.name)}" placeholder="${d.who === 0 ? 'You' : 'Partner'}" dir="auto" autocomplete="off"></label>
      <label class="field">Week starting <input type="date" data-field="week" value="${dayToIso(schedule.weekStart)}" required></label>
      ${image}${dayList(d)}`}`
  }
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${needsName && d.reading === null ? 'Who is this for?' : scheduleOf(d.who)}</h2>
      <button class="quiet" data-act="close">Cancel</button></div>
    ${body}
    ${d.reading === null && !needsName ? '<button class="primary save" data-act="save">Save schedule</button>' : ''}
  </div>`
}

function namePicker(d: Draft): string {
  const hint = d.picked.length
    ? 'If the name shows up with more than one spelling, tap each of them.'
    : `Tap ${d.who === 0 ? 'your name' : 'your partner’s name'}. If it shows up with more than one spelling, tap each of them.`
  return `<fieldset class="names"><legend>Names in this table</legend><p>${hint}</p>${d.names
    .map((n) => `<button data-act="pick" data-name="${esc(n)}" aria-pressed="${d.picked.includes(n)}"><bdi>${esc(n)}</bdi></button>`)
    .join('')}</fieldset>`
}

function dayList(d: Draft): string {
  const { weekStart, shifts } = d.schedule
  return `<ul class="days">${Array.from({ length: WEEK_DAYS }, (_, i) => {
    const day = weekStart + i
    const rows = shifts.flatMap((s, index) =>
      s.day !== day
        ? []
        : [
            `<div class="shift"><input type="time" value="${clock(s.start)}" data-index="${index}" data-edge="start" aria-label="${longDay(day)} start" required>
            <span>to</span><input type="time" value="${clock(s.end)}" data-index="${index}" data-edge="end" aria-label="${longDay(day)} end" required>
            <button class="quiet" data-act="remove" data-index="${index}" aria-label="Remove ${longDay(day)} ${clock(s.start)} shift">Remove</button></div>`,
          ],
    )
    const unread = isUnclear(d.schedule, day)
    const add = (label: string, style: string) =>
      `<button class="${style}" data-act="add" data-day="${day}" aria-label="${label} on ${longDay(day)}">${label}</button>`
    const settleRow = `<p class="notice">${alertIcon}${rows.length ? 'The name is on this day again, but those hours couldn’t be read.' : 'The name is on this day, but the hours couldn’t be read.'}</p>
      <div class="actions">${add('Add hours', 'primary')}
      <button class="quiet" data-act="settle" data-day="${day}">${rows.length ? 'No other shift' : 'Free that day'}</button></div>`
    return `<li data-day="${day}"><div class="dayhead"><strong>${longDay(day)}</strong> <small>${shortDate(day)}</small>
      ${unread ? '' : add('Add shift', 'quiet')}</div>
      ${rows.join('') || (unread ? '' : '<p class="off">Free</p>')}
      ${unread ? settleRow : ''}</li>`
  }).join('')}</ul>`
}

// ---- Events ----

function settle(d: Draft, day: Day): void {
  d.schedule.unclear = d.schedule.unclear.filter((u) => u !== day)
}

/** Opens a saved schedule, at one day when the week view asked for it. */
function edit(who: Who, day?: string): void {
  openDraft(who, state.people[who].schedule!)
  const row = day && sheet.querySelector<HTMLElement>(`li[data-day="${day}"]`)
  if (!row) return
  row.scrollIntoView({ block: 'center' })
  row.querySelector<HTMLElement>('[data-act="add"]')?.focus({ preventScroll: true })
}

let uploadFor: Who = 0

function act(button: HTMLElement): void {
  const who = Number(button.dataset.who) as Who
  const d = draft
  switch (button.dataset.act) {
    case 'upload':
      uploadFor = who
      fileInput.value = ''
      return fileInput.click()
    case 'manual':
      return void openDraft(who, blankSchedule(who))
    case 'edit':
      return edit(who, button.dataset.day)
    case 'close':
      return sheet.close()
  }
  if (!d) return
  switch (button.dataset.act) {
    case 'pick': {
      const name = button.dataset.name!
      d.picked = d.picked.includes(name) ? d.picked.filter((n) => n !== name) : [...d.picked, name]
      if (!d.name && d.picked.length) d.name = name
      applyPicked(d)
      break
    }
    case 'add': {
      const day = Number(button.dataset.day)
      d.schedule.shifts = sortShifts([...d.schedule.shifts, makeShift(day, 9 * 60, 17 * 60)])
      settle(d, day)
      break
    }
    case 'settle':
      settle(d, Number(button.dataset.day))
      break
    case 'remove':
      d.schedule.shifts.splice(Number(button.dataset.index), 1)
      break
    case 'save': {
      const { weekStart, shifts, unclear } = d.schedule
      const inWeek = (day: Day) => day >= weekStart && day < weekStart + WEEK_DAYS
      d.schedule.shifts = sortShifts(shifts.filter((s) => inWeek(s.day)))
      d.schedule.unclear = unclear.filter(inWeek)
      state.people[d.who] = { name: d.name.trim(), schedule: d.schedule }
      persist()
      sheet.close()
      scrollTo({ top: 0 })
      return
    }
  }
  renderSheet()
}

function persist(): void {
  notice = save(state) ? '' : 'This browser’s storage is full, so changes will be lost when you close the page.'
  render()
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-act]')
  if (button) act(button)
})

app.addEventListener('change', (event) => {
  const input = event.target as HTMLSelectElement
  const key = input.dataset.setting
  if (key !== 'minLength' && key !== 'buffer') return
  state[key] = Number(input.value)
  persist()
  app.querySelector<HTMLElement>(`[data-setting="${key}"]`)?.focus()
})

sheet.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement
  if (draft && input.dataset.field === 'name') draft.name = input.value
})

sheet.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement
  if (!draft) return
  if (input.dataset.field === 'week') {
    const day = isoToDay(input.value)
    if (day !== null) {
      // Shifts keep their weekday, so a wrongly guessed week is one change to fix.
      const moved = day - draft.schedule.weekStart
      draft.schedule.weekStart = day
      draft.schedule.shifts = draft.schedule.shifts.map((s) => ({ ...s, day: s.day + moved }))
      draft.schedule.unclear = draft.schedule.unclear.map((u) => u + moved)
    }
    renderSheet()
  } else if (input.dataset.edge) {
    const index = Number(input.dataset.index)
    const shift = draft.schedule.shifts[index]!
    const value = parseClock(input.value)
    if (value === null) return void (input.value = clock(input.dataset.edge === 'start' ? shift.start : shift.end))
    const [start, end] = input.dataset.edge === 'start' ? [value, shift.end % 1440] : [shift.start, value]
    draft.schedule.shifts[index] = makeShift(shift.day, start, end)
  }
})

sheet.addEventListener('close', () => {
  draft = null
  sheet.innerHTML = ''
})

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) void readInto(uploadFor, file)
})

render()
