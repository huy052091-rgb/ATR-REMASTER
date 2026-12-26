/*
 * Offline support. The build fills in the version and the file list.
 *
 * - The page itself always comes from the network when there is one, so a
 *   deploy shows up on the next visit and never waits behind the cache.
 *   Offline, the policy pages open from the cache, and any other address
 *   opens the app.
 * - Built files have a content hash in their name, so a cached copy is right.
 * - There is no skipWaiting: a new worker takes over, and old files go, only
 *   once every open window is closed. A window that is still mastering songs
 *   keeps the exact files it started with.
 */
const CACHE = 'suno-master-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })))))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((name) => name.startsWith('suno-master-') && name !== CACHE).map((name) => caches.delete(name)))),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () =>
        (await caches.match(request, { ignoreVary: true })) ?? caches.match('./', { ignoreVary: true })),
    )
    return
  }
  event.respondWith(caches.match(request, { ignoreVary: true }).then((cached) => cached ?? fetch(request)))
})
