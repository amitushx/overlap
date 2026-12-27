import '@fontsource-variable/fredoka'
import './style.css'
import { version } from '../package.json'
import { DAY_END, DAY_START, describeWindow, freeCounts, freeSpans, hiddenSpans, isUnclear, LIKED, nearMisses, rankWindows, suits, takenSpans, type Liking, type NearMiss, type Span, type Window } from './overlap.ts'
import { calendarRange, parseCalendar } from './calendar.ts'
import { readCalendarView, readEventList } from './calview.ts'
import { parseList, parseTable, tableNames } from './parse.ts'
import { closePopup, openPopup, redrawCard, redrawDay, redrawMain, redrawNames, redrawNote, unfold } from './motion.ts'
import { correctionsIn, moveCorrection, movedBy, readCorrected, type Correction } from './corrections.ts'
import { addGroup, allPeople, elsewhere, findOther, hasGroups, openGroup, removeGroup, setPeople, switchTo, type Group } from './groups.ts'
import { allNames, gather, namesAmong, sortFiles, uniqueNames, weeksOf, type Reading } from './gather.ts'
import { fileName, weekOf, writeCalendar, type Entry } from './export.ts'
import { isUnseen, newest, news, type News } from './news.ts'
import { findUpdate, keepOffline, readerKept } from './offline.ts'
import { closePicker, dateField, listField, startPickers, timeField } from './pickers.ts'
import { startPull, type Outcome } from './pull.ts'
import { ReaderMissing, readSchedule, toStoredImage, type PageRead } from './reader.ts'
import { clock, endsNextDay, fromDay, isoToDay, LONG_SHIFT, makeShift, typedTime, sameShift, sortShifts, sundayOf, today, weekday, type Day, type Shift } from './schedule.ts'
import { changedElsewhere, clear, emptyPerson, emptyState, KEY, load, MAX_PEOPLE, save, type Person, type Shot } from './store.ts'
import { matchNames, similarFirst } from './rota.ts'
import { follow, mergeRows, type Row } from './tabs.ts'
import { combineWeeks, covers, daysOf, dayRange, indexFor, isKnown, mergeWeeks, middleOf, pageStarts, sharedDays, shiftWeek, shotsOf, sortWeeks, WEEK_DAYS, withoutDays, type Week } from './weeks.ts'
import { languageNames, otherLanguage, pickLanguage, texts } from './text.ts'
import { calendarTexts } from './zip.ts'

/** Position in `state.people`. */
type Who = number

/** The list of people being edited, before it is saved. */
interface Setup {
  rows: Row[]
  /** People who come along from other groups, by their position in `allPeople`. */
  picked: number[]
  /** What the group is called. */
  group: string
  isNew: boolean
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
  message: string
  /** The screenshots gave nothing. No week is shown, since its days would look free. */
  failed: { retry: boolean } | null
  /** The saved weeks being edited were changed in another tab. */
  clash: boolean
  /** Corrections to hours of names that aren't picked now. */
  asleep: Correction[]
  /** `contents` when it opened, to tell whether closing would lose anything. */
  start: string
}

/** Everyone who may be in the same rotas, checked together and saved at once. */
interface Rota {
  names: string[]
  /** One for each person, in their order. Those without a picked name are left out. */
  members: Draft[]
  message: string
}

/** A screenshot being added. */
interface Source extends Reading {
  file: File
  /** Shows the picture before it is read. */
  url: string
  state: 'waiting' | 'reading' | 'read' | 'failed'
  /** How much of it was read, from 0 to 1. */
  done: number
  /** Whose it is when it has no table, or -1 when they were removed. */
  who: Who
  image?: string
  /** Why it gave nothing. */
  problem: string
  retry: boolean
  guessedMonth: boolean
  /** It is already part of what is being checked. */
  taken: boolean
  /** Not drawn yet. */
  fresh: boolean
}

/** The screenshots being added together. They are read one after another. */
interface Pile {
  who: Who
  sources: Source[]
  reading: boolean
  /** Files that were left out, and screenshots given twice. */
  notes: string[]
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
/** Kept while its schedules are checked, so that more can be added. */
let pile: Pile | null = null
/** Which screenshot a draft's own copy came from. */
const sourceOf = new WeakMap<Shot, Source>()
/** Names come before schedules, so a new visitor starts here. */
let setup: Setup | null = isBlank() ? openSetup() : null
/** Days opened in the week view to show each person. */
const openDays = new Set<Day>()
let notice = ''
/** A day in the week on screen. */
let viewing: Day = today()

function isBlank(): boolean {
  return !hasGroups(state) && state.people.every((p) => !p.name && !p.weeks.length)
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

const pasteIcon = outline('M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2')
const checkIcon = outline('M5 12l5 5l10-10')
const bangIcon = outline('M12 7v6M12 17h.01')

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
      <div><button class="quiet withicon" data-act="people">${plusIcon}${t.changePeople}</button>
      ${hasGroups(state) ? '' : `<button class="quiet withicon" data-act="newgroup">${plusIcon}${t.newGroup}</button>`}</div></section></div></div>
    <p class="privacy">${t.privacy}
      <button class="quiet danger" data-act="deleteall">${t.deleteAll}</button></p>
    ${versionLine()}`
}

function versionLine(): string {
  const unseen = isUnseen(state.seenNews)
  return `<p class="version">${t.version(version)} <span aria-hidden="true">·</span>
      <button class="quiet" data-act="news"${unseen ? ` aria-label="${t.newsUnseen}"` : ''}>${t.news}${unseen ? '<i class="dot"></i>' : ''}</button></p>`
}

/** What a group is called: its name, or everyone in it but the first, who is taken to be the user. */
function groupName({ name, members }: Pick<Group, 'name' | 'members'>): string {
  if (name) return `<bdi>${esc(name)}</bdi>`
  return t.list(peopleIn(members).slice(1).map(({ name: own }, i) => `<bdi>${esc(own || t.unnamed(i + 1))}</bdi>`))
}
const peopleIn = (members: number[]) => members.flatMap((id) => allPeople(state).filter((p) => p.id === id))

/** The name of the open group, which opens a menu with the others. */
function groupSwitch(): string {
  return `<div class="switch"><button type="button" data-act="groups" aria-expanded="false" aria-label="${t.groupOpen(groupName(openGroup(state)!)).replace(/<\/?bdi>/g, '')}"><span>${groupName(openGroup(state)!)}</span>${outline('M6 9l6 6l6-6')}</button></div>`
}

function openMenu(button: HTMLElement): void {
  if (closeMenu()) return
  const menu = document.createElement('div')
  menu.className = 'popup menu'
  menu.innerHTML = `${state.groups.map((group) => `<button type="button" data-act="group" data-group="${group.id}" aria-current="${group.id === state.open}"><strong>${groupName(group)}</strong>
      <span class="who">${peopleIn(group.members).map(({ name }, i) => `<span><i class="swatch p${i}"></i><bdi>${esc(name || t.unnamed(i))}</bdi></span>`).join('')}</span></button>`).join('')}
    <button type="button" class="withicon" data-act="newgroup">${plusIcon}${t.newGroup}</button>`
  button.after(menu)
  button.setAttribute('aria-expanded', 'true')
  openPopup(menu)
}

/** Says whether it was open. */
function closeMenu(refocus = false): boolean {
  const button = app.querySelector<HTMLElement>('.switch > [aria-expanded="true"]')
  if (!button) return false
  button.setAttribute('aria-expanded', 'false')
  const menu = button.nextElementSibling as HTMLElement
  menu.inert = true
  closePopup(menu, false)
  if (refocus) button.focus({ preventScroll: true })
  return true
}

/** Shows another group, sliding in from its side of the list. */
function showGroup(id: number): void {
  if (id === state.open) return void closeMenu(true)
  const at = (group: number) => state.groups.findIndex((g) => g.id === group)
  const side = at(id) > at(state.open) ? 'next' : 'back'
  switchTo(state, id)
  openDays.clear()
  persist()
  app.querySelector('.turn')?.classList.add(side)
  app.querySelector<HTMLElement>('.switch button')?.focus({ preventScroll: true })
}

function header(): string {
  const other = otherLanguage(language)
  return `<header><img src="./icon.svg" alt="" width="28" height="28">${hasGroups(state) && !setup ? groupSwitch() : '<span>Overlap</span>'}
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
  const card = `<div class="person" data-drop="${who}" data-hint="${t.dropFor(ownerOf(who) && esc(nameOf(who)))}">`
  const shared = elsewhere(state, state.people[who]!).length ? `. ${t.alsoElsewhere}` : ''
  if (page === undefined || !weeks.length) return `${card}${title}<p>${t.nothingYet}${shared}</p>${addButton(who)}</div>`
  const days = dayRange(page, WEEK_DAYS)
  const shifts = weeks.flatMap((w) => w.shifts).filter((s) => days.includes(s.day))
  return `${card}${title}
    <p>${weekLabel(page)}, ${days.some((day) => isKnown(weeks, day)) ? counted(shifts) : t.notAddedYet}${shared}</p>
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
  return { minLength: state.minLength, buffer: state.buffer, liking: state.liking, now: { day: today(), minute: clockNow.getHours() * 60 + clockNow.getMinutes() } }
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
      <h1>${longDay(best.day)} ${t.parts[describeWindow(best, state.liking)]}</h1>
      <p class="when">${shortDate(best.day)}, ${timeRange([best.start, best.end])}</p>
      ${exportButton(page)}
    </section>${state.liking === 'any' || [best, ...others].some((w) => suits(w, options)) ? '' : `<p class="hint">${t.noneLiked[state.liking]}</p>`}`
  } else if (days.at(-1)! < now.day) {
    hero = `<section class="hero"><h1>${t.weekOver}</h1><p>${pages().starts.at(-1)! > page ? t.seeNext : t.planNext}</p></section>`
  } else if (days.some((day) => day >= now.day && all.some((weeks) => isUnclear(weeks, day) || hiddenSpans(weeks, day).some(isShown)))) {
    hero = `<section class="hero"><h1>${t.hoursMissing}</h1><p>${t.hoursMissingText}</p></section>`
  } else if (near.length) {
    hero = `<section class="hero"><h1>${t.noTimeForAll(all.length)}</h1><p>${t.noTimeForAllText}</p></section>`
  } else {
    hero = `<section class="hero"><h1>${t.noTime}</h1><p>${t.noTimeText}</p></section>`
  }
  const answer = `${best || near.length ? likings() : ''}${hero}${best ? '' : exportButton(page)}
    ${others.length ? `<section><h2>${t.alsoPossible}</h2><ul class="options">${others.map(option).join('')}</ul></section>` : ''}
    ${near.length ? `<section><h2>${t.almostEveryone}</h2><ul class="options">${near.map(nearOption).join('')}</ul></section>` : ''}`
  const week = `${weekView(all, days)}
    <section class="settings" aria-label="${t.preferences}">
      ${select('minLength', t.minLength, [60, 120, 180, 240], state.minLength)}
      ${select('buffer', t.buffer, [0, 15, 30, 45, 60, 90], state.buffer)}
    </section>`
  return { answer, week }
}

const LIKINGS: Liking[] = ['any', 'morning', 'afternoon', 'evening']

/** When to meet, right over the answer it changes. */
function likings(): string {
  const place = (LIKINGS.indexOf(state.liking) / LIKINGS.length) * 100
  return `<div class="likings" role="group" aria-label="${t.whenToMeet}"><span><i style="inset-inline-start:${place}%"></i></span>
    ${LIKINGS.map((liking) => `<button data-act="liking" data-liking="${liking}" aria-pressed="${liking === state.liking}">${t.likings[liking]}</button>`).join('')}</div>`
}

const optionRow = (title: string, w: Window) => `<li>
  <strong>${title}</strong>
  <span>${timeRange([w.start, w.end])}</span>
  <small>${shortDate(w.day)}</small><small>${t.duration(w.end - w.start)}</small>
</li>`
const option = (w: Window) => optionRow(`${longDay(w.day)} ${t.parts[describeWindow(w, state.liking)]}`, w)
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
  const liked = state.liking === 'any' ? '' : bar('liked')(LIKED[state.liking])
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
          ${busy.map((own, who) => lane(who, day, own)).join('')}${shared.map(bar('both')).join('')}${liked}
        </span></li>`
    }
    return `<li><button class="row" data-act="day" data-day="${day}" aria-expanded="${openDays.has(day)}" aria-controls="day-${day}"
        aria-label="${t.everyoneFree(`${longDay(day)} ${shortDate(day)}`, spoken(shared))}">${label}
        <span class="track" data-track="${weekday(day)}">${freeCounts(busy).filter((part) => part.count > 1).map((part) => bar(shade(part.count))(part.span)).join('')}${liked}</span></button>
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
    `${longDay(w.day)} ${t.parts[describeWindow(w, state.liking)]}`,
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
  return { rows: state.people.map(({ name }, from) => ({ name, from })), picked: [], group: hasGroups(state) ? openGroup(state)!.name : '', isNew: false, message: '' }
}

/** Starts with the one using the app, who is in all their groups, and a line for someone new. */
const openNewGroup = (): Setup => ({ rows: [{ name: '' }], picked: [allPeople(state).indexOf(state.people[0]!)], group: '', isNew: true, message: '' })
const newSetup = (s: Setup) => (s.isNew ? openNewGroup() : openSetup())
/** Everyone who can come along from another group, by their position in `allPeople`. */
const known = (s: Setup): number[] => allPeople(state).flatMap((_, i) => (s.isNew || i >= state.people.length ? [i] : []))
const knownName = (i: number) => allPeople(state)[i]!.name || t.unnamed(i)
/** People from other groups whose name was typed, rather than picked. */
const typedKnown = (s: Setup): string[] => s.rows.flatMap((r) => {
  const name = r.name.trim().toLowerCase()
  const i = r.from === undefined && name ? known(s).find((k) => knownName(k).toLowerCase() === name) : undefined
  return i === undefined || s.picked.includes(i) ? [] : [knownName(i)]
})
const bringsNote = (s: Setup): string => {
  const names = typedKnown(s)
  return names.length ? t.bringsSchedule(names.map((name) => `<bdi>${esc(name)}</bdi>`)) : ''
}

const hasWeeks = (from: Who | undefined) => from !== undefined && state.people[from]!.weeks.length > 0
/** People with a schedule who are no longer in the list. */
const dropped = (s: Setup): Who[] => state.people.flatMap((_, who) => (!s.isNew && hasWeeks(who) && !elsewhere(state, state.people[who]!).length && !s.rows.some((r) => r.from === who) ? [who] : []))

function renderSetup(s: Setup): void {
  const started = state.people.some((p) => p.name || p.weeks.length)
  const gone = dropped(s)
  const rows = s.rows.map(({ name }, i) => `<li>
      <i class="swatch p${i + (s.isNew ? s.picked.length : 0)}"></i><input data-row="${i}" value="${esc(name)}" placeholder="${t.name}" aria-label="${t.nameOf(i + 1)}" dir="auto" autocomplete="off" maxlength="40">
      ${s.rows.length > (s.isNew ? 1 : 2) ? `<button type="button" class="quiet" data-act="droprow" data-row="${i}" aria-label="${t.removePerson(esc(name) || t.person(i + 1))}">${crossIcon}</button>` : ''}</li>`)
  const others = known(s)
  const chips = !others.length ? '' : `<fieldset class="names"><legend>${s.isNew ? t.alreadyHere : t.inOtherGroups}</legend>${others
    .map((i) => `<button type="button" data-act="known" data-known="${i}" aria-pressed="${s.picked.includes(i)}"><bdi>${esc(knownName(i))}</bdi></button>`).join('')}</fieldset>`
  const several = s.isNew || hasGroups(state)
  app.innerHTML = `
    ${header()}
    <form class="turn">
      <section class="hero"><h1>${s.isNew ? t.whoInGroup : t.whoMeets}</h1><p>${s.isNew ? t.whoInGroupText : t.whoMeetsText}</p></section>
      ${s.isNew ? chips : ''}
      <div>${s.isNew ? `<h2 class="someone">${t.someoneNew}</h2>` : ''}<ul class="names-list">${rows.join('')}</ul><p class="hint" role="status" data-brings>${bringsNote(s)}</p>
      ${s.rows.length + s.picked.length < MAX_PEOPLE ? `<button type="button" class="quiet withicon" data-act="addrow">${plusIcon}${t.addPerson}</button>` : `<p class="hint">${t.upTo(MAX_PEOPLE)}</p>`}</div>
      ${s.isNew ? '' : chips}
      ${several ? `<label class="stack"><strong>${t.groupName}</strong><input data-groupname value="${esc(s.group)}" dir="auto" autocomplete="off" maxlength="40"><small>${t.groupNameText}</small></label>` : ''}
      ${s.message ? `<p class="notice" role="alert">${esc(s.message)}</p>` : ''}
      ${gone.length ? `<p class="notice" role="status">${t.savingDeletes(gone.map(ownerOf))}</p>` : ''}
      <div class="stack"><button class="primary" data-act="savepeople">${s.isNew ? t.createGroup : gone.length ? t.saveAndDelete(gone.length) : started ? t.save : t.continue}</button>
      ${started ? `<button type="button" class="quiet" data-act="cancelpeople">${t.cancel}</button>` : ''}
      ${several && !s.isNew ? `<button type="button" class="quiet danger" data-act="deletegroup">${t.deleteGroup}</button>` : ''}</div>
    </form>
    <p class="privacy">${t.namesStay}</p>`
}

const focusRow = (i: number) => app.querySelector<HTMLInputElement>(`input[data-row="${i}"]`)?.focus()

function savePeople(s: Setup): void {
  // An empty line is no one, unless a schedule would go with it.
  const rows = s.rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name || hasWeeks(r.from))
  const picked = known(s).filter((i) => s.picked.includes(i))
  const names = [...picked.map((i) => allPeople(state)[i]!.name.toLowerCase()), ...rows.map((r) => r.name.toLowerCase())]
  // Someone else's name would mix up two people. A new line with it means that person.
  const mixed = rows.find((r) => r.from !== undefined && r.name.toLowerCase() !== state.people[r.from]!.name.toLowerCase() && findOther(state, r.name))
  const problem = names.length < 2 ? t.needTwo
    : names.includes('') ? t.needName
    : mixed ? t.nameElsewhere(mixed.name)
    : new Set(names).size < names.length ? t.sameName
    : names.length > MAX_PEOPLE ? t.upTo(MAX_PEOPLE)
    : ''
  if (problem) {
    s.message = problem
    renderSetup(s)
    return focusRow(Math.max(0, s.rows.findIndex((r) => !r.name.trim())))
  }
  const everyoneKnown = allPeople(state)
  const fromBefore = (name: string) => known(s).map((i) => everyoneKnown[i]!).find((p) => p.name.toLowerCase() === name.toLowerCase())
  const typed = rows.map(({ name, from }) => (from === undefined ? (fromBefore(name) ?? emptyPerson(name)) : { ...state.people[from]!, name }))
  const chosen = picked.map((i) => everyoneKnown[i]!)
  const group = s.group.trim()
  if (s.isNew) {
    addGroup(state, [...chosen, ...typed], group)
    openDays.clear()
  } else {
    setPeople(state, [...typed, ...chosen])
    if (hasGroups(state)) openGroup(state)!.name = group
  }
  notice = saveState()
  leaveSetup('next')
}

async function cancelPeople(s: Setup): Promise<void> {
  const changed = JSON.stringify({ ...s, message: '' }) !== JSON.stringify(newSetup(s))
  if (!changed || (await askToDiscard(s.isNew ? t.notSavedYet : t.keepsPeople))) leaveSetup('back')
}

async function deleteGroup(): Promise<void> {
  const stays = state.people.map((p) => elsewhere(state, p).length > 0)
  const goes = state.people.flatMap((_, who) => (stays[who] ? [] : [nameTag(who)]))
  const yes = await ask({
    title: t.deleteGroupTitle(groupName(openGroup(state)!)),
    text: t.deleteGroupText(goes, state.people.flatMap((_, who) => (stays[who] ? [nameTag(who)] : []))),
    yes: t.deleteGroup,
    no: t.keepIt,
    deletes: true,
  })
  if (!yes) return
  removeGroup(state)
  openDays.clear()
  notice = saveState()
  leaveSetup('back')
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
    case 'known': {
      const i = Number(button.dataset.known)
      s.picked = s.picked.includes(i) ? s.picked.filter((other) => other !== i) : [...s.picked, i]
      s.message = ''
      return keepFocus(app, () => renderSetup(s))
    }
    case 'deletegroup':
      return void deleteGroup()
    case 'savepeople':
      return savePeople(s)
    case 'cancelpeople':
      return void cancelPeople(s)
  }
}

// ---- Source chooser ----

/** Without a connection, screenshots can be read only once the reader is on the device. */
let readerMissing = false

async function checkReader(): Promise<void> {
  readerMissing = !navigator.onLine && !(await readerKept('eng'))
  const zone = sheet.querySelector<HTMLElement>('.drop')
  if (!zone) return
  zone.classList.toggle('off', readerMissing)
  zone.querySelector('small')!.textContent = readerMissing ? t.needsConnection : t.screenshotText
  for (const button of zone.querySelectorAll('button')) button.disabled = readerMissing
}

/** Where screenshots are chosen, dropped or pasted. */
function dropZone(who: Who): string {
  const off = readerMissing ? ' disabled' : ''
  return `<div class="drop${readerMissing ? ' off' : ''}">
    <div class="what">${sourceIcons.upload}<span><strong>${t.screenshots}</strong><small>${readerMissing ? t.needsConnection : t.screenshotText}</small></span></div>
    <div class="actions"><button class="primary" data-act="upload" data-who="${who}"${off}>${t.choose}</button>
      ${'read' in (navigator.clipboard ?? {}) ? `<button class="choice withicon" data-act="paste" data-who="${who}"${off}>${pasteIcon}${t.paste}</button>` : ''}</div>
    <p class="hint">${t.orDrop}</p></div>`
}

function openSources(who: Who, problem = ''): void {
  const source = (act: keyof typeof sourceIcons, title: string, text: string) =>
    `<button class="source" data-act="${act}" data-who="${who}">${sourceIcons[act]}<span><strong>${title}</strong><small>${text}</small></span></button>`
  draft = null
  rota = null
  dropPile()
  sheet.innerHTML = `<div class="sheet" data-drop="${who}">
    <div class="bar"><h2 id="sheet-title">${t.addTo(ownerOf(who))}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    ${problem ? `<p class="notice" role="alert">${esc(problem)}</p>` : ''}
    <div class="sources">
      ${dropZone(who)}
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
  dropPile()
  draft = { who, name: state.people[who]!.name, weeks, week: weekFor(weeks, day), shots, adding, replace: false, message: '', failed: null, clash: false, asleep: [], start: '' }
  draft.start = contents(draft)
  renderSheet()
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  return draft
}

/** What closing the sheet would lose. */
const contents = (d: Draft): string => JSON.stringify([d.weeks, d.shots.map((s) => [s.picked, !!s.table])])

function forget(): void {
  draft = null
  rota = null
  exporting = null
  dropPile()
}

/** Closes the sheet and forgets what was in it at once, so that nothing is added to it anymore. */
function shut(): void {
  forget()
  sheet.close()
}

async function closeSheet(): Promise<void> {
  if (pile?.reading) {
    const read = pile.sources.filter((s) => s.state === 'read').length
    if (!read || (await ask({ title: t.stopTitle, text: t.stopText(read), yes: t.stop, no: t.keepReading }))) shut()
    return
  }
  if (rota) {
    if (draft) return backToRota()
    if (await askToDiscard(t.keepsPeople)) shut()
    return
  }
  const d = draft
  if (d && contents(d) !== d.start) {
    const kept = state.people[d.who]!.weeks.length ? t.keepsSchedule(ownerOf(d.who)) : t.notSavedYet
    if (!(await askToDiscard(kept))) return
  }
  shut()
}

async function deleteSchedule(who: Who): Promise<void> {
  const person = state.people[who]!
  const { name, weeks, shots } = person
  const images = shots.filter((s) => s.image).length
  const yes = await ask({
    title: t.deleteScheduleTitle(ownerOf(who)),
    text: `${t.deleteScheduleText(ownerOf(who), weeks.length, images)}${elsewhere(state, person).length ? ` ${t.goneElsewhere}` : ''}`,
    yes: t.deleteSchedule,
    no: t.keepIt,
    deletes: true,
  })
  if (!yes) return
  state.people[who] = { ...(person.id !== undefined && { id: person.id }), ...emptyPerson(name) }
  persist()
  shut()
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

/** Reads a saved table again for other names, where the user moved it, and keeps what was corrected. */
function applyPicked(d: Draft, shot: Shot, picked: string[], day: Day): void {
  const own = d.weeks.filter((w) => w.shot === shot.id && !w.alsoFrom)
  const others = d.weeks.filter((w) => !own.includes(w))
  const table = (names: string[]) => parseTable(shot.table!, names, shot.readOn) ?? []
  const by = movedBy(table(shot.picked), own)
  const readFor = (names: string[]) => withoutDays(table(names).map((w) => shiftWeek(w, by ?? 0)), (read) => isKnown(others, read))
  const corrections = by === null ? [] : correctionsIn(readFor(shot.picked), own, shot.picked)
  const { weeks, asleep } = readCorrected({ all: readFor, tables: readFor }, picked, [...corrections, ...d.asleep])
  shot.picked = picked
  d.asleep = asleep
  if (weeks.length) useWeeks(d, shot, weeks, day)
}

/** Saved weeks with days that a draft covers too. */
const replacedBy = (d: Draft): Week[] =>
  d.adding ? state.people[d.who]!.weeks.filter((w) => daysOf(w).some((day) => d.weeks.some((added) => covers(added, day)))) : []

// ---- Several people from one rota ----

/** The names picked for someone, in all the tables. */
const pickedOf = (d: Draft): string[] => uniqueNames(d.shots.flatMap((s) => s.picked))
/** Whether the screenshots say anything about someone. One without a table is their own. */
const isIn = (d: Draft) => d.shots.some((s) => !s.table || s.picked.length > 0)

/** Whether saving would change anything for someone. */
function hasNews(d: Draft): boolean {
  const { weeks } = state.people[d.who]!
  if (d.replace && replacedBy(d).length) return true
  return compare(d).fresh.length > 0 || d.weeks.flatMap(daysOf).some((day) =>
    !isKnown(weeks, day) || hiddenSpans(weeks, day).length > 0 || (isUnclear(d.weeks, day) && !isUnclear(weeks, day)))
}

const nextShot = (d: Draft) => Math.max(0, ...[...state.people[d.who]!.shots, ...d.shots].map((s) => s.id)) + 1

/** Nothing is added for them yet. */
function emptyDraft(who: Who): Draft {
  const week = blankWeek(sundayOf(today()))
  return { who, name: state.people[who]!.name, weeks: [week], week, shots: [], adding: true, replace: false, message: '', failed: null, clash: false, asleep: [], start: '' }
}

/** Adds what the screenshots say about someone to their draft, which keeps what was changed in it. */
function takeSources(d: Draft, sources: Source[], own: string[]): void {
  const names = [...pickedOf(d), ...own]
  for (const s of sources) {
    if (!s.table && s.who !== d.who) continue
    const had = isIn(d)
    const shot: Shot = { id: nextShot(d), readOn: s.readOn, image: s.image, ...(s.table && { table: s.table }), picked: namesAmong(s.names, names) }
    d.shots.push(shot)
    sourceOf.set(shot, s)
    const weeks = weeksOf(s, shot.picked, shot.id)
    if (weeks.length) d.weeks = gather(had ? [d.weeks, weeks] : [weeks])
    // A week that was removed is back when a new screenshot has it.
    d.asleep = d.asleep.filter((c) => c.kind !== 'dropped' || !isKnown(weeks, c.day))
    if (s.guessedMonth) d.message = t.guessedMonth
  }
  d.week = weekFor(d.weeks, today())
}

/** Reads the screenshots again for other names, and keeps what was corrected. */
function pickNames(d: Draft, picked: string[], day: Day): void {
  const read = (shots: Shot[], names?: string[]) => gather(shots.map((shot) => weeksOf(sourceOf.get(shot)!, names ?? shot.picked, shot.id)))
  const corrections = correctionsIn(read(d.shots), d.weeks, pickedOf(d))
  const readers = { all: (names: string[]) => read(d.shots, names), tables: (names: string[]) => read(d.shots.filter((s) => s.table), names) }
  const { weeks, asleep } = readCorrected(readers, picked, [...corrections, ...d.asleep])
  d.asleep = asleep
  for (const shot of d.shots) shot.picked = namesAmong(sourceOf.get(shot)!.names, picked)
  d.weeks = weeks.length ? weeks : [blankWeek(sundayOf(today()))]
  d.week = weekFor(d.weeks, day)
}

/** The numbers of the tables someone isn't in, though they are in another. */
function absentFrom(d: Draft): number[] {
  if (!pile || !pickedOf(d).length) return []
  return d.shots.filter((s) => s.table && !s.picked.length).map((s) => pile!.sources.indexOf(sourceOf.get(s)!) + 1)
}

/**
 * Takes in the screenshots that were just read. When at least two people are in the tables, everyone
 * is checked in one list. For one, their own schedule is enough.
 */
function takePile(p: Pile): void {
  const read = p.sources.filter((s) => s.state === 'read')
  const fresh = read.filter((s) => !s.taken)
  for (const s of fresh) s.taken = true
  if (!read.length) return showFailed(p)
  const names = allNames(read)
  const matches = matchNames(state.people.map((person) => person.name), names)
  if (rota) rota.names = names
  else if (matches.filter((own) => own.length).length < 2) {
    draft ??= emptyDraft(p.who)
    return takeSources(draft, fresh, matches[p.who]!)
  } else {
    const d = draft
    draft = null
    rota = { names, members: state.people.map((_, who) => (who === d?.who ? d : emptyDraft(who))), message: '' }
  }
  for (const m of rota.members) {
    const others = rota.members.filter((other) => other !== m).flatMap(pickedOf)
    takeSources(m, m.shots.length ? fresh : read, matches[m.who]!.filter((name) => !namesAmong([name], others).length))
  }
}

/** Offers another way in. The pictures stay in view for typing the hours. */
function showFailed(p: Pile): void {
  const d = emptyDraft(p.who)
  for (const { readOn, image } of p.sources) if (image) d.shots.push({ id: nextShot(d), readOn, image, picked: [] })
  const [first, ...rest] = d.shots.map((s) => s.id)
  if (first !== undefined) d.week.shot = first
  if (rest.length) d.week.alsoFrom = rest
  const retry = p.sources.some((s) => s.retry)
  d.message = p.sources.length > 1 && !retry ? t.noneRead : p.sources.find((s) => !retry || s.retry)!.problem
  d.failed = { retry }
  d.start = contents(d)
  draft = d
}

function renderRota(r: Rota): void {
  const open = sheet.querySelector<HTMLElement>('.member [aria-expanded="true"]')?.dataset.who
  const days = r.members.filter(isIn).flatMap((d) => d.weeks.flatMap(daysOf))
  const count = r.members.filter((d) => isIn(d) && hasNews(d)).length
  const range = days.length ? t.range(shortDate(Math.min(...days)), shortDate(Math.max(...days))) : ''
  const shown = sheet.querySelector<HTMLDetailsElement>('.shot')?.open
  sheet.innerHTML = `<div class="sheet" data-drop="${pile!.who}">
    <div class="bar"><h2 id="sheet-title">${t.whoInRota}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    ${strip(pile!)}${pileNotes(pile!)}
    ${r.message ? `<p class="notice" role="alert">${esc(r.message)}</p>` : ''}
    ${range ? `<small>${range}</small>` : ''}
    ${pictures(pile!.sources.flatMap((s, i) => (s.table && s.image ? [{ src: s.image, number: i + 1 }] : [])), shown)}
    <ul class="members">${r.members.map((d) => memberCard(r, d, open === String(d.who))).join('')}</ul>
    ${count ? `<button class="primary save" data-act="saverota">${t.saveSchedules(count)}</button>` : `<p class="hint" role="status">${t.nothingToAdd}</p>`}
  </div>`
}

function memberCard(r: Rota, d: Draft, open: boolean): string {
  const { who } = d
  const picked = pickedOf(d)
  const others = r.members.filter((m) => m !== d).flatMap(pickedOf)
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
  const absent = absentFrom(d)
  const repeats = new Set(weekdays).size < weekdays.length
  return `<div class="line"><small>${count}</small><button class="quiet" data-act="check" data-who="${d.who}" aria-label="${t.checkOf(ownerOf(d.who))}">${t.check}</button></div>
    ${absent.length ? `<p class="notice">${alertIcon}${t.notInShots(nameTag(d.who), absent)}</p>` : ''}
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
      const picked = pickedOf(d!)
      pickNames(d!, !name ? [] : picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name], today())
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

// ---- Adding screenshots ----

/** Forgets the screenshots being added. One that is still being read is ignored when it is done. */
function dropPile(): void {
  for (const s of pile?.sources ?? []) URL.revokeObjectURL(s.url)
  pile = null
}

/** Takes files that were chosen, dropped or pasted for someone. */
function addFiles(who: Who, files: File[]): void {
  const { pictures, calendars, others } = sortFiles(files)
  const named = (list: File[]) => list.map((file) => file.name)
  if (draft?.failed) {
    draft = null
    dropPile()
  }
  if (!pile && !pictures.length && !others.length && calendars.length === 1) {
    if (!sheet.open) openSources(who)
    return void readCalendar(who, calendars[0]!)
  }
  const notes = [
    ...(others.length ? [t.notPictures(named(others))] : []),
    ...(calendars.length ? [t.calendarAlone(named(calendars))] : []),
  ]
  if (!pile && !pictures.length) return openSources(who, notes.join(' '))
  pile ??= { who, sources: [], reading: false, notes: [] }
  pile.notes = notes
  const readOn = today()
  pile.sources.push(...pictures.map((file): Source => ({
    file, url: URL.createObjectURL(file), state: 'waiting', done: 0, who: pile!.who, readOn, names: [], weeks: [], moved: 0,
    problem: '', retry: false, guessedMonth: false, taken: false, fresh: true,
  })))
  if (pile.reading || !pictures.length) return keepFocus(sheet, renderSheet)
  void readPile(pile)
}

async function readPile(p: Pile): Promise<void> {
  p.reading = true
  renderSheet()
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  for (let s; (s = p.sources.find((one) => one.state === 'waiting')); ) {
    s.state = 'reading'
    keepFocus(sheet, renderSheet)
    await readSource(p, s)
    if (pile !== p) return
  }
  p.reading = false
  takePile(p)
  renderSheet()
  sheet.querySelector('.sheet')?.classList.add('fade')
}

async function readSource(p: Pile, s: Source): Promise<void> {
  const fail = (problem: string, retry = false) => Object.assign(s, { state: 'failed', problem, retry })
  try {
    s.image = await toStoredImage(s.file)
    if (p.sources.some((other) => other !== s && other.state !== 'waiting' && other.image === s.image)) {
      p.sources.splice(p.sources.indexOf(s), 1)
      URL.revokeObjectURL(s.url)
      p.notes = [...new Set([...p.notes, t.givenTwice])]
      return
    }
    const result = await readSchedule(s.file, (fraction) => {
      s.done = fraction
      const bar = pile === p ? sheet.querySelector<HTMLProgressElement>('.thumb progress') : null
      if (bar) bar.value = fraction
    })
    if (result.kind === 'table') {
      s.names = tableNames(result.table, s.readOn)
      s.table = result.table
      if (!s.names.length) return void fail(t.noDates)
    } else if (!(await usePage(s, result))) return void fail(t.noHours)
    s.state = 'read'
  } catch (error) {
    console.error(error)
    if (error instanceof ReaderMissing) {
      // The others need the same download.
      for (const other of p.sources) if (other === s || other.state === 'waiting') Object.assign(other, { state: 'failed', problem: t.readerMissing, retry: true })
      return
    }
    fail(t.imageFailed)
    // A file that isn't a picture has nothing to show.
    await createImageBitmap(s.file).then((bitmap) => bitmap.close(), () => delete s.image)
  }
}

/** Reads a picture without a ruled table: a calendar, a list of shifts, or a list of events. */
async function usePage(s: Source, page: PageRead): Promise<boolean> {
  let view = readCalendarView(page.words, page.pixels, s.readOn)
  if (view?.guessedMonth) view = readCalendarView([...page.words, ...(await page.hebrewHeading())], page.pixels, s.readOn) ?? view
  const weeks = view?.weeks ?? parseList(page.text, s.readOn) ?? readEventList(page.text, s.readOn)
  if (!weeks) return false
  s.weeks = weeks
  s.guessedMonth = !!view?.guessedMonth
  return true
}

async function pasteFor(who: Who): Promise<void> {
  try {
    const items = await navigator.clipboard.read()
    const files = await Promise.all(items.flatMap((item) => {
      const type = item.types.find((one) => one.startsWith('image/'))
      return type ? [item.getType(type).then((blob) => new File([blob], t.pastedName, { type }))] : []
    }))
    if (dropTarget()?.dataset.drop !== String(who)) return
    if (files.length) return addFiles(who, files)
    openSources(who, t.nothingToPaste)
  } catch (error) {
    console.warn(error)
    if (dropTarget()?.dataset.drop === String(who)) openSources(who, t.pasteRefused)
  }
}

/** The open window, when it takes screenshots. */
const dropTarget = () => (sheet.open && !question.open ? sheet.querySelector<HTMLElement>('.sheet[data-drop]') : null)

/** The screenshots so far, with a button for more. */
function strip(p: Pile): string {
  const marks = { waiting: '', reading: '', read: `<i class="mark">${checkIcon}</i>`, failed: `<i class="mark bad">${bangIcon}</i>` }
  const thumbs = p.sources.map((s, i) => {
    const added = s.fresh ? ' added' : ''
    s.fresh = false
    return `<li class="thumb ${s.state}${added}"><img src="${s.url}" alt="${t.shotState(i + 1, s.state)}">${marks[s.state]}
      ${s.state === 'reading' ? `<progress max="1" value="${s.done}" aria-label="${t.shotState(i + 1, s.state)}"></progress>` : ''}</li>`
  })
  return `<ul class="shots" aria-label="${t.screenshots}">${thumbs.join('')}
    <li><button class="thumb plus" data-act="upload" data-who="${p.who}" aria-label="${t.addAnother}">${plusIcon}</button></li></ul>`
}

function pileNotes(p: Pile): string {
  const failed = p.sources.flatMap((s, i) => (s.state === 'failed' ? [i + 1] : []))
  const retry = p.sources.some((s) => s.retry)
  const notes = [...p.notes.map(esc), ...(failed.length ? [retry ? t.readerMissing : t.unreadShots(failed)] : [])]
  return notes.length ? `<div class="notice" role="status">${alertIcon}${notes.join(' ')}
    ${retry ? `<button class="quiet" data-act="retry">${t.tryAgain}</button>` : ''}</div>` : ''
}

function renderReading(p: Pile): void {
  const at = p.sources.findIndex((s) => s.state === 'reading') + 1
  const names = matchNames(state.people.map((person) => person.name), allNames(p.sources))[p.who] ?? []
  const soFar = gather(p.sources.filter((s) => s.state === 'read').map((s, i) => weeksOf(s, names, i))).flatMap((w) => w.shifts)
  sheet.innerHTML = `<div class="sheet" data-drop="${p.who}">
    <div class="bar"><h2 id="sheet-title">${rota ? t.whoInRota : scheduleOf(p.who)}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    ${strip(p)}
    <div class="stack reading" role="status">${p.sources.length > 1 ? `<strong>${t.readingOf(Math.max(1, at), p.sources.length)}</strong>` : ''}
      <p class="hint">${t.reading}</p>
      ${soFar.length ? `<p class="hint">${t.soFar(counted(soFar))}</p>` : ''}</div>
    ${p.notes.length ? `<p class="notice" role="status">${alertIcon}${p.notes.map(esc).join(' ')}</p>` : ''}
  </div>`
}

/** Screenshots to open. While more can be added, they have the numbers they have in the strip. */
const pictures = (images: { src: string; number: number }[], open = false) => images
  .toSorted((a, b) => a.number - b.number)
  .map(({ src, number }) => `<details class="shot"${open ? ' open' : ''}><summary>${t.showScreenshot}${images.length > 1 || (pile?.sources.length ?? 0) > 1 ? ` ${number}` : ''}</summary><div><img src="${esc(src)}" alt="${t.uploaded}"></div></details>`)
  .join('')

function failedSheet(d: Draft, retry: boolean, image: string): string {
  return `<div class="sheet" data-drop="${d.who}">
    <div class="bar"><h2 id="sheet-title">${scheduleOf(d.who)}</h2><button class="quiet" data-act="close">${t.cancel}</button></div>
    <p class="notice" role="alert">${esc([d.message, ...(pile?.notes ?? [])].join(' '))}</p>
    ${image}
    <div class="choices">
      ${retry ? `<button class="primary" data-act="retry">${t.tryAgain}</button>` : `<button class="primary" data-act="upload" data-who="${d.who}">${t.tryAnother}</button>`}
      <button class="choice" data-act="typein">${t.typeIn}</button>
    </div>
    <p class="hint">${t.nothingAdded}</p>
  </div>`
}

function renderSheet(): void {
  if (pile?.reading) return renderReading(pile)
  const d = draft
  if (rota && !d) return renderRota(rota)
  if (!d) return
  const shot = shotOf(d)
  // In a rota, the names and what to do with saved shifts are chosen in the list.
  const adding = rota ? null : pile
  const names = rota ? [] : adding ? allNames(adding.sources) : d.week.alsoFrom ? [] : namesOf(shot)
  const picked = adding ? pickedOf(d) : (shot?.picked ?? [])
  const shown = d.shots.filter((s) => s.image && shotsOf(d.week).includes(s.id))
  const images = shown.map((s, i) => {
    const source = sourceOf.get(s)
    return { src: s.image!, number: 1 + (pile && source ? pile.sources.indexOf(source) : i) }
  })
  const image = pictures(images)
  if (d.failed) return void (sheet.innerHTML = failedSheet(d, d.failed.retry, image))
  const needsName = d.adding && names.length > 0 && (adding ? !isIn(d) : !picked.length)
  const labels = d.weeks.map((w) => weekLabel(w.weekStart, w.days))
  const replaced = rota ? [] : replacedBy(d)
  const absent = rota ? [] : absentFrom(d)
  const read = adding?.sources.filter((s) => s.state === 'read').length ?? 0
  const body = `
      ${adding ? strip(adding) + pileNotes(adding) : ''}
      ${d.clash ? `<p class="notice" role="alert">${t.changedElsewhere}</p>` : ''}
      ${d.message ? `<p class="notice">${esc(d.message)}</p>` : ''}
      ${names.length ? namePicker(d, names, picked) : ''}
      ${absent.length ? `<p class="notice">${alertIcon}${t.notInShots(nameTag(d.who), absent)}</p>` : ''}
      ${needsName ? '' : `${read > 1 && !replaced.length ? `<p class="hint">${t.fromShots(counted(d.weeks.flatMap((w) => w.shifts)), read)}</p>` : ''}
      ${replaced.length ? modePicker(d, replaced) : ''}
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
  if (rota) {
    sheet.innerHTML = `<div class="sheet">
      <button class="quiet backlink" data-act="back"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${chevrons.back}"/></svg>${t.backToRota}</button>
      <div class="bar"><h2 id="sheet-title">${scheduleOf(d.who)}</h2></div>
      ${body}
      <button class="primary save" data-act="back">${t.done}</button></div>`
    return
  }
  sheet.innerHTML = `<div class="sheet"${adding ? ` data-drop="${adding.who}"` : ''}>
    <div class="bar"><h2 id="sheet-title">${needsName ? (d.name ? t.whichOne(`<bdi>${esc(d.name)}</bdi>`) : t.whoFor) : scheduleOf(d.who)}</h2>
      <button class="quiet" data-act="close">${t.cancel}</button></div>
    ${body}
    ${!needsName ? `<button class="primary save" data-act="save">${replaced.length ? (d.replace ? t.replaceAndSave : t.addToSchedule) : t.saveSchedule}</button>` : ''}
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

/** Whether something is open that drawing again would disturb. */
const isBusy = () => !!setup || sheet.open || question.open || !!app.querySelector('.popup')

/** Draws the answer again once time has passed it by, for a page that stays open. */
function refresh(): void {
  // Not under someone's hands: it tries again within a minute.
  if (isBusy()) return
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
  const untouched = setup && JSON.stringify({ ...setup, message: '' }) === JSON.stringify(newSetup(setup))
  const [own, known] = [state.open, allPeople(state)]
  delete state.language
  Object.assign(state, load())
  // Each tab stays in its own group.
  if (state.groups.length) switchTo(state, own)
  const moved = state.open !== own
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

  if (pile) {
    for (const s of pile.sources) s.who = places[s.who] ?? -1
    pile.who = places[pile.who] ?? -1
  }
  if (rota) syncRota(rota, before, places)
  else if (draft) syncDraft(draft, before, places)
  else if (pile) {
    if (pile.who >= 0) renderSheet()
    else shut()
  } else if (sheet.open && places.some((to, who) => to !== who)) shut()
  else if (sheet.open && exporting) renderExport(exporting)

  if (!setup) setup = isBlank() ? { ...openSetup(), message: notice } : null
  else if (untouched) setup = wasBlank && !isBlank() ? null : newSetup(setup)
  // The group being changed is gone.
  else if (moved && !setup.isNew) setup = null
  else {
    const all = allPeople(state)
    const picked = setup.picked.flatMap((i) => all.flatMap((p, at) => (p.id !== undefined ? p.id === known[i]!.id : p.name === known[i]!.name) ? [at] : []))
    setup = { ...setup, message: '', picked, rows: setup.isNew ? setup.rows : mergeRows(setup.rows, before, state.people) }
    if (!setup.isNew) setup.picked = picked.filter((i) => i >= state.people.length)
  }
  redrawInPlace()
  return true
}

/** Both tabs may have given a screenshot the same number. */
function renumber(d: Draft): void {
  for (const shot of d.shots.filter((s) => state.people[d.who]!.shots.some((p) => p.id === s.id))) {
    const id = nextShot(d)
    for (const week of d.weeks) {
      if (week.shot === shot.id) week.shot = id
      if (week.alsoFrom) week.alsoFrom = week.alsoFrom.map((other) => (other === shot.id ? id : other))
    }
    shot.id = id
  }
}

function syncRota(r: Rota, before: Person[], places: (Who | undefined)[]): void {
  const gone = r.members.filter((d) => places[d.who] === undefined)
  r.message = gone.filter(isIn).map((d) => t.removedElsewhere(before[d.who]!.name)).join(' ')
  r.members = r.members.filter((d) => !gone.includes(d))
  if (draft && gone.includes(draft)) draft = null
  if (!r.members.length) return shut()
  for (const d of r.members) {
    d.who = places[d.who]!
    d.name = state.people[d.who]!.name
    renumber(d)
  }
  // More screenshots can still be added, for whoever is first when the person they were for is gone.
  if (pile && pile.who < 0) pile.who = r.members[0]!.who
  const taken = r.members.flatMap(pickedOf)
  const own = matchNames(state.people.map((p) => p.name), r.names.filter((name) => !taken.includes(name)))
  r.members = state.people.map((_, who) => {
    const known = r.members.find((d) => d.who === who)
    if (known) return known
    const d = emptyDraft(who)
    takeSources(d, pile!.sources.filter((s) => s.taken), own[who]!)
    return d
  })
  renderSheet()
}

function syncDraft(d: Draft, before: Person[], places: (Who | undefined)[]): void {
  const old = before[d.who]!
  const who = places[d.who]
  if (who === undefined) {
    notice = t.removedElsewhere(old.name || t.unnamed(d.who))
    draft = null
    return shut()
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
    else return shut()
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
function moveWeek(d: Draft, by: number, shot = d.week.shot): void {
  const moving = movingWith(d, shot)
  d.asleep = d.asleep.map((c) => (!isKnown(moving, c.day) ? c : moveCorrection(c, by)))
  for (const week of moving) Object.assign(week, shiftWeek(week, by))
  d.weeks = sortWeeks(d.weeks)
}

const movingWith = (d: Draft, shot = d.week.shot): Week[] => d.weeks.filter((w) => (shot === undefined ? w === d.week : w.shot === shot))

/** Whether the dates a screenshot's weeks would move to are free of other weeks. */
function hasRoom(d: Draft, by: number, shot = d.week.shot): boolean {
  const moving = movingWith(d, shot)
  const others = d.weeks.filter((w) => !moving.includes(w))
  return !moving.flatMap(daysOf).some((day) => isKnown(others, day + by))
}

/** Moves the week on screen. The dates of a rota are the same for everyone in it. */
function moveDates(d: Draft, by: number): void {
  const shot = shotOf(d)
  const source = shot && sourceOf.get(shot)
  const others = (source ? (rota?.members ?? []) : []).flatMap((other) => {
    const same = other === d ? undefined : other.shots.find((s) => sourceOf.get(s) === source)
    return same ? [{ other, id: same.id }] : []
  })
  const room = hasRoom(d, by) && others.every(({ other, id }) => hasRoom(other, by, id))
  d.message = room ? '' : t.weekTaken
  if (!room) return
  moveWeek(d, by)
  for (const { other, id } of others) moveWeek(other, by, id)
  // For names picked later.
  if (source) source.moved += by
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
    case 'paste':
      return void pasteFor(who)
    case 'retry':
      if (!pile) return
      for (const s of pile.sources) if (s.retry) Object.assign(s, { state: 'waiting', retry: false, problem: '' })
      if (d?.failed) draft = null
      return void readPile(pile)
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
    case 'liking': {
      const liking = button.dataset.liking as Liking
      if (liking === state.liking) return
      sync()
      state.liking = liking
      redrawMain(app, null, persist)
      return app.querySelector<HTMLElement>('.likings [aria-pressed="true"]')?.focus({ preventScroll: true })
    }
    case 'export':
      return openExport(Number(button.dataset.day))
    case 'groups':
      return openMenu(button)
    case 'group':
      return showGroup(Number(button.dataset.group))
    case 'newgroup':
    case 'people':
      setup = button.dataset.act === 'people' ? openSetup() : openNewGroup()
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
    case 'typein':
      dropPile()
      d.failed = null
      d.message = ''
      renderSheet()
      sheet.querySelector('.sheet')?.classList.add('next')
      return
    case 'pick': {
      const name = button.dataset.name!
      if (pile) {
        const before = pickedOf(d)
        pickNames(d, before.includes(name) ? before.filter((n) => n !== name) : [...before, name], middleOf(d.week))
        if (!d.name) d.name = name
        redrawNames(sheet, () => keepFocus(sheet, renderSheet))
        return sheet.querySelector('.turn')?.classList.add('fade')
      }
      const shot = shotOf(d)!
      const picked = shot.picked.includes(name) ? shot.picked.filter((n) => n !== name) : [...shot.picked, name]
      // Without a name every day would look free.
      if (!picked.length && !d.adding) return
      if (!d.name && picked.length) d.name = name
      applyPicked(d, shot, picked, middleOf(d.week))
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
  shut()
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

document.addEventListener('pointerdown', (event) => {
  if (!(event.target as Element).closest('.switch')) closeMenu()
})
app.addEventListener('focusout', (event) => {
  const to = event.relatedTarget as Element | null
  if (to && !to.closest('.switch')) closeMenu()
})
app.addEventListener('keydown', (event) => {
  const { key } = event
  if (key === 'Escape' && closeMenu(true)) return event.preventDefault()
  const menu = app.querySelector('.menu:not([inert])')
  const step = { ArrowDown: 1, ArrowUp: -1 }[key]
  if (!menu || !step) return
  event.preventDefault()
  const items = [...menu.querySelectorAll('button')]
  const at = items.indexOf(document.activeElement as HTMLButtonElement)
  items[at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length]!.focus()
})

// The names form is saved by its button, which Enter presses too.
app.addEventListener('submit', (event) => event.preventDefault())

app.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement
  if (setup && input.dataset.groupname !== undefined) setup.group = input.value
  if (!setup || !input.dataset.row) return
  setup.rows[Number(input.dataset.row)]!.name = input.value
  const note = bringsNote(setup)
  const line = app.querySelector('[data-brings]')!
  if (line.innerHTML !== note) line.innerHTML = note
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
    if (by) moveDates(draft, by)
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
  // The browser can close it by itself. This comes a moment late, when it may already be open for something else.
  if (!sheet.open) forget()
  // Once it has slid away, unless it was opened again.
  setTimeout(() => sheet.open || (sheet.innerHTML = ''), 400)
  refresh()
})

fileInput.addEventListener('change', () => {
  const files = [...(fileInput.files ?? [])]
  if (files.length && uploadFor >= 0) addFiles(uploadFor, files)
})

/** Which person or window a file held over the page would go to. */
const under = (event: DragEvent) =>
  sheet.open || question.open ? dropTarget() : (event.target as Element | null)?.closest<HTMLElement>('.person[data-drop]') ?? null

let dragEnds = 0
function showDrag(target: HTMLElement | null, dragging: boolean): void {
  document.body.classList.toggle('dragging', dragging)
  for (const lit of document.querySelectorAll('.over')) if (lit !== target) lit.classList.remove('over')
  target?.classList.add('over')
}

document.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return
  // Anywhere else, the browser would leave the page to open the file.
  event.preventDefault()
  const target = under(event)
  event.dataTransfer.dropEffect = target ? 'copy' : 'none'
  showDrag(target, true)
  // Browsers don't agree on what tells that the file left the page, but over it this keeps coming.
  clearTimeout(dragEnds)
  dragEnds = window.setTimeout(() => showDrag(null, false), 500)
})

document.addEventListener('drop', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  clearTimeout(dragEnds)
  const target = under(event)
  showDrag(null, false)
  const files = [...event.dataTransfer.files]
  if (target && files.length && !sync()) addFiles(Number(target.dataset.drop), files)
})

document.addEventListener('paste', (event) => {
  const target = dropTarget()
  if (!target) return
  const files = [...(event.clipboardData?.files ?? [])]
  // Text goes into a field as usual.
  if (!files.length && (event.target as Element).closest('input')) return
  event.preventDefault()
  if (sync()) return
  if (files.length) addFiles(Number(target.dataset.drop), files)
  else if (!pile) openSources(Number(target.dataset.drop), t.nothingToPaste)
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

/** Set for the page to say, once it opened again, that it is a new version. Holds the one before. */
const UPDATED = 'overlap:updated'

/** Takes in what is new: from other tabs, the time of day, and a new version of the app. */
async function pulled(): Promise<Outcome | null> {
  catchUp()
  try {
    if ((await findUpdate()) === 'current') return { text: t.upToDate, good: true }
  } catch (error) {
    console.warn(error)
    return { text: navigator.onLine ? t.checkFailed : t.noConnection, good: false }
  }
  // Opening again would lose what was started meanwhile, or what a full browser couldn't save. It can wait.
  if (isBusy() || notice) return null
  try {
    sessionStorage.setItem(UPDATED, version)
  } catch {
    // Then it opens without saying so.
  }
  location.reload()
  return new Promise(() => {})
}

const announce = startPull(app, document.querySelector<HTMLElement>('#pull')!, { ready: () => !isBusy(), checking: () => t.checking, refresh: pulled })

function sayUpdated(): void {
  try {
    const before = sessionStorage.getItem(UPDATED)
    sessionStorage.removeItem(UPDATED)
    if (before) void announce({ text: before === version ? t.upToDate : t.updatedTo(version), good: true })
  } catch {
    // Nothing was kept, so there is nothing to say.
  }
}

startPickers(() => t)
applyLanguage()
render()
keepOffline()
sayUpdated()
void checkReader()
