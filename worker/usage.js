import { str, requireValue } from './model.js'
export const usageGuide = {
  purpose:
    'Report real observations from a source you are authorized to use. Never send login details, access tokens or session files.',
  rules:
    'Use the original observedAt with a UTC offset and an optional future resetAt. Counts may be percentages or any unit. Each connection owns a separate series for each name. An old reading cannot replace a newer one.',
  example: {
    name: 'Build minutes',
    unit: 'minutes',
    remaining: 320,
    allowance: 500,
    observedAt: '2025-03-17T17:40:00Z',
  },
}
export const stamp = (value) => {
  requireValue(
    typeof value === 'string' &&
      value.length <= 40 &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value) &&
      Number.isFinite(Date.parse(value)),
    'Use an ISO 8601 time including its UTC offset.',
  )
  return Date.parse(value)
}
const map = (r) => ({
  name: r.name,
  unit: r.unit,
  remaining: r.remaining,
  allowance: r.allowance,
  observedAt: new Date(r.observed).toISOString(),
  resetAt: r.resets ? new Date(r.resets).toISOString() : null,
  reporter: r.name_of_agent || 'You',
})
export async function readUsage(db, privateFields = true) {
  const rows = await db
    .prepare(
      'SELECT u.*,a.name AS name_of_agent FROM orbit_usage u LEFT JOIN agents a ON u.owner=a.id ORDER BY observed DESC,name',
    )
    .all()
  return {
    counters: rows.results.map((r) => ({ ...map(r), ...(privateFields ? { owner: r.owner } : {}) })),
  }
}
export async function recordUsage(db, args, agent) {
  const owner = agent?.id || 'owner'
  const name = str(args.name, 'Counter name', 60, true),
    unit = str(args.unit, 'Unit', 24, true)
  const { remaining, allowance } = args
  requireValue(
    Number.isFinite(remaining) &&
      Number.isFinite(allowance) &&
      allowance > 0 &&
      allowance <= 1e15 &&
      remaining >= 0 &&
      remaining <= allowance,
    'Remaining must be between zero and the total allowance.',
  )
  const observed = stamp(args.observedAt),
    resets = args.resetAt ? stamp(args.resetAt) : null
  requireValue(
    observed <= Date.now() + 300000 && observed > 0 && (!resets || resets > observed),
    'Check the observation and reset times.',
  )
  const saved = await db
    .prepare(
      'INSERT INTO orbit_usage (owner,name,remaining,allowance,unit,resets,observed) VALUES (?,?,?,?,?,?,?) ON CONFLICT(owner,name) DO UPDATE SET remaining=excluded.remaining, allowance=excluded.allowance, unit=excluded.unit,resets=excluded.resets,observed=excluded.observed WHERE excluded.observed>orbit_usage.observed OR (excluded.observed=orbit_usage.observed AND excluded.remaining=orbit_usage.remaining AND excluded.allowance=orbit_usage.allowance AND excluded.unit=orbit_usage.unit AND excluded.resets IS orbit_usage.resets)',
    )
    .bind(owner, name, remaining, allowance, unit, resets, observed)
    .run()
  requireValue(
    saved.meta.changes,
    'A different reading at this time or a newer reading already exists.',
    409,
  )
  return readUsage(db, !agent)
}
export async function removeUsage(db, args, agent) {
  const owner = agent?.id || str(args.owner || 'owner', 'Reporter', 80, true)
  const result = await db
    .prepare('DELETE FROM orbit_usage WHERE owner=? AND name=? AND observed=?')
    .bind(owner, str(args.name, 'Counter name', 60, true), stamp(args.observedAt))
    .run()
  requireValue(result.meta.changes, 'The reading changed or belongs to another connection.', 409)
  return readUsage(db, !agent)
}
