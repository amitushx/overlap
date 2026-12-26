import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectGrid } from '../src/grid.ts'
import { busySpans, describeWindow, freeCounts, nearMisses, rankWindows, suits, type Liking, type Options } from '../src/overlap.ts'
import { parseList, parseTable, sameName, tableNames, type TableText } from '../src/parse.ts'
import { clear, emptyPerson, emptyState, load, save, upgrade, type OldPerson, type State } from '../src/store.ts'
import { clock, dayToIso, toDay } from '../src/schedule.ts'
import { combineWeeks, indexFor, mergeWeeks, pageStarts, sharedDays, weeksFromTable, type Week } from '../src/weeks.ts'

const near = toDay(2026, 12, 25)
const sunday = toDay(2026, 12, 27)
const show = (shifts: { day: number; start: number; end: number }[]) =>
  shifts.map((s) => `${dayToIso(s.day)} ${clock(s.start)}-${clock(s.end)}`)

describe('list screenshots', () => {
  it('pairs each date with the hours under it', () => {
    const week = parseList('22:29\n27/12/26\n28/12/26 ,2\n: 19:00-03:00 21\n01/01/27 ,1\n12:00-21:00', near)![0]!
    expect(show(week.shifts)).toEqual(['2026-12-28 19:00-03:00', '2027-01-01 12:00-21:00'])
    expect(week.weekStart).toBe(sunday)
  })
  it('ignores digits OCR invents after a date or time', () => {
    expect(show(parseList('28/12/262\n: 19:00-03:0021', near)![0]!.shifts)).toEqual(['2026-12-28 19:00-03:00'])
  })
  it('keeps every week, and leaves out a week it says nothing about', () => {
    const weeks = parseList('21/12/26\n09:00-17:00\n28/12/26\n10:00-18:00\n30/12/26\n16:00-23:00\n11/01/27\n09:00-12:00', near)!
    expect(weeks.map((w) => [w.weekStart - sunday, w.shifts.length])).toEqual([[-7, 1], [0, 2], [14, 1]])
  })
  it('gives up when there are no hours', () => expect(parseList('22:29\n28/12/26', near)).toBeNull())
})

describe('table screenshots', () => {
  const ltr: TableText = {
    text: [['Hall', 'Sun', 'Mon', 'Tue', 'Wed'], ['1', 'Tamar', 'Gil', 'Tamar + Gil', 'Tamar'], ['Desk 9.00', 'x', 'Tamar', 'x', 'Tamar']],
    digits: [['', '27/12', '28/12', '9/12', '30/12'], ['1', '10:30-13:30', '09:00-12:00', '17:00-00:10', ''], ['9.00-15.00', '', '', '', '11:00']],
  }
  it('reads shifts, side-column hours, late starts and cells without hours', () => {
    const week = parseTable(ltr, ['tamar'], near)![0]!
    expect(show(week.shifts)).toEqual([
      '2026-12-27 10:30-13:30',
      '2026-12-28 09:00-15:00',
      '2026-12-29 17:00-00:10', // its header was misread as 9/12
      '2026-12-30 11:00-15:00',
    ])
    expect(week.unclear.map(dayToIso)).toEqual(['2026-12-30'])
  })
  it('keeps an edge column whose slash was misread', () => {
    const digits = ltr.digits.with(0, ['', '27112', '28/12', '29/12', '30/12'])
    expect(parseTable({ ...ltr, digits }, ['Tamar'], near)).toEqual(parseTable(ltr, ['Tamar'], near))
  })
  it('needs a row of dates', () => {
    expect(parseTable({ text: ltr.text.slice(1), digits: ltr.digits.slice(1) }, ['Tamar'], near)).toBeNull()
  })
  it('lists people but not weekday headers', () => expect(tableNames(ltr, near).slice(0, 2)).toEqual(['Tamar', 'Gil']))
  it('reads right-to-left columns', () => {
    const rtl: TableText = {
      text: ltr.text.map((r) => r.toReversed()),
      digits: ltr.digits.map((r) => r.toReversed()),
    }
    expect(parseTable(rtl, ['Tamar'], near)).toEqual(parseTable(ltr, ['Tamar'], near))
  })
})

describe('hours that the Hebrew reader garbled', () => {
  const dates = ['27/12', '28/12', '29/12']
  const hours = ['09:00-15:00', '09:00-15:00', '09:00-15:00']
  const table = (cells: string[]): TableText => ({ text: [dates, cells], digits: [dates, hours] })
  it('are not taken for a name', () => {
    expect(tableNames(table(['רוני\n0 =ד ך=', 'דניאל\n0 חך)]=', 'רוני\n0]= >=']), near)).toEqual(['רוני', 'דניאל'])
  })
  it('never hide a name on the same line', () => {
    expect(tableNames(table(['רוני =', 'דניאל', 'רוני']), near)).toEqual(['רוני', 'דניאל'])
    expect(parseTable(table(['רוני =', 'דניאל', 'רוני']), ['רוני'], near)![0]!.shifts).toHaveLength(2)
  })
})

describe('schedules saved by older versions', () => {
  const table: TableText = {
    text: [['', 'Sun', 'Mon', 'Tue'], ['1', 'Tamar', 'Tamar', 'Gil']],
    digits: [['', '27/12', '28/12', '29/12'], ['1', '', '09:00-12:00', '']],
  }
  const { weekStart, shifts } = parseTable(table, ['Tamar'], near)![0]!
  const unread = (schedule: Partial<NonNullable<OldPerson['schedule']>>) =>
    upgrade({ name: 'Tamar', schedule: { weekStart, shifts, table, ...schedule } }).weeks[0]!.unclear
  it('become one week with its screenshot', () => {
    const person = upgrade({ name: 'Tamar', schedule: { weekStart, shifts, unclear: [], table, image: 'x' } })
    expect(person.weeks).toEqual([{ weekStart, days: 7, shifts, unclear: [], shot: 1 }])
    expect(person.shots).toEqual([{ id: 1, readOn: weekStart, table, image: 'x', picked: ['Tamar'] }])
    expect(upgrade(person)).toBe(person)
  })
  it('find their unread days again', () => expect(unread({})).toEqual([sunday]))
  it('keep unread days that were settled', () => expect(unread({ unclear: [] })).toEqual([]))
  it('skip a day the user has filled in', () =>
    expect(unread({ shifts: [{ day: sunday, start: 540, end: 1020 }, ...shifts] })).toEqual([]))
  it('follow a corrected week', () =>
    expect(unread({ weekStart: weekStart + 7, shifts: shifts.map((s) => ({ ...s, day: s.day + 7 })) })).toEqual([sunday + 7]))
  it('have none without a table', () => expect(unread({ table: undefined })).toEqual([]))
})

describe('several weeks', () => {
  const shift = (day: number) => ({ day: sunday + day, start: 540, end: 1020 })
  const block = (from: number, days = 7, shifts: number[] = []): Week => ({ weekStart: sunday + from, days, shifts: shifts.map(shift), unclear: [] })
  const spans = (weeks: Week[]) => weeks.map((w) => [w.weekStart - sunday, w.days, w.shifts.map((s) => s.day - sunday)])
  it('splits a long table, without guessing past its last day', () => {
    const weeks = weeksFromTable(sunday, sunday + 9, [shift(1), shift(8)], [sunday + 9])
    expect(spans(weeks)).toEqual([[0, 7, [1]], [7, 3, [8]]])
    expect(weeks[1]!.unclear).toEqual([sunday + 9])
  })
  it('replaces only the days a new screenshot covers', () => {
    expect(spans(mergeWeeks([block(-7, 7, [-6]), block(0, 7, [2])], [block(0, 7, [3])]))).toEqual([[-7, 7, [-6]], [0, 7, [3]]])
    expect(spans(mergeWeeks([block(0, 7, [0, 2])], [block(1, 7, [3])]))).toEqual([[0, 1, [0]], [1, 7, [3]]])
    expect(spans(mergeWeeks([block(0, 7, [0, 3, 6])], [block(2, 3)]))).toEqual([[0, 2, [0]], [2, 3, []], [5, 2, [6]]])
  })
  it('adds to a schedule without repeating the same hours', () => {
    const rota = { ...block(0, 7, [1, 3]), shot: 1, unclear: [sunday + 5] }
    const calendar = { ...block(1, 7, [1, 2, 7]), shot: 2, unclear: [sunday + 4] }
    const weeks = combineWeeks([rota], [calendar])
    expect(spans(weeks)).toEqual([[0, 1, []], [1, 7, [1, 2, 3, 7]]])
    // Hours from elsewhere don't settle a day the rota left unread.
    expect(weeks[1]).toMatchObject({ unclear: [sunday + 4, sunday + 5], shot: 2, alsoFrom: [1] })
  })
  it('keeps different hours on the same day, and typed weeks', () => {
    const typed = { ...block(0), shifts: [{ day: sunday, start: 600, end: 700 }] }
    const [week] = combineWeeks([typed], [{ ...block(0, 7, [0]), shot: 1 }])
    expect(week!.shifts.map((s) => s.start)).toEqual([540, 600])
    expect(week!.alsoFrom).toEqual([])
    expect(combineWeeks([typed], [block(7)])).toEqual([typed, block(7)])
  })
  it('has a page for each week either person has', () => {
    const starts = (a: Week[], b: Week[]) => pageStarts([a, b]).map((d) => d - sunday)
    expect(starts([block(0), block(7)], [block(0), block(21)])).toEqual([0, 7, 21])
    expect(starts([block(1)], [block(1)])).toEqual([1])
    expect(starts([block(0)], [block(1)])).toEqual([0])
  })
  it('opens the week of a day, else the next one, else the latest', () => {
    const ends = [7, 14, 28]
    expect([3, 7, 20, 40].map((day) => indexFor(ends, day))).toEqual([0, 1, 2, 2])
  })
  it('counts a night shift from the week before', () => {
    const late = { ...block(0), shifts: [{ day: sunday + 6, start: 1200, end: 1620 }] }
    const both = [late, block(7)]
    expect(rankWindows([both, both], sunday + 7, { minLength: 60, buffer: 30, liking: 'evening' }).at(-1)).toMatchObject({ day: sunday + 7, start: 11 * 60 })
  })
})

describe('saving', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stub = (limit: number) => {
    let stored: string | null = null
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      removeItem: () => { stored = null },
      setItem: (_: string, value: string) => {
        if (value.length > limit) throw new Error('full')
        stored = value
      },
    })
  }
  const state = (): State => ({
    ...emptyState(),
    people: [0, 7].map((from, i) => ({
      name: 'Tamar',
      weeks: [{ weekStart: sunday + from, days: 7, shifts: [], unclear: [], shot: 1 }],
      shots: [{ id: 1, readOn: near, image: 'xy'[i]!.repeat(1000), picked: [] }],
    })),
  })
  it('gives up the oldest screenshot when storage is full', () => {
    stub(1900)
    const s = state()
    expect(save(s)).toBe(true)
    expect(s.people.map((p) => p.shots[0]!.image?.length)).toEqual([undefined, 1000])
    expect(load()).toEqual(JSON.parse(JSON.stringify(s)))
  })
  it('knows how old a screenshot is after another was added to its week', () => {
    stub(1900)
    const s = state()
    s.people[1]!.weeks[0] = { ...s.people[1]!.weeks[0]!, shot: 2, alsoFrom: [1] }
    save(s)
    expect(s.people.map((p) => p.shots[0]!.image?.length)).toEqual([undefined, 1000])
  })
  it('stores a screenshot several people share once, and gives it up everywhere', () => {
    const shared = state()
    for (const person of shared.people) person.shots[0]!.image = 'z'.repeat(1000)
    stub(1900)
    save(shared)
    expect(load().people.map((p) => p.shots[0]!.image?.length)).toEqual([1000, 1000])
    // Without the first person, it is still there for the second.
    shared.people[0] = emptyPerson('Tamar')
    save(shared)
    expect(load().people[1]!.shots[0]!.image?.length).toBe(1000)
    stub(900)
    save(shared)
    expect(load().people[1]!.shots[0]).toEqual({ id: 1, readOn: near, picked: [] })
  })
  it('keeps groups', () => {
    stub(9999)
    const s = { ...emptyState(), people: ['Tamar', 'Gil', 'Noa'].map((name) => emptyPerson(name)) }
    save(s)
    expect(load()).toEqual(s)
  })
  it('keeps evenings first for anyone who has not chosen', () => {
    stub(1e6)
    const { liking: _, ...older } = emptyState()
    localStorage.setItem('overlap:v1', JSON.stringify(older))
    expect(load().liking).toBe('evening')
  })
  it('deletes everything', () => {
    stub(1e6)
    save(state())
    expect(clear()).toBe(true)
    expect(load()).toEqual(emptyState())
  })
  it('leaves everything in place when nothing fits', () => {
    stub(10)
    const s = state()
    expect(save(s)).toBe(false)
    expect(s).toEqual(state())
  })
})

describe('names', () => {
  it('forgives final-letter mixups', () => expect(sameName('איתן', 'איתו')).toBe(true))
  it('keeps similar names apart', () => {
    expect(sameName('תמר', 'תמי')).toBe(false)
    expect(sameName('דורי', 'דודי')).toBe(false)
  })
  it('keeps longer full names apart', () => expect(sameName('גלעד', 'גלעד לוי')).toBe(false))
})

describe('ranking', () => {
  const options: Options = { minLength: 120, buffer: 30, liking: 'evening' }
  const week = (...shifts: [number, number, number][]) => ({
    weekStart: sunday,
    days: 7,
    unclear: [] as number[],
    shifts: shifts.map(([d, s, e]) => ({ day: sunday + d, start: s * 60, end: e * 60 })),
  })
  it('puts a shared evening ahead of a longer daytime', () => {
    const everyOther = [2, 3, 4, 5, 6].map((d) => [d, 0, 24] as [number, number, number])
    const best = rankWindows([[week([0, 18, 24], ...everyOther)], [week([1, 9, 17], ...everyOther)]], sunday, options)
    expect(best.map((w) => [w.day - sunday, w.start / 60, w.end / 60])).toEqual([[1, 17.5, 23.5], [0, 9, 17.5]])
  })
  describe('by the hours people like', () => {
    // Free: all of Sunday but 11:00 to 21:30, Monday 09:00 to 16:30, Tuesday 12:00 to 17:30, Wednesday from 17:30.
    const off = [4, 5, 6].map((d) => [d, 0, 24] as [number, number, number])
    const one = [week([0, 11.5, 21], [1, 17, 24], [2, 0, 11.5], [2, 18, 24], [3, 0, 17], ...off)]
    const order = (liking: Liking, minLength = 120) => rankWindows([one, one], sunday, { ...options, minLength, liking }).map((w) => w.day - sunday)
    it('puts them first and keeps the others', () => {
      expect(order('any')).toEqual([1, 3, 2, 0, 0])
      expect(order('morning')).toEqual([1, 0, 3, 2, 0])
      expect(order('afternoon')).toEqual([2, 1, 3, 0, 0])
      expect(order('evening')).toEqual([3, 0, 1, 2, 0])
    })
    it('takes a real morning over a long day that starts late', () => {
      const long = [week([0, 0, 10], [1, 11.5, 24], [2, 0, 24], [3, 0, 24], ...off)]
      const [best] = rankWindows([long, long], sunday, { ...options, liking: 'morning' })
      expect([best!.day - sunday, best!.end / 60]).toEqual([1, 11])
    })
    it('knows when a time has too little of them', () => {
      const time = (from: number, to: number) => ({ start: from * 60, end: to * 60 })
      const fits = (from: number, to: number, liking: Liking, minLength = 120) => suits(time(from, to), { liking, minLength })
      expect([fits(9, 16.5, 'morning'), fits(10.5, 16, 'morning'), fits(10.5, 16, 'morning', 60)]).toEqual([true, false, true])
      expect([fits(9, 12, 'morning', 240), fits(22, 24, 'evening'), fits(13, 15, 'any')]).toEqual([true, true, true])
    })
    it('names a long time by the part people asked for', () => {
      const long = { start: 9 * 60, end: 16.5 * 60 }
      const names = (['any', 'morning', 'afternoon', 'evening'] as const).map((liking) => describeWindow(long, liking))
      expect(names).toEqual(['daytime', 'morning', 'afternoon', 'daytime'])
      expect(describeWindow({ start: 9 * 60, end: 24 * 60 }, 'morning')).toBe('all day')
    })
  })
  it('leaves out times that have passed', () => {
    const now = { day: sunday + 6, minute: 14 * 60 + 5 }
    const left = rankWindows([[week()], [week()]], sunday, { ...options, now })
    expect(left.map((w) => [w.day - sunday, w.start])).toEqual([[6, 14 * 60 + 15]])
  })
  it('leaves time to sleep after a night shift', () => {
    expect(busySpans([{ day: sunday, start: 19 * 60, end: 27 * 60 }], sunday + 1, 30)).toEqual([[0, 11 * 60]])
  })
  it('treats a shift ending at midnight as a normal end', () => {
    expect(busySpans([{ day: sunday, start: 960, end: 1440 }], sunday + 1, 30)).toEqual([[0, 30]])
  })
  it('only compares days both schedules cover', () => {
    expect(sharedDays([[week()], [{ ...week(), weekStart: sunday + 5 }]], sunday)).toEqual([sunday + 5, sunday + 6])
    expect(sharedDays([[week()], [{ ...week(), weekStart: sunday + 7 }]], sunday)).toEqual([])
  })
  it('never suggests a day with unread hours, whoever it belongs to', () => {
    const unread = { ...week(), unclear: [sunday, sunday + 3] }
    const days = (a: typeof unread, b: typeof unread) => rankWindows([[a], [b]], sunday, options).map((w) => w.day - sunday)
    const clear = week()
    expect(days(unread, clear)).toEqual([1, 2, 4, 5, 6])
    expect(days(clear, unread)).toEqual([1, 2, 4, 5, 6])
  })
  describe('in a group', () => {
    const off = [1, 2, 3, 4, 5, 6].map((d) => [d, 0, 24] as [number, number, number])
    const free = [week(...off)]
    const works = (from: number, to: number) => [week([0, from, to], ...off)]
    const near = (...all: (typeof free)[]) => nearMisses(all, sunday, options).map((w) => [w.without, w.day - sunday, w.start / 60, w.end / 60])
    it('needs everyone to be free', () => {
      const best = rankWindows([free, works(9, 12), works(15, 24)], sunday, options)
      expect(best.map((w) => [w.start / 60, w.end / 60])).toEqual([[12.5, 14.5]])
    })
    it('only compares days that everyone covers', () => {
      expect(rankWindows([free, free, []], sunday, options)).toEqual([])
      expect(near(free, free, [])).toEqual([])
    })
    it('offers times that suit all but one', () => {
      expect(near(free, works(9, 24), free)).toEqual([[1, 0, 9, 23.5]])
      expect(near(free, works(9, 24), works(9, 24))).toEqual([])
    })
    it('leaves out near misses that overlap a time for everyone, and pairs', () => {
      expect(near(free, works(9, 12), free)).toEqual([])
      expect(near(free, works(9, 24))).toEqual([])
    })
    it('never calls someone busy when their hours are unread', () => {
      expect(near(free, [{ ...week(...off), unclear: [sunday] }], free)).toEqual([])
    })
    it('counts who is free through the day', () => {
      expect(freeCounts([[], [[0, 720]], [[600, 720], [1200, 1440]]]).map((p) => [...p.span, p.count])).toEqual([
        [540, 600, 2], [600, 720, 1], [720, 1200, 3], [1200, 1440, 2],
      ])
    })
  })
  it('names windows the way people do', () => {
    const name = (s: number, e: number) => describeWindow({ start: s * 60, end: e * 60 }, 'evening')
    expect([name(9, 24), name(17.5, 24), name(22, 24), name(9, 17), name(14, 18)]).toEqual(['all day', 'evening', 'late evening', 'daytime', 'afternoon'])
  })
})

it('finds the cells of a ruled table and ignores plain images', () => {
  const width = 200, height = 120
  const data = new Uint8Array(width * height * 4).fill(255)
  const plain = { data: data.slice(), width, height }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (x % 40 < 2 || y % 30 < 2) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3)
  const grid = detectGrid({ data, width, height })!
  expect([grid.cells.length, grid.cells[0]!.length]).toEqual([4, 5])
  expect(grid.cells[1]![1]).toEqual({ x: 42, y: 32, w: 38, h: 28 })
  expect(detectGrid(plain)).toBeNull()
})
