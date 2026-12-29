import { defaults } from '../common/profile.js'
import { normalizeProfile } from '../common/workspace.js'

export async function readProfile(db) {
  const row = await db.prepare("SELECT value FROM orbit_meta WHERE key='profile'").first()
  return { ...defaults, ...(row && JSON.parse(row.value)) }
}
export async function saveProfile(db, data) {
  const p = normalizeProfile(data, await readProfile(db))
  await db
    .prepare("INSERT OR REPLACE INTO orbit_meta (key,value) VALUES ('profile',?)")
    .bind(JSON.stringify(p))
    .run()
  return p
}
