/** Tells which language a table's names are in, from reading some of its cells in each. */

export interface ReadWord {
  text: string
  /** Out of 100. */
  confidence: number
}

/**
 * How sure the reader was of the names. Only words count: the Hebrew reader makes a mess of hours and dates,
 * and the English one reads them well even when it gets the name beside them wrong.
 */
export function nameCertainty(words: ReadWord[]): number {
  const names = words.filter((w) => (w.text.match(/\p{L}/gu)?.length ?? 0) >= 2)
  return names.reduce((sum, w) => sum + w.confidence, 0) / (names.length || 1)
}
