import { describe, expect, it } from 'vitest'
import { dateBoxes, readCalendarView, readEventList, type Word } from '../src/calview.ts'
import { nearMisses, rankWindows } from '../src/overlap.ts'
import { toDay } from '../src/schedule.ts'
import { combineWeeks, type Week } from '../src/weeks.ts'

const sunday = toDay(2027, 1, 3)
const [HOUR, WIDE, LEFT, TOP] = [40, 100, 60, 100]
type Colour = [number, number, number]
const [WHITE, LINE, TEXT, BLUE, GREY, RED] = [[255, 255, 255], [218, 220, 224], [40, 40, 40], [3, 155, 229], [97, 97, 97], [234, 67, 53]] as [Colour, Colour, Colour, Colour, Colour, Colour]

/** Draws a week from 08:00 to 18:00, with its words as OCR would give them. */
function week({ rtl = false, dates = [3, 4, 5, 6, 7, 8, 9], title = ['January', '2027'], names = true } = {}) {
  const [width, height] = [LEFT + dates.length * WIDE, TOP + 11 * HOUR]
  const data = new Uint8ClampedArray(width * height * 4)
  const flip = (x: number, w: number) => (rtl ? width - x - w : x)
  const fill = (x: number, y: number, w: number, h: number, [r, g, b]: Colour) => {
    for (let j = y; j < y + h; j++) for (let i = flip(x, w); i < flip(x, w) + w; i++) data.set([r, g, b, 255], (j * width + i) * 4)
  }
  const word = (text: string, x: number, y: number, w = 24, h = 12): Word => ({ text, x0: flip(x, w), y0: y, x1: flip(x, w) + w, y1: y + h })
  fill(0, 0, width, height, WHITE)
  for (let c = 0; c < dates.length; c++) fill(LEFT + c * WIDE, 60, 1, height - 60, LINE)
  for (let r = 0; r <= 10; r++) fill(LEFT - 6, TOP + r * HOUR, width - LEFT + 6, 1, LINE)
  const words = [
    ...title.map((t, i) => word(t, 100 + i * 60, 4, 50)),
    ...dates.flatMap((d, c) => [
      ...(names ? [word(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][c]!, LEFT + c * WIDE + 38, 22)] : []),
      word(String(d), LEFT + c * WIDE + 40, 40, 20),
    ]),
    ...Array.from({ length: 11 }, (_, r) => word(`${String(8 + r).padStart(2, '0')}:00`, 10, TOP + r * HOUR - 6, 36)),
  ]
  const at = (hour: number) => TOP + (hour - 8) * HOUR
  const event = (day: number, start: number, end: number, colour: Colour = BLUE, share = 0.9) =>
    fill(LEFT + day * WIDE + 1, at(start), Math.round(WIDE * share), (end - start) * HOUR - 1, colour)
  const read = (near = sunday) => readCalendarView(words, { data, width, height }, near)
  const found = () => {
    const [w] = read()!.weeks
    return { shifts: w!.shifts.map((s) => [s.day - sunday, s.start / 60, s.end / 60]), unread: w!.unclear.map((d) => d - sunday) }
  }
  return { words, pixels: { data, width, height }, fill, event, read, found, at }
}

describe('a calendar week', () => {
  it('turns coloured blocks into hours', () => {
    const cal = week()
    cal.event(0, 9, 10)
    cal.event(2, 11, 12.25)
    cal.event(2, 13, 14)
    cal.event(2, 14, 15, RED)
    cal.event(6, 16, 18, BLUE, 0.4)
    expect(cal.found()).toEqual({ shifts: [[0, 9, 10], [2, 11, 12.25], [2, 13, 15], [6, 16, 18]], unread: [] })
    expect(cal.read()).toMatchObject({ guessedMonth: false, weeks: [{ weekStart: sunday, days: 7 }] })
  })
  it('reads right to left', () => {
    const cal = week({ rtl: true })
    cal.event(1, 9, 10)
    expect(cal.found().shifts).toEqual([[1, 9, 10]])
  })
  it('knows nothing about hours outside the picture', () => {
    const [w] = week().read()!.weeks
    expect(w!.hidden!.filter((s) => s.day === sunday).map((s) => [s.start / 60, s.end / 60])).toEqual([[0, 8], [18, 24]])
    const options = { minLength: 60, buffer: 0, liking: 'evening' as const }
    expect(rankWindows([[w!], [w!]], sunday, options).every((x) => x.end <= 18 * 60)).toBe(true)
  })
  it('never calls a day free when something on it has no colour', () => {
    const cal = week()
    cal.event(1, 10, 12, GREY)
    cal.fill(LEFT + 3 * WIDE + 10, cal.at(14) + 8, 40, 9, TEXT)
    expect(cal.found()).toEqual({ shifts: [], unread: [1, 3] })
  })
  it('asks about all-day events and fully coloured days', () => {
    const cal = week()
    cal.fill(LEFT + 4 * WIDE + 1, 70, 90, 14, BLUE)
    cal.event(5, 8, 18.5)
    expect(cal.found()).toEqual({ shifts: [], unread: [4, 5] })
  })
  it('ignores the line that shows the time now', () => {
    const cal = week()
    cal.fill(LEFT + WIDE + 1, cal.at(12.5), WIDE - 1, 2, RED)
    cal.fill(LEFT + WIDE + 1, cal.at(12.5) - 4, 9, 10, RED)
    expect(cal.found()).toEqual({ shifts: [], unread: [] })
  })
  it('tells afternoon from morning when PM is written once, or never', () => {
    // 8:00 to 12:00 and then 1:00 to 6:00, as calendars with a 12-hour clock write them.
    const cal = week()
    for (const w of cal.words) if (/:00/.test(w.text)) w.text = `${(parseInt(w.text) + 11) % 12 + 1}:00`
    cal.event(1, 8.25, 9.5)
    cal.event(3, 14, 15)
    expect(cal.found()).toEqual({ shifts: [[1, 8.25, 9.5], [3, 14, 15]], unread: [] })
    // Only the afternoon hours were read: PM below one settles it, and without it they aren't guessed.
    // The lines above still place the morning's event.
    const words = cal.words.filter((w) => !/^([89]|1[0-2]):00/.test(w.text))
    expect(readCalendarView(words, cal.pixels, sunday)).toBeNull()
    const pm = { text: 'PM', x0: 18, x1: 38, y0: cal.at(13) + 8, y1: cal.at(13) + 16 }
    expect(readCalendarView([...words, pm], cal.pixels, sunday)!.weeks[0]!.shifts.map((s) => [s.day - sunday, s.start / 60, s.end / 60])).toEqual([[1, 8.25, 9.5], [3, 14, 15]])
  })
  it('leaves out a round button, and the hours under it', () => {
    const cal = week()
    const [x, y, r] = [LEFT + 5 * WIDE + 60, cal.at(16), 32]
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.round(Math.sqrt(r * r - dy * dy))
      cal.fill(x - half, y + dy, half * 2 + 1, 1, BLUE)
    }
    cal.fill(x - 2, y - 10, 4, 20, WHITE)
    cal.event(4, 15, 17, RED)
    expect(cal.found()).toEqual({ shifts: [[4, 15, 17]], unread: [] })
    const inside = cal.read()!.weeks[0]!.hidden!.filter((s) => s.start >= 8 * 60 && s.end <= 18 * 60)
    expect(inside).toEqual([{ day: sunday + 5, start: 15 * 60, end: 17 * 60 }])
  })
  it('crosses a month, and says when it had to guess one', () => {
    const cal = week({ dates: [31, 1, 2, 3, 4, 5, 6], title: ['Jan', 'Feb'] })
    expect(cal.read()!.weeks[0]!.weekStart).toBe(toDay(2027, 1, 31))
    const bare = week({ title: [], names: false })
    expect(bare.read()).toMatchObject({ guessedMonth: true, weeks: [{ weekStart: sunday }] })
  })
  it('gives up without readable dates, rather than taking it for one day', () => {
    const cal = week()
    const words = cal.words.filter((w) => !/^\d$/.test(w.text))
    expect(readCalendarView([...words, { text: '4', x0: 155, x1: 163, y0: 4, y1: 16 }], cal.pixels, sunday)).toBeNull()
    expect(readCalendarView(cal.words.filter((w) => !/:00/.test(w.text)), cal.pixels, sunday)).toBeNull()
  })
  it('finds a box around each date', () => {
    const cal = week()
    for (let c = 0; c < 7; c++) cal.fill(LEFT + c * WIDE + 45, 40, 8, 12, TEXT)
    const boxes = dateBoxes(cal.words, cal.pixels)
    expect(boxes).toHaveLength(7)
    expect(boxes[1]).toMatchObject({ y: 38, h: 16 })
  })
})

describe('hours outside a screenshot', () => {
  const day = (start: number, end: number) => ({ day: sunday, start: start * 60, end: end * 60 })
  const seen = (hidden: Week['hidden'], shifts: Week['shifts'] = []): Week[] => [{ weekStart: sunday, days: 1, shifts, unclear: [], hidden }]
  const free: Week[] = [{ weekStart: sunday, days: 1, shifts: [], unclear: [] }]
  it('are filled in by another screenshot, or by a full schedule', () => {
    expect(combineWeeks(seen([day(0, 8), day(14, 24)]), seen([day(0, 12), day(20, 24)]))[0]!.hidden).toEqual([day(0, 8), day(20, 24)])
    expect(combineWeeks(free, seen([day(14, 24)]))[0]!.hidden).toEqual([])
    expect(combineWeeks(seen([day(14, 24)]), free)[0]!.hidden).toBeUndefined()
  })
  it('don’t make someone busy in "almost everyone"', () => {
    const options = { minLength: 60, buffer: 0, liking: 'evening' as const }
    expect(nearMisses([free, free, seen([day(0, 24)])], sunday, options)).toEqual([])
    const working = seen([day(18, 24)], [day(9, 18)])
    expect(nearMisses([free, free, working], sunday, options)).toMatchObject([{ without: 2, start: 540, end: 1080 }])
  })
})

describe('a list of events', () => {
  const read = (text: string) => readEventList(text, sunday)?.map((w) => ({
    from: w.weekStart - sunday, days: w.days, shifts: w.shifts.map((s) => [s.day - sunday, s.start / 60, s.end / 60]), unread: w.unclear.map((d) => d - sunday),
  }))
  it('reads dates with a month or weekday, and 12-hour times', () => {
    expect(read('January 2027\nMon 4 Dentist\n09:00 - 10:30\nTuesday, 5 January\nLunch 11 – 1 PM\n6 WED\n6 – 7:30pm')).toEqual([
      { from: 1, days: 3, shifts: [[1, 9, 10.5], [2, 11, 13], [3, 18, 19.5]], unread: [3] },
    ])
  })
  it('leaves days unread when a date may have been missed', () => {
    expect(read('Mon 4\n09:00 - 10:00\nThu 7\n12:00 - 13:00\nFri 8\n18:00 - 19:00\n12:00 - 13:00\nSat 9\n10:00 - 11:00')![0]!.unread).toEqual([2, 3, 5, 6])
    expect(read('Mon 4\n09:00 - 10:00\nTue? Lunch\n12:00 - 13:00\nWed 6\n12:00 - 13:00')![0]!.unread).toEqual([2, 3])
    expect(read('Mon 4\n09:00 - 10:00\nHoliday\nAll day\nTue 5\n12:00 - 13:00')![0]!.unread).toEqual([1, 2])
  })
  it('needs dates and hours', () => {
    expect(read('Mon 4 Dentist')).toBeUndefined()
    expect(read('09:00 - 10:00')).toBeUndefined()
  })
})
