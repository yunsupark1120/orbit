import { getId, makeId, obj, requireValue, str, validSource } from './model.js'
import { stamp } from './usage.js'
import { SITE } from './guide.js'

const panel = (row) => ({
  ...JSON.parse(row.payload),
  id: row.id,
  key: row.slug,
  agent: row.name,
  version: row.version,
  observedAt: new Date(row.observed).toISOString(),
  hidden: !!row.hidden,
  disconnected: !!row.revoked || (row.refresh_expires !== null && row.refresh_expires <= Date.now()),
})
export async function listPanels(db, agent) {
  const query =
    'SELECT p.*,a.name,a.revoked,a.refresh_expires FROM orbit_panels p JOIN agents a ON p.agent=a.id'
  const rows = await db
    .prepare(query + (agent ? ' WHERE p.agent=?' : '') + ' ORDER BY p.observed DESC,p.id')
    .bind(...(agent ? [agent.id] : []))
    .all()
  return { panels: rows.results.map(panel) }
}
export async function reportPanel(db, input, { principal }) {
  const key = getId(input.key),
    observed = stamp(input.observedAt)
  requireValue(observed > 0 && observed <= Date.now() + 300000, 'Use the time the data was observed.')
  const data = {
    title: str(input.title, 'Title', 64, true),
    summary: str(input.summary, 'Summary', 480, true),
  }
  if (input.source) {
    data.source = validSource(input.source)
    const url = new URL(data.source)
    requireValue(!url.search && !url.hash, 'Use a source without query parameters or fragments.')
  }
  if (input.rows) {
    requireValue(
      Array.isArray(input.rows) && input.rows.length <= 6,
      'Use up to six label and value pairs.',
    )
    data.rows = input.rows.map((row) => {
      requireValue(obj(row), 'Use a label and value for every row.')
      return { label: str(row.label, 'Label', 48, true), value: str(row.value, 'Value', 90, true) }
    })
  }
  if (input.staleAfterHours !== undefined) {
    requireValue(
      Number.isInteger(input.staleAfterHours) &&
        input.staleAfterHours > 0 &&
        input.staleAfterHours <= 720,
      'Choose 1–720 hours.',
    )
    data.staleAfterHours = input.staleAfterHours
  }
  const body = JSON.stringify(data)
  // A report can advance a panel, but never change the owner's visibility choice.
  const row = await db
    .prepare(
      `INSERT INTO orbit_panels (id,agent,slug,payload,observed)
 SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM orbit_panels WHERE agent=? AND slug=?)
 OR ((SELECT count(*) FROM orbit_panels WHERE agent=?)<8 AND (SELECT count(*) FROM orbit_panels)<64)
 ON CONFLICT(agent,slug) DO UPDATE SET payload=excluded.payload,observed=excluded.observed,version=orbit_panels.version+1
 WHERE excluded.observed>orbit_panels.observed RETURNING id,version`,
    )
    .bind(makeId(), principal.id, key, body, observed, principal.id, key, principal.id)
    .first()
  const saved =
    row ||
    (await db
      .prepare(
        'SELECT id,version FROM orbit_panels WHERE agent=? AND slug=? AND payload=? AND observed=?',
      )
      .bind(principal.id, key, body, observed)
      .first())
  requireValue(
    saved,
    'A newer or different report already exists, or the panel limit was reached.',
    409,
  )
  return { ...saved, key, updated: !!row, url: SITE + '/#dashboard' }
}
export async function managePanel(db, args, remove) {
  const id = getId(args.id)
  requireValue(Number.isSafeInteger(args.version), 'Include the current panel version.')
  if (!remove) requireValue(typeof args.hidden === 'boolean', 'Choose whether to show this panel.')
  const result = remove
    ? await db.prepare('DELETE FROM orbit_panels WHERE id=? AND version=?').bind(id, args.version).run()
    : await db
        .prepare('UPDATE orbit_panels SET hidden=?,version=version+1 WHERE id=? AND version=?')
        .bind(+args.hidden, id, args.version)
        .run()
  requireValue(result.meta.changes, 'This panel changed. Reload before trying again.', 409)
  return listPanels(db)
}
