/** Pulling the page down to refresh it. The two halves of the logo slide together above it. */

/** How far the page comes down while it checks, and how far it has to be pulled for that. */
export const HOLD = 72
const FARTHEST = 130
/** How far apart the halves are at first, in pixels. Together they overlap by 16. */
const APART = 30
/** One time the halves part and meet. The same as `part` in style.css. */
const BEAT = 950
/** How long the result can be read. */
const READ = 1300

/** How far the page follows a finger that moved this far down: less and less. */
export const follow = (moved: number) => (moved <= 0 ? 0 : FARTHEST * (1 - Math.exp(-moved / 150)))
/** How far apart the halves are when the page is this far down. */
export const apart = (down: number) => APART * (1 - Math.min(1, down / HOLD))
/** The next moment the halves are together, so the result doesn't make them jump. */
export const untilTogether = (waited: number) => Math.max(1, Math.ceil(waited / BEAT)) * BEAT - waited

/** Whether the page the app now opens with runs this script. Every build names its script differently. */
export const runs = (page: string, script: string) => page.includes(script.split('/').at(-1)!)

export interface Outcome {
  text: string
  /** The halves stay together, with a check mark. */
  good: boolean
}

interface Pulling {
  /** Whether the page can be pulled now. */
  ready: () => boolean
  /** Said to screen readers while checking, and shown to those who asked for less motion. */
  checking: () => string
  /** Null when there is nothing to say. Never settles when the page is about to reload. */
  refresh: () => Promise<Outcome | null>
}

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/** Returns a function that shows an outcome without anyone pulling. */
export function startPull(page: HTMLElement, mark: HTMLElement, { ready, checking, refresh }: Pulling): (outcome: Outcome) => Promise<void> {
  const status = mark.querySelector('p')!
  let busy = false
  /** Where the finger went down, until it is known to be pulling. */
  let start: { x: number; y: number } | null = null
  let pulling = false
  let down = 0

  function place(to: number): void {
    down = to
    page.style.transform = to ? `translateY(${to}px)` : ''
    mark.style.setProperty('--down', `${to}px`)
    mark.style.setProperty('--apart', `${apart(to)}px`)
  }

  /** From here on it moves by itself. */
  function release(to: number): void {
    for (const part of [page, mark]) part.classList.add('released')
    // Browsers need to have seen where it was, or it would jump.
    void page.offsetHeight
    place(to)
  }

  async function show({ text, good }: Outcome): Promise<void> {
    mark.classList.remove('checking')
    mark.classList.add('said')
    mark.classList.toggle('good', good)
    status.textContent = text
    if (!good) mark.style.setProperty('--apart', '13px')
    await wait(READ)
  }

  async function leave(): Promise<void> {
    release(0)
    await wait(620)
    for (const part of [page, mark]) part.classList.remove('released')
    mark.classList.remove('checking', 'said', 'good')
    status.textContent = ''
    busy = false
  }

  async function check(): Promise<void> {
    busy = true
    release(HOLD)
    mark.classList.add('checking')
    status.textContent = checking()
    const from = performance.now()
    const outcome = await refresh()
    await wait(untilTogether(performance.now() - from))
    if (outcome) await show(outcome)
    await leave()
  }

  document.addEventListener('touchstart', (event) => {
    if (pulling) return
    const [touch] = event.touches
    start = !busy && event.touches.length === 1 && touch && scrollY <= 0 && ready() ? { x: touch.clientX, y: touch.clientY } : null
  }, { passive: true })

  // Always there, since Safari ignores one that is added after the finger went down.
  document.addEventListener('touchmove', (event) => {
    if (!start) return
    const touch = event.touches[0]!
    const [across, moved] = [touch.clientX - start.x, touch.clientY - start.y]
    if (!pulling) {
      if (!across && !moved) return
      // Sideways, up, or already scrolling: it isn't ours.
      if (moved <= Math.abs(across) || event.touches.length > 1 || !event.cancelable) return void (start = null)
      pulling = true
    }
    if (event.cancelable) event.preventDefault()
    place(follow(moved))
  }, { passive: false })

  function end(go: boolean): void {
    start = null
    if (!pulling) return
    pulling = false
    if (go && down >= HOLD) void check()
    else {
      busy = true
      void leave()
    }
  }
  document.addEventListener('touchend', () => end(true))
  document.addEventListener('touchcancel', () => end(false))

  return async (outcome) => {
    if (busy || pulling) return
    busy = true
    release(HOLD)
    await show(outcome)
    await leave()
  }
}
