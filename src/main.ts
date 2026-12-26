import '@fontsource-variable/fredoka'
import './style.css'
import { version } from '../package.json'
import { DAY_END, DAY_START, describeWindow, freeCounts, freeSpans, hiddenSpans, isUnclear, nearMisses, rankWindows, takenSpans, type NearMiss, type Span, type Window } from './overlap.ts'
import { calendarRange, parseCalendar } from './calendar.ts'
import { readCalendarView, readEventList } from './calview.ts'
import { parseList, parseTable, sameName, tableNames, type TableText } from './parse.ts'
import { redrawCard, redrawDay, redrawMain, redrawNames, redrawNote, unfold } from './motion.ts'
import { fileName, weekOf, writeCalendar, type Entry } from './export.ts'
import { isUnseen, newest, news, type News } from './news.ts'
import { keepOffline, readerKept } from './offline.ts'
import { closePicker, dateField, listField, startPickers, timeField } from './pickers.ts'
import { ReaderMissing, readSchedule, toStoredImage, type PageRead } from './reader.ts'
import { clock, endsNextDay, fromDay, isoToDay, LONG_SHIFT, makeShift, typedTime, sameShift, sortShifts, sundayOf, today, weekday, type Day, type Shift } from './schedule.ts'
import { changedElsewhere, clear, emptyPerson, emptyState, KEY, load, MAX_PEOPLE, save, type Person, type Shot } from './store.ts'
import { matchNames, similarFirst } from './rota.ts'
import { follow, mergeRows, type Row } from './tabs.ts'
import { combineWeeks, covers, daysOf, dayRange, indexFor, isKnown, mergeWeeks, middleOf, pageStarts, sharedDays, shotsOf, sortWeeks, WEEK_DAYS, type Week } from './weeks.ts'
import { languageNames, otherLanguage, pickLanguage, texts } from './text.ts'
import { calendarTexts } from './zip.ts'

/** Position in `state.people`. */
type Who = number

/** The list of people being edited, before it is saved. */
interface Setup {
  rows: Row[]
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
  /** A screenshot that gave nothing. No week is shown, since its days would look free. */
  failed: { file: Blob; retry: boolean } | null
  /** The saved weeks being edited were changed in another tab. */
  clash: boolean
  /** `contents` when it opened, to tell whether closing would lose anything. */
  start: string
}

/** Everyone who may be in one rota, checked together and saved at once. */
interface Rota {
  names: string[]
  /** One for each person, in their order. Those without a picked name are left out. */
  members: Draft[]
  readOn: Day
  image?: string
  table: TableText
  /** How far the user moved the dates, for names picked later. */
  moved: number
  message: string
}

/** The window that adds free times and schedules to a calendar. */
interface Export {
  page: Day
  /** Free times by `timeKey`, and people by `personKey`. */
  picked: Set<string>
  /** The file was made, and nothing was picked or unpicked since. */
  ready: boolean
}

const app = document.querySelector<HTMLElement>('#app')!
const sheet = document.querySelector<HTMLDialogElement>('#sheet')!
const question = document.querySelector<HTMLDialogElement>('#question')!
const fileInput = document.querySelector<HTMLInputElement>('#file')!
const calendarInput = document.querySelector<HTMLInputElement>('#calendar')!

const state = load()
let language = state.language ?? pickLanguage(navigator.languages)
/** Everything the app says. */
let t = texts[language]
let draft: Draft | null = null
/** While it is open, `draft` is the member being checked, if any. */
let rota: Rota | null = null
let exporting: Export | null = null
/** Names come before schedules, so a new visitor starts here. */
let setup: Setup | null = isBlank() ? openSetup() : null
/** Days opened in the week view to show each person. */
const openDays = new Set<Day>()
let notice = ''
/** A day in the week on screen. */
let viewing: Day = today()

function isBlank(): boolean {
  return state.people.every((p) => !p.name && !p.weeks.length)
}

// ---- Text helpers ----

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const format = (day: Day, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(t.locale, { ...options, timeZone: 'UTC' }).format(fromDay(day))
const longDay = (day: Day) => format(day, { weekday: 'long' })
const shortDate = (day: Day) => format(day, { day: 'numeric', month: t.month })
const weekLabel = (start: Day, days = WEEK_DAYS) => t.range(shortDate(start), shortDate(start + days - 1))
const endClock = (end: number) => (end === DAY_END ? t.midnight : clock(end))
const timeRange = ([start, end]: Span) => t.range(clock(start), endClock(end))

/** Schedules saved before 0.3.0 may have no name. */
const nameOf = (who: Who) => state.people[who]!.name || t.unnamed(who)
const nameTag = (who: Who) => `<bdi>${esc(nameOf(who))}</bdi>`
/** Whose schedule it is, for the texts. */
const ownerOf = (who: Who) => (who === 0 && !state.people[0]!.name ? null : nameTag(who))
const scheduleOf = (who: Who) => t.schedule(ownerOf(who))
const everyone = () => state.people.map((p) => p.weeks)

/** Outline icon from Tabler Icons (MIT). */
const alertIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 8v4M12 16h.01"/></svg>'

const outline = (path: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const plusIcon = outline('M12 5v14M5 12h14')
/** "4 shifts, 1 event": calendars hold more than work. */
function counted(shifts: Shift[]): string {
  const events = shifts.filter((s) => s.event).length
  const work = shifts.length - events
  return [work || !events ? t.shifts(work) : '', events ? t.events(events) : ''].filter(Boolean).join(', ')
}
const calendarIcon = outline('M12.5 21H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5M16 3v4M8 3v4M4 11h16M16 19h6M19 16v6')
const tickIcon = outline('M5 12l5 5L20 7')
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
    `<button class="quiet" data-act="${act}" data-to="${to}" data-side="${side}" aria-label="${side === 'back' ? t.earlier : t.later}${labels[to] ? `, ${labels[to]}` : ''}"${labels[to] ? '' : ' disabled'}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${chevrons[side]}"/></svg></button>`
  return `<nav class="weeks" aria-label="${t.weeks}">${arrow('back', index - 1)}<strong>${labels[index]}</strong>${arrow('next', index + 1)}</nav>`
}

/** Drawing replaces the arrows, so put the focus back, and slide the new week in from its side. */
function afterTurn(root: HTMLElement, side: string, slides = true): void {
  const arrow = root.querySelector<HTMLButtonElement>(`.weeks [data-side="${side}"]`)
  ;(arrow?.disabled ? root.querySelector<HTMLElement>('.weeks button:enabled') : arrow)?.focus({ preventScroll: true })
  if (slides) root.querySelector('.turn')?.classList.add(side)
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

const askToDiscard = (text: string) => ask({ title: t.discardTitle, text, yes: t.discard, no: t.keepEditing })

// ---- Main screen ----

function pages(): { starts: Day[]; index: number } {
  const starts = pageStarts(everyone())
  return { starts, index: indexFor(starts.map((s) => s + WEEK_DAYS), viewing) }
}

/** The main screen as it was last drawn. */
let drawn = ''

function render(): void {
  if (setup) return renderSetup(setup)
  app.innerHTML = drawn = mainScreen()
}

function mainScreen(): string {
  const { starts, index } = pages()
  const page = starts[index]
  const ready = page !== undefined && state.people.every((p) => p.weeks.length)
  const { answer, week } = ready ? results(page) : { answer: intro() + (page === undefined ? '' : exportButton(page)), week: '' }
  return `
    ${header()}
    ${notice ? `<p class="notice" role="status">${esc(notice)}</p>` : ''}
    ${ready ? weekNav('page', starts.map((s) => weekLabel(s)), index) : ''}
    <div class="turn columns"><div>${answer}</div>
    <div>${week}<section class="people" aria-label="${t.schedules}">${state.people.map((_, who) => personCard(who, page)).join('')}
      <button class="quiet withicon" data-act="people">${plusIcon}${t.changePeople}</button></section></div></div>
    <p class="privacy">${t.privacy}
      <button class="quiet danger" data-act="deleteall">${t.deleteAll}</button></p>
    ${versionLine()}`
}

function versionLine(): string {
  const unseen = isUnseen(state.seenNews)
  return `<p class="version">${t.version(version)} <span aria-hidden="true">·</span>
      <button class="quiet" data-act="news"${unseen ? ` aria-label="${t.newsUnseen}"` : ''}>${t.news}${unseen ? '<i class="dot"></i>' : ''}</button></p>`
}

function header(): string {
  const other = otherLanguage(language)
  return `<header><img src="./icon.svg" alt="" width="28" height="28"><span>Overlap</span>
    <button type="button" class="quiet" data-act="language" lang="${other}">${languageNames[other]}</button></header>`
}

/** Sets the page up for the current language. */
function applyLanguage(): void {
  t = texts[language]
  Object.assign(document.documentElement, { lang: language, dir: t.dir })
  document.title = t.title
}

function switchLanguage(): void {
  language = otherLanguage(language)
  state.language = language
  applyLanguage()
  notice = saveState()
  if (setup) setup.message = ''
  render()
  app.querySelector('.turn')?.classList.add('fade')
  app.querySelector<HTMLElement>('[data-act="language"]')?.focus({ preventScroll: true })
}

function intro(): string {
  const missing = state.people.flatMap((p, who) => (p.weeks.length ? [] : [who]))
  const pair = state.people.length === 2
  if (missing.length === state.people.length) {
    return `<section class="hero"><h1>${t.whenFree(pair)}</h1>
      <p>${t.addEach}</p></section>`
  }
  return `<section class="hero">
    <h1>${t.moreToGo(missing.length)}</h1>
    <p>${t.addMissing(missing.map(ownerOf), pair)}</p>
  </section>`
}

const addButton = (who: Who) => `<div class="actions">
    <button class="primary" data-act="sources" data-who="${who}">${t.addSchedule}</button>
  </div>`

function personCard(who: Who, page: Day | undefined): string {
  const { weeks } = state.people[who]!
  const title = `<h2><i class="swatch p${who}"></i>${nameTag(who)}</h2>`
  if (page === undefined || !weeks.length) return `<div class="person">${title}<p>${t.nothingYet}</p>${addButton(who)}</div>`
  const days = dayRange(page, WEEK_DAYS)
  const shifts = weeks.flatMap((w) => w.shifts).filter((s) => days.includes(s.day))
  return `<div class="person">${title}
    <p>${weekLabel(page)}, ${days.some((day) => isKnown(weeks, day)) ? counted(shifts) : t.notAddedYet}</p>
    <div class="actions">
      <button class="quiet" data-act="sources" data-who="${who}">${t.addMore}</button>
      <button class="quiet" data-act="edit" data-who="${who}">${t.checkOrEdit}</button>
    </div>
  </div>`
}

/** Shown instead of times when no day of the week is known for everyone. */
function nothingShared(page: Day): string {
  const missing = everyone().flatMap((weeks, who) => (dayRange(page, WEEK_DAYS).some((day) => isKnown(weeks, day)) ? [] : [who]))
  if (!missing.length) return `<section class="hero"><h1>${t.noCommonDays}</h1><p>${t.noCommonDaysText}</p></section>`
  const pair = state.people.length === 2
  if (missing.length === 1) {
    return `<section class="hero"><h1>${t.isMissing(ownerOf(missing[0]!))}</h1>
      <p>${t.addWeek(weekLabel(page), pair)}</p>${addButton(missing[0]!)}</section>`
  }
  return `<section class="hero"><h1>${t.areMissing(missing.length)}</h1>
    <p>${t.addWeekFor(weekLabel(page), missing.map(nameTag), pair)}</p></section>`
}

const NEAR_MISSES = 3
/** Whether part of a stretch is within the hours the app looks at. */
const isShown = ([start, end]: Span) => start < DAY_END && end > DAY_START

function searchOptions() {
  const clockNow = new Date()
  return { minLength: state.minLength, buffer: state.buffer, now: { day: today(), minute: clockNow.getHours() * 60 + clockNow.getMinutes() } }
}

/** The best times, and the week they come from. A wide window shows them side by side. */
function results(page: Day): { answer: string; week: string } {
  const all = everyone()
  const days = sharedDays(all, page)
  if (days.length === 0) return { answer: nothingShared(page) + exportButton(page), week: '' }
  const options = searchOptions()
  const { now } = options
  const [best, ...others] = rankWindows(all, page, options)
  const near = nearMisses(all, page, options).slice(0, NEAR_MISSES)
  let hero: string
  if (best) {
    hero = `<section class="hero best">
      <p>${t.bestTime(all.length)}</p>
      <h1>${longDay(best.day)} ${t.parts[describeWindow(best)]}</h1>
      <p class="when">${shortDate(best.day)}, ${timeRange([best.start, best.end])}</p>
      ${exportButton(page)}
    </section>`
  } else if (days.at(-1)! < now.day) {
    hero = `<section class="hero"><h1>${t.weekOver}</h1><p>${pages().starts.at(-1)! > page ? t.seeNext : t.planNext}</p></section>`
  } else if (days.some((day) => day >= now.day && all.some((weeks) => isUnclear(weeks, day) || hiddenSpans(weeks, day).some(isShown)))) {
    hero = `<section class="hero"><h1>${t.hoursMissing}</h1><p>${t.hoursMissingText}</p></section>`
  } else if (near.length) {
    hero = `<section class="hero"><h1>${t.noTimeForAll(all.length)}</h1><p>${t.noTimeForAllText}</p></section>`
  } else {
    hero = `<section class="hero"><h1>${t.noTime}</h1><p>${t.noTimeText}</p></section>`
  }
  const answer = `${hero}${best ? '' : exportButton(page)}
    ${others.length ? `<section><h2>${t.alsoPossible}</h2><ul class="options">${others.map(option).join('')}</ul></section>` : ''}
    ${near.length ? `<section><h2>${t.almostEveryone}</h2><ul class="options">${near.map(nearOption).join('')}</ul></section>` : ''}`
  const week = `${weekView(all, days)}
    <section class="settings" aria-label="${t.preferences}">
      ${select('minLength', t.minLength, [60, 120, 180, 240], state.minLength)}
      ${select('buffer', t.buffer, [0, 15, 30, 45, 60, 90], state.buffer)}
    </section>`
  return { answer, week }
}

const optionRow = (title: string, w: Window) => `<li>
  <strong>${title}</strong>
  <span>${timeRange([w.start, w.end])}</span>
  <small>${shortDate(w.day)}</small><small>${t.duration(w.end - w.start)}</small>
</li>`
const option = (w: Window) => optionRow(`${longDay(w.day)} ${t.parts[describeWindow(w)]}`, w)
const nearOption = (w: NearMiss) => optionRow(t.without(longDay(w.day), nameTag(w.without)), w)

const select = (key: string, label: string, values: number[], current: number) => listField(key, label, values.map((v) => [v, v ? t.duration(v) : t.none]), current)

/** Two people get a lane each. In a bigger group, a stronger colour means more people are free. */
function weekView(all: Week[][], days: Day[]): string {
  const pair = all.length === 2
  const range = DAY_END - DAY_START
  const bar = (kind: string) => ([from, to]: Span) => {
    const [start, end] = [Math.max(from, DAY_START), Math.min(to, DAY_END)]
    return `<i class="${kind}" style="inset-inline-start:${((start - DAY_START) / range) * 100}%;inset-inline-end:${((DAY_END - end) / range) * 100}%"></i>`
  }
  const lane = (who: Who, day: Day, taken: Span[]) =>
    hiddenSpans(all[who]!, day).filter(isShown).map(bar(`p${who} hidden`)).join('') + freeSpans(taken).map(bar(`p${who}`)).join('')
  const spoken = (spans: Span[]) => spans.map(timeRange).join(', ') || t.noTimes
  const shade = (count: number) => (count === all.length ? 'both' : `some n${all.length - count}`)
  const rows = days.map((day) => {
    const label = `<span class="day">${format(day, { weekday: t.weekday })} <small>${fromDay(day).getUTCDate()}</small></span>`
    const unread = all.findIndex((weeks) => isUnclear(weeks, day))
    if (unread >= 0) {
      return `<li class="row">${label}<button class="unread" data-act="edit" data-who="${unread}" data-day="${day}" aria-label="${t.checkHoursOn(longDay(day), esc(nameOf(unread)))}">
        <span class="track"><span class="tag">${alertIcon}${t.checkHours}${pair ? '' : `, ${nameTag(unread)}`}</span></span></button></li>`
    }
    const busy = all.map((weeks) => takenSpans(weeks, day, state.buffer))
    const shared = freeSpans(busy.flat())
    if (pair) {
      return `<li class="row">${label}
        <span class="track lanes" data-track="${weekday(day)}" role="img" aria-label="${t.bothFree(spoken(shared))}">
          ${busy.map((own, who) => lane(who, day, own)).join('')}${shared.map(bar('both')).join('')}
        </span></li>`
    }
    return `<li><button class="row" data-act="day" data-day="${day}" aria-expanded="${openDays.has(day)}" aria-controls="day-${day}"
        aria-label="${t.everyoneFree(`${longDay(day)} ${shortDate(day)}`, spoken(shared))}">${label}
        <span class="track" data-track="${weekday(day)}">${freeCounts(busy).filter((part) => part.count > 1).map((part) => bar(shade(part.count))(part.span)).join('')}</span></button>
      <div class="each" id="day-${day}"><ul>${busy.map((own, who) => `<li class="row"><small>${nameTag(who)}</small>
        <span class="track" data-track="${weekday(day)}-${who}" role="img" aria-label="${t.freeAt(spoken(freeSpans(own)))}">${lane(who, day, own)}</span></li>`).join('')}</ul></div></li>`
  })
  const ticks = [9, 12, 15, 18, 21, 24].map(
    (h) => `<span style="inset-inline-start:${((h * 60 - DAY_START) / range) * 100}%">${h === 24 ? '00' : String(h).padStart(2, '0')}</span>`,
  )
  const key = (kind: string, text: string) => `<span><i class="swatch ${kind}"></i>${text}</span>`
  const legend = pair
    ? key('p0', t.free(nameTag(0))) + key('p1', t.free(nameTag(1))) + key('both', t.both)
    : dayRange(2, all.length - 2).map((count) => key(shade(count), t.countFree(count))).join('') + key('both', t.everyone)
  return `<section class="week"><h2>${t.theWeek}</h2>
    ${pair ? '' : `<p class="hint">${t.tapDay}</p>`}
    <p class="legend">${legend}${days.some((day) => all.some((weeks) => hiddenSpans(weeks, day).some(isShown))) ? key('hidden', t.notInScreenshot) : ''}</p>
    <ul>${rows.join('')}</ul><div class="ticks" aria-hidden="true">${ticks.join('')}</div></section>`
}

// ---- Adding to a calendar ----

/** Without the start, which moves on while the time is passing. */
const timeKey = (w: Window) => `${w.day}-${w.end}`
const personKey = (who: Who) => `p${who}`

/** What the week starting on `page` has to add: times for everyone, best first, and each person's hours. */
const exportable = (page: Day) => ({
  times: state.people.every((p) => p.weeks.length) ? rankWindows(everyone(), page, searchOptions()) : [],
  people: everyone().map((weeks) => weekOf(weeks, page)),
})

function exportButton(page: Day): string {
  const { times, people } = exportable(page)
  if (!times.length && !people.some((p) => p.shifts.length)) return ''
  return `<button class="withicon${times.length ? '' : ' quiet'}" data-act="export" data-day="${page}">${calendarIcon}${t.toCalendar}</button>`
}

/** Calendars hold plain text, so names aren't escaped here. */
const freeTitle = () => t.freeEvent(state.people.map((_, who) => nameOf(who)))
/** The user's own events don't need their name. */
const exportOwner = (who: Who) => (who === 0 ? null : nameOf(who))
const calendarName = (who: Who) => state.people[who]!.calendarName || t.workEvent(exportOwner(who))
const shiftTitle = (who: Who, shift: Shift) => (shift.event ? t.busyEvent(exportOwner(who)) : calendarName(who))

/** The first person is taken as the one using the app: only their own hours block the calendar. */
function exportEntries({ page, picked }: Export): Entry[] {
  const { times, people } = exportable(page)
  return [
    ...times.filter((w) => picked.has(timeKey(w))).map(({ day, start, end }) => ({ day, start, end, title: freeTitle(), of: 'free', busy: false })),
    ...people.flatMap(({ shifts }, who) =>
      picked.has(personKey(who)) ? shifts.map((s) => ({ day: s.day, start: s.start, end: s.end, title: shiftTitle(who, s), of: `p-${nameOf(who)}`, busy: who === 0 })) : []),
  ]
}

/** A schedule on its own gives its name to the file. */
function exportFile(e: Export): string {
  const { times, people } = exportable(e.page)
  const picked = people.flatMap(({ shifts }, who) => (e.picked.has(personKey(who)) ? [{ shifts, who }] : []))
  const [only] = picked
  const alone = picked.length === 1 && !times.some((w) => e.picked.has(timeKey(w))) && only!.shifts.some((s) => !s.event)
  return fileName(alone ? calendarName(only!.who) : '', e.page)
}

/** An empty name, or the usual one, goes back to following the language. */
function setCalendarName(who: Who, typed: string): void {
  const person = state.people[who]!
  const name = typed.trim()
  if (name && name !== t.workEvent(exportOwner(who))) person.calendarName = name
  else delete person.calendarName
}

function openExport(page: Day): void {
  draft = null
  rota = null
  const [best] = exportable(page).times
  exporting = { page, picked: new Set(best ? [timeKey(best)] : []), ready: false }
  renderExport(exporting)
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}

function renderExport(e: Export): void {
  const { times, people } = exportable(e.page)
  const check = (key: string, title: string, text: string, side = '', off = false) =>
    `<button class="check" role="checkbox" aria-checked="${e.picked.has(key)}" data-act="tick" data-key="${key}"${off ? ' disabled' : ''}>
      <i class="box">${tickIcon}</i><span><strong>${title}</strong><small>${text}</small></span>${side}</button>`
  const time = (w: Window, i: number) => check(
    timeKey(w),
    `${longDay(w.day)} ${t.parts[describeWindow(w)]}`,
    `${shortDate(w.day)}${i ? '' : ` <em>${t.best}</em>`}`,
    `<span class="side">${timeRange([w.start, w.end])}<small>${t.duration(w.end - w.start)}</small></span>`,
  )
  const person = ({ shifts, unread, hidden }: ReturnType<typeof weekOf>, who: Who) => `<div class="group">${check(
    personKey(who),
    `<i class="swatch p${who}"></i>${nameTag(who)}`,
    [
      shifts.length || dayRange(e.page, WEEK_DAYS).some((day) => isKnown(state.people[who]!.weeks, day)) ? counted(shifts) : t.nothingYet,
      unread.length ? t.hoursMissingOn(unread.map(longDay)) : '',
      hidden ? t.someHidden : '',
    ].filter(Boolean).join('. '),
    '',
    !shifts.length,
  )}${shifts.some((s) => !s.event) ? `<div class="naming"><div><label><small>${t.calendarName}</small>
      <input data-calendar="${who}" value="${esc(calendarName(who))}" placeholder="${esc(t.workEvent(exportOwner(who)))}" aria-label="${t.calendarNameOf(esc(nameOf(who)))}" dir="auto" autocomplete="off" maxlength="60"></label></div></div>` : ''}</div>`
  // Every name an event may get. Those not picked are out of sight.
  const chip = (kind: string, title: string, named = '') => `<li class="${kind}" data-of="${kind}"${named}><bdi>${esc(title)}</bdi></li>`
  const chips = [
    ...(times.length ? [chip('both', freeTitle())] : []),
    ...people.flatMap(({ shifts }, who) => [
      ...(shifts.some((s) => !s.event) ? [chip(personKey(who), calendarName(who), ` data-named="${who}"`)] : []),
      ...(shifts.some((s) => s.event) ? [chip(personKey(who), t.busyEvent(exportOwner(who)))] : []),
    ]),
  ]
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${t.toCalendar}</h2><button class="quiet" data-act="close"></button></div>
    <p class="hint">${weekLabel(e.page)}</p>
    ${times.length ? `<section><h3>${t.freeTogether(people.length === 2)}</h3><div class="checks">${times.map(time).join('')}</div></section>` : ''}
    <section><h3>${t.schedules}</h3><div class="checks">${people.map(person).join('')}</div></section>
    <section class="titles"><small>${t.inCalendar}</small><ul>${chips.join('')}</ul></section>
    <button class="primary save" data-act="getfile"></button>
    <div role="status"></div>
    <p class="hint filename">${t.file} <bdi dir="ltr"></bdi></p>
    <p class="privacy">${t.fileNote}</p>
  </div>`
  updateExport(e)
}

/** Leaves the same text alone: Safari drops a click when the button's text is replaced under it, as leaving the name field would. */
function setText(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text
}

/** Only what a tick changes, so that it can move. */
function updateExport(e: Export): void {
  const entries = exportEntries(e)
  const free = exportable(e.page).times.some((w) => e.picked.has(timeKey(w)))
  for (const box of sheet.querySelectorAll<HTMLElement>('.check')) box.setAttribute('aria-checked', String(e.picked.has(box.dataset.key!)))
  for (const chip of sheet.querySelectorAll<HTMLElement>('.titles li')) {
    const { of, named } = chip.dataset
    chip.classList.toggle('off', of === 'both' ? !free : !e.picked.has(of!))
    if (named) chip.firstElementChild!.textContent = calendarName(Number(named))
  }
  const file = sheet.querySelector<HTMLElement>('.filename')!
  file.classList.toggle('off', !entries.length)
  file.lastElementChild!.textContent = exportFile(e)
  const button = sheet.querySelector<HTMLButtonElement>('[data-act="getfile"]')!
  button.disabled = !entries.length
  setText(button, entries.length ? t.getFile : t.nothingPicked)
  setText(sheet.querySelector('[data-act="close"]')!, e.ready ? t.done : t.cancel)
  sheet.querySelector('[role="status"]')!.innerHTML = e.ready ? `<p class="notice added">${t.fileReady}</p>` : ''
}

function actOnExport(e: Export, button: HTMLElement): void {
  if (button.dataset.act === 'tick') {
    const key = button.dataset.key!
    if (!e.picked.delete(key)) e.picked.add(key)
    e.ready = false
    const naming = button.nextElementSibling as HTMLElement | null
    return naming ? unfold(naming, () => updateExport(e)) : updateExport(e)
  }
  if (button.dataset.act !== 'getfile') return
  const entries = exportEntries(e)
  // The time may have passed while the window was open.
  if (!entries.length) return renderExport(e)
  // Pressing the button doesn't always leave the name field first.
  notice = saveState()
  download(exportFile(e), new Blob([writeCalendar(entries)], { type: 'text/calendar;charset=utf-8' }))
  e.ready = true
  updateExport(e)
}

function download(name: string, file: Blob): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  // Safari still needs the address while it asks whether to download.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

// ---- What's new ----

/** The versions shown before asking for all of them. */
const RECENT = 5

function newsItem({ version, date, text }: News): string {
  const lines = text[language]
  return `<li tabindex="-1"><h3>${version} <small>${shortDate(isoToDay(date)!)}</small></h3>${lines.map((line) => `<p>${line}</p>`).join('')}</li>`
}

function openNews(): void {
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${t.news}</h2><button class="quiet" data-act="close">${t.close}</button></div>
    <ul class="news">${news.slice(0, RECENT).map(newsItem).join('')}</ul>
    <button class="quiet allnews" data-act="allnews">${t.allVersions}</button>
  </div>`
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  if (!isUnseen(state.seenNews)) return
  state.seenNews = newest
  notice = saveState()
  // The page is drawn again when the window closes.
  app.querySelector('.dot')?.classList.add('seen')
}

function showAllNews(button: HTMLElement): void {
  const list = sheet.querySelector('.news')!
  const shown = list.children.length
  list.insertAdjacentHTML('beforeend', news.slice(RECENT).map(newsItem).join(''))
  const older = [...list.children].slice(shown) as HTMLElement[]
  for (const item of older) item.classList.add('added')
  button.remove()
  older[0]?.focus({ preventScroll: true })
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
      <i class="swatch p${i}"></i><input data-row="${i}" value="${esc(name)}" placeholder="${t.name}" aria-label="${t.nameOf(i + 1)}" dir="auto" autocomplete="off" maxlength="40">
      ${s.rows.length > 2 ? `<button type="button" class="quiet" data-act="droprow" data-row="${i}" aria-label="${t.removePerson(esc(name) || t.person(i + 1))}">${crossIcon}</button>` : ''}</li>`)
  app.innerHTML = `
    ${header()}
    <form class="turn">
      <section class="hero"><h1>${t.whoMeets}</h1><p>${t.whoMeetsText}</p></section>
      <div><ul class="names-list">${rows.join('')}</ul>
      ${s.rows.length < MAX_PEOPLE ? `<button type="button" class="quiet withicon" data-act="addrow">${plusIcon}${t.addPerson}</button>` : `<p class="hint">${t.upTo(MAX_PEOPLE)}</p>`}</div>
      ${s.message ? `<p class="notice" role="alert">${esc(s.message)}</p>` : ''}
      ${gone.length ? `<p class="notice" role="status">${t.savingDeletes(gone.map(ownerOf))}</p>` : ''}
      <div class="stack"><button class="primary" data-act="savepeople">${gone.length ? t.saveAndDelete(gone.length) : started ? t.save : t.continue}</button>
      ${started ? `<button type="button" class="quiet" data-act="cancelpeople">${t.cancel}</button>` : ''}</div>
    </form>
    <p class="privacy">${t.namesStay}</p>`
}

const focusRow = (i: number) => app.querySelector<HTMLInputElement>(`input[data-row="${i}"]`)?.focus()

function savePeople(s: Setup): void {
  // An empty line is no one, unless a schedule would go with it.
  const rows = s.rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name || hasWeeks(r.from))
  const names = rows.map((r) => r.name.toLowerCase())
  const problem = rows.length < 2 ? t.needTwo
    : names.includes('') ? t.needName
    : new Set(names).size < names.length ? t.sameName
    : rows.length > MAX_PEOPLE ? t.upTo(MAX_PEOPLE)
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
  if (!changed || (await askToDiscard(t.keepsPeople))) leaveSetup('back')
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

/** Without a connection, screenshots can be read only once the reader is on the device. */
let readerMissing = false

async function checkReader(): Promise<void> {
  readerMissing = !navigator.onLine && !(await readerKept('eng'))
  const button = sheet.querySelector<HTMLButtonElement>('[data-act="upload"]')
  if (!button || button.disabled === readerMissing) return
  button.disabled = readerMissing
  button.querySelector('small')!.textContent = readerMissing ? t.needsConnection : t.screenshotText
}

function openSources(who: Who, problem = ''): void {
  const source = (act: Source, title: string, text: string, off = false) =>
    `<button class="source" ${off ? 'disabled ' : ''}data-act="${act}" data-who="${who}">${sourceIcons[act]}<span><strong>${title}</strong><small>${text}</small></span></button>`
  draft = null
  rota = null
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${t.addTo(ownerOf(who))}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    ${problem ? `<p class="notice" role="alert">${esc(problem)}</p>` : ''}
    <div class="sources">
      ${source('upload', t.screenshot, readerMissing ? t.needsConnection : t.screenshotText, readerMissing)}
      ${source('calendar', t.calendarFile, t.calendarFileText)}
      ${source('manual', t.typeIn, t.typeInText)}
    </div>
    <details class="help"><summary>${t.calendarHelp}</summary><ul>
      <li><strong>Google:</strong> ${t.calendarGoogle}</li>
      <li><strong>Apple:</strong> ${t.calendarApple}</li>
      <li><strong>Outlook:</strong> ${t.calendarOutlook}</li></ul></details>
    <p class="privacy">${t.calendarPrivacy}</p>
  </div>`
  if (!sheet.open) sheet.showModal()
}

async function readCalendar(who: Who, file: Blob): Promise<void> {
  const { from, weekCount } = calendarRange(today(), everyone())
  const until = shortDate(from + weekCount * WEEK_DAYS - 1)
  try {
    const result = parseCalendar(await calendarTexts(file), from, weekCount)
    if (!sheet.open) return
    if (!result) return openSources(who, t.notCalendar)
    if (!result.weeks.length) return openSources(who, t.emptyCalendar(until))
    const d = openDraft(who, { weeks: result.weeks, shots: [], adding: true }, today())
    // Reading the file was work too, even before anything is changed.
    d.start = ''
    const { unreadable, unknownZones } = result
    d.message = [
      result.weeks.length < weekCount ? t.readUpTo(until) : '',
      unreadable.length ? t.unreadableEvents(unreadable.map((name) => name || t.anEvent)) : '',
      unknownZones.length ? t.unknownZones(unknownZones) : '',
    ].filter(Boolean).join(' ')
    renderSheet()
    sheet.querySelector('.sheet')?.classList.add('next')
  } catch (error) {
    console.error(error)
    if (sheet.open) openSources(who, t.calendarFailed)
  }
}

// ---- Schedule sheet ----

function openDraft(who: Who, source: Pick<Draft, 'weeks' | 'shots' | 'adding'>, day: Day): Draft {
  const { weeks, shots, adding } = structuredClone(source)
  rota = null
  draft = { who, name: state.people[who]!.name, weeks, week: weekFor(weeks, day), shots, adding, replace: false, reading: null, message: '', failed: null, clash: false, start: '' }
  draft.start = contents(draft)
  renderSheet()
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  return draft
}

/** What closing the sheet would lose. */
const contents = (d: Draft): string => JSON.stringify([d.weeks, d.shots.map((s) => [s.picked, !!s.table])])

async function closeSheet(): Promise<void> {
  if (rota) {
    if (draft) return backToRota()
    if (await askToDiscard(t.keepsPeople)) sheet.close()
    return
  }
  const d = draft
  if (d && d.reading === null && contents(d) !== d.start) {
    const kept = state.people[d.who]!.weeks.length ? t.keepsSchedule(ownerOf(d.who)) : t.notSavedYet
    if (!(await askToDiscard(kept))) return
  }
  sheet.close()
}

async function deleteSchedule(who: Who): Promise<void> {
  const { name, weeks, shots } = state.people[who]!
  const images = shots.filter((s) => s.image).length
  const yes = await ask({
    title: t.deleteScheduleTitle(ownerOf(who)),
    text: t.deleteScheduleText(ownerOf(who), weeks.length, images),
    yes: t.deleteSchedule,
    no: t.keepIt,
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
    title: t.deleteAllTitle,
    text: t.deleteAllText,
    yes: t.deleteAll,
    no: t.keepIt,
    deletes: true,
  })
  if (!yes) return
  if (!clear()) {
    notice = t.deleteFailed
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

/** What a draft adds to the shifts already there. */
function compare(d: Draft) {
  const kept = keptShifts(d)
  const added = d.weeks.flatMap((w) => w.shifts)
  const fresh = added.filter((s) => !kept.some((k) => sameShift(k, s)))
  const clash = fresh.some((s) => kept.some((k) => k.day === s.day && k.start < s.end && s.start < k.end))
  return { kept, added, fresh, clash }
}

function summary(d: Draft): string {
  const { added, fresh, clash } = compare(d)
  if (!added.length) return t.nothingToAdd
  return t.summary(counted(added), fresh.length, clash)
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

/** Saved weeks with days that a draft covers too. */
const replacedBy = (d: Draft): Week[] =>
  d.adding ? state.people[d.who]!.weeks.filter((w) => daysOf(w).some((day) => d.weeks.some((added) => covers(added, day)))) : []

// ---- Several people from one rota ----

const isIn = (d: Draft) => d.shots[0]!.picked.length > 0

/** Whether saving would change anything for someone. */
function hasNews(d: Draft): boolean {
  const { weeks } = state.people[d.who]!
  if (d.replace && replacedBy(d).length) return true
  return compare(d).fresh.length > 0 || d.weeks.flatMap(daysOf).some((day) =>
    !isKnown(weeks, day) || hiddenSpans(weeks, day).length > 0 || (isUnclear(d.weeks, day) && !isUnclear(weeks, day)))
}

const nextShot = (who: Who) => Math.max(0, ...state.people[who]!.shots.map((s) => s.id)) + 1

function memberOf(r: Rota, who: Who, picked: string[]): Draft {
  const id = nextShot(who)
  const week: Week = { ...blankWeek(sundayOf(r.readOn)), shot: id }
  const d: Draft = {
    who, name: state.people[who]!.name, weeks: [week], week, adding: true, replace: false, reading: null, message: '', failed: null, clash: false, start: '',
    shots: [{ id, readOn: r.readOn, image: r.image, table: r.table, picked: [] }],
  }
  pickNames(r, d, picked)
  return d
}

function pickNames(r: Rota, d: Draft, picked: string[]): void {
  const shot = d.shots[0]!
  shot.picked = picked
  if (!picked.length) return
  applyPicked(d, shot, r.readOn)
  if (r.moved) moveWeek(d, r.moved)
}

/** Opens the list when at least two people are in the table. For one, their own schedule is enough. */
function openRota(shot: Shot, names: string[]): boolean {
  const own = matchNames(state.people.map((p) => p.name), names)
  if (own.filter((n) => n.length).length < 2) return false
  const r: Rota = { names, members: [], readOn: shot.readOn, image: shot.image, table: shot.table!, moved: 0, message: '' }
  r.members = own.map((picked, who) => memberOf(r, who, picked))
  rota = r
  draft = null
  return true
}

function renderRota(r: Rota): void {
  const open = sheet.querySelector<HTMLElement>('.member [aria-expanded="true"]')?.dataset.who
  const days = r.members.filter(isIn).flatMap((d) => d.weeks.flatMap(daysOf))
  const count = r.members.filter((d) => isIn(d) && hasNews(d)).length
  const range = days.length ? t.range(shortDate(Math.min(...days)), shortDate(Math.max(...days))) : ''
  const shown = sheet.querySelector<HTMLDetailsElement>('.shot')?.open
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${t.whoInRota}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    ${r.message ? `<p class="notice" role="alert">${esc(r.message)}</p>` : ''}
    ${range ? `<small>${range}</small>` : ''}
    ${r.image ? `<details class="shot"${shown ? ' open' : ''}><summary>${t.showScreenshot}</summary><div><img src="${esc(r.image)}" alt="${t.uploaded}"></div></details>` : ''}
    <ul class="members">${r.members.map((d) => memberCard(r, d, open === String(d.who))).join('')}</ul>
    ${count ? `<button class="primary save" data-act="saverota">${t.saveSchedules(count)}</button>` : `<p class="hint" role="status">${t.nothingToAdd}</p>`}
  </div>`
}

function memberCard(r: Rota, d: Draft, open: boolean): string {
  const { who } = d
  const { picked } = d.shots[0]!
  const others = r.members.filter((m) => m !== d).flatMap((m) => m.shots[0]!.picked)
  const choice = (name: string, label: string, on: boolean, off = false) =>
    `<button data-act="spelling" data-who="${who}" data-name="${esc(name)}" aria-pressed="${on}"${off ? ' disabled' : ''}>${label}</button>`
  const names = similarFirst(d.name, r.names).map((name) => {
    const taken = others.includes(name)
    return choice(name, `<bdi>${esc(name)}</bdi>${taken ? ` <small>${t.taken}</small>` : ''}`, picked.includes(name), taken)
  })
  return `<li class="member" data-member="${who}">
    <div class="line"><strong><i class="swatch p${who}"></i>${nameTag(who)}</strong>
      <button class="pick" data-act="names" data-who="${who}" aria-expanded="${open}" aria-controls="names-${who}" aria-label="${t.nameInTable(esc(nameOf(who)))}: ${picked.map(esc).join(', ') || t.notInTable}">
        <span class="names-picked">${picked.map((n) => `<bdi>${esc(n)}</bdi>`).join(', ') || t.notInTable}</span>${outline('M6 9l6 6l6-6')}</button></div>
    <div class="spellings" id="names-${who}"><div><div class="names">${choice('', t.notInTable, !picked.length)}${names.join('')}<p class="hint">${t.spellings}</p></div></div></div>
    <div class="result">${memberResult(d)}</div></li>`
}

function memberResult(d: Draft): string {
  if (!isIn(d)) return `<p class="hint">${t.willAddNothing}</p>`
  const { kept, added, fresh, clash } = compare(d)
  const replaced = replacedBy(d)
  const news = hasNews(d)
  // A shift that is no longer in the rota goes only by replacing.
  const dropped = kept.some((k) => !added.some((s) => sameShift(k, s)))
  const count = !news ? t.nothingNew : kept.length ? t.withNew(counted(added), fresh.length) : counted(added)
  const unread = d.weeks.flatMap((w) => w.unclear)
  const weekdays = unread.map(longDay)
  const repeats = new Set(weekdays).size < weekdays.length
  return `<div class="line"><small>${count}</small><button class="quiet" data-act="check" data-who="${d.who}" aria-label="${t.checkOf(ownerOf(d.who))}">${t.check}</button></div>
    ${unread.length ? `<p class="notice">${alertIcon}${t.hoursMissingOn(repeats ? unread.map((day) => `${longDay(day)} ${shortDate(day)}`) : weekdays)}</p>` : ''}
    ${replaced.length && (d.replace || news || dropped) ? modeChoice(d) : ''}
    ${d.replace && replaced.length ? `<p class="notice">${t.replacesOf(nameTag(d.who), replaced.map((w) => weekLabel(w.weekStart, w.days)))}</p>` : clash ? `<p class="hint">${t.overlaps}</p>` : ''}`
}

/** Draws the list again after one person changed, and keeps the focus. */
function drawMember(who: Who): void {
  redrawCard(() => sheet.querySelector(`[data-member="${who}"]`), () => redrawNames(sheet, () => keepFocus(sheet, renderSheet)))
}

function backToRota(): void {
  const who = draft!.who
  draft = null
  renderSheet()
  sheet.querySelector('.sheet')?.classList.add('back')
  const check = sheet.querySelector<HTMLElement>(`[data-act="check"][data-who="${who}"]`)
  check?.scrollIntoView({ block: 'center' })
  check?.focus({ preventScroll: true })
}

function actOnRota(r: Rota, button: HTMLElement): void {
  const d = r.members.find((m) => m.who === Number(button.dataset.who))
  switch (button.dataset.act) {
    case 'names': {
      const open = button.getAttribute('aria-expanded') !== 'true'
      for (const other of sheet.querySelectorAll('.member .pick')) {
        unfold(other.closest('.member')!.querySelector<HTMLElement>('.spellings')!, () => other.setAttribute('aria-expanded', String(open && other === button)))
      }
      return
    }
    case 'spelling': {
      const name = button.dataset.name!
      const { picked } = d!.shots[0]!
      pickNames(r, d!, !name ? [] : picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name])
      return drawMember(d!.who)
    }
    case 'mode': {
      const replace = button.dataset.mode === 'replace'
      if (replace === d!.replace) return
      d!.replace = replace
      drawMember(d!.who)
      sheet.querySelector(`[data-member="${d!.who}"] .seg`)?.classList.add('moved')
      return
    }
    case 'check':
      draft = d!
      renderSheet()
      sheet.scrollTop = 0
      sheet.querySelector('.sheet')?.classList.add('next')
      return sheet.querySelector<HTMLElement>('.backlink')?.focus({ preventScroll: true })
    case 'saverota': {
      const saving = r.members.filter((m) => isIn(m) && hasNews(m))
      saving.forEach(saveDraft)
      return finishSaving(saving[0]!)
    }
  }
}

/** Reads a picture without a ruled table: a calendar, a list of shifts, or a list of events. */
async function usePage(d: Draft, shot: Shot, page: PageRead): Promise<boolean> {
  let view = readCalendarView(page.words, page.pixels, shot.readOn)
  if (view?.guessedMonth) view = readCalendarView([...page.words, ...(await page.hebrewHeading())], page.pixels, shot.readOn) ?? view
  const weeks = view?.weeks ?? parseList(page.text, shot.readOn) ?? readEventList(page.text, shot.readOn)
  if (!weeks) {
    d.message = t.noHours
    return false
  }
  useWeeks(d, shot, weeks, shot.readOn)
  if (view?.guessedMonth) d.message = t.guessedMonth
  return true
}

async function readInto(who: Who, file: Blob): Promise<void> {
  const d = openBlank(who)
  const shot: Shot = { id: nextShot(who), readOn: today(), picked: [] }
  d.shots = [shot]
  d.week.shot = shot.id
  d.start = contents(d)
  d.reading = 0
  renderSheet()
  let names: string[] = []
  try {
    shot.image = await toStoredImage(file)
    const result = await readSchedule(file, (fraction) => {
      d.reading = fraction
      const bar = draft === d ? sheet.querySelector('progress') : null
      if (bar) bar.value = fraction
    })
    if (result.kind === 'table') {
      names = tableNames(result.table, shot.readOn)
      if (names.length) {
        shot.table = result.table
        shot.picked = names.filter((n) => d.name && sameName(n, d.name))
        applyPicked(d, shot, shot.readOn)
      } else {
        d.message = t.noDates
        d.failed = { file, retry: false }
      }
    } else if (!(await usePage(d, shot, result))) d.failed = { file, retry: false }
  } catch (error) {
    console.error(error)
    const retry = error instanceof ReaderMissing
    d.message = retry ? t.readerMissing : t.imageFailed
    d.failed = { file, retry }
    // A file that isn't a picture has nothing to show.
    await createImageBitmap(file).then((bitmap) => bitmap.close(), () => delete shot.image)
  }
  d.reading = null
  if (draft !== d) return
  if (names.length) openRota(shot, names)
  renderSheet()
  sheet.querySelector('.sheet')?.classList.add('fade')
}

function failedSheet(d: Draft, retry: boolean, image: string): string {
  return `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${scheduleOf(d.who)}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    <p class="notice" role="alert">${esc(d.message)}</p>
    ${image}
    <div class="choices">
      ${retry ? `<button class="primary" data-act="retry">${t.tryAgain}</button>` : `<button class="primary" data-act="upload" data-who="${d.who}">${t.tryAnother}</button>`}
      <button class="choice" data-act="typein">${t.typeIn}</button>
    </div>
    <p class="hint">${t.nothingAdded}</p>
  </div>`
}

function renderSheet(): void {
  const d = draft
  if (rota && !d) return renderRota(rota)
  if (!d) return
  const shot = shotOf(d)
  // In a rota, the names and what to do with saved shifts are chosen in the list.
  const names = rota || d.week.alsoFrom ? [] : namesOf(shot)
  const images = shotsOf(d.week).flatMap((id) => d.shots.find((s) => s.id === id)?.image ?? [])
  const image = images
    .map((src, i) => `<details class="shot"><summary>${t.showScreenshot}${images.length > 1 ? ` ${i + 1}` : ''}</summary><div><img src="${esc(src)}" alt="${t.uploaded}"></div></details>`)
    .join('')
  if (d.failed) return void (sheet.innerHTML = failedSheet(d, d.failed.retry, image))
  const needsName = d.adding && names.length > 0 && !shot!.picked.length
  const labels = d.weeks.map((w) => weekLabel(w.weekStart, w.days))
  const replaced = rota ? [] : replacedBy(d)
  let body: string
  if (d.reading !== null) {
    body = `<div class="reading" role="status"><p>${t.reading}</p>
      <progress max="1" value="${d.reading}"></progress></div>`
  } else {
    body = `
      ${d.clash ? `<p class="notice" role="alert">${t.changedElsewhere}</p>` : ''}
      ${d.message ? `<p class="notice">${esc(d.message)}</p>` : ''}
      ${names.length ? namePicker(d, names, shot!.picked) : ''}
      ${needsName ? '' : `${replaced.length ? modePicker(d, replaced) : ''}
      ${image}
      ${hiddenNote(d)}
      ${weekNav('turn', labels, d.weeks.indexOf(d.week))}
      <div class="turn">
        ${dateField('week', t.weekStarting, d.week.weekStart, d.week.days, format(d.week.weekStart, { day: 'numeric', month: t.month, year: 'numeric' }))}
        ${dayList(d)}
      </div>
      <div class="actions">
        ${d.adding ? '' : `<button class="quiet" data-act="addweek">${t.addAWeek}</button>`}
        ${d.weeks.length > 1 ? `<button class="quiet" data-act="dropweek">${t.removeWeek}</button>` : ''}
        ${d.adding ? '' : `<button class="quiet danger" data-act="deleteschedule" data-who="${d.who}">${t.deleteSchedule}</button>`}
      </div>`}`
  }
  if (rota) {
    sheet.innerHTML = `<div class="sheet">
      <button class="quiet backlink" data-act="back"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${chevrons.back}"/></svg>${t.backToRota}</button>
      <div class="bar"><h2 id="sheet-title">${scheduleOf(d.who)}</h2></div>
      ${body}
      <button class="primary save" data-act="back">${t.done}</button></div>`
    return
  }
  sheet.innerHTML = `<div class="sheet">
    <div class="bar"><h2 id="sheet-title">${needsName && d.reading === null ? (d.name ? t.whichOne(`<bdi>${esc(d.name)}</bdi>`) : t.whoFor) : scheduleOf(d.who)}</h2>
      <button class="quiet" data-act="close">${t.cancel}</button></div>
    ${body}
    ${d.reading === null && !needsName ? `<button class="primary save" data-act="save">${replaced.length ? (d.replace ? t.replaceAndSave : t.addToSchedule) : t.saveSchedule}</button>` : ''}
  </div>`
}

/** Says which hours a screenshot left out, since they won't be suggested. */
function hiddenNote(d: Draft): string {
  const known = d.adding && !d.replace ? state.people[d.who]!.weeks : []
  const spans = (d.week.hidden ?? []).filter((s) => !isKnown(known, s.day)).map((s): Span => [Math.max(s.start, DAY_START), s.end]).filter(isShown)
  const times = [...new Set(spans.map(timeRange))]
  if (!times.length) return ''
  return `<div class="notice">${alertIcon}${t.hiddenHours(times)}
    <button class="quiet" data-act="reveal">${t.freeOutside}</button></div>`
}

function modeChoice(d: Draft): string {
  const choice = (mode: string, on: boolean, label: string) => `<button data-act="mode" data-mode="${mode}" data-who="${d.who}" aria-pressed="${on}">${label}</button>`
  return `<div class="seg${d.replace ? ' second' : ''}" role="group" aria-label="${t.modeLabel}">
      ${choice('add', !d.replace, t.add)}${choice('replace', d.replace, t.replace)}</div>`
}

function modePicker(d: Draft, replaced: Week[]): string {
  return `<div class="mode">${modeChoice(d)}
    ${d.replace
      ? `<p class="notice" role="status">${t.savingReplaces(replaced.map((w) => weekLabel(w.weekStart, w.days)))}</p>`
      : `<p class="hint" role="status" data-summary>${summary(d)}</p>`}</div>`
}

function namePicker(d: Draft, names: string[], picked: string[]): string {
  const hint = picked.length
    ? t.spellings
    : t.tapName(d.name ? ownerOf(d.who) : undefined)
  return `<fieldset class="names"><legend>${t.namesInTable}</legend><p>${hint}</p>${names
    .map((n) => `<button data-act="pick" data-name="${esc(n)}" aria-pressed="${picked.includes(n)}"><bdi>${esc(n)}</bdi></button>`)
    .join('')}</fieldset>`
}

/** Says when a shift runs into the next day, since a wrong hour can make it nearly a day long. */
function overnight(shift: Shift): string {
  if (!endsNextDay(shift)) return ''
  const length = shift.end - shift.start
  return length > LONG_SHIFT ? `<span class="notice">${alertIcon}${t.veryLong(t.duration(length))}</span>` : t.nextDay
}

function dayList(d: Draft): string {
  const { shifts } = d.week
  const kept = keptShifts(d, [d.week])
  return `<ul class="days">${daysOf(d.week).map((day) => {
    const rows = shifts.flatMap((s, index) =>
      s.day !== day || kept.some((k) => sameShift(k, s))
        ? []
        : [
            `${kept.length ? `<span class="tag new">${t.isNew}</span>` : ''}<div class="shift">${timeField(s.start, `data-index="${index}" data-edge="start" aria-label="${t.startOf(longDay(day))}"`)}
            <span>${t.to}</span>${timeField(s.end, `data-index="${index}" data-edge="end" aria-label="${t.endOf(longDay(day))}"`)}
            <button class="quiet" data-act="remove" data-index="${index}" aria-label="${t.removeShift(longDay(day), clock(s.start))}">${t.remove}</button>
            <div class="overnight" role="status">${overnight(s)}</div></div>`,
          ],
    )
    const already = kept.filter((k) => k.day === day).map((k) => `<p class="kept">${t.range(clock(k.start), clock(k.end))} <small>${t.alreadyThere}</small></p>`)
    rows.unshift(...already)
    const unread = isUnclear([d.week], day)
    const stillUnread = d.adding && !d.replace && isUnclear(state.people[d.who]!.weeks, day)
    const add = (label: string, style: string) =>
      `<button class="${style}" data-act="add" data-day="${day}" aria-label="${t.on(label, longDay(day))}">${label}</button>`
    const problem = shotOf(d)?.table
      ? t.unreadName(rows.length > 0)
      : t.unreadMaybe(rows.length > 0)
    const settleRow = `<p class="notice">${alertIcon}${problem}</p>
      <div class="actions">${add(t.addHours, 'primary')}
      <button class="quiet" data-act="settle" data-day="${day}">${rows.length ? t.nothingElse : t.freeThatDay}</button></div>`
    return `<li data-day="${day}"><div class="dayhead"><strong>${longDay(day)}</strong> <small>${shortDate(day)}</small>
      ${unread ? '' : add(t.addShift, 'quiet')}</div>
      ${rows.join('') || (unread ? '' : `<p class="off">${stillUnread ? t.stillMissing : t.freeDay}</p>`)}
      ${unread ? settleRow : ''}</li>`
  }).join('')}</ul>`
}

// ---- Keeping up ----

/** The day it was when the page last looked. */
let lastDay = today()

/** Draws the answer again once time has passed it by, for a page that stays open. */
function refresh(): void {
  // Not under someone's hands: it tries again within a minute.
  if (setup || sheet.open || question.open || app.querySelector('.popup')) return
  const day = today()
  if (day !== lastDay) {
    const { starts, index } = pages()
    // Someone looking at another week stays there.
    if (index === indexFor(starts.map((s) => s + WEEK_DAYS), lastDay)) viewing = day
    lastDay = day
  }
  if (mainScreen() !== drawn) redrawInPlace()
}

/** Draws the main screen again without moving the focus. */
const redrawInPlace = () => keepFocus(app, () => redrawMain(app, null, render))

function keepFocus(root: HTMLElement, redraw: () => void): void {
  const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
  const key = focused && JSON.stringify(focused.dataset)
  redraw()
  if (focused) [...root.querySelectorAll<HTMLElement>(focused.tagName)].find((e) => JSON.stringify(e.dataset) === key)?.focus({ preventScroll: true })
}

/**
 * Takes in what another tab saved, so that saving here doesn't undo it. What is being edited stays open.
 * Returns whether there was anything.
 */
function sync(): boolean {
  if (!changedElsewhere()) return false
  const before = state.people
  const wasBlank = isBlank()
  const untouched = setup && JSON.stringify(setup.rows) === JSON.stringify(openSetup().rows)
  delete state.language
  Object.assign(state, load())
  const places = follow(before, state.people)
  language = state.language ?? pickLanguage(navigator.languages)
  applyLanguage()
  notice = ''
  uploadFor = places[uploadFor] ?? -1
  closePicker()
  // It may be about something that is gone, so nothing is deleted or discarded.
  if (question.open) question.close()
  answer?.(false)
  answer = null

  if (rota) syncRota(rota, before, places)
  else if (draft) syncDraft(draft, before, places)
  else if (sheet.open && places.some((to, who) => to !== who)) sheet.close()
  else if (sheet.open && exporting) renderExport(exporting)

  if (!setup) setup = isBlank() ? { ...openSetup(), message: notice } : null
  else if (untouched) setup = wasBlank && !isBlank() ? null : openSetup()
  else setup = { rows: mergeRows(setup.rows, before, state.people), message: '' }
  redrawInPlace()
  return true
}

/** Both tabs may have given a screenshot the same number. */
function renumber(d: Draft): void {
  for (const shot of d.shots.filter((s) => state.people[d.who]!.shots.some((p) => p.id === s.id))) {
    const id = nextShot(d.who)
    for (const week of d.weeks) if (week.shot === shot.id) week.shot = id
    shot.id = id
  }
}

function syncRota(r: Rota, before: Person[], places: (Who | undefined)[]): void {
  const gone = r.members.filter((d) => places[d.who] === undefined)
  r.message = gone.filter(isIn).map((d) => t.removedElsewhere(before[d.who]!.name)).join(' ')
  r.members = r.members.filter((d) => !gone.includes(d))
  if (draft && gone.includes(draft)) draft = null
  if (!r.members.length) return sheet.close()
  for (const d of r.members) {
    d.who = places[d.who]!
    d.name = state.people[d.who]!.name
    renumber(d)
  }
  const taken = r.members.flatMap((d) => d.shots[0]!.picked)
  const own = matchNames(state.people.map((p) => p.name), r.names.filter((name) => !taken.includes(name)))
  r.members = state.people.map((_, who) => r.members.find((d) => d.who === who) ?? memberOf(r, who, own[who]!))
  renderSheet()
}

function syncDraft(d: Draft, before: Person[], places: (Who | undefined)[]): void {
  const old = before[d.who]!
  const who = places[d.who]
  if (who === undefined) {
    notice = t.removedElsewhere(old.name || t.unnamed(d.who))
    draft = null
    return sheet.close()
  }
  const person = state.people[who]!
  const unchanged = contents(d) === d.start
  d.who = who
  if (d.name === old.name) d.name = person.name
  if (d.adding) {
    renumber(d)
    if (unchanged) d.start = contents(d)
  } else if (JSON.stringify(old.weeks) !== JSON.stringify(person.weeks)) {
    if (!unchanged) d.clash = true
    else if (person.weeks.length) return void openDraft(who, { ...person, adding: false }, middleOf(d.week))
    else return sheet.close()
  }
  renderSheet()
}

// ---- Events ----

/** Draws the sheet again after one of its days changed. */
function drawDay(day: Day, gone: HTMLElement | null = null): void {
  redrawDay(() => sheet.querySelector(`.days [data-day="${day}"]`), renderSheet, gone)
  sheet.querySelector<HTMLElement>(`.dayhead [data-act="add"][data-day="${day}"]`)?.focus({ preventScroll: true })
}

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
    d.message = t.weekTaken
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
  if (button.dataset.act === 'language') return switchLanguage()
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
    case 'page': {
      viewing = middleOf(blankWeek(pages().starts[Number(button.dataset.to)]!))
      // Between two weeks with hours the bars move. Without them, the page slides.
      const had = !!app.querySelector('.week')
      if (had) redrawMain(app, null, render)
      else render()
      return afterTurn(app, button.dataset.side!, !had || !app.querySelector('.week'))
    }
    case 'day': {
      const day = Number(button.dataset.day)
      const open = !openDays.delete(day)
      if (open) openDays.add(day)
      return unfold(button.nextElementSibling as HTMLElement, () => button.setAttribute('aria-expanded', String(open)))
    }
    case 'export':
      return openExport(Number(button.dataset.day))
    case 'people':
      setup = openSetup()
      render()
      app.querySelector('.turn')?.classList.add('next')
      return scrollTo({ top: 0 })
    case 'close':
      return void closeSheet()
    case 'back':
      return backToRota()
    case 'deleteschedule':
      return void deleteSchedule(who)
    case 'deleteall':
      return void deleteEverything()
    case 'news':
      return openNews()
    case 'allnews':
      return showAllNews(button)
  }
  if (exporting) return actOnExport(exporting, button)
  if (rota && !d) return actOnRota(rota, button)
  if (!d) return
  switch (button.dataset.act) {
    case 'retry':
      return void readInto(d.who, d.failed!.file)
    case 'typein':
      d.failed = null
      d.message = ''
      renderSheet()
      sheet.querySelector('.sheet')?.classList.add('next')
      return
    case 'pick': {
      const name = button.dataset.name!
      const shot = shotOf(d)!
      const picked = shot.picked.includes(name) ? shot.picked.filter((n) => n !== name) : [...shot.picked, name]
      // Without a name every day would look free.
      if (!picked.length && !d.adding) return
      shot.picked = picked
      if (!d.name && shot.picked.length) d.name = name
      applyPicked(d, shot, middleOf(d.week))
      redrawNames(sheet, () => keepFocus(sheet, renderSheet))
      return sheet.querySelector('.turn')?.classList.add('fade')
    }
    case 'add': {
      const day = Number(button.dataset.day)
      d.week.shifts = sortShifts([...d.week.shifts, makeShift(day, 9 * 60, 17 * 60)])
      settle(d, day)
      return drawDay(day)
    }
    case 'settle':
      settle(d, Number(button.dataset.day))
      return drawDay(Number(button.dataset.day))
    case 'reveal':
      delete d.week.hidden
      break
    case 'remove':
      return drawDay(d.week.shifts.splice(Number(button.dataset.index), 1)[0]!.day, button.closest<HTMLElement>('.shift'))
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
    case 'save':
      saveDraft(d)
      return finishSaving(d)
  }
  renderSheet()
}

function saveDraft(d: Draft): void {
  const person = state.people[d.who]!
  const added = d.weeks.map((w) => ({ ...w, shifts: sortShifts(w.shifts) }))
  const weeks = !d.adding ? added : d.replace ? mergeWeeks(person.weeks, added) : combineWeeks(person.weeks, added)
  const shots = d.adding ? [...person.shots, ...d.shots] : d.shots
  state.people[d.who] = { ...person, name: d.name.trim(), weeks, shots: shots.filter((s) => weeks.some((w) => shotsOf(w).includes(s.id))) }
}

/** Shows the week that was saved. */
function finishSaving(d: Draft): void {
  viewing = middleOf(d.week)
  redrawMain(app, null, persist)
  sheet.close()
  scrollTo({ top: 0 })
}

const saveState = () => (save(state) ? '' : t.storageFull)

function persist(): void {
  notice = saveState()
  render()
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-act]')
  // After a change in another tab, the button may no longer mean what it did.
  if (button && !sync()) act(button)
})

// The names form is saved by its button, which Enter presses too.
app.addEventListener('submit', (event) => event.preventDefault())

app.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement
  if (setup && input.dataset.row) setup.rows[Number(input.dataset.row)]!.name = input.value
})

app.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement
  const key = input.dataset.setting
  if (key !== 'minLength' && key !== 'buffer') return
  const value = Number(input.value)
  sync()
  state[key] = value
  const field = () => app.querySelector<HTMLElement>(`[data-setting="${key}"] + button`)
  redrawMain(app, field, persist)
  field()?.focus({ preventScroll: true })
})

sheet.addEventListener('input', (event) => {
  const { dataset, value } = event.target as HTMLInputElement
  if (!exporting || dataset.calendar === undefined) return
  setCalendarName(Number(dataset.calendar), value)
  exporting.ready = false
  updateExport(exporting)
})

sheet.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement
  if (input.dataset.calendar !== undefined) {
    const { value } = input
    // Another tab's changes come first, or saving would undo them. They may close the window.
    sync()
    if (!exporting || !sheet.open) return
    const who = Number(input.dataset.calendar)
    setCalendarName(who, value)
    notice = saveState()
    // An empty name is the usual one.
    const field = sheet.querySelector<HTMLInputElement>(`[data-calendar="${who}"]`)
    if (field) field.value = calendarName(who)
    return updateExport(exporting)
  }
  if (!draft) return
  if (input.dataset.field === 'week') {
    const day = isoToDay(input.value)
    const by = day === null ? 0 : day - draft.week.weekStart
    // The dates of a rota are the same for everyone in it.
    if (rota) rota.moved += by
    if (by) for (const d of rota?.members ?? [draft]) moveWeek(d, by)
    renderSheet()
    sheet.querySelector<HTMLElement>('[data-field="week"] + button')?.focus({ preventScroll: true })
  } else if (input.dataset.edge) {
    const index = Number(input.dataset.index)
    const shift = draft.week.shifts[index]!
    const value = typedTime(input.value)
    if (value === null) return void (input.value = clock(input.dataset.edge === 'start' ? shift.start : shift.end))
    const [start, end] = input.dataset.edge === 'start' ? [value, shift.end % 1440] : [shift.start, value]
    input.value = clock(value)
    draft.week.shifts[index] = { ...shift, ...makeShift(shift.day, start, end) }
    // Only this line: drawing the sheet again would interrupt typing.
    const line = sheet.querySelector('[data-summary]')
    if (line) line.textContent = summary(draft)
    redrawNote(input.closest('.shift')!.querySelector<HTMLElement>('.overnight')!, overnight(draft.week.shifts[index]!))
  }
})

question.addEventListener('submit', (event) => {
  event.preventDefault()
  if (sync()) return
  question.close()
  answer?.((event.submitter as HTMLButtonElement | null)?.value === 'yes')
  answer = null
})

// Esc, or the back gesture on Android.
sheet.addEventListener('cancel', (event) => {
  if (!event.cancelable) return
  event.preventDefault()
  if (!closePicker(true)) void closeSheet()
})

sheet.addEventListener('close', () => {
  draft = null
  rota = null
  exporting = null
  // Once it has slid away, unless it was opened again.
  setTimeout(() => sheet.open || (sheet.innerHTML = ''), 400)
  refresh()
})

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file && uploadFor >= 0) void readInto(uploadFor, file)
})

calendarInput.addEventListener('change', () => {
  const file = calendarInput.files?.[0]
  if (file && uploadFor >= 0) void readCalendar(uploadFor, file)
})

addEventListener('storage', (event) => {
  // The key is missing when everything was deleted.
  if (event.key === KEY || event.key === null) sync()
})

/** A page in the background hears nothing, so it catches up when it is looked at again. */
function catchUp(): void {
  if (!document.hidden && !sync()) refresh()
}
document.addEventListener('visibilitychange', catchUp)
addEventListener('pageshow', catchUp)
setInterval(catchUp, 60_000)

addEventListener('online', () => void checkReader())
addEventListener('offline', () => void checkReader())

startPickers(() => t)
applyLanguage()
render()
keepOffline()
void checkReader()
