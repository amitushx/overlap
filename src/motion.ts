/** Softens what drawing again would otherwise swap at once. */

const still = matchMedia('(prefers-reduced-motion: reduce)')
const spring = () => getComputedStyle(document.documentElement).getPropertyValue('--spring') || 'ease-out'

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

/** Glides from one height to the next, hiding what sticks out on the way. */
function resize(element: HTMLElement, from: number): void {
  const to = element.offsetHeight
  if (from !== to) element.animate([{ height: `${from}px`, overflowY: 'clip' }, { height: `${to}px`, overflowY: 'clip' }], { duration: 500, easing: spring() })
}

/** Redraws a day whose shifts changed. `gone` is the line being removed, if any. */
export function redrawDay(find: () => HTMLElement | null, redraw: () => void, gone: HTMLElement | null): void {
  const before = find()
  const height = before?.offsetHeight ?? 0
  const top = gone?.offsetTop ?? 0
  const lines = before?.querySelectorAll('.shift').length ?? 0
  redraw()
  const after = find()
  if (still.matches || !before || !after) return
  resize(after, height)
  if (gone) ghost(after, gone, top)
  const now = [...after.children].slice(1)
  // A new line is the last to be drawn; with none left or none before, everything under the heading is new.
  for (const element of gone ? (lines === 1 ? now : []) : lines ? now.slice(-1) : now) if (element !== gone) appear(element)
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

/** Redraws the page with a new answer, keeping the field that changed it where it was on screen. */
export function redrawAnswer(find: () => HTMLElement | null, field: () => HTMLElement | null, redraw: () => void): void {
  const before = find()
  const at = field()?.getBoundingClientRect().top ?? 0
  redraw()
  scrollBy({ top: (field()?.getBoundingClientRect().top ?? at) - at, behavior: 'instant' })
  const after = find()
  if (still.matches || !before || !after || before.innerHTML === after.innerHTML) return
  // The new answer is there at once, under the old one: fading both would let the page show through.
  after.classList.add('changing')
  ghost(after, before, 0)
  setTimeout(() => after.classList.remove('changing'), 240)
}
