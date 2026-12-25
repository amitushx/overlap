/** Reads busy hours from calendar files (.ics). Event names are never kept. */
import { DAY_MINUTES, fromDay, sundayOf, toDay, uniqueShifts, weekday, type Day, type Shift } from './schedule.ts'
import { covers, dayRange, WEEK_DAYS, type Week } from './weeks.ts'

export interface CalendarResult {
  /** Weeks with something in them. An empty week is left out: it may not be filled in yet. */
  weeks: Week[]
  /** Names of events whose dates couldn't be worked out. The days they may fall on are unread. */
  unreadable: string[]
  /** Time zones this device doesn't know. Their hours are taken as written. */
  unknownZones: string[]
}

interface Property {
  params: Record<string, string>
  value: string
}
type Event = Map<string, Property[]>

/** A moment as a calendar writes it: clock time as if it were UTC, and the zone it is in. */
interface Stamp {
  wall: number
  zone: string
  dateOnly: boolean
}

const MINUTE = 60_000
const DAY_MS = DAY_MINUTES * MINUTE
const dayOf = (ms: number): Day => Math.floor(ms / DAY_MS)

// ---- File format ----

/** The events in a file, or null when it isn't a calendar. */
function readEvents(text: string): Event[] | null {
  // Long lines are folded: the rest follows on a line that starts with a space.
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
  if (!lines.some((line) => /^\uFEFF?BEGIN:VCALENDAR\s*$/i.test(line))) return null
  const events: Event[] = []
  const inside: string[] = []
  for (const line of lines) {
    const m = /^([\w-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/.exec(line)
    if (!m) continue
    const name = m[1]!.toUpperCase()
    const value = m[3]!.trim()
    if (name === 'BEGIN') {
      inside.push(value.toUpperCase())
      if (inside.at(-1) === 'VEVENT') events.push(new Map())
    } else if (name === 'END') inside.pop()
    // Reminders inside an event have times of their own.
    else if (inside.at(-1) === 'VEVENT') {
      const params = Object.fromEntries(
        [...m[2]!.matchAll(/;([\w-]+)=("[^"]*"|[^;]*)/g)].map((p) => [p[1]!.toUpperCase(), p[2]!.replaceAll('"', '')]),
      )
      const event = events.at(-1)!
      event.set(name, [...(event.get(name) ?? []), { params, value }])
    }
  }
  return events
}

const valueOf = (event: Event, name: string) => event.get(name)?.[0]?.value
const titleOf = (event: Event) => (valueOf(event, 'SUMMARY') ?? '').replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1').trim() || 'An event'

// ---- Time zones ----

const clocks = new Map<string, Intl.DateTimeFormat | null>()
function clockIn(zone: string): Intl.DateTimeFormat | null {
  if (!clocks.has(zone)) {
    let format: Intl.DateTimeFormat | null = null
    try {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
      })
    } catch {
      // Not a zone this device knows.
    }
    clocks.set(zone, format)
  }
  return clocks.get(zone)!
}

function toWall(utc: number, zone: string): number {
  const part = Object.fromEntries(clockIn(zone)!.formatToParts(utc).map((p) => [p.type, +p.value]))
  return Date.UTC(part.year!, part.month! - 1, part.day, part.hour, part.minute, part.second)
}

function toUtc({ wall, zone }: Pick<Stamp, 'wall' | 'zone'>): number {
  // The second pass settles times close to a clock change.
  const guess = wall - (toWall(wall, zone) - wall)
  return wall - (toWall(guess, zone) - guess)
}

/** Some apps put a path in front of the name: /example.org/Europe/Berlin. */
function knownZone(name: string): string | null {
  const parts = name.split('/').filter(Boolean)
  for (let i = 0; i < parts.length; i++) {
    const zone = parts.slice(i).join('/')
    if (clockIn(zone)) return zone
  }
  return null
}

// ---- Dates ----

type ReadStamps = (property: Property | undefined) => Stamp[]

function stampReader(home: string, unknownZones: Set<string>): ReadStamps {
  return (property) => {
    if (!property) return []
    return property.value.split(',').flatMap((text) => {
      const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/.exec(text.trim())
      if (!m) return []
      const dateOnly = m[4] === undefined
      const wall = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0))
      const name = property.params.TZID
      let zone = m[7] ? 'UTC' : home
      if (!m[7] && name && !dateOnly) {
        const known = knownZone(name)
        if (known) zone = known
        else unknownZones.add(name)
      }
      return [{ wall, zone, dateOnly }]
    })
  }
}

function readDuration(value: string | undefined): number | null {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value ?? '')
  if (!m) return null
  const [weeks, days, hours, minutes] = m.slice(1).map((n) => +(n ?? 0)) as [number, number, number, number]
  return (((weeks * 7 + days) * 24 + hours) * 60 + minutes) * MINUTE
}

// ---- Repeating events ----

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const NOT_SUPPORTED = ['BYWEEKNO', 'BYYEARDAY', 'BYHOUR', 'BYMINUTE', 'BYSECOND']

/** Tells which days a rule falls on, or null for a rule too unusual to follow. */
function ruleDays(rule: Record<string, string>, start: Day): ((day: Day) => boolean) | null {
  if (NOT_SUPPORTED.some((key) => key in rule)) return null
  const interval = +(rule.INTERVAL ?? 1)
  if (!(interval >= 1)) return null
  const numbers = (key: string) => rule[key]?.split(',').map(Number)
  const months = numbers('BYMONTH')
  const dates = numbers('BYMONTHDAY')
  const positions = numbers('BYSETPOS')
  const byDay = rule.BYDAY?.split(',').map((text) => {
    const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(text.trim())
    return m ? { nth: +(m[1] ?? 0), weekday: WEEKDAYS.indexOf(m[2]!) } : null
  })
  if (byDay?.includes(null)) return null
  const names = byDay as { nth: number; weekday: number }[] | undefined
  const inMonth = (day: Day) => !months || months.includes(fromDay(day).getUTCMonth() + 1)
  const onWeekday = (day: Day) => names!.some((n) => n.weekday === weekday(day))

  if (rule.FREQ === 'DAILY' || rule.FREQ === 'WEEKLY') {
    if (positions || dates || names?.some((n) => n.nth)) return null
    if (rule.FREQ === 'DAILY') return (day) => (day - start) % interval === 0 && inMonth(day) && (!names || onWeekday(day))
    const first = Math.max(0, WEEKDAYS.indexOf(rule.WKST ?? 'MO'))
    const weekOf = (day: Day) => day - ((weekday(day) - first + 7) % 7)
    return (day) =>
      ((weekOf(day) - weekOf(start)) / 7) % interval === 0 && inMonth(day) && (names ? onWeekday(day) : weekday(day) === weekday(start))
  }

  if (rule.FREQ !== 'MONTHLY' && rule.FREQ !== 'YEARLY') return null
  const yearly = rule.FREQ === 'YEARLY'
  // Without a month these count through the whole year.
  if (yearly && ((!months && (names || dates)) || (positions && months && months.length > 1))) return null
  const begin = fromDay(start)
  const cache = new Map<number, Set<Day>>()
  /** The days of one month that the rule picks. */
  const picked = (year: number, month: number): Set<Day> => {
    const key = year * 12 + month
    const known = cache.get(key)
    if (known) return known
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
    const all = dayRange(toDay(year, month + 1, 1), length).filter((day, i) => {
      const date = i + 1
      if (!dates && !names) return date === begin.getUTCDate()
      if (dates && !dates.includes(date) && !dates.includes(date - length - 1)) return false
      return !names || names.some((n) => n.weekday === weekday(day) &&
        (!n.nth || n.nth === Math.ceil(date / 7) || n.nth === -Math.ceil((length - date + 1) / 7)))
    })
    const days = new Set(positions ? positions.flatMap((p) => all.at(p > 0 ? p - 1 : p) ?? []) : all)
    cache.set(key, days)
    return days
  }
  return (day) => {
    const date = fromDay(day)
    const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()]
    const passed = yearly ? year - begin.getUTCFullYear() : (year - begin.getUTCFullYear()) * 12 + month - begin.getUTCMonth()
    if (passed % interval) return false
    if (months ? !months.includes(month + 1) : yearly && month !== begin.getUTCMonth()) return false
    return picked(year, month).has(day)
  }
}

// ---- Busy hours ----

const isFree = (event: Event): boolean =>
  valueOf(event, 'STATUS') === 'CANCELLED' || valueOf(event, 'TRANSP') === 'TRANSPARENT' || valueOf(event, 'X-MICROSOFT-CDO-BUSYSTATUS') === 'FREE'

/** Cuts a busy stretch into shifts of at most a day, from `from` on. Both ends are in minutes. */
function toShifts(start: number, end: number, from: Day): Shift[] {
  const begin = Math.max(start, from * DAY_MINUTES)
  if (end <= begin) return []
  const first = Math.floor(begin / DAY_MINUTES)
  if (end - begin <= DAY_MINUTES) {
    return [{ day: first, start: begin - first * DAY_MINUTES, end: end - first * DAY_MINUTES, event: true }]
  }
  return dayRange(first, Math.ceil(end / DAY_MINUTES) - first).map((day) => ({
    day,
    start: Math.max(0, begin - day * DAY_MINUTES),
    end: Math.min(DAY_MINUTES, end - day * DAY_MINUTES),
    event: true,
  }))
}

/**
 * Busy hours over some weeks, starting on the Sunday `from`, in the time zone `home`.
 * Returns null when none of the files is a calendar.
 */
export function parseCalendar(
  files: string[],
  from: Day,
  weekCount: number,
  home = Intl.DateTimeFormat().resolvedOptions().timeZone,
): CalendarResult | null {
  const calendars = files.map(readEvents).filter((events) => events !== null)
  if (!calendars.length) return null
  const to = from + weekCount * WEEK_DAYS
  const unknownZones = new Set<string>()
  const readStamps = stampReader(home, unknownZones)
  const shifts: Shift[] = []
  const unclear = new Set<Day>()
  const unreadable: string[] = []

  for (const events of calendars) {
    // One day of a repeating event that was moved or cancelled is an event of its own.
    const moved = new Map<string, number[]>()
    for (const event of events) {
      const [stamp] = readStamps(event.get('RECURRENCE-ID')?.[0])
      const uid = valueOf(event, 'UID')
      if (stamp && uid) moved.set(uid, [...(moved.get(uid) ?? []), toUtc(stamp)])
    }

    for (const event of events) {
      if (isFree(event)) continue
      const giveUp = (since: Day) => {
        unreadable.push(titleOf(event))
        for (let day = Math.max(from, since); day < to; day++) unclear.add(day)
      }
      const [start] = readStamps(event.get('DTSTART')?.[0])
      if (!start) {
        giveUp(from)
        continue
      }
      const first = dayOf(start.wall)
      const [end] = readStamps(event.get('DTEND')?.[0])
      const length = end
        ? start.dateOnly ? end.wall - start.wall : toUtc(end) - toUtc(start)
        : (readDuration(valueOf(event, 'DURATION')) ?? (start.dateOnly ? DAY_MS : 0))

      const add = (wall: number) => {
        const local = (ms: number) => (start.dateOnly ? ms : toWall(ms, home)) / MINUTE
        const begin = start.dateOnly ? wall : toUtc({ wall, zone: start.zone })
        shifts.push(...toShifts(local(begin), local(begin + length), from).filter((s) => s.day < to))
      }

      const ruleText = valueOf(event, 'RRULE')
      const isMove = event.has('RECURRENCE-ID')
      const skipped = new Set([
        ...(event.get('EXDATE') ?? []).flatMap(readStamps).map(toUtc),
        ...(isMove ? [] : (moved.get(valueOf(event, 'UID') ?? '') ?? [])),
      ])
      const addUnlessSkipped = (wall: number) => {
        if (!skipped.has(toUtc({ wall, zone: start.zone }))) add(wall)
      }
      for (const extra of (event.get('RDATE') ?? []).flatMap(readStamps)) {
        addUnlessSkipped(start.dateOnly ? extra.wall : toWall(toUtc(extra), start.zone))
      }
      if (!ruleText || isMove) {
        addUnlessSkipped(start.wall)
        continue
      }

      const rule = Object.fromEntries(ruleText.toUpperCase().split(';').map((part) => part.split('=') as [string, string]))
      const falls = ruleDays(rule, first)
      if (!falls) {
        giveUp(first)
        continue
      }
      const [until] = readStamps(rule.UNTIL ? { params: event.get('DTSTART')![0]!.params, value: rule.UNTIL } : undefined)
      const ended = (wall: number) =>
        until !== undefined && (until.dateOnly || start.dateOnly ? dayOf(wall) > dayOf(until.wall) : toUtc({ wall, zone: start.zone }) > toUtc(until))
      let left = rule.COUNT ? +rule.COUNT : Infinity
      // A day of slack on both sides, since other time zones can move an event to the next day.
      const soonest = from - Math.ceil(length / DAY_MS) - 1
      for (let day = left === Infinity ? Math.max(first, soonest) : first; day <= to && left > 0; day++) {
        if (day !== first && !falls(day)) continue
        const wall = start.wall + (day - first) * DAY_MS
        if (ended(wall)) break
        left--
        if (day >= soonest) addUnlessSkipped(wall)
      }
    }
  }

  const weeks = Array.from({ length: weekCount }, (_, i): Week => {
    const week: Week = { weekStart: from + i * WEEK_DAYS, days: WEEK_DAYS, shifts: [], unclear: [] }
    week.shifts = uniqueShifts(shifts.filter((s) => covers(week, s.day)))
    week.unclear = [...unclear].filter((day) => covers(week, day))
    return week
  }).filter((week) => week.shifts.length || week.unclear.length)
  return { weeks, unreadable, unknownZones: [...unknownZones] }
}

/** The weeks a calendar is read for: this one and the next three, or up to the last one anyone has. */
export function calendarRange(now: Day, everyone: Week[][]): { from: Day; weekCount: number } {
  const from = sundayOf(now)
  const last = Math.max(from, ...everyone.flat().map((w) => w.weekStart + w.days))
  return { from, weekCount: Math.min(26, Math.max(4, Math.ceil((last - from) / WEEK_DAYS))) }
}
