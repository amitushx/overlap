/** Writes free times and schedules as a calendar file (.ics). */
import { toUtc } from './calendar.ts'
import { hiddenSpans, isUnclear } from './overlap.ts'
import { DAY_MINUTES, dayToIso, sortShifts, uniqueShifts, type Day, type Shift } from './schedule.ts'
import { dayRange, WEEK_DAYS, type Week } from './weeks.ts'

export interface Entry extends Omit<Shift, 'event'> {
  title: string
  /** Whose it is, or what. Stays the same when the title is changed. */
  of: string
  /** Whether it blocks the calendar it is added to. */
  busy: boolean
}

/** What one person has in the week starting on `page`, and what isn't known about it. */
export function weekOf(weeks: Week[], page: Day): { shifts: Shift[]; unread: Day[]; hidden: boolean } {
  const days = dayRange(page, WEEK_DAYS)
  return {
    shifts: uniqueShifts(weeks.flatMap((w) => w.shifts).filter((s) => days.includes(s.day))),
    unread: days.filter((day) => isUnclear(weeks, day)),
    hidden: days.some((day) => hiddenSpans(weeks, day).length > 0),
  }
}

/** The name of the file, without what file systems don't allow. Falls back to the week when nothing is left. */
export function fileName(title: string, page: Day): string {
  const name = title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '')
  return `${name || `overlap-${dayToIso(page)}`}.ics`
}

const MINUTE = 60_000
const escaped = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ')
const stamp = (ms: number) => `${new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`

/** Lines hold up to 75 bytes, and the rest follows after a space. Letters are never cut in half. */
function fold(line: string): string {
  const lines = ['']
  let size = 0
  for (const letter of line) {
    const bytes = new TextEncoder().encode(letter).length
    if (size + bytes > 75) {
      lines.push(' ')
      size = 1
    }
    lines[lines.length - 1] += letter
    size += bytes
  }
  return lines.join('\r\n')
}

/**
 * Hours are taken as clock time in the zone `home`, and written in UTC so that every calendar agrees on them.
 * The same event always gets the same UID, whatever it is called, so that adding it again doesn't have to repeat it.
 */
export function writeCalendar(entries: Entry[], now = Date.now(), home = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const at = (day: Day, minute: number) => stamp(toUtc({ wall: (day * DAY_MINUTES + minute) * MINUTE, zone: home }))
  const events = (sortShifts(entries) as Entry[]).flatMap(({ day, start, end, title, of, busy }) => [
    'BEGIN:VEVENT',
    `UID:${day}-${start}-${end}-${encodeURIComponent(of)}@overlap`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${at(day, start)}`,
    `DTEND:${at(day, end)}`,
    `SUMMARY:${escaped(title)}`,
    `TRANSP:${busy ? 'OPAQUE' : 'TRANSPARENT'}`,
    'END:VEVENT',
  ])
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Overlap//Overlap//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', '']
    .map(fold).join('\r\n')
}
