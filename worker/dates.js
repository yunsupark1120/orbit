import { getId, str, requireValue, makeId, dateValue, projectById, postById } from './model.js'

function fromRow(r) {
  return {
    id: r.id,
    title: r.title,
    day: r.day,
    clock: r.clock,
    projectId: r.project_id,
    postId: r.post_id,
    done: !!r.done,
    updated: r.updated,
    version: r.version,
  }
}
export async function listDates(db) {
  const r = await db
    .prepare("SELECT * FROM orbit_dates ORDER BY done, day, COALESCE(NULLIF(clock,''), '23:59'), title")
    .all()
  return r.results.map(fromRow)
}
export async function saveDate(db, id, data) {
  const title = str(data.title, 'Title', 110, true)
  const day = dateValue(data.day)
  const clock = str(data.clock, 'Time', 5)
  requireValue(!clock || /^([01]\d|2[0-3]):[0-5]\d$/.test(clock), 'Use a time in HH:MM.')
  const projectId = data.projectId ? getId(data.projectId) : ''
  const postId = data.postId ? getId(data.postId) : ''
  if (projectId) await projectById(db, projectId)
  if (postId) await postById(db, postId, false)
  const args = [title, day, clock, projectId, postId, Number(data.done === true), Date.now()]
  if (id) {
    const row = await db
      .prepare(
        'UPDATE orbit_dates SET title=?,day=?,clock=?,project_id=?,post_id=?,done=?,updated=?,version=version+1 WHERE id=? AND version=? RETURNING *',
      )
      .bind(...args, getId(id), Number(data.version) || 0)
      .first()
    requireValue(row, 'This date changed. Reload it before editing.', 409)
    return fromRow(row)
  }
  id = data.requestId ? getId(data.requestId) : makeId()
  await db
    .prepare(
      'INSERT INTO orbit_dates (title,day,clock,project_id,post_id,done,updated,id) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
    )
    .bind(...args, id)
    .run()
  const row = await db.prepare('SELECT * FROM orbit_dates WHERE id=?').bind(id).first()
  requireValue(
    row &&
      row.title === title &&
      row.day === day &&
      row.clock === clock &&
      row.project_id === projectId &&
      row.post_id === postId &&
      row.done === args[5],
    'This date already exists with different details.',
    409,
  )
  return fromRow(row)
}
export async function removeDate(db, id, version) {
  const r = await db
    .prepare('DELETE FROM orbit_dates WHERE id=? AND version=?')
    .bind(getId(id), Number(version) || 0)
    .run()
  requireValue(r.meta.changes, 'This date changed. Reload it before removing.', 409)
  return { removedDate: id }
}
