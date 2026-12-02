/// <reference lib="webworker" />
// The app's service worker: keeps the app working offline (precached build files) and adds the
// "cross-origin isolation" headers GitHub Pages can't send. Those headers let on-device listening
// (src/lib/moonshine.ts) use WebAssembly threads.
import { cleanupOutdatedCaches, matchPrecache, precache } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> }

precache(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// New versions take over right away (the app reloads itself onto them).
void self.skipWaiting()
clientsClaim()

const LIB_CACHE = 'ls-moonshine-lib'
const scope = new URL(self.registration.scope)

/**
 * The listening worker's own security policy. Its WebAssembly glue builds a few functions at run time
 * (eval), which the page itself never allows; the worker may only load this site's files and fetch
 * Moonshine's models.
 */
const WORKER_CSP = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' https://download.moonshine.ai; worker-src 'self'"

/** The same response with the isolation headers added (and the worker policy for the listening files). */
function isolate(res: Response, worker = false): Response {
  if (res.status === 0 || res.type === 'opaque' || res.type === 'opaqueredirect') return res
  const headers = new Headers(res.headers)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  if (worker) headers.set('Content-Security-Policy', WORKER_CSP)
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  if (req.mode === 'navigate') {
    // Every page of the app is the same single page.
    return isolate((await matchPrecache('index.html')) ?? (await fetch(req)))
  }
  const hit = await matchPrecache(req)
  if (hit) return isolate(hit)
  if (url.pathname.startsWith(`${scope.pathname}moonshine/`)) {
    // The listening library (13 MB): saved on first use, so it works offline afterwards.
    const cache = await caches.open(LIB_CACHE)
    const saved = await cache.match(req)
    if (saved) return isolate(saved, true)
    const res = await fetch(req)
    if (res.ok) {
      await cache.put(req, res.clone())
      // The library lives under moonshine/<version>/: a new version replaces the old copy.
      const dir = url.pathname.slice(0, url.pathname.indexOf('/', `${scope.pathname}moonshine/`.length) + 1)
      for (const old of await cache.keys()) if (!new URL(old.url).pathname.startsWith(dir)) await cache.delete(old)
    }
    return isolate(res, true)
  }
  return isolate(await fetch(req))
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // Only this app's own files; Supabase and model downloads go straight to the network.
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  event.respondWith(handle(req))
})
