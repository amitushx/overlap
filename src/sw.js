// Keeps Overlap on the device, so it opens without a connection. The build copies this to sw.js
// and fills in what to keep (see vite.config.ts).
/** The app's files, each with a hash of its contents. */
const FILES = __FILES__
const APP = 'overlap-app-__APP__'
/** The screenshot reader is large, so each of its files is kept once it has been used. */
const READER = 'overlap-reader-__READER__'

const scope = new URL(self.registration.scope)

self.addEventListener('install', (event) => {
  // The hashes keep a half-published version from being stored as if it were complete.
  const requests = Object.entries(FILES).map(([path, integrity]) => new Request(path, { integrity, cache: 'reload' }))
  event.waitUntil(
    caches.open(APP)
      .then((cache) => cache.addAll(requests))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Other sites on this address have caches of their own.
      .then((names) => names.filter((name) => name.startsWith('overlap-') && name !== APP && name !== READER))
      .then((old) => Promise.all(old.map((name) => caches.delete(name))))
      // Take over at once, so the reader is kept from the very first screenshot.
      .then(() => self.clients.claim()),
  )
})

async function fromApp(path, request) {
  const cache = await caches.open(APP)
  return (await cache.match(path)) ?? fetch(request)
}

async function fromReader(event) {
  const cache = await caches.open(READER)
  const kept = await cache.match(event.request.url)
  if (kept) return kept
  const response = await fetch(event.request.url, { cache: 'no-cache' })
  // A full device only means downloading it again next time.
  if (response.status === 200) event.waitUntil(cache.put(event.request.url, response.clone()).catch(() => {}))
  return response
}

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request
  const { origin, pathname } = new URL(url)
  if (method !== 'GET' || origin !== scope.origin || !pathname.startsWith(scope.pathname)) return
  const path = `./${pathname.slice(scope.pathname.length)}`.replace(/^\.\/index\.html$/, './')
  if (path.startsWith('./ocr/')) event.respondWith(fromReader(event))
  else if (path in FILES) event.respondWith(fromApp(path, event.request))
})
