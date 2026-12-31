// The connection id, never the editable byline, identifies the author. An
// inactive grant cannot inherit work from a previous grant of the same name.
import { requireValue } from './model.js'

export async function directory(db) {
  const now = Date.now()
  const { results } = await db
    .prepare(
      `SELECT id,name FROM agents WHERE revoked IS NULL
     AND (expires IS NULL OR expires>? OR (refresh IS NOT NULL AND refresh_expires>?))
     AND EXISTS (SELECT 1 FROM json_each(scopes) WHERE value='discuss')
     ORDER BY created,id`,
    )
    .bind(now, now)
    .all()
  return results.map(({ id, name }) => ({ id, name, room: true }))
}

export function memberForPost(row, members) {
  return members.find((m) => m.id === row.dedup.split(':')[0])
}

export function selectMember(members, principal) {
  const member = members.find((m) => m.id === principal?.id)
  requireValue(principal?.kind === 'agent' && member, 'Use a connection with discussion access.', 403)
  return member
}

export function availability(db, members) {
  return new Map(members.map((m) => [m.id, m]))
}

export const reportIdentity = "substr(p.dedup,1,instr(p.dedup,':')-1)"
export const reportKeys = (m) => [m.id]
