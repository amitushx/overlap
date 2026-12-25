/** Opening without a connection. The files themselves are kept by `sw.js`. */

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
