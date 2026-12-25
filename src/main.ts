import '@fontsource-variable/rubik'
import './style.css'
import { DAY_END, DAY_START, describeWindow, freeCounts, freeSpans, hiddenSpans, isUnclear, nearMisses, rankWindows, takenSpans, type NearMiss, type Span, type Window } from './overlap.ts'
import { calendarRange, parseCalendar } from './calendar.ts'
import { readCalendarView, readEventList } from './calview.ts'
import { parseList, parseTable, sameName, tableNames } from './parse.ts'
import { readSchedule, toStoredImage, type PageRead } from './reader.ts'
import { clock, dayToIso, fromDay, isoToDay, makeShift, parseClock, sameShift, sortShifts, sundayOf, today, type Day, type Shift } from './schedule.ts'
import { clear, emptyPerson, emptyState, load, MAX_PEOPLE, save, type Shot } from './store.ts'
import { combineWeeks, covers, daysOf, dayRange, indexFor, isKnown, mergeWeeks, middleOf, pageStarts, sharedDays, shotsOf, sortWeeks, WEEK_DAYS, type Week } from './weeks.ts'
import { calendarTexts } from './zip.ts'

/** Position in `state.people`. */
type Who = number

/** The list of people being edited, before it is saved. */
interface Setup {
  rows: { name: string; from?: Who }[]
  message: string
}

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
  /** Added weeks replace the days they cover, rather than joining what is there. */
  replace: boolean
  reading: number | null
  message: string
  /** `contents` when it opened, to tell whether closing would lose anything. */
  start: string
}

const app = document.querySelector<HTMLElement>('#app')!
const sheet = document.querySelector<HTMLDialogElement>('#sheet')!
const question = document.querySelector<HTMLDialogElement>('#question')!
const fileInput = document.querySelector<HTMLInputElement>('#file')!
const calendarInput = document.querySelector<HTMLInputElement>('#calendar')!

const state = load()
let draft: Draft | null = null
/** Names come before schedules, so a new visitor starts here. */
let setup: Setup | null = state.people.every((p) => !p.name && !p.weeks.length) ? openSetup() : null
/** Days opened in the week view to show each person. */
const openDays = new Set<Day>()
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

/** Schedules saved before 0.3.0 may have no name. */
const nameOf = (who: Who) => state.people[who]!.name || ['You', 'Partner'][who] || `Person ${who + 1}`
const nameTag = (who: Who) => `<bdi>${esc(nameOf(who))}</bdi>`
const possessive = (who: Who) => (who === 0 && !state.people[0]!.name ? 'your' : `${nameTag(who)}’s`)
const scheduleOf = (who: Who) => `${possessive(who).replace(/^your$/, 'Your')} schedule`
const listed = (items: string[]) => new Intl.ListFormat('en-GB').format(items)
const everyone = () => state.people.map((p) => p.weeks)
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

function hours(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')
}

/** Outline icon from Tabler Icons (MIT). */
const alertIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 8v4M12 16h.01"/></svg>'

const outline = (path: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const plusIcon = outline('M12 5v14M5 12h14')
/** "4 shifts, 1 event": calendars hold more than work. */
function counted(shifts: Shift[]): string {
  const events = shifts.filter((s) => s.event).length
  const work = shifts.length - events
  return [work || !events ? plural(work, 'shift') : '', events ? plural(events, 'event') : ''].filter(Boolean).join(', ')
}
const crossIcon = outline('M18 6L6 18M6 6l12 12')

const sourceIcons = {
  upload: outline('M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2M9 13a3 3 0 1 0 6 0a3 3 0 0 0-6 0'),
  calendar: outline('M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 15l3 3l3-3M12 11v7'),
  manual: outline('M4 20h4L18.500 9.500a2.828 2.828 0 1 0-4-4L4 16v4M13.500 6.500l4 4'),
}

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

// ---- Questions ----

interface Question {
  title: string
  text: string
  yes: string
  no: string
  /** The answer that loses nothing is the main button, except when deleting is what was asked for. */
  deletes?: boolean
}

/**
 * Takes the answer to the question on screen. It comes from the button, not from the dialog's close event:
 * that one arrives late, and could answer the next question instead.
 */
let answer: ((yes: boolean) => void) | null = null

/** Asks before something is lost. Closing the question any other way means no. `title` and `text` are HTML. */
function ask({ title, text, yes, no, deletes }: Question): Promise<boolean> {
  if (question.open) return Promise.resolve(false)
  const agree = `<button value="yes" class="${deletes ? 'primary danger' : 'quiet danger'}">${yes}</button>`
  const refuse = `<button value="no" class="${deletes ? 'quiet' : 'primary'}" autofocus>${no}</button>`
  question.innerHTML = `<form method="dialog"><h2 id="question-title">${title}</h2><p id="question-text">${text}</p>
    <div class="actions">${deletes ? agree + refuse : refuse + agree}</div></form>`
  // An earlier question may have been closed without a button.
  answer?.(false)
  question.showModal()
  return new Promise((resolve) => {
    answer = resolve
  })
}

const askToDiscard = (text: string) => ask({ title: 'Discard your changes?', text, yes: 'Discard', no: 'Keep editing' })

// ---- Main screen ----

function pages(): { starts: Day[]; index: number } {
  const starts = pageStarts(everyone())
  return { starts, index: indexFor(starts.map((s) => s + WEEK_DAYS), viewing) }
}

function render(): void {
  if (setup) return renderSetup(setup)
  const { starts, index } = pages()
  const page = starts[index]
  const ready = page !== undefined && state.people.every((p) => p.weeks.length)
  app.innerHTML = `
    ${header}
    ${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}
    ${ready ? weekNav('page', starts.map((s) => weekLabel(s)), index) : ''}
    <div class="turn">${ready ? results(page) : intro()}
    <section class="people" aria-label="Schedules">${state.people.map((_, who) => personCard(who, page)).join('')}
      <button class="quiet withicon" data-act="people">${plusIcon}Add or change people</button></section></div>
    <p class="privacy">Everything is read and kept on this device. Nothing is uploaded.
      <button class="quiet danger" data-act="deleteall">Delete everything</button></p>`
}

const header = '<header><img src="./icon.svg" alt="" width="28" height="28"><span>Overlap</span></header>'

function intro(): string {
  const missing = state.people.flatMap((p, who) => (p.weeks.length ? [] : [who]))
  const pair = state.people.length === 2
  if (missing.length === state.people.length) {
    return `<section class="hero"><h1>When are we ${pair ? 'both' : 'all'} free?</h1>
      <p>Add each person’s schedule to find your best time together.</p></section>`
  }
  return `<section class="hero">
    <h1>${missing.length === 1 ? 'One' : missing.length} more to go</h1>
    <p>Add ${listed(missing.map(possessive))} ${missing.length === 1 ? 'schedule' : 'schedules'} to see ${pair ? 'your times together' : 'times for everyone'}.</p>
  </section>`
}

const addButton = (who: Who) => `<div class="actions">
    <button class="primary" data-act="sources" data-who="${who}">Add schedule</button>
  </div>`

function personCard(who: Who, page: Day | undefined): string {
  const { weeks } = state.people[who]!
  const title = `<h2><i class="swatch p${who}"></i>${nameTag(who)}</h2>`
  if (page === undefined || !weeks.length) return `<div class="person">${title}<p>Nothing added yet</p>${addButton(who)}</div>`
  const days = dayRange(page, WEEK_DAYS)
  const shifts = weeks.flatMap((w) => w.shifts).filter((s) => days.includes(s.day))
  return `<div class="person">${title}
    <p>${weekLabel(page)}, ${days.some((day) => isKnown(weeks, day)) ? counted(shifts) : 'not added yet'}</p>
    <div class="actions">
      <button class="quiet" data-act="sources" data-who="${who}">Add more</button>
      <button class="quiet" data-act="edit" data-who="${who}">Check or edit</button>
    </div>
  </div>`
}

/** Shown instead of times when no day of the week is known for everyone. */
function nothingShared(page: Day): string {
  const missing = everyone().flatMap((weeks, who) => (dayRange(page, WEEK_DAYS).some((day) => isKnown(weeks, day)) ? [] : [who]))
  if (!missing.length) return `<section class="hero"><h1>No days in common</h1><p>The schedules cover different days of this week.</p></section>`
  const goal = state.people.length === 2 ? 'your times together' : 'times for everyone'
  if (missing.length === 1) {
    return `<section class="hero"><h1>${scheduleOf(missing[0]!)} is missing</h1>
      <p>Add ${weekLabel(page)} to see ${goal}.</p>${addButton(missing[0]!)}</section>`
  }
  return `<section class="hero"><h1>${missing.length} schedules are missing</h1>
    <p>Add ${weekLabel(page)} for ${listed(missing.map(nameTag))} to see ${goal}.</p></section>`
}

const NEAR_MISSES = 3
/** Whether part of a stretch is within the hours the app looks at. */
const isShown = ([start, end]: Span) => start < DAY_END && end > DAY_START

function results(page: Day): string {
  const all = everyone()
  const days = sharedDays(all, page)
  if (days.length === 0) return nothingShared(page)
  const clockNow = new Date()
  const now = { day: today(), minute: clockNow.getHours() * 60 + clockNow.getMinutes() }
  const options = { minLength: state.minLength, buffer: state.buffer, now }
  const [best, ...others] = rankWindows(all, page, options)
  const near = nearMisses(all, page, options).slice(0, NEAR_MISSES)
  const pair = all.length === 2
  let hero: string
  if (best) {
    hero = `<section class="hero best">
      <p>${pair ? 'Best time together' : `Best time for all ${all.length}`}</p>
      <h1>${longDay(best.day)} ${describeWindow(best)}</h1>
      <p class="when">${shortDate(best.day)}, ${clock(best.start)} to ${endClock(best.end)}</p>
    </section>`
  } else if (days.at(-1)! < now.day) {
    hero = `<section class="hero"><h1>That week is over</h1><p>${pages().starts.at(-1)! > page ? 'Use the arrow above to see the next one.' : 'Add new screenshots to plan the next one.'}</p></section>`
  } else if (days.some((day) => day >= now.day && all.some((weeks) => isUnclear(weeks, day) || hiddenSpans(weeks, day).some(isShown)))) {
    hero = `<section class="hero"><h1>Some hours are missing</h1><p>Check the striped parts of the week below to see your times together.</p></section>`
  } else if (near.length) {
    hero = `<section class="hero"><h1>No time for all ${all.length}</h1><p>These times suit everyone but one. A shorter meeting or less travel time may help too.</p></section>`
  } else {
    hero = `<section class="hero"><h1>No shared time this long</h1><p>Try a shorter meeting or less travel time below.</p></section>`
  }
  return `${hero}
    ${others.length ? `<section><h2>Also possible</h2><ul class="options">${others.map(option).join('')}</ul></section>` : ''}
    ${near.length ? `<section><h2>Almost everyone</h2><ul class="options">${near.map(nearOption).join('')}</ul></section>` : ''}
    ${weekView(all, days)}
    <section class="settings" aria-label="Preferences">
      ${select('minLength', 'At least', [60, 120, 180, 240], state.minLength)}
      ${select('buffer', 'Travel time around shifts', [0, 15, 30, 45, 60, 90], state.buffer)}
    </section>`
}

const optionRow = (title: string, w: Window) => `<li>
  <strong>${title}</strong>
  <span>${clock(w.start)} to ${endClock(w.end)}</span>
  <small>${shortDate(w.day)}</small><small>${hours(w.end - w.start)}</small>
</li>`
const option = (w: Window) => optionRow(`${longDay(w.day)} ${describeWindow(w)}`, w)
const nearOption = (w: NearMiss) => optionRow(`${longDay(w.day)}, without ${nameTag(w.without)}`, w)

const select = (key: string, label: string, values: number[], current: number) => `<label>${label}
  <select data-setting="${key}">${values
    .map((v) => `<option value="${v}"${v === current ? ' selected' : ''}>${v ? hours(v) : 'None'}</option>`)
    .join('')}</select></label>`

/** Two people get a lane each. In a bigger group, a stronger colour means more people are free. */
function weekView(all: Week[][], days: Day[]): string {
  const pair = all.length === 2
  const range = DAY_END - DAY_START
  const bar = (kind: string) => ([from, to]: Span) => {
    const [start, end] = [Math.max(from, DAY_START), Math.min(to, DAY_END)]
    return `<i class="${kind}" style="left:${((start - DAY_START) / range) * 100}%;width:${((end - start) / range) * 100}%"></i>`
  }
  const lane = (who: Who, day: Day, taken: Span[]) =>
    hiddenSpans(all[who]!, day).filter(isShown).map(bar(`p${who} hidden`)).join('') + freeSpans(taken).map(bar(`p${who}`)).join('')
  const spoken = (spans: Span[]) => spans.map(([s, e]) => `${clock(s)} to ${endClock(e)}`).join(', ') || 'none'
  const shade = (count: number) => (count === all.length ? 'both' : `some n${all.length - count}`)
  const rows = days.map((day) => {
    const label = `<span class="day">${format(day, { weekday: 'short' })} <small>${fromDay(day).getUTCDate()}</small></span>`
    const unread = all.findIndex((weeks) => isUnclear(weeks, day))
    if (unread >= 0) {
      return `<li class="row">${label}<button class="unread" data-act="edit" data-who="${unread}" data-day="${day}" aria-label="Check hours on ${longDay(day)}, ${esc(nameOf(unread))}">
        <span class="track"><span class="tag">${alertIcon}Check hours${pair ? '' : `, ${nameTag(unread)}`}</span></span></button></li>`
    }
    const busy = all.map((weeks) => takenSpans(weeks, day, state.buffer))
    const shared = freeSpans(busy.flat())
    if (pair) {
      return `<li class="row">${label}
        <span class="track lanes" role="img" aria-label="Both free: ${spoken(shared)}">
          ${busy.map((own, who) => lane(who, day, own)).join('')}${shared.map(bar('both')).join('')}
        </span></li>`
    }
    return `<li><button class="row" data-act="day" data-day="${day}" aria-expanded="${openDays.has(day)}" aria-controls="day-${day}"
        aria-label="${longDay(day)} ${shortDate(day)}. Everyone free: ${spoken(shared)}">${label}
        <span class="track">${freeCounts(busy).filter((part) => part.count > 1).map((part) => bar(shade(part.count))(part.span)).join('')}</span></button>
      <div class="each" id="day-${day}"><ul>${busy.map((own, who) => `<li class="row"><small>${nameTag(who)}</small>
        <span class="track" role="img" aria-label="Free: ${spoken(freeSpans(own))}">${lane(who, day, own)}</span></li>`).join('')}</ul></div></li>`
  })
  const ticks = [9, 12, 15, 18, 21, 24].map(
    (h) => `<span style="left:${((h * 60 - DAY_START) / range) * 100}%">${h === 24 ? '00' : String(h).padStart(2, '0')}</span>`,
  )
  const key = (kind: string, text: string) => `<span><i class="swatch ${kind}"></i>${text}</span>`
  const legend = pair
    ? key('p0', `${nameTag(0)} free`) + key('p1', `${nameTag(1)} free`) + key('both', 'Both')
    : dayRange(2, all.length - 2).map((count) => key(shade(count), `${count} free`)).join('') + key('both', 'Everyone')
  return `<section class="week"><h2>The week</h2>
    ${pair ? '' : '<p class="hint">Tap a day to see who’s free.</p>'}
    <p class="legend">${legend}${days.some((day) => all.some((weeks) => hiddenSpans(weeks, day).some(isShown))) ? key('hidden', 'Not in the screenshot') : ''}</p>
    <ul>${rows.join('')}</ul><div class="ticks" aria-hidden="true">${ticks.join('')}</div></section>`
}

// ---- People ----

function openSetup(): Setup {
  return { rows: state.people.map(({ name }, from) => ({ name, from })), message: '' }
}

const hasWeeks = (from: Who | undefined) => from !== undefined && state.people[from]!.weeks.length > 0
/** People with a schedule who are no longer in the list. */
const dropped = (s: Setup): Who[] => state.people.flatMap((_, who) => (hasWeeks(who) && !s.rows.some((r) => r.from === who) ? [who] : []))

function renderSetup(s: Setup): void {
  const started = state.people.some((p) => p.name || p.weeks.length)
  const gone = dropped(s)
  const rows = s.rows.map(({ name }, i) => `<li>
      <i class="swatch p${i}"></i><input data-row="${i}" value="${esc(name)}" placeholder="Name" aria-label="Name of person ${i + 1}" dir="auto" autocomplete="off" maxlength="40">
      ${s.rows.length > 2 ? `<button type="button" class="quiet" data-act="droprow" data-row="${i}" aria-label="Remove ${esc(name) || `person ${i + 1}`}">${crossIcon}</button>` : ''}</li>`)
  app.innerHTML = `
    ${header}
    <form class="turn">
      <section class="hero"><h1>Who’s meeting?</h1><p>Add everyone first, then their work schedules.</p></section>
      <div><ul class="names-list">${rows.join('')}</ul>
      ${s.rows.length < MAX_PEOPLE ? `<button type="button" class="quiet withicon" data-act="addrow">${plusIcon}Add person</button>` : `<p class="hint">Up to ${MAX_PEOPLE} people.</p>`}</div>
      ${s.message ? `<p class="notice" role="alert">${esc(s.message)}</p>` : ''}
      ${gone.length ? `<p class="notice" role="status">Saving deletes ${listed(gone.map(possessive))} ${gone.length === 1 ? 'schedule' : 'schedules'} from this device. The others stay as they are.</p>` : ''}
      <div class="stack"><button class="primary" data-act="savepeople">${gone.length ? `Save and delete ${plural(gone.length, 'schedule')}` : started ? 'Save' : 'Continue'}</button>
      ${started ? '<button type="button" class="quiet" data-act="cancelpeople">Cancel</button>' : ''}</div>
    </form>
    <p class="privacy">Names stay on this device.</p>`
}

const focusRow = (i: number) => app.querySelector<HTMLInputElement>(`input[data-row="${i}"]`)?.focus()

function savePeople(s: Setup): void {
  // An empty line is no one, unless a schedule would go with it.
  const rows = s.rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name || hasWeeks(r.from))
  const names = rows.map((r) => r.name.toLowerCase())
  const problem = rows.length < 2 ? 'Add at least two names.'
    : names.includes('') ? 'Everyone with a schedule needs a name.'
    : new Set(names).size < names.length ? 'Two people have the same name. Add a last name or an initial.'
    : ''
  if (problem) {
    s.message = problem
    renderSetup(s)
    return focusRow(Math.max(0, s.rows.findIndex((r) => !r.name.trim())))
  }
  state.people = rows.map(({ name, from }) => (from === undefined ? emptyPerson(name) : { ...state.people[from]!, name }))
  notice = saveState()
  leaveSetup('next')
}

async function cancelPeople(s: Setup): Promise<void> {
  const changed = JSON.stringify(s.rows) !== JSON.stringify(openSetup().rows)
  if (!changed || (await askToDiscard('The names and schedules you saved stay as they were.'))) leaveSetup('back')
}

function leaveSetup(side: 'next' | 'back'): void {
  setup = null
  render()
  app.querySelector('.turn')?.classList.add(side)
  scrollTo({ top: 0 })
}

function actOnPeople(s: Setup, button: HTMLElement): void {
  switch (button.dataset.act) {
    case 'addrow':
      s.rows.push({ name: '' })
      renderSetup(s)
      app.querySelector('.names-list li:last-child')?.classList.add('added')
      return focusRow(s.rows.length - 1)
    case 'droprow': {
      const i = Number(button.dataset.row)
      s.rows.splice(i, 1)
      s.message = ''
      renderSetup(s)
      for (const row of [...app.querySelectorAll('.names-list li')].slice(i)) row.classList.add('raised')
      return focusRow(Math.min(i, s.rows.length - 1))
    }
    case 'savepeople':
      return savePeople(s)
    case 'cancelpeople':
      return void cancelPeople(s)
  }
}

// ---- Source chooser ----

type Source = keyof typeof sourceIcons

function openSources(who: Who, problem = ''): void {
  const source = (act: Source, title: string, text: string) =>
    `<button class="source" data-act="${act}" data-who="${who}">${sourceIcons[act]}<span><strong>${title}</strong><small>${text}</small></span></button>`
  draft = null
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">Add to ${possessive(who)} schedule</h2><button class="quiet" data-act="close">Cancel</button></div>
    ${problem ? `<p class="notice" role="alert">${esc(problem)}</p>` : ''}
    <div class="sources">
      ${source('upload', 'Screenshot', 'Work rota, shift list or calendar')}
      ${source('calendar', 'Calendar file', 'An .ics or .zip file from Google, Apple or Outlook')}
      ${source('manual', 'Type it in', 'Add busy hours by hand')}
    </div>
    <details class="help"><summary>How do I get a calendar file?</summary><ul>
      <li><strong>Google:</strong> on a computer, open Google Calendar’s Settings, then Import &amp; export, then Export.</li>
      <li><strong>Apple:</strong> on a Mac, pick the calendar in Calendar, then File, Export, Export.</li>
      <li><strong>Outlook:</strong> save the calendar as an iCalendar (.ics) file.</li></ul></details>
    <p class="privacy">Everything is read on this device. Only the hours are kept from a calendar, not the event names.</p>
  </div>`
  if (!sheet.open) sheet.showModal()
}

async function readCalendar(who: Who, file: Blob): Promise<void> {
  const { from, weekCount } = calendarRange(today(), everyone())
  const until = shortDate(from + weekCount * WEEK_DAYS - 1)
  try {
    const result = parseCalendar(await calendarTexts(file), from, weekCount)
    if (!sheet.open) return
    if (!result) return openSources(who, 'This isn’t a calendar file. Choose an .ics file, or the .zip from Google Calendar.')
    if (!result.weeks.length) return openSources(who, `There’s nothing in this calendar up to ${until}. Is it the right one?`)
    const d = openDraft(who, { weeks: result.weeks, shots: [], adding: true }, today())
    // Reading the file was work too, even before anything is changed.
    d.start = ''
    const { unreadable, unknownZones } = result
    d.message = [
      result.weeks.length < weekCount ? `Read up to ${until}. Weeks with nothing in them are left out, since they may not be filled in yet.` : '',
      unreadable.length ? `I couldn’t work out the dates of ${listed(unreadable.map((name) => `“${name}”`))}, so check the days marked below.` : '',
      unknownZones.length ? `I don’t know the time zone ${listed(unknownZones.map((name) => `“${name}”`))}, so its hours are as written. Check them if it isn’t yours.` : '',
    ].filter(Boolean).join(' ')
    renderSheet()
    sheet.querySelector('.sheet')?.classList.add('next')
  } catch (error) {
    console.error(error)
    if (sheet.open) openSources(who, 'I couldn’t open this file. Try exporting the calendar again.')
  }
}

// ---- Schedule sheet ----

function openDraft(who: Who, source: Pick<Draft, 'weeks' | 'shots' | 'adding'>, day: Day): Draft {
  const { weeks, shots, adding } = structuredClone(source)
  draft = { who, name: state.people[who]!.name, weeks, week: weekFor(weeks, day), shots, adding, replace: false, reading: null, message: '', start: '' }
  draft.start = contents(draft)
  renderSheet()
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  return draft
}

/** What closing the sheet would lose. */
const contents = (d: Draft): string => JSON.stringify([d.weeks, d.shots.map((s) => [s.picked, !!s.table])])

async function closeSheet(): Promise<void> {
  const d = draft
  if (d && d.reading === null && contents(d) !== d.start) {
    const kept = state.people[d.who]!.weeks.length ? `${scheduleOf(d.who)} stays as you last saved it.` : 'Nothing here has been saved yet.'
    if (!(await askToDiscard(kept))) return
  }
  sheet.close()
}

async function deleteSchedule(who: Who): Promise<void> {
  const { name, weeks, shots } = state.people[who]!
  const images = shots.filter((s) => s.image).length
  const lost = [plural(weeks.length, 'week'), ...(images ? [plural(images, 'screenshot')] : [])]
  const yes = await ask({
    title: `Delete ${possessive(who)} schedule?`,
    text: `This deletes ${listed(lost)} from this device and can’t be undone. ${name ? `${nameTag(who)}’s name` : 'The person'} and everyone else’s schedules stay.`,
    yes: 'Delete schedule',
    no: 'Keep it',
    deletes: true,
  })
  if (!yes) return
  state.people[who] = emptyPerson(name)
  persist()
  sheet.close()
  scrollTo({ top: 0 })
}

async function deleteEverything(): Promise<void> {
  const yes = await ask({
    title: 'Delete everything?',
    text: 'All names, schedules, screenshots and settings are deleted from this device. This can’t be undone.',
    yes: 'Delete everything',
    no: 'Keep it',
    deletes: true,
  })
  if (!yes) return
  if (!clear()) {
    notice = 'This browser didn’t let me delete anything. Try clearing this site’s data in the browser’s settings.'
    render()
    return scrollTo({ top: 0 })
  }
  Object.assign(state, emptyState())
  openDays.clear()
  viewing = today()
  notice = ''
  setup = openSetup()
  render()
  app.querySelector('.turn')?.classList.add('back')
  scrollTo({ top: 0 })
}

const weekFor = (weeks: Week[], day: Day): Week => weeks[indexFor(weeks.map((w) => w.weekStart + w.days), day)]!
const blankWeek = (weekStart: Day): Week => ({ weekStart, days: WEEK_DAYS, shifts: [], unclear: [] })

/** Starts on someone else's week when there is one, since the schedules have to match. */
function openBlank(who: Who): Draft {
  const { starts, index } = pages()
  const page = starts[index] ?? sundayOf(today())
  const other = everyone().toSpliced(who, 1).flat().find((w) => covers(w, middleOf(blankWeek(page))))
  const start = other?.days === WEEK_DAYS ? other.weekStart : page
  return openDraft(who, { weeks: [blankWeek(start)], shots: [], adding: true }, start)
}

/** The screenshot the week on screen came from. */
const shotOf = (d: Draft): Shot | undefined => d.shots.find((s) => s.id === d.week.shot)
/** Shifts already saved on the days of these weeks, when the new ones are joining them. */
function keptShifts(d: Draft, weeks = d.weeks): Shift[] {
  if (!d.adding || d.replace) return []
  return state.people[d.who]!.weeks.flatMap((w) => w.shifts).filter((s) => isKnown(weeks, s.day))
}

function summary(d: Draft): string {
  const kept = keptShifts(d)
  const added = d.weeks.flatMap((w) => w.shifts)
  const fresh = added.filter((s) => !kept.some((k) => sameShift(k, s)))
  if (!added.length) return 'Nothing to add yet.'
  const clash = fresh.some((s) => kept.some((k) => k.day === s.day && k.start < s.end && s.start < k.end))
  return `${counted(added)} here, ${fresh.length || 'none'} new. ${clash ? 'Some overlap hours you already have. If the schedule changed, replace instead.' : 'What you already have stays.'}`
}

const namesOf = (shot: Shot | undefined): string[] => (shot?.table ? tableNames(shot.table, shot.readOn) : [])

/** Shows weeks just read from a screenshot, in place of the ones read from it before. */
function useWeeks(d: Draft, shot: Shot, weeks: Week[], day: Day): void {
  // A week that other schedules were added to holds more than this screenshot says.
  const rest = d.weeks.filter((w) => w.shot !== shot.id || w.alsoFrom)
  d.weeks = mergeWeeks(weeks.map((w) => ({ ...w, shot: shot.id })), rest)
  d.week = weekFor(d.weeks, day)
}

function applyPicked(d: Draft, shot: Shot, day: Day): void {
  const weeks = parseTable(shot.table!, shot.picked, shot.readOn)
  if (weeks) useWeeks(d, shot, weeks, day)
}

/** Reads a picture without a ruled table: a calendar, a list of shifts, or a list of events. */
async function usePage(d: Draft, shot: Shot, page: PageRead): Promise<void> {
  let view = readCalendarView(page.words, page.pixels, shot.readOn)
  if (view?.guessedMonth) view = readCalendarView([...page.words, ...(await page.hebrewHeading())], page.pixels, shot.readOn) ?? view
  const weeks = view?.weeks ?? parseList(page.text, shot.readOn) ?? readEventList(page.text, shot.readOn)
  if (!weeks) {
    d.message = 'I couldn’t find any hours in this image. For a calendar, try its week view with the dates and hours showing. You can also add them by hand.'
    return
  }
  useWeeks(d, shot, weeks, shot.readOn)
  if (view?.guessedMonth) d.message = 'I couldn’t read the month, so check the date under “Week starting”.'
}

async function readInto(who: Who, file: Blob): Promise<void> {
  const d = openBlank(who)
  const shot: Shot = { id: Math.max(0, ...state.people[who]!.shots.map((s) => s.id)) + 1, readOn: today(), picked: [] }
  d.shots = [shot]
  d.week.shot = shot.id
  d.start = contents(d)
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
    } else await usePage(d, shot, result)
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
  const names = d.week.alsoFrom ? [] : namesOf(shot)
  const images = shotsOf(d.week).flatMap((id) => d.shots.find((s) => s.id === id)?.image ?? [])
  const image = images
    .map((src, i) => `<details class="shot"><summary>Show screenshot${images.length > 1 ? ` ${i + 1}` : ''}</summary><div><img src="${esc(src)}" alt="Uploaded schedule"></div></details>`)
    .join('')
  const needsName = d.adding && names.length > 0 && !shot!.picked.length
  const labels = d.weeks.map((w) => weekLabel(w.weekStart, w.days))
  const replaced = d.adding ? state.people[d.who]!.weeks.filter((w) => daysOf(w).some((day) => d.weeks.some((added) => covers(added, day)))) : []
  let body: string
  if (d.reading !== null) {
    body = `<div class="reading" role="status"><p>Reading the screenshot. A big table can take up to a minute on a phone.</p>
      <progress max="1" value="${d.reading}"></progress></div>`
  } else {
    body = `
      ${d.message ? `<p class="notice">${esc(d.message)}</p>` : ''}
      ${names.length ? namePicker(d, names, shot!.picked) : ''}
      ${needsName ? '' : `${replaced.length ? modePicker(d, replaced) : ''}
      ${image}
      ${hiddenNote(d)}
      ${weekNav('turn', labels, d.weeks.indexOf(d.week))}
      <div class="turn">
        <label class="field">Week starting <input type="date" data-field="week" value="${dayToIso(d.week.weekStart)}" required></label>
        ${dayList(d)}
      </div>
      <div class="actions">
        ${d.adding ? '' : '<button class="quiet" data-act="addweek">Add a week</button>'}
        ${d.weeks.length > 1 ? '<button class="quiet" data-act="dropweek">Remove this week</button>' : ''}
        ${d.adding ? '' : `<button class="quiet danger" data-act="deleteschedule" data-who="${d.who}">Delete schedule</button>`}
      </div>`}`
  }
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${needsName && d.reading === null ? (d.name ? `Which one is <bdi>${esc(d.name)}</bdi>?` : 'Who is this for?') : scheduleOf(d.who)}</h2>
      <button class="quiet" data-act="close">Cancel</button></div>
    ${body}
    ${d.reading === null && !needsName ? `<button class="primary save" data-act="save">${replaced.length ? (d.replace ? 'Replace and save' : 'Add to schedule') : 'Save schedule'}</button>` : ''}
  </div>`
}

/** Says which hours a screenshot left out, since they won't be suggested. */
function hiddenNote(d: Draft): string {
  const known = d.adding && !d.replace ? state.people[d.who]!.weeks : []
  const spans = (d.week.hidden ?? []).filter((s) => !isKnown(known, s.day)).map((s): Span => [Math.max(s.start, DAY_START), s.end]).filter(isShown)
  const times = [...new Set(spans.map(([start, end]) => `${clock(start)} to ${endClock(end)}`))]
  if (!times.length) return ''
  return `<div class="notice">${alertIcon}The screenshot doesn’t show ${listed(times)}, so those hours aren’t suggested. Add a screenshot of them too, or:
    <button class="quiet" data-act="reveal">Free outside the screenshot</button></div>`
}

function modePicker(d: Draft, replaced: Week[]): string {
  const choice = (mode: string, on: boolean, label: string) => `<button data-act="mode" data-mode="${mode}" aria-pressed="${on}">${label}</button>`
  return `<div class="mode"><div class="seg${d.replace ? ' second' : ''}" role="group" aria-label="What to do with the schedule you already have">
      ${choice('add', !d.replace, 'Add')}${choice('replace', d.replace, 'Replace')}</div>
    ${d.replace
      ? `<p class="notice" role="status">Saving replaces what you already have for ${listed(replaced.map((w) => weekLabel(w.weekStart, w.days)))}.</p>`
      : `<p class="hint" role="status" data-summary>${summary(d)}</p>`}</div>`
}

function namePicker(d: Draft, names: string[], picked: string[]): string {
  const hint = picked.length
    ? 'If the name shows up with more than one spelling, tap each of them.'
    : `Tap ${d.name ? possessive(d.who) : 'the right'} name. If it shows up with more than one spelling, tap each of them.`
  return `<fieldset class="names"><legend>Names in this table</legend><p>${hint}</p>${names
    .map((n) => `<button data-act="pick" data-name="${esc(n)}" aria-pressed="${picked.includes(n)}"><bdi>${esc(n)}</bdi></button>`)
    .join('')}</fieldset>`
}

function dayList(d: Draft): string {
  const { shifts } = d.week
  const kept = keptShifts(d, [d.week])
  return `<ul class="days">${daysOf(d.week).map((day) => {
    const rows = shifts.flatMap((s, index) =>
      s.day !== day || kept.some((k) => sameShift(k, s))
        ? []
        : [
            `${kept.length ? '<span class="tag new">New</span>' : ''}<div class="shift"><input type="time" value="${clock(s.start)}" data-index="${index}" data-edge="start" aria-label="${longDay(day)} start" required>
            <span>to</span><input type="time" value="${clock(s.end)}" data-index="${index}" data-edge="end" aria-label="${longDay(day)} end" required>
            <button class="quiet" data-act="remove" data-index="${index}" aria-label="Remove ${longDay(day)} ${clock(s.start)} shift">Remove</button></div>`,
          ],
    )
    const already = kept.filter((k) => k.day === day).map((k) => `<p class="kept">${clock(k.start)} to ${clock(k.end)} <small>Already there</small></p>`)
    rows.unshift(...already)
    const unread = isUnclear([d.week], day)
    const stillUnread = d.adding && !d.replace && isUnclear(state.people[d.who]!.weeks, day)
    const add = (label: string, style: string) =>
      `<button class="${style}" data-act="add" data-day="${day}" aria-label="${label} on ${longDay(day)}">${label}</button>`
    const problem = shotOf(d)?.table
      ? `The name is on this day${rows.length ? ' again, but those' : ', but the'} hours couldn’t be read.`
      : `There may be ${rows.length ? 'more' : 'something'} on this day that couldn’t be read.`
    const settleRow = `<p class="notice">${alertIcon}${problem}</p>
      <div class="actions">${add('Add hours', 'primary')}
      <button class="quiet" data-act="settle" data-day="${day}">${rows.length ? 'Nothing else' : 'Free that day'}</button></div>`
    return `<li data-day="${day}"><div class="dayhead"><strong>${longDay(day)}</strong> <small>${shortDate(day)}</small>
      ${unread ? '' : add('Add shift', 'quiet')}</div>
      ${rows.join('') || (unread ? '' : `<p class="off">${stillUnread ? 'Hours still missing' : 'Free'}</p>`)}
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
  openDraft(who, { ...state.people[who]!, adding: false }, day ? Number(day) : middleOfPage())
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
    if (week.hidden) week.hidden = week.hidden.map((s) => ({ ...s, day: s.day + by }))
  }
  d.weeks = sortWeeks(d.weeks)
}

let uploadFor: Who = 0

function act(button: HTMLElement): void {
  if (setup) return actOnPeople(setup, button)
  const who: Who = Number(button.dataset.who)
  const d = draft
  switch (button.dataset.act) {
    case 'sources':
      return openSources(who)
    case 'upload':
    case 'calendar': {
      uploadFor = who
      const input = button.dataset.act === 'upload' ? fileInput : calendarInput
      input.value = ''
      return input.click()
    }
    case 'manual':
      openBlank(who)
      sheet.querySelector('.sheet')?.classList.add('next')
      return
    case 'edit':
      return edit(who, button.dataset.day)
    case 'page':
      viewing = middleOf(blankWeek(pages().starts[Number(button.dataset.to)]!))
      render()
      return afterTurn(app, button.dataset.side!)
    case 'day': {
      const day = Number(button.dataset.day)
      const open = !openDays.delete(day)
      if (open) openDays.add(day)
      return button.setAttribute('aria-expanded', String(open))
    }
    case 'people':
      setup = openSetup()
      render()
      app.querySelector('.turn')?.classList.add('next')
      return scrollTo({ top: 0 })
    case 'close':
      return void closeSheet()
    case 'deleteschedule':
      return void deleteSchedule(who)
    case 'deleteall':
      return void deleteEverything()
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
    case 'reveal':
      delete d.week.hidden
      break
    case 'remove':
      d.week.shifts.splice(Number(button.dataset.index), 1)
      break
    case 'mode': {
      const replace = button.dataset.mode === 'replace'
      if (replace === d.replace) return
      d.replace = replace
      renderSheet()
      sheet.querySelector('.seg')?.classList.add('moved')
      sheet.querySelector('.turn')?.classList.add(replace ? 'next' : 'back')
      return sheet.querySelector<HTMLElement>('.seg [aria-pressed="true"]')?.focus({ preventScroll: true })
    }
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
      const person = state.people[d.who]!
      const added = d.weeks.map((w) => ({ ...w, shifts: sortShifts(w.shifts) }))
      const weeks = !d.adding ? added : d.replace ? mergeWeeks(person.weeks, added) : combineWeeks(person.weeks, added)
      const shots = d.adding ? [...person.shots, ...d.shots] : d.shots
      state.people[d.who] = { name: d.name.trim(), weeks, shots: shots.filter((s) => weeks.some((w) => shotsOf(w).includes(s.id))) }
      viewing = middleOf(d.week)
      persist()
      sheet.close()
      scrollTo({ top: 0 })
      return
    }
  }
  renderSheet()
}

const saveState = () => (save(state) ? '' : 'This browser’s storage is full, so changes will be lost when you close the page.')

function persist(): void {
  notice = saveState()
  render()
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-act]')
  if (button) act(button)
})

// The names form is saved by its button, which Enter presses too.
app.addEventListener('submit', (event) => event.preventDefault())

app.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement
  if (setup && input.dataset.row) setup.rows[Number(input.dataset.row)]!.name = input.value
})

app.addEventListener('change', (event) => {
  const input = event.target as HTMLSelectElement
  const key = input.dataset.setting
  if (key !== 'minLength' && key !== 'buffer') return
  state[key] = Number(input.value)
  persist()
  app.querySelector<HTMLElement>(`[data-setting="${key}"]`)?.focus()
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
    draft.week.shifts[index] = { ...shift, ...makeShift(shift.day, start, end) }
    // Only this line: drawing the sheet again would interrupt typing.
    const line = sheet.querySelector('[data-summary]')
    if (line) line.textContent = summary(draft)
  }
})

question.addEventListener('submit', (event) => {
  event.preventDefault()
  question.close()
  answer?.((event.submitter as HTMLButtonElement | null)?.value === 'yes')
  answer = null
})

// Esc, or the back gesture on Android.
sheet.addEventListener('cancel', (event) => {
  if (!event.cancelable) return
  event.preventDefault()
  void closeSheet()
})

sheet.addEventListener('close', () => {
  draft = null
  sheet.innerHTML = ''
})

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) void readInto(uploadFor, file)
})

calendarInput.addEventListener('change', () => {
  const file = calendarInput.files?.[0]
  if (file) void readCalendar(uploadFor, file)
})

render()
