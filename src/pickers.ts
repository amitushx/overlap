/**
 * The app's own time, date and preference fields, so they look the same on every device and times are always
 * 24-hour. A choice arrives as a `change` event from the field's input, like it would from the browser's fields.
 */
import { closePopup, markOption, openPopup } from './motion.ts'
import { clock, dayToIso, fromDay, isoToDay, monthDays, monthStart, nextMonth, typedTime, weekday, type Day } from './schedule.ts'

interface Words {
  locale: string
  earlierMonth: string
  laterMonth: string
}

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => clock(i * 30))

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const icon = (path: string, name = '') => `<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
const down = icon('M6 9l6 6l6-6')

// ---- Fields ----

export const timeField = (minutes: number, attributes: string) =>
  `<span class="picker"><input type="text" inputmode="numeric" autocomplete="off" maxlength="5" role="combobox" aria-haspopup="listbox" aria-expanded="false" data-picker="time" value="${clock(minutes)}" ${attributes}></span>`

export function listField(key: string, label: string, options: [value: number, text: string][], current: number): string {
  const text = options.find(([value]) => value === current)?.[1] ?? ''
  return `<div class="field"><span id="${key}-label">${label}</span>
    <span class="picker end"><input type="hidden" data-setting="${key}" value="${current}">
      <button type="button" class="pick" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${key}-label ${key}-value" data-picker="list" data-options="${esc(JSON.stringify(options))}"><span id="${key}-value">${text}</span>${down}</button></span></div>`
}

/** Picks the first of `days` days, which the calendar marks. */
export const dateField = (field: string, label: string, day: Day, days: number, text: string) =>
  `<div class="field"><span id="${field}-label">${label}</span>
    <span class="picker end"><input type="hidden" data-field="${field}" value="${dayToIso(day)}">
      <button type="button" class="pick" aria-haspopup="dialog" aria-expanded="false" aria-labelledby="${field}-label ${field}-value" data-picker="date" data-days="${days}"><span id="${field}-value">${text}</span>${down}</button></span></div>`

// ---- What opens under them ----

interface Open {
  trigger: HTMLElement
  /** Holds the value, and is the trigger itself for a time. */
  input: HTMLInputElement
  popup: HTMLElement
}

let open: Open | null = null
let words: () => Words

/** Closes what is open, and says whether anything was. */
export function closePicker(refocus = false, chosen = false): boolean {
  if (!open) return false
  const { trigger, popup } = open
  open = null
  if (!popup.isConnected) return false
  trigger.setAttribute('aria-expanded', 'false')
  trigger.removeAttribute('aria-controls')
  trigger.removeAttribute('aria-activedescendant')
  popup.removeAttribute('id')
  popup.classList.add('closing')
  closePopup(popup, chosen)
  if (refocus) trigger.focus({ preventScroll: true })
  return true
}

function show(trigger: HTMLElement, role: string): HTMLElement {
  closePicker()
  const root = trigger.closest('.picker')!
  const popup = document.createElement('div')
  popup.id = 'popup'
  popup.setAttribute('role', role)
  // Keeps the focus, and a phone's keyboard, where it is.
  popup.addEventListener('mousedown', (event) => event.preventDefault())
  root.append(popup)
  trigger.setAttribute('aria-expanded', 'true')
  trigger.setAttribute('aria-controls', popup.id)
  open = { trigger, input: root.querySelector('input')!, popup }
  return popup
}

function choose(value: string): void {
  if (!open) return
  const { input, trigger, popup } = open
  const option = optionsOf(popup).find((o) => o.dataset.value === value)
  if (option) {
    popup.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected', 'false')
    popup.querySelector('.active')?.classList.remove('active')
    option.setAttribute('aria-selected', 'true')
    markOption(popup, option)
  }
  input.value = value
  closePicker(true, !!option)
  // Puts a phone's keyboard away.
  if (trigger === input && matchMedia('(pointer: coarse)').matches) input.blur()
  input.dispatchEvent(new Event('change', { bubbles: true }))
  // The change may have drawn the field again. The list goes on closing under the new one.
  if (option && !popup.isConnected && input.dataset.setting) document.querySelector(`[data-setting="${input.dataset.setting}"]`)?.parentElement?.append(popup)
}

/** Opens upwards when there is only room above, clear of the button that stays at the bottom of a schedule. */
function place(popup: HTMLElement): void {
  const { top, bottom } = popup.parentElement!.getBoundingClientRect()
  const needed = popup.offsetHeight + 12
  const covered = popup.closest('dialog')?.querySelector<HTMLElement>('.save')?.offsetHeight ?? 0
  const above = (visualViewport?.height ?? innerHeight) - covered - bottom < needed && top >= needed
  popup.classList.toggle('above', above)
  if (!above) popup.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  // After measuring, since it starts small.
  openPopup(popup)
}

// ---- Lists ----

const optionsOf = (popup: HTMLElement) => [...popup.querySelectorAll<HTMLElement>('[role="option"]')]

function activate(option: HTMLElement | undefined): void {
  if (!open || !option) return
  open.popup.querySelector('.active')?.classList.remove('active')
  option.classList.add('active')
  open.trigger.setAttribute('aria-activedescendant', option.id)
  option.scrollIntoView({ block: 'nearest' })
}

function centre(popup: HTMLElement, option: HTMLElement | undefined): void {
  if (option) popup.scrollTop = option.offsetTop - (popup.clientHeight - option.offsetHeight) / 2
}

/** The half hour a time falls in. */
const nearest = (popup: HTMLElement, minutes: number | null) => (minutes === null ? undefined : optionsOf(popup)[Math.floor(minutes / 30)])

function openList(trigger: HTMLElement): void {
  const isTime = trigger.dataset.picker === 'time'
  const current = trigger.closest('.picker')!.querySelector('input')!.value
  const options: [string | number, string][] = isTime ? HALF_HOURS.map((time) => [time, time]) : JSON.parse(trigger.dataset.options!)
  const popup = show(trigger, 'listbox')
  popup.className = isTime ? 'popup times' : 'popup'
  popup.innerHTML = options
    .map(([value, text], i) => `<div role="option" id="option-${i}" data-value="${value}" aria-selected="${String(value) === current}">${esc(text)}</div>`)
    .join('')
  const selected = popup.querySelector<HTMLElement>('[aria-selected="true"]') ?? undefined
  if (selected) markOption(popup, selected)
  centre(popup, selected ?? (isTime ? nearest(popup, typedTime(current)) : undefined))
  place(popup)
}

function listKey(event: KeyboardEvent, trigger: HTMLElement): void {
  const isTime = trigger.dataset.picker === 'time'
  const opens = event.key === 'ArrowDown' || event.key === 'ArrowUp' || (!isTime && (event.key === 'Enter' || event.key === ' '))
  if (!open) {
    if (!opens) return
    event.preventDefault()
    return openList(trigger)
  }
  const options = optionsOf(open.popup)
  const active = options.findIndex((o) => o.classList.contains('active'))
  const from = active >= 0 ? active : options.findIndex((o) => o.getAttribute('aria-selected') === 'true')
  const to = { ArrowDown: Math.min(from + 1, options.length - 1), ArrowUp: Math.max(from - 1, 0), ...(isTime ? {} : { Home: 0, End: options.length - 1 }) }[event.key]
  if (to !== undefined) {
    event.preventDefault()
    // With an odd time such as 09:10, start from the half hour it falls in.
    const start = from < 0 && isTime ? nearest(open.popup, typedTime(open.input.value)) : undefined
    return activate(start ?? options[to])
  }
  if (event.key === 'Tab') return void closePicker()
  if (event.key !== 'Enter' && (isTime || event.key !== ' ')) return
  event.preventDefault()
  if (active >= 0) return choose(options[active]!.dataset.value!)
  const { input } = open
  closePicker()
  if (isTime) input.dispatchEvent(new Event('change', { bubbles: true }))
}

// ---- Calendar ----

function openCalendar(trigger: HTMLElement): void {
  const popup = show(trigger, 'dialog')
  popup.className = 'popup calendar'
  const start = isoToDay(open!.input.value)!
  drawMonth(start)
  place(popup)
}

/** Draws the month of a day and puts the focus on it. */
function drawMonth(focus: Day, side = ''): void {
  if (!open) return
  const { popup, input, trigger } = open
  const { locale, earlierMonth, laterMonth } = words()
  const format = (day: Day, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(fromDay(day))
  const start = isoToDay(input.value)!
  const end = start + Number(trigger.dataset.days) - 1
  const month = fromDay(focus).getUTCMonth()
  const days = monthDays(focus)
  const title = format(focus, { month: 'long', year: 'numeric' })
  const cell = (day: Day) => {
    const marks = [day >= start && day <= end && 'in', day === start && 'first', day === end && 'last', fromDay(day).getUTCMonth() !== month && 'other']
    const label = format(day, { weekday: 'long', day: 'numeric', month: 'long' })
    return `<button type="button" class="${marks.filter(Boolean).join(' ')}" data-day-pick="${day}" aria-label="${label}" aria-pressed="${day === start}" tabindex="${day === focus ? 0 : -1}">${fromDay(day).getUTCDate()}</button>`
  }
  popup.setAttribute('aria-label', title)
  popup.innerHTML = `<div class="monthbar">
      <button type="button" class="quiet" data-month="-1" aria-label="${earlierMonth}">${icon('M15 6l-6 6l6 6', 'arrow')}</button><strong aria-live="polite">${title}</strong>
      <button type="button" class="quiet" data-month="1" aria-label="${laterMonth}">${icon('M9 6l6 6l-6 6', 'arrow')}</button></div>
    <div class="month ${side}">${days.slice(0, 7).map((day) => `<small aria-hidden="true">${format(day, { weekday: 'narrow' })}</small>`).join('')}${days.map(cell).join('')}</div>`
  popup.querySelector<HTMLElement>(`[data-day-pick="${focus}"]`)?.focus({ preventScroll: true })
}

function turnMonth(by: 1 | -1): void {
  const focused = open?.popup.querySelector<HTMLElement>('[data-day-pick][tabindex="0"]')
  if (!focused) return
  drawMonth(nextMonth(Number(focused.dataset.dayPick), by), by > 0 ? 'next' : 'back')
  open?.popup.querySelector<HTMLElement>(`[data-month="${by}"]`)?.focus({ preventScroll: true })
}

function calendarKey(event: KeyboardEvent): void {
  const target = event.target as HTMLElement
  if (!target.dataset.dayPick) return
  const day = Number(target.dataset.dayPick)
  const forward = document.documentElement.dir === 'rtl' ? -1 : 1
  const to = {
    ArrowRight: day + forward, ArrowLeft: day - forward, ArrowDown: day + 7, ArrowUp: day - 7,
    Home: day - weekday(day), End: day - weekday(day) + 6, PageDown: nextMonth(day, 1), PageUp: nextMonth(day, -1),
  }[event.key]
  if (to === undefined) return
  event.preventDefault()
  const side = monthStart(to) === monthStart(day) ? '' : to > day ? 'next' : 'back'
  drawMonth(to, side)
}

// ---- Events ----

export function startPickers(getWords: () => Words): void {
  words = getWords
  document.addEventListener('pointerdown', (event) => {
    if (open && !open.popup.parentElement?.contains(event.target as Node)) closePicker()
  })
  document.addEventListener('focusout', (event) => {
    const to = event.relatedTarget as Node | null
    if (open && to && !open.popup.parentElement?.contains(to)) closePicker()
  })
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    const option = target.closest<HTMLElement>('.popup [role="option"]')
    if (option) return choose(option.dataset.value!)
    const day = target.closest<HTMLElement>('[data-day-pick]')
    if (day) return choose(dayToIso(Number(day.dataset.dayPick)))
    const month = target.closest<HTMLElement>('[data-month]')
    if (month) return turnMonth(month.dataset.month === '1' ? 1 : -1)
    const trigger = target.closest<HTMLElement>('[data-picker]')
    if (!trigger) return
    if (trigger.dataset.picker === 'time') {
      if (open?.trigger === trigger) return
      openList(trigger)
      return (trigger as HTMLInputElement).select()
    }
    if (open?.trigger === trigger) return void closePicker()
    if (trigger.dataset.picker === 'date') openCalendar(trigger)
    else openList(trigger)
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && closePicker(true)) return event.preventDefault()
    const target = event.target as HTMLElement
    if (target.closest('.calendar')) return calendarKey(event)
    if (target.matches('[data-picker="time"], [data-picker="list"]')) listKey(event, target)
  })
  // The list follows what is typed.
  document.addEventListener('input', (event) => {
    if (open?.trigger === event.target) centre(open!.popup, nearest(open!.popup, typedTime(open!.input.value)))
  })
}
