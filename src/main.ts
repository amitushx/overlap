import '@fontsource-variable/rubik'
import './style.css'
import { busySpans, DAY_END, DAY_START, describeWindow, freeSpans, isUnclear, rankWindows, type Span, type Window } from './overlap.ts'
import { parseList, parseTable, sameName, tableNames } from './parse.ts'
import { readSchedule, toStoredImage } from './reader.ts'
import { clock, dayToIso, fromDay, isoToDay, makeShift, parseClock, sortShifts, sundayOf, today, type Day } from './schedule.ts'
import { load, save, type Shot } from './store.ts'
import { covers, daysOf, dayRange, indexFor, mergeWeeks, middleOf, pageStarts, sharedDays, sortWeeks, WEEK_DAYS, type Week } from './weeks.ts'

type Who = 0 | 1

/** The weeks being checked in the sheet, before they are saved. */
interface Draft {
  who: Who
  name: string
  weeks: Week[]
  /** The one of `weeks` on screen. */
  week: Week
  shots: Shot[]
  /** Weeks to add to the saved ones, rather than all the saved weeks. */
  adding: boolean
  reading: number | null
  message: string
}

const app = document.querySelector<HTMLElement>('#app')!
const sheet = document.querySelector<HTMLDialogElement>('#sheet')!
const fileInput = document.querySelector<HTMLInputElement>('#file')!

const state = load()
let draft: Draft | null = null
let notice = ''
/** A day in the week on screen. */
let viewing: Day = today()

// ---- Text helpers ----

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const format = (day: Day, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(fromDay(day))
const longDay = (day: Day) => format(day, { weekday: 'long' })
const shortDate = (day: Day) => format(day, { day: 'numeric', month: 'short' })
const weekLabel = (start: Day, days = WEEK_DAYS) => `${shortDate(start)} to ${shortDate(start + days - 1)}`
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

const chevrons = { back: 'M15 6l-6 6l6 6', next: 'M9 6l6 6l-6 6' }

/** Arrows to the weeks before and after, or nothing when there is only one. */
function weekNav(act: string, labels: string[], index: number): string {
  if (labels.length < 2) return ''
  const arrow = (side: 'back' | 'next', to: number) =>
    `<button class="quiet" data-act="${act}" data-to="${to}" data-side="${side}" aria-label="${side === 'back' ? 'Earlier' : 'Later'} week${labels[to] ? `, ${labels[to]}` : ''}"${labels[to] ? '' : ' disabled'}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${chevrons[side]}"/></svg></button>`
  return `<nav class="weeks" aria-label="Weeks">${arrow('back', index - 1)}<strong>${labels[index]}</strong>${arrow('next', index + 1)}</nav>`
}

/** Drawing replaces the arrows, so put the focus back, and slide the new week in from its side. */
function afterTurn(root: HTMLElement, side: string): void {
  const arrow = root.querySelector<HTMLButtonElement>(`.weeks [data-side="${side}"]`)
  ;(arrow?.disabled ? root.querySelector<HTMLElement>('.weeks button:enabled') : arrow)?.focus({ preventScroll: true })
  root.querySelector('.turn')?.classList.add(side)
}

// ---- Main screen ----

function pages(): { starts: Day[]; index: number } {
  const starts = pageStarts(state.people[0].weeks, state.people[1].weeks)
  return { starts, index: indexFor(starts.map((s) => s + WEEK_DAYS), viewing) }
}

function render(): void {
  const [a, b] = [state.people[0].weeks, state.people[1].weeks]
  const { starts, index } = pages()
  const page = starts[index]
  app.innerHTML = `
    <header><img src="./icon.svg" alt="" width="28" height="28"><span>Overlap</span></header>
    ${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}
    ${a.length && b.length ? weekNav('page', starts.map((s) => weekLabel(s)), index) : ''}
    <div class="turn">${page !== undefined && a.length && b.length ? results(a, b, page) : intro()}
    <section class="people" aria-label="Schedules">${personCard(0, page)}${personCard(1, page)}</section></div>
    <p class="privacy">Screenshots are read and kept on this device. Nothing is uploaded.</p>`
}

function intro(): string {
  const added = state.people.some((p) => p.weeks.length)
  return `<section class="hero">
    <h1>${added ? 'One more to go' : 'When are we both free?'}</h1>
    <p>${added ? 'Add the other schedule to see your times together.' : 'Add a screenshot of each work schedule to find your best time together.'}</p>
  </section>`
}

const addButtons = (who: Who) => `<div class="actions">
    <button class="primary" data-act="upload" data-who="${who}">Add screenshot</button>
    <button class="quiet" data-act="manual" data-who="${who}">Type it in</button>
  </div>`

function personCard(who: Who, page: Day | undefined): string {
  const { weeks } = state.people[who]
  const swatch = `<i class="swatch p${who}"></i>`
  if (page === undefined || !weeks.length) return `<div class="person"><h2>${swatch}${scheduleOf(who)}</h2>${addButtons(who)}</div>`
  const days = dayRange(page, WEEK_DAYS)
  const count = weeks.flatMap((w) => w.shifts).filter((s) => days.includes(s.day)).length
  const known = weeks.some((w) => days.some((day) => covers(w, day)))
  return `<div class="person">
    <h2>${swatch}${scheduleOf(who)}</h2>
    <p>${weekLabel(page)}, ${known ? `${count} ${count === 1 ? 'shift' : 'shifts'}` : 'not added yet'}</p>
    <div class="actions">
      <button class="quiet" data-act="edit" data-who="${who}">Check or edit</button>
      <button class="quiet" data-act="upload" data-who="${who}">New screenshot</button>
    </div>
  </div>`
}

function results(a: Week[], b: Week[], page: Day): string {
  const days = sharedDays(a, b, page)
  if (days.length === 0) {
    const missing = ([a, b] as const).findIndex((weeks) => !dayRange(page, WEEK_DAYS).some((day) => weeks.some((w) => covers(w, day))))
    if (missing < 0) return `<section class="hero"><h1>No days in common</h1><p>The two schedules cover different days of this week.</p></section>`
    const who = missing as Who
    return `<section class="hero"><h1>${scheduleOf(who)} is missing</h1>
      <p>Add ${weekLabel(page)} to see your times together.</p>${addButtons(who)}</section>`
  }
  const clockNow = new Date()
  const now = { day: today(), minute: clockNow.getHours() * 60 + clockNow.getMinutes() }
  const windows = rankWindows(a, b, page, { minLength: state.minLength, buffer: state.buffer, now })
  const [best, ...others] = windows
  let hero: string
  if (best) {
    hero = `<section class="hero best">
      <p>Best time together</p>
      <h1>${longDay(best.day)} ${describeWindow(best)}</h1>
      <p class="when">${shortDate(best.day)}, ${clock(best.start)} to ${endClock(best.end)}</p>
    </section>`
  } else if (days.at(-1)! < now.day) {
    hero = `<section class="hero"><h1>That week is over</h1><p>${pages().starts.at(-1)! > page ? 'Use the arrow above to see the next one.' : 'Add new screenshots to plan the next one.'}</p></section>`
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

function weekView(a: Week[], b: Week[], days: Day[]): string {
  const shifts = [a, b].map((weeks) => weeks.flatMap((w) => w.shifts))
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
    const busy = [busySpans(shifts[0]!, day, state.buffer), busySpans(shifts[1]!, day, state.buffer)] as const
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

function openDraft(who: Who, source: Pick<Draft, 'weeks' | 'shots' | 'adding'>, day: Day): Draft {
  const { weeks, shots, adding } = structuredClone(source)
  draft = { who, name: state.people[who].name, weeks, week: weekFor(weeks, day), shots, adding, reading: null, message: '' }
  renderSheet()
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  return draft
}

const weekFor = (weeks: Week[], day: Day): Week => weeks[indexFor(weeks.map((w) => w.weekStart + w.days), day)]!
const blankWeek = (weekStart: Day): Week => ({ weekStart, days: WEEK_DAYS, shifts: [], unclear: [] })

/** Starts on the other person's week when there is one, since the two have to match. */
function openBlank(who: Who): Draft {
  const { starts, index } = pages()
  const page = starts[index] ?? sundayOf(today())
  const other = state.people[who === 0 ? 1 : 0].weeks.find((w) => covers(w, middleOf(blankWeek(page))))
  const start = other?.days === WEEK_DAYS ? other.weekStart : page
  return openDraft(who, { weeks: [blankWeek(start)], shots: [], adding: true }, start)
}

/** The screenshot the week on screen came from. */
const shotOf = (d: Draft): Shot | undefined => d.shots.find((s) => s.id === d.week.shot)
const namesOf = (shot: Shot | undefined): string[] => (shot?.table ? tableNames(shot.table, shot.readOn) : [])

/** Shows weeks just read from a screenshot, in place of the ones read from it before. */
function useWeeks(d: Draft, shot: Shot, weeks: Week[], day: Day): void {
  const rest = d.weeks.filter((w) => w.shot !== shot.id)
  d.weeks = mergeWeeks(weeks.map((w) => ({ ...w, shot: shot.id })), rest)
  d.week = weekFor(d.weeks, day)
}

function applyPicked(d: Draft, shot: Shot, day: Day): void {
  const weeks = parseTable(shot.table!, shot.picked, shot.readOn)
  if (weeks) useWeeks(d, shot, weeks, day)
}

async function readInto(who: Who, file: Blob): Promise<void> {
  const d = openBlank(who)
  const shot: Shot = { id: Math.max(0, ...state.people[who].shots.map((s) => s.id)) + 1, readOn: today(), picked: [] }
  d.shots = [shot]
  d.week.shot = shot.id
  d.reading = 0
  renderSheet()
  try {
    shot.image = await toStoredImage(file)
    const result = await readSchedule(file, (fraction) => {
      d.reading = fraction
      const bar = draft === d ? sheet.querySelector('progress') : null
      if (bar) bar.value = fraction
    })
    if (result.kind === 'table') {
      const names = tableNames(result.table, shot.readOn)
      if (names.length) {
        shot.table = result.table
        shot.picked = names.filter((n) => d.name && sameName(n, d.name))
        applyPicked(d, shot, shot.readOn)
      } else d.message = 'I couldn’t find the dates in this table. You can add the shifts by hand.'
    } else {
      const weeks = parseList(result.text, shot.readOn)
      if (weeks) useWeeks(d, shot, weeks, shot.readOn)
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
  const shot = shotOf(d)
  const names = namesOf(shot)
  const image = shot?.image
    ? `<details class="shot"><summary>Show screenshot</summary><div><img src="${esc(shot.image)}" alt="Uploaded schedule"></div></details>`
    : ''
  const needsName = d.adding && names.length > 0 && !shot!.picked.length
  const labels = d.weeks.map((w) => weekLabel(w.weekStart, w.days))
  const replaced = d.adding ? state.people[d.who].weeks.filter((w) => daysOf(w).some((day) => d.weeks.some((added) => covers(added, day)))) : []
  let body: string
  if (d.reading !== null) {
    body = `<div class="reading" role="status"><p>Reading the screenshot. A big table can take up to a minute on a phone.</p>
      <progress max="1" value="${d.reading}"></progress></div>`
  } else {
    body = `
      ${d.message ? `<p class="notice">${esc(d.message)}</p>` : ''}
      ${names.length ? namePicker(d, names, shot!.picked) : ''}
      ${needsName ? '' : `<label class="field">Name <input data-field="name" value="${esc(d.name)}" placeholder="${d.who === 0 ? 'You' : 'Partner'}" dir="auto" autocomplete="off"></label>
      ${replaced.length ? `<p class="notice">Saving replaces what you already have for ${replaced.map((w) => weekLabel(w.weekStart, w.days)).join(' and ')}.</p>` : ''}
      ${image}
      ${weekNav('turn', labels, d.weeks.indexOf(d.week))}
      <div class="turn">
        <label class="field">Week starting <input type="date" data-field="week" value="${dayToIso(d.week.weekStart)}" required></label>
        ${dayList(d)}
      </div>
      <div class="actions">
        ${d.adding ? '' : '<button class="quiet" data-act="addweek">Add a week</button>'}
        ${d.weeks.length > 1 ? '<button class="quiet" data-act="dropweek">Remove this week</button>' : ''}
      </div>`}`
  }
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${needsName && d.reading === null ? 'Who is this for?' : scheduleOf(d.who)}</h2>
      <button class="quiet" data-act="close">Cancel</button></div>
    ${body}
    ${d.reading === null && !needsName ? '<button class="primary save" data-act="save">Save schedule</button>' : ''}
  </div>`
}

function namePicker(d: Draft, names: string[], picked: string[]): string {
  const hint = picked.length
    ? 'If the name shows up with more than one spelling, tap each of them.'
    : `Tap ${d.who === 0 ? 'your name' : 'your partner’s name'}. If it shows up with more than one spelling, tap each of them.`
  return `<fieldset class="names"><legend>Names in this table</legend><p>${hint}</p>${names
    .map((n) => `<button data-act="pick" data-name="${esc(n)}" aria-pressed="${picked.includes(n)}"><bdi>${esc(n)}</bdi></button>`)
    .join('')}</fieldset>`
}

function dayList(d: Draft): string {
  const { shifts } = d.week
  return `<ul class="days">${daysOf(d.week).map((day) => {
    const rows = shifts.flatMap((s, index) =>
      s.day !== day
        ? []
        : [
            `<div class="shift"><input type="time" value="${clock(s.start)}" data-index="${index}" data-edge="start" aria-label="${longDay(day)} start" required>
            <span>to</span><input type="time" value="${clock(s.end)}" data-index="${index}" data-edge="end" aria-label="${longDay(day)} end" required>
            <button class="quiet" data-act="remove" data-index="${index}" aria-label="Remove ${longDay(day)} ${clock(s.start)} shift">Remove</button></div>`,
          ],
    )
    const unread = isUnclear([d.week], day)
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
  d.week.unclear = d.week.unclear.filter((u) => u !== day)
}

const middleOfPage = (): Day => {
  const { starts, index } = pages()
  return middleOf(blankWeek(starts[index]!))
}

/** Opens a saved schedule, at one day when the week view asked for it. */
function edit(who: Who, day?: string): void {
  openDraft(who, { ...state.people[who], adding: false }, day ? Number(day) : middleOfPage())
  const row = day && sheet.querySelector<HTMLElement>(`li[data-day="${day}"]`)
  if (!row) return
  row.scrollIntoView({ block: 'center' })
  row.querySelector<HTMLElement>('[data-act="add"]')?.focus({ preventScroll: true })
}

/** Shifts keep their weekday. Weeks from one screenshot move together, since a wrong guess affects them all. */
function moveWeek(d: Draft, by: number): void {
  const moving = d.weeks.filter((w) => w === d.week || (w.shot !== undefined && w.shot === d.week.shot))
  const taken = d.weeks.filter((w) => !moving.includes(w)).flatMap(daysOf)
  d.message = ''
  if (moving.flatMap(daysOf).some((day) => taken.includes(day + by))) {
    d.message = 'Another week already covers those dates.'
    return
  }
  for (const week of moving) {
    week.weekStart += by
    week.shifts = week.shifts.map((s) => ({ ...s, day: s.day + by }))
    week.unclear = week.unclear.map((u) => u + by)
  }
  d.weeks = sortWeeks(d.weeks)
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
      return void openBlank(who)
    case 'edit':
      return edit(who, button.dataset.day)
    case 'page':
      viewing = middleOf(blankWeek(pages().starts[Number(button.dataset.to)]!))
      render()
      return afterTurn(app, button.dataset.side!)
    case 'close':
      return sheet.close()
  }
  if (!d) return
  switch (button.dataset.act) {
    case 'pick': {
      const name = button.dataset.name!
      const shot = shotOf(d)!
      const picked = shot.picked.includes(name) ? shot.picked.filter((n) => n !== name) : [...shot.picked, name]
      // Without a name every day would look free.
      if (!picked.length && !d.adding) return
      shot.picked = picked
      if (!d.name && shot.picked.length) d.name = name
      applyPicked(d, shot, middleOf(d.week))
      break
    }
    case 'add': {
      const day = Number(button.dataset.day)
      d.week.shifts = sortShifts([...d.week.shifts, makeShift(day, 9 * 60, 17 * 60)])
      settle(d, day)
      break
    }
    case 'settle':
      settle(d, Number(button.dataset.day))
      break
    case 'remove':
      d.week.shifts.splice(Number(button.dataset.index), 1)
      break
    case 'turn':
      d.week = d.weeks[Number(button.dataset.to)]!
      d.message = ''
      renderSheet()
      return afterTurn(sheet, button.dataset.side!)
    case 'addweek': {
      const last = d.weeks.at(-1)!
      d.week = blankWeek(last.weekStart + last.days)
      d.weeks.push(d.week)
      renderSheet()
      return afterTurn(sheet, 'next')
    }
    case 'dropweek': {
      const index = d.weeks.indexOf(d.week)
      d.weeks.splice(index, 1)
      d.week = d.weeks[Math.min(index, d.weeks.length - 1)]!
      break
    }
    case 'save': {
      const person = state.people[d.who]
      const added = d.weeks.map((w) => ({ ...w, shifts: sortShifts(w.shifts) }))
      const weeks = d.adding ? mergeWeeks(person.weeks, added) : added
      const shots = d.adding ? [...person.shots, ...d.shots] : d.shots
      state.people[d.who] = { name: d.name.trim(), weeks, shots: shots.filter((s) => weeks.some((w) => w.shot === s.id)) }
      viewing = middleOf(d.week)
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
    if (day !== null) moveWeek(draft, day - draft.week.weekStart)
    renderSheet()
  } else if (input.dataset.edge) {
    const index = Number(input.dataset.index)
    const shift = draft.week.shifts[index]!
    const value = parseClock(input.value)
    if (value === null) return void (input.value = clock(input.dataset.edge === 'start' ? shift.start : shift.end))
    const [start, end] = input.dataset.edge === 'start' ? [value, shift.end % 1440] : [shift.start, value]
    draft.week.shifts[index] = makeShift(shift.day, start, end)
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
