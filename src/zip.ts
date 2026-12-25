/** Opens the .zip that Google Calendar exports, in the browser. */

const FILE_LIST_END = 0x06054b50
const FILE_ENTRY = 0x02014b50

const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b

async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
}

/** The text of a calendar file, or of every calendar in a .zip. */
export async function calendarTexts(file: Blob): Promise<string[]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const decode = (part: Uint8Array) => new TextDecoder().decode(part)
  if (!isZip(bytes)) return [decode(bytes)]
  const view = new DataView(bytes.buffer)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== FILE_LIST_END) end--
  if (end < 0) throw new Error('The .zip is incomplete')
  const texts: string[] = []
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== FILE_ENTRY) throw new Error('The .zip is damaged')
    const method = view.getUint16(at + 10, true)
    const size = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const name = decode(bytes.subarray(at + 46, at + 46 + nameLength))
    if (/\.ics$/i.test(name)) {
      const header = view.getUint32(at + 42, true)
      const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true)
      const data = bytes.subarray(start, start + size)
      if (method !== 0 && method !== 8) throw new Error('The .zip uses an unknown compression')
      texts.push(method === 8 ? await inflate(data) : decode(data))
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return texts
}
