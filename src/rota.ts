/** Rules for adding several people from one team rota. */
import { foldName, sameName } from './parse.ts'

/** The names in the table that are each person's, in the order of `people`. A name is never given to two of them. */
export function matchNames(people: string[], table: string[]): string[][] {
  const taken = new Set<string>()
  return people.map((person) => {
    const own = person ? table.filter((name) => !taken.has(name) && sameName(name, person)) : []
    for (const name of own) taken.add(name)
    return own
  })
}

/** How many letters to add, drop or change to turn one name into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)))
    }
    row = next
  }
  return row[b.length]!
}

/** Puts names that look like someone's first. They are only offered: a similar name may be someone else. */
export function similarFirst(person: string, table: string[]): string[] {
  const own = foldName(person)
  const most = Math.max(1, Math.floor(own.length / 3))
  const rank = (name: string) => {
    const apart = distance(own, foldName(name))
    return own && apart <= most ? apart : most + 1
  }
  return table.toSorted((a, b) => rank(a) - rank(b))
}
