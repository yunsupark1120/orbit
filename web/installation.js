// Listen before the first feed request. Chrome can send its one-use event
// before the settings dialog opens, and only a user gesture can consume it.
export function installation(win) {
  const standalone = win.matchMedia?.('(display-mode: standalone)')
  const listeners = new Set()
  let state = standalone?.matches || win.navigator.standalone ? 'installed' : 'manual'
  let offer

  function change(next) {
    state = next
    listeners.forEach((notify) => notify())
  }
  function installed() {
    offer = null
    change('installed')
  }
  win.addEventListener('appinstalled', installed)
  standalone?.addEventListener?.('change', (e) => {
    if (e.matches) installed()
  })
  win.addEventListener('beforeinstallprompt', (e) => {
    if (state === 'installed' || typeof e.prompt !== 'function') return
    e.preventDefault()
    offer = e
    change('ready')
  })
  if (win.isSecureContext && win.top === win && win.navigator.serviceWorker?.register) {
    win.navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // Some browsers restrict service workers. The browser menu may still work.
      if (state === 'manual') change('restricted')
    })
  }
  return {
    snapshot: () => state,
    subscribe(notify) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    async prompt() {
      if (state !== 'ready' || !offer) return
      const current = offer
      offer = null
      change('prompting')
      try {
        const result = await current.prompt()
        const choice = result?.outcome ? result : await current.userChoice
        // appinstalled can fire before the choice resolves.
        if (state === 'prompting') change(choice?.outcome === 'accepted' ? 'accepted' : 'dismissed')
      } catch {
        if (state === 'prompting') change('failed')
      }
    },
  }
}
