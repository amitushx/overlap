/** Softens what drawing again would otherwise swap at once. */

const still = matchMedia('(prefers-reduced-motion: reduce)')
/** The same as `--move` in style.css. */
const MOVE = 620
/** Browsers without `linear()` would refuse the whole animation. */
const springs = CSS.supports('transition-timing-function', 'linear(0, 1)')
const spring = () => (springs && getComputedStyle(document.documentElement).getPropertyValue('--spring').trim()) || 'ease-out'
const move = (element: Element, frames: Keyframe[], delay = 0) => element.animate(frames, { duration: MOVE, easing: spring(), delay, fill: 'backwards' })
/** The edge that arrives first, without passing its mark. The same as `--front` in style.css. */
const FRONT: KeyframeAnimationOptions = { duration: 260, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' }

/** Leaves the old version of something fading out in its place. */
function ghost(into: HTMLElement, old: HTMLElement, top: number): void {
  old.classList.add('ghost')
  old.inert = true
  old.setAttribute('aria-hidden', 'true')
  old.style.top = `${top}px`
  into.append(old)
  const fade = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' })
  fade.finished.catch(() => {}).finally(() => old.remove())
}

const appear = (element: Element) => element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' })

/** Fades in while springing into place. */
function arrive(element: Element, from: string, delay = 0): void {
  move(element, [{ transform: from }, { transform: 'none' }], delay)
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay, fill: 'backwards' })
}

/** Glides from one height to the next, hiding what sticks out on the way. */
function resize(element: HTMLElement, from: number): void {
  const to = element.offsetHeight
  if (from !== to) move(element, [{ height: `${from}px`, overflowY: 'clip' }, { height: `${to}px`, overflowY: 'clip' }])
}

/** Redraws a day whose shifts changed. `gone` is the line being removed, if any. */
export function redrawDay(find: () => HTMLElement | null, redraw: () => void, gone: HTMLElement | null): void {
  const before = find()
  const height = before?.offsetHeight ?? 0
  const top = gone?.offsetTop ?? 0
  const old = [...(before?.querySelectorAll<HTMLElement>('.shift') ?? [])]
  const lines = old.length
  const tops = old.filter((line) => line !== gone).map((line) => line.offsetTop)
  redraw()
  const after = find()
  if (still.matches || !before || !after) return
  resize(after, height)
  if (gone) ghost(after, gone, top)
  const now = [...after.children].slice(1)
  // A new line is the last to be drawn; with none left or none before, everything under the heading is new.
  for (const element of gone ? (lines === 1 ? now : []) : lines ? now.slice(-1) : now) if (element !== gone) arrive(element, 'scale(0.8)')
  // The lines under the one removed close the gap.
  if (gone) after.querySelectorAll<HTMLElement>('.shift:not(.ghost)').forEach((line, i) => glide(line, (tops[i] ?? line.offsetTop) - line.offsetTop))
}

/** Springs to where it is now from `by` pixels lower. */
function glide(element: Element, by: number): void {
  if (Math.abs(by) >= 1) move(element, [{ transform: `translateY(${by}px)` }, { transform: 'none' }])
}

/** Opens or closes a part that is folded to zero height, from wherever it is now. */
export function unfold(part: HTMLElement, change: () => void): void {
  const from = part.getBoundingClientRect().height
  for (const animation of part.getAnimations()) animation.cancel()
  change()
  const to = part.offsetHeight
  if (still.matches || Math.abs(from - to) < 1) return
  const at = (height: number) => ({ height: `${height}px`, gridTemplateRows: '1fr', visibility: 'visible' })
  move(part, [at(from), at(to)])
  if (to > from) part.querySelectorAll('.row').forEach((row, i) => arrive(row, 'translateY(-16px)', i * 45))
}

/** Redraws the names to choose from. The ones that were just chosen or let go give a little. */
export function redrawNames(root: HTMLElement, redraw: () => void): void {
  const names = () => [...root.querySelectorAll<HTMLElement>('.names button')]
  const key = (button: HTMLElement) => `${button.dataset.who} ${button.dataset.name}`
  const before = new Map(names().map((b) => [key(b), { on: b.getAttribute('aria-pressed'), backgroundColor: getComputedStyle(b).backgroundColor, color: getComputedStyle(b).color }]))
  redraw()
  if (still.matches) return
  for (const button of names()) {
    const old = before.get(key(button))
    if (!old || old.on === button.getAttribute('aria-pressed')) continue
    move(button, [{ transform: 'scale(0.86)' }, { transform: 'none' }])
    button.animate([{ backgroundColor: old.backgroundColor, color: old.color }, {}], { duration: 250 })
  }
}

// ---- Lists that open under a field ----

export function openPopup(popup: HTMLElement): void {
  if (!still.matches) move(popup, [{ transform: 'scale(0.7)' }, { transform: 'none' }])
}

/** Fades a list out. One with a new choice stays a moment, so the mark is seen arriving. */
export function closePopup(popup: HTMLElement, chosen: boolean): void {
  if (still.matches) return popup.remove()
  const duration = chosen ? 420 : 160
  popup.animate([{ opacity: 1 }, { opacity: 1, offset: chosen ? 0.6 : 0 }, { opacity: 0 }], { duration, fill: 'forwards' })
  setTimeout(() => popup.remove(), duration)
}

/** Moves the mark of a list to an option. Its front edge gets there first. */
export function markOption(popup: HTMLElement, option: HTMLElement): void {
  let glow = popup.querySelector<HTMLElement>('.glow')
  const from = glow && { top: glow.offsetTop, bottom: popup.clientHeight - glow.offsetTop - glow.offsetHeight }
  if (!glow) {
    glow = document.createElement('div')
    glow.className = 'glow'
    glow.setAttribute('aria-hidden', 'true')
    popup.prepend(glow)
  }
  const to = { top: option.offsetTop, bottom: popup.clientHeight - option.offsetTop - option.offsetHeight }
  Object.assign(glow.style, { top: `${to.top}px`, bottom: `${to.bottom}px` })
  if (!from || still.matches || from.top === to.top) return
  const down = to.top > from.top
  const back: KeyframeAnimationOptions = { duration: MOVE, easing: spring() }
  glow.animate([{ top: `${from.top}px` }, { top: `${to.top}px` }], down ? back : FRONT)
  glow.animate([{ bottom: `${from.bottom}px` }, { bottom: `${to.bottom}px` }], down ? FRONT : back)
}

// ---- Text that rolls ----

interface Piece {
  text: string
  left: number
  top: number
  width: number
  height: number
}

/**
 * Where each digit and each run of other text stands. Measured on screen, so numbers inside Hebrew keep the
 * place that the browser gave them.
 */
function piecesOf(element: HTMLElement): Piece[] {
  const box = element.getBoundingClientRect()
  const pieces: Piece[] = []
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const { 0: text, index } of node.textContent!.matchAll(/\d|[^\d\s]+/g)) {
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + text.length)
      const { left, top, width, height } = range.getBoundingClientRect()
      pieces.push({ text, left: left - box.left, top: top - box.top, width, height })
    }
  }
  return pieces
}

/** Rolls the pieces that changed, over the real text, which is there all along for screen readers. */
function roll(element: HTMLElement, before: Piece[]): void {
  const now = piecesOf(element)
  const same = (a: Piece, b: Piece) => a.text === b.text && Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1
  const gone = before.filter((a) => !now.some((b) => same(a, b)))
  const fresh = now.filter((b) => !before.some((a) => same(a, b)))
  if (!gone.length && !fresh.length) return
  const { color } = getComputedStyle(element)
  const slots: HTMLElement[] = []
  const put = (piece: Piece): HTMLElement => {
    const slot = document.createElement('span')
    const text = document.createElement('i')
    slot.className = 'piece'
    slot.setAttribute('aria-hidden', 'true')
    text.dataset.text = piece.text
    Object.assign(slot.style, { color, left: `${piece.left}px`, top: `${piece.top}px`, width: `${piece.width}px`, height: `${piece.height}px`, lineHeight: `${piece.height}px` })
    slot.append(text)
    slots.push(slot)
    return text
  }
  const turns: Animation[] = []
  const wait = (piece: Piece) => Math.min(piece.left * 0.4, 120)
  element.classList.add('rolling')
  for (const piece of now) {
    const text = put(piece)
    if (fresh.includes(piece)) turns.push(move(text, [{ transform: 'translateY(105%)' }, { transform: 'none' }], wait(piece)))
  }
  for (const piece of gone) {
    turns.push(put(piece).animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-105%)', opacity: 0 }], { duration: 300, delay: wait(piece), easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'both' }))
  }
  element.append(...slots)
  void Promise.allSettled(turns.map((turn) => turn.finished)).then(() => {
    for (const slot of slots) slot.remove()
    element.classList.remove('rolling')
  })
}

// ---- The main screen ----

interface Bar {
  element: HTMLElement
  start: number
  end: number
}

/** The bars of each track in the week by colour, placed in percent of it from both ends. */
function barsOf(root: HTMLElement): Map<string, Map<string, Bar[]>> {
  const rtl = document.documentElement.dir === 'rtl'
  return new Map([...root.querySelectorAll<HTMLElement>('[data-track]')].map((track) => {
    const box = track.getBoundingClientRect()
    const kinds = new Map<string, Bar[]>()
    for (const element of track.querySelectorAll<HTMLElement>('i:not(.leaving)')) {
      const bar = element.getBoundingClientRect()
      const [left, right] = [bar.left - box.left, box.right - bar.right].map((gap) => (gap / (box.width || 1)) * 100) as [number, number]
      const list = kinds.get(element.className) ?? []
      list.push({ element, start: rtl ? right : left, end: rtl ? left : right })
      kinds.set(element.className, list)
    }
    return [track.dataset.track!, kinds]
  }))
}

const inset = ({ start, end }: { start: number; end: number }): Keyframe => ({ insetInlineStart: `${start}%`, insetInlineEnd: `${end}%` })
/** The point a bar grows from, or shrinks to. */
const middle = ({ start, end }: Bar): Keyframe => inset({ start: (start + 100 - end) / 2, end: 100 - (start + 100 - end) / 2 })

/** Slides each bar from the nearest one of its colour that the same day had before. */
function moveBars(root: HTMLElement, before: ReturnType<typeof barsOf>): void {
  for (const [key, kinds] of barsOf(root)) {
    const track = root.querySelector<HTMLElement>(`[data-track="${key}"]`)!
    const delay = (Number.parseInt(key) || 0) * 22
    const was = before.get(key) ?? new Map<string, Bar[]>()
    for (const kind of new Set([...was.keys(), ...kinds.keys()])) {
      const left = [...(was.get(kind) ?? [])]
      for (const bar of kinds.get(kind) ?? []) {
        const far = (old: Bar) => Math.abs(old.start - bar.start) + Math.abs(old.end - bar.end)
        const old = left.reduce<Bar | undefined>((near, other) => (near && far(near) <= far(other) ? near : other), undefined)
        if (old) left.splice(left.indexOf(old), 1)
        if (!old || far(old) > 0.1) move(bar.element, [old ? inset(old) : middle(bar), inset(bar)], delay)
      }
      for (const { element, ...place } of left) {
        element.classList.add('leaving')
        // Under the hours everyone shares, as it was.
        if (kind === 'both') track.append(element)
        else track.prepend(element)
        const leaving = element.animate([inset(place), middle({ element, ...place })], { duration: 260, delay, easing: 'ease-in', fill: 'both' })
        leaving.finished.catch(() => {}).finally(() => element.remove())
      }
    }
  }
}

const ROLLS = ['.best h1', '.best .when', '.weeks strong', '#minLength-value', '#buffer-value']
const answerOf = (root: HTMLElement) => root.querySelector<HTMLElement>('.columns > div')

/** The rows of the lists under the best time, by what they say. */
const rowsOf = (answer: HTMLElement | null) =>
  new Map([...(answer?.querySelectorAll<HTMLElement>('.options li') ?? [])].map((row) => [row.innerHTML, { row, top: row.offsetTop }]))

/**
 * Redraws the main screen: bars slide, changed digits roll, and the lists make room. With a `field`, that one
 * stays where it was on screen.
 */
export function redrawMain(root: HTMLElement, field: (() => HTMLElement | null) | null, redraw: () => void): void {
  if (still.matches) return keepPlace(field, redraw)
  const answer = answerOf(root)
  const best = answer?.querySelector<HTMLElement>('.best')
  const height = answer?.offsetHeight ?? 0
  const bestHeight = best?.offsetHeight ?? 0
  const texts = ROLLS.map((selector) => {
    const element = root.querySelector<HTMLElement>(selector)
    return element && piecesOf(element)
  })
  const rows = rowsOf(answer)
  const bars = barsOf(root)
  const mark = () => root.querySelector<HTMLElement>('.likings i')
  const markedAt = mark()?.style.insetInlineStart
  const hadHint = !!answer?.querySelector(':scope > .hint')
  const people = [...root.querySelectorAll('.person')].map((card) => card.innerHTML)
  keepPlace(field, redraw)
  const after = answerOf(root)
  if (!answer || !after) return
  moveBars(root, bars)
  const marked = mark()
  if (marked && markedAt && markedAt !== marked.style.insetInlineStart) move(marked, [{ insetInlineStart: markedAt }, { insetInlineStart: marked.style.insetInlineStart }])
  ROLLS.forEach((selector, i) => {
    const element = root.querySelector<HTMLElement>(selector)
    const before = texts[i]
    if (element && before) roll(element, before)
  })
  root.querySelectorAll('.person').forEach((card, i) => {
    if (people[i] !== undefined && people[i] !== card.innerHTML) for (const part of [...card.children].slice(1)) appear(part)
  })
  const bestNow = after.querySelector<HTMLElement>('.best')
  if (!best || !bestNow) {
    if (answer.innerHTML === after.innerHTML) return
    // A different kind of answer. It is there at once, under the old one: fading both would let the page show through.
    after.classList.add('changing')
    ghost(after, answer, 0)
    setTimeout(() => after.classList.remove('changing'), 240)
    return
  }
  const hint = after.querySelector(':scope > .hint')
  if (hint && !hadHint) appear(hint)
  const now = rowsOf(after)
  for (const [text, { row, top }] of rows) {
    if (now.has(text)) continue
    // A list of its own, so the row looks the same outside the one it left.
    const list = document.createElement('ul')
    list.className = 'options'
    list.append(row)
    ghost(after, list, top)
  }
  let fresh = 0
  for (const [text, { row, top }] of now) {
    const old = rows.get(text)
    if (old) glide(row, old.top - top)
    // Once the old rows have mostly gone, or the two would be read as one.
    else arrive(row, 'translateY(-14px)', 120 + fresh++ * 35)
  }
  // Heights push the week down, so not while someone is holding a field in it.
  const beside = Math.abs((after.nextElementSibling?.getBoundingClientRect().top ?? 0) - after.getBoundingClientRect().top) < 1
  if (field && !beside) return
  resize(after, height)
  resize(bestNow, bestHeight)
}

/** Redraws, and scrolls so that the field that changed stays where it was on screen. */
function keepPlace(field: (() => HTMLElement | null) | null, redraw: () => void): void {
  const at = field?.()?.getBoundingClientRect().top
  redraw()
  const now = field?.()?.getBoundingClientRect().top
  if (at !== undefined && now !== undefined) scrollBy({ top: now - at, behavior: 'instant' })
}

/** Changes the note under a shift, and makes room for it softly. */
export function redrawNote(note: HTMLElement, html: string): void {
  if (note.innerHTML === html) return
  const day = note.closest('li')
  const height = day?.offsetHeight ?? 0
  note.innerHTML = html
  if (still.matches || !day) return
  resize(day, height)
  if (html) appear(note)
}

/** Redraws one card of a list, gliding to its new height. Its last part holds what changed. */
export function redrawCard(find: () => HTMLElement | null, redraw: () => void): void {
  const before = find()
  const height = before?.offsetHeight ?? 0
  const old = before?.lastElementChild?.innerHTML
  redraw()
  const after = find()
  if (still.matches || !before || !after) return
  resize(after, height)
  const part = after.lastElementChild
  if (part && part.innerHTML !== old) appear(part)
}
