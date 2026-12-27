/** Opening without a connection. The files themselves are kept by `sw.js`. */

import { runs } from './pull.ts'

/** Where the screenshot reader's files are. */
export const ocrPath = new URL('ocr/', document.baseURI).href

export function keepOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  // Without it the app still works, only not offline.
  navigator.serviceWorker.register('./sw.js').catch((error) => console.warn(error))
}

/** Whether screenshots in this language can be read with what's already on the device. */
export async function readerKept(language: 'heb' | 'eng'): Promise<boolean> {
  if (!('caches' in window)) return false
  const kept = async (...files: string[]) => {
    const found = await Promise.all(files.map((file) => caches.match(ocrPath + file)))
    return found.some(Boolean)
  }
  // Each browser uses one of the three engines.
  const engines = ['', '-simd', '-relaxedsimd'].map((kind) => `tesseract-core${kind}-lstm.wasm.js`)
  const parts = await Promise.all([kept('worker.min.js'), kept(`${language}.traineddata.gz`), kept(...engines)])
  return parts.every(Boolean)
}

/** Waits for a new version that is on its way. */
const arrived = (worker: ServiceWorker) =>
  new Promise<void>((resolve, reject) => {
    const look = () => {
      if (worker.state === 'activated') resolve()
      else if (worker.state === 'redundant') reject(new Error('The new version could not be kept.'))
    }
    worker.addEventListener('statechange', look)
    look()
  })

/** Looks for a new version and gets it ready, for the page to open again. Fails without a connection. */
export async function findUpdate(): Promise<'current' | 'new'> {
  if (!import.meta.env.PROD) return 'current'
  if (!navigator.onLine) throw new Error('No connection.')
  const look = async () => {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.update()
    if (registration?.installing) await arrived(registration.installing)
    // It may also have come by itself while this page was open.
    const response = await fetch('./', { cache: 'no-cache' })
    if (!response.ok) throw new Error(`The page answered ${response.status}.`)
    return runs(await response.text(), import.meta.url) ? 'current' : 'new'
  }
  const tooLong = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No answer.')), 15_000))
  return Promise.race([look(), tooLong])
}
