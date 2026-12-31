// The feed is owner-only. Keep the login gateway in control on every launch.
// No cached HTML, posts, videos, credentials or offline writes.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.mode !== 'navigate') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.method === 'POST' && url.pathname === '/receive') {
    event.respondWith(receiveDraft(request).catch(offline))
    return
  }
  if (request.method !== 'GET' || url.pathname !== '/') return
  // Forward HTTP errors and sign-in redirects intact. Only a disconnected
  // navigation gets this self-contained page, which includes no user data.
  event.respondWith(fetch(request).catch(offline))
})

// An installed Share target receives an OS navigation. Keep the shared text
// in this single navigation. The only network request is for the signed-in
// shell, with no draft in its URL, headers, request body or offline cache.
async function receiveDraft(request) {
  const fallback = () => Response.redirect(self.location.origin + '/#capture', 303)
  if (
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    Number(request.headers.get('content-length')) > 160000
  )
    return fallback()
  const form = await request.formData().catch(() => null)
  if (!form) return fallback()
  const draft = {}
  for (const key of ['title', 'text', 'url']) {
    const value = form.get(key)
    if (typeof value === 'string') draft[key] = value.slice(0, 16000)
  }
  const res = await fetch(self.location.origin + '/', {
    credentials: 'include',
    cache: 'no-store',
    redirect: 'manual',
  })
  if (!res.ok || res.redirected || !res.headers.get('content-type')?.includes('text/html'))
    return fallback()
  const html = await res.text()
  if (!html.includes('<head>') || !html.includes('name="application-name" content="Orbit"'))
    return fallback()
  const headers = new Headers(res.headers)
  for (const name of ['content-length', 'content-encoding', 'etag', 'last-modified'])
    headers.delete(name)
  headers.set('cache-control', 'private, no-store')
  const meta = '<meta name="orbit-share" content="' + encodeURIComponent(JSON.stringify(draft)) + '">'
  return new Response(html.replace('<head>', '<head>' + meta), { headers })
}

function offline() {
  return new Response(
    `<!doctype html>
    <html lang="en"><head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
      <meta name="theme-color" content="#fff">
      <title>Orbit is offline</title>
      <style>
        body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:#fff;color:#19191f;font:16px/1.55 system-ui,sans-serif}
        main{max-width:22rem;text-align:center;padding:28px}svg{width:64px;height:64px}
        h1{margin:12px 0 6px;font-size:1.65rem;letter-spacing:-.04em}
        p{margin:0 0 24px;color:#5e5f6b}
        button{font:inherit;cursor:pointer;border:0;background:#6649e6;color:#fff;padding:12px 25px;border-radius:14px;font-weight:650}
      </style>
    </head><body><main>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="16" fill="#6850e9"/>
        <ellipse cx="24" cy="24" rx="23" ry="8" transform="rotate(-36 24 24)" stroke="white" stroke-width="3" fill="none"/>
        <ellipse cx="24" cy="24" rx="24" ry="8.5" transform="rotate(-36 24 24)" stroke="#6850e9" stroke-width="2.5" fill="none"/>
        <circle cx="40" cy="8" r="4.4" fill="#6953ef" stroke="white" stroke-width="1.4"/>
      </svg>
      <h1>Orbit is offline</h1>
      <p>Reconnect to the internet to open your private feed.</p>
      <form method="get" action="/"><button>Try again</button></form>
    </main></body></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'",
      },
    },
  )
}

// Browsers decrypt authenticated Web Push payloads before dispatch.
self.addEventListener('push', (event) => {
  let item
  try {
    item = event.data?.json()
  } catch {}
  const valid = typeof item?.title === 'string' && item.title && typeof item.body === 'string'
  const target =
    valid &&
    /^(?:(?:post|ask|project|comments|jobs)\/[a-zA-Z0-9_-]+|dates|usage|storage|conversations|messages)$/.test(
      item.target,
    )
      ? item.target
      : 'notifications'
  event.waitUntil(
    self.registration.showNotification(valid ? item.title : 'Orbit', {
      body: valid ? item.body : 'Open your private inbox to check notifications.',
      data: { target, id: valid ? item.id : null },
      icon: '/icons/orbit-192.png',
      silent: false,
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { target = 'notifications', id } = event.notification.data || {}
  event.waitUntil(
    (async () => {
      if (id)
        event.waitUntil(
          fetch('/api/alerts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'read', id }),
            redirect: 'error',
          }).catch(() => {}),
        )
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = windows.find(
        (w) => new URL(w.url).origin === self.location.origin && new URL(w.url).pathname === '/',
      )
      if (!win) return self.clients.openWindow(self.location.origin + '/#' + target)
      win.postMessage({ type: 'orbit-open-inbox', target })
      return win.focus()
    })(),
  )
})
