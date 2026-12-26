// FlightDeck Aerial service worker: keeps the app shell on the device so it opens offline.
const CACHE = 'flightdeck-aerial-shell-v1'
const BASE = new URL('./', self.location.href).pathname
const SHELL = [BASE, BASE + 'manifest.webmanifest', BASE + 'favicon.svg', BASE + 'icon-192.png', BASE + 'icon-512.png']

async function cachePageAndAssets(request, response) {
  const cache = await caches.open(CACHE)
  await cache.put(request, response.clone())
  const html = await response.text()
  const assets = Array.from(html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]*)"/g), (m) => m[1])
  await Promise.all([...new Set(assets)].map((u) => cache.add(u).catch(() => undefined)))
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(SHELL).catch(() => undefined)
    try {
      const response = await fetch(BASE, { cache: 'reload' })
      if (response.ok) await cachePageAndAssets(BASE, response)
    } catch {}
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return // weather, postcodes and Convex always go to the network
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        const type = response.headers.get("content-type") || ""
        // Only keep HTML app pages as the offline shell, so opening a PDF guide does not replace the home page.
        if (response.ok && type.includes("text/html") && !url.pathname.includes("/guides/")) {
          const cache = await caches.open(CACHE)
          cache.put(BASE, response.clone())
        }
        return response
      } catch {
        const cached = (await caches.match(BASE)) || (await caches.match(request))
        return cached || Response.error()
      }
    })())
    return
  }
  event.respondWith((async () => {
    const cached = await caches.match(request)
    if (cached) return cached
    try {
      const response = await fetch(request)
      if (response.ok) {
        const cache = await caches.open(CACHE)
        cache.put(request, response.clone())
      }
      return response
    } catch {
      return Response.error()
    }
  })())
})
