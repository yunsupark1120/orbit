import { str, obj, requireValue, containsCredential } from './input.js'
import { accents, defaults } from './profile.js'
import { MODULES } from './layout.js'

export const profileLimits = {
  name: 32,
  displayName: 60,
  timeZone: 80,
  language: 48,
  agentLabel: 40,
  briefingName: 36,
  instructions: 3000,
  briefing: 3000,
  videoInstructions: 3000,
}
export const optionalText = ['instructions', 'briefing', 'videoInstructions']
export function normalizeProfile(data, previous = defaults) {
  requireValue(obj(data), 'Check your workspace settings.')
  const p = { ...previous }
  for (const [field, max] of Object.entries(profileLimits)) {
    if (!(field in data)) continue
    const multiple = optionalText.includes(field)
    p[field] = str(data[field], field, max, !multiple)
    requireValue(multiple || !/[\p{Cc}\p{Cf}]/u.test(p[field]), 'Use plain text for workspace labels.')
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: p.timeZone }).format()
  } catch {
    requireValue(false, 'Choose a valid IANA time zone.')
  }
  if ('accent' in data) {
    requireValue(
      typeof data.accent === 'string' && Object.hasOwn(accents, data.accent),
      'Choose an available color.',
    )
    p.accent = data.accent
  }
  if ('topics' in data) {
    requireValue(Array.isArray(data.topics) && data.topics.length <= 20, 'Choose up to 20 topics.')
    p.topics = [...new Set(data.topics.map((t) => str(t, 'Topic', 36, true)))]
  }
  requireValue(
    !Object.values(p).flat().some(containsCredential),
    'Remove credentials from the workspace profile. Connected agents can read these preferences.',
  )
  return p
}

export function normalizeLayout(data) {
  requireValue(obj(data), 'Choose which modules to display.')
  for (const page of ['dashboard', 'feed']) {
    const list = data[page]
    requireValue(
      Array.isArray(list) &&
        list.length <= Object.keys(MODULES).length &&
        new Set(list).size === list.length &&
        list.every((key) => typeof key === 'string' && Object.hasOwn(MODULES, key)),
      'Choose valid modules without duplicates.',
    )
  }
  return { dashboard: data.dashboard, feed: data.feed }
}
