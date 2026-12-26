/** Rules for adding several screenshots at once. */
import { parseTable, sameName, type TableText } from './parse.ts'
import type { Day } from './schedule.ts'
import { combineWeeks, shiftWeek, type Week } from './weeks.ts'

/** What was read from one screenshot. */
export interface Reading {
  /** The day it was read, which decides the year of dates written without one. */
  readOn: Day
  table?: TableText
  /** The names in its table. */
  names: string[]
  /** The weeks of a screenshot without a table, which is one person's own. */
  weeks: Week[]
  /** How far the user moved its dates. */
  moved: number
}

/** The names that are among `picked`, however each screenshot writes them. */
export const namesAmong = (names: string[], picked: string[]): string[] => names.filter((name) => picked.some((p) => sameName(p, name)))
/** Each name once, as it was first written. */
export const uniqueNames = (names: string[]): string[] => names.filter((name, i) => names.findIndex((other) => sameName(other, name)) === i)

/** One person's weeks in a screenshot. A table says nothing about someone who has no name in it. */
export function weeksOf(reading: Reading, picked: string[], shot: number): Week[] {
  const { table, names, readOn, moved } = reading
  const own = namesAmong(names, picked)
  const weeks = !table ? reading.weeks : own.length ? (parseTable(table, own, readOn) ?? []) : []
  return weeks.map((week) => ({ ...shiftWeek(week, moved), shot }))
}

/** Joins the weeks of several screenshots, as if each was saved after the one before. */
export const gather = (readings: Week[][]): Week[] => readings.reduce((all, weeks) => combineWeeks(all, weeks), [])

/** Every name in the tables, once each. */
export const allNames = (readings: Reading[]): string[] => uniqueNames(readings.flatMap((r) => r.names))

export interface Sorted<F> {
  pictures: F[]
  calendars: F[]
  others: F[]
}

/** Tells dropped, pasted or chosen files apart. Some systems give a photo or a calendar no type. */
export function sortFiles<F extends { name: string; type: string }>(files: F[]): Sorted<F> {
  const sorted: Sorted<F> = { pictures: [], calendars: [], others: [] }
  for (const file of files) {
    const kind = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(file.name) ? 'pictures'
      : file.type === 'text/calendar' || /\.(ics|zip)$/i.test(file.name) ? 'calendars'
      : 'others'
    sorted[kind].push(file)
  }
  return sorted
}
