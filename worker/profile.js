import { accents, defaults } from '../common/profile.js'
import { str, obj, requireValue } from './model.js'

export async function readProfile(db) {
  const row = await db.prepare("SELECT value FROM orbit_meta WHERE key='profile'").first()
  return { ...defaults, ...(row && JSON.parse(row.value)) }
}
export async function saveProfile(db, data) {
  requireValue(obj(data), 'Check your workspace settings.')
  const p = { ...(await readProfile(db)) }
  for (const [field, max] of Object.entries({
    name: 32,
    displayName: 60,
    timeZone: 80,
    language: 48,
    agentLabel: 40,
    briefingName: 36,
    instructions: 3000,
    briefing: 3000,
    videoInstructions: 3000,
  })) {
    if (!(field in data)) continue
    const multiple = ['instructions', 'briefing', 'videoInstructions'].includes(field)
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
  await db
    .prepare("INSERT OR REPLACE INTO orbit_meta (key,value) VALUES ('profile',?)")
    .bind(JSON.stringify(p))
    .run()
  return p
}
