import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { calendarRange, parseCalendar } from '../src/calendar.ts'
import { clock, dayToIso, toDay } from '../src/schedule.ts'
import { calendarTexts } from '../src/zip.ts'

const sunday = toDay(2027, 1, 3)
const home = 'Asia/Jerusalem'
const event = (...lines: string[]) => ['BEGIN:VEVENT', 'SUMMARY:Pottery\\, late', ...lines, 'END:VEVENT'].join('\r\n')
const file = (...events: string[]) => ['BEGIN:VCALENDAR', ...events, 'END:VCALENDAR'].join('\r\n')
const parse = (events: string[], weeks = 1, from = sunday) => parseCalendar([file(...events)], from, weeks, home)!
/** Busy hours as "4 09:00-10:00", with the day of the month. */
const busy = (events: string[], weeks = 1, from = sunday) =>
  parse(events, weeks, from).weeks.flatMap((w) => w.shifts).map((s) => `${+dayToIso(s.day).slice(8)} ${clock(s.start)}-${clock(s.end)}`)
const hour = ['DTSTART:20270104T090000', 'DTEND:20270104T100000']

describe('calendar files', () => {
  it('reads UTC, named zones and plain times as local time', () => {
    expect(busy([
      event('DTSTART:20270104T070000Z', 'DTEND:20270104T080000Z'),
      event('DTSTART;TZID=America/New_York:20270105T200000', 'DTEND;TZID=America/New_York:20270105T210000'),
      event('DTSTART;TZID="/example.org/Europe/Berlin":20270107T100000', 'DURATION:PT1H30M'),
      event('DTSTART:20270108T120000', 'DTEND:20270108T130000'),
    ])).toEqual(['4 09:00-10:00', '6 03:00-04:00', '7 11:00-12:30', '8 12:00-13:00'])
  })
  it('says when it doesn’t know a time zone', () => {
    const result = parse([event('DTSTART;TZID=Moon Base:20270104T090000', 'DTEND;TZID=Moon Base:20270104T100000')])
    expect(result.unknownZones).toEqual(['Moon Base'])
    expect(result.weeks[0]!.shifts).toMatchObject([{ start: 540, end: 600, event: true }])
  })
  it('joins folded lines and ignores the times of reminders', () => {
    expect(busy([event('DTSTART:2027010', ' 4T090000', 'DTEND:20270104T100000', 'BEGIN:VALARM', 'DURATION:PT5H', 'DTSTART:20270106T090000', 'END:VALARM')])).toEqual(['4 09:00-10:00'])
  })
  it('leaves out free, cancelled and zero-length events', () => {
    expect(parse([event(...hour, 'TRANSP:TRANSPARENT'), event(...hour, 'STATUS:CANCELLED'), event(...hour, 'X-MICROSOFT-CDO-BUSYSTATUS:FREE'), event(hour[0]!)]).weeks).toEqual([])
  })
  it('splits long events by day, and keeps a night in one piece', () => {
    expect(busy([event('DTSTART;VALUE=DATE:20270104', 'DTEND;VALUE=DATE:20270106')])).toEqual(['4 00:00-00:00', '5 00:00-00:00'])
    expect(busy([event('DTSTART:20270104T220000', 'DTEND:20270105T020000')])).toEqual(['4 22:00-02:00'])
    expect(busy([event('DTSTART:20270102T220000', 'DTEND:20270103T020000')])).toEqual(['3 00:00-02:00'])
  })
  it('leaves out weeks with nothing in them, since they may not be filled in yet', () => {
    expect(parse([event(...hour), event('DTSTART:20270120T090000', 'DTEND:20270120T100000')], 4).weeks.map((w) => w.weekStart - sunday)).toEqual([0, 14])
  })
  it('keeps no event names', () => expect(JSON.stringify(parse([event(...hour)]))).not.toContain('Pottery'))
  it('rejects other files', () => expect(parseCalendar(['hello'], sunday, 1, home)).toBeNull())
})

describe('repeating events', () => {
  const days = (rule: string, weeks = 5, start = '20270104', ...more: string[]) =>
    busy([event(`DTSTART:${start}T090000`, `DTEND:${start}T100000`, `RRULE:${rule}`, ...more)], weeks).map((s) => parseInt(s))
  it('follows daily and weekly rules', () => {
    expect(days('FREQ=DAILY;INTERVAL=3', 2)).toEqual([4, 7, 10, 13, 16])
    expect(days('FREQ=WEEKLY;BYDAY=MO,WE', 2)).toEqual([4, 6, 11, 13])
    expect(days('FREQ=WEEKLY;INTERVAL=2', 5)).toEqual([4, 18, 1])
    // Weeks that start on Sunday or Monday give different answers.
    expect(days('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=MO', 3)).toEqual([4, 10, 18])
    expect(days('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU;WKST=SU', 3)).toEqual([4, 17, 18])
  })
  it('follows monthly and yearly rules', () => {
    expect(days('FREQ=MONTHLY;BYDAY=1MO')).toEqual([4, 1])
    expect(days('FREQ=MONTHLY;BYDAY=-1FR', 5, '20261127')).toEqual([29])
    expect(days('FREQ=MONTHLY;BYMONTHDAY=-1', 5, '20261130')).toEqual([31])
    expect(days('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', 5, '20261130')).toEqual([29])
    expect(days('FREQ=MONTHLY', 5, '20261031')).toEqual([31])
    expect(days('FREQ=YEARLY', 5, '20200115')).toEqual([15])
    expect(days('FREQ=YEARLY;BYMONTH=1;BYDAY=3MO', 5, '20200120')).toEqual([18])
  })
  it('stops when the rule does', () => {
    expect(days('FREQ=DAILY;COUNT=3')).toEqual([4, 5, 6])
    expect(days('FREQ=DAILY;COUNT=10', 5, '20261228')).toEqual([3, 4, 5, 6])
    expect(days('FREQ=DAILY;UNTIL=20270106')).toEqual([4, 5, 6])
    // 07:00 UTC is 09:00 here, so the 6th still counts, and a second earlier it doesn't.
    expect(days('FREQ=DAILY;UNTIL=20270106T070000Z')).toEqual([4, 5, 6])
    expect(days('FREQ=DAILY;UNTIL=20270106T065900Z')).toEqual([4, 5])
  })
  it('skips, moves and adds single days', () => {
    expect(days('FREQ=DAILY;COUNT=4', 1, '20270104', 'EXDATE:20270105T070000Z')).toEqual([4, 6, 7])
    expect(days('FREQ=DAILY;COUNT=1', 1, '20270104', 'RDATE:20270108T090000')).toEqual([4, 8])
    const series = event('UID:a', ...hour, 'RRULE:FREQ=DAILY;COUNT=3')
    const moved = event('UID:a', 'RECURRENCE-ID:20270105T090000', 'DTSTART:20270105T180000', 'DTEND:20270105T190000')
    expect(busy([series, moved])).toEqual(['4 09:00-10:00', '5 18:00-19:00', '6 09:00-10:00'])
    expect(busy([series, event('UID:a', 'RECURRENCE-ID:20270105T090000', ...hour, 'STATUS:CANCELLED')])).toEqual(['4 09:00-10:00', '6 09:00-10:00'])
  })
  it('keeps the clock time when the clocks change', () => {
    const from = toDay(2027, 3, 21) // Israel moves its clocks on 26 March 2027.
    expect(busy([event('DTSTART;TZID=Asia/Jerusalem:20270325T090000', 'DTEND;TZID=Asia/Jerusalem:20270325T100000', 'RRULE:FREQ=DAILY;COUNT=3')], 1, from))
      .toEqual(['25 09:00-10:00', '26 09:00-10:00', '27 09:00-10:00'])
  })
  it('never calls a day free when an event can’t be worked out', () => {
    const result = parse([event(...hour, 'RRULE:FREQ=YEARLY;BYWEEKNO=1')])
    expect(result.unreadable).toEqual(['Pottery, late'])
    expect(result.weeks[0]!.unclear.map((d) => d - sunday)).toEqual([1, 2, 3, 4, 5, 6])
    expect(parse([event('DTSTART:soon')]).weeks[0]!.unclear).toHaveLength(7)
  })
})

it('covers four weeks, or as many as anyone has', () => {
  const week = (from: number) => ({ weekStart: sunday + from, days: 7, shifts: [], unclear: [] })
  expect(calendarRange(sunday + 2, [])).toEqual({ from: sunday, weekCount: 4 })
  expect(calendarRange(sunday + 2, [[week(-14)], [week(35)]])).toEqual({ from: sunday, weekCount: 6 })
})

/** A .zip with one file per entry, stored or compressed. */
function zip(entries: { name: string; text: string; packed: boolean }[]): Blob {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const { name, text, packed } of entries) {
    const data = packed ? deflateRawSync(text) : Buffer.from(text)
    const [local, entry] = [Buffer.alloc(30), Buffer.alloc(46)]
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(name.length, 26)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(packed ? 8 : 0, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(at, 42)
    parts.push(local, Buffer.from(name), data)
    list.push(entry, Buffer.from(name))
    at += 30 + name.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(at, 16)
  return new Blob([Buffer.concat([...parts, ...list, end])])
}

it('opens a calendar file, or every calendar in a .zip', async () => {
  expect(await calendarTexts(new Blob(['one']))).toEqual(['one'])
  const entries = [{ name: 'a.ics', text: 'one', packed: true }, { name: 'notes.txt', text: 'no', packed: false }, { name: 'b.ics', text: 'two', packed: false }]
  expect(await calendarTexts(zip(entries))).toEqual(['one', 'two'])
})
