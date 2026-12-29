// Accept text and a web address from an installed app's share target.
// Return a reviewable draft only. Never visit a received URL automatically.
export function sharedMaterial({ title = '', text = '', url = '' } = {}) {
  let address = '',
    changed = false
  const clean = (raw) => {
    try {
      const u = new URL(raw)
      if (u.protocol !== 'https:' || u.username || u.password) {
        changed = true
        return ''
      }
      for (const key of [...u.searchParams.keys()]) {
        if (/^(?:utm_.*|gclid|fbclid|igsh|igshid|si|ref_src)$/i.test(key)) u.searchParams.delete(key)
        else if (
          /token|access[_-]?key|signature|auth|passw|session|secret|^key$|^sig$|^code$|^x-amz-/i.test(
            key,
          )
        ) {
          changed = true
          u.searchParams.delete(key)
        }
      }
      if (/token|secret|access[_-]?key|auth|password/i.test(u.hash)) {
        changed = true
        u.hash = ''
      }
      if (u.href.length > 1250) {
        changed = true
        return ''
      }
      return u.href
    } catch {
      changed = true
      return ''
    }
  }
  if (url.trim()) address = clean(url.trim())
  const process = (s) =>
    s
      .replace(/https?:\/\/[^\s<>"']+/gi, (match) => {
        const trimmed = match.replace(/[.,;!?]+$/, '')
        const safe = clean(trimmed)
        if (!safe) return ''
        if (!address) address = safe
        return safe === address ? '' : safe
      })
      .trim()
  const label = process(title.replace(/\s+/gu, ' '))
  const body = process(text)
  const fallback = address ? new URL(address).hostname.replace(/^www\./, '') : ''
  return {
    url: address,
    body: body.slice(0, 15000),
    title: (label || body.split('\n')[0] || fallback).slice(0, 110),
    warning: changed
      ? 'A long, unsupported or sensitive link was removed or shortened. Check these fields before saving.'
      : body.length > 15000
        ? 'Only the first 15,000 characters fit here. Check the notes before saving.'
        : '',
    blank: !address && !body && !label,
  }
}

export function receiveShare(win) {
  if (win.location.pathname !== '/receive') return null
  const element = win.document.querySelector('meta[name="orbit-share"]')
  const raw = element?.getAttribute('content')
  element?.remove()
  win.history.replaceState(null, '', '/#library')
  try {
    return raw ? sharedMaterial(JSON.parse(decodeURIComponent(raw))) : { blank: true }
  } catch {
    return { blank: true }
  }
}
