import { makeId, requireValue, postById } from './model.js'
import { part } from './streams.js'
import { matchesFormat } from './media.js'
export async function watchRoute(db, bucket, req, path, body) {
  if (path === '/api/watch') {
    if (req.method === 'GET')
      return {
        items: (await db.prepare('SELECT * FROM orbit_resume ORDER BY updated DESC').all()).results,
      }
    requireValue(req.method === 'PUT', 'Invalid method')
    const { id, videoId, position } = await body(req)
    const p = await postById(db, id)
    requireValue(
      p.kind === 'video' &&
        p.videoId === videoId &&
        Number.isFinite(position) &&
        position >= 0 &&
        position <= 14400,
      'Invalid video position',
    )
    await db
      .prepare('INSERT OR REPLACE INTO orbit_resume VALUES(?,?,?,?)')
      .bind(id, videoId, position, Date.now())
      .run()
    return { ok: true }
  }
  if (path === '/api/watch/uploads' && req.method === 'POST') {
    const { size, mime } = await body(req),
      id = makeId()
    requireValue(
      ['video/mp4', 'video/webm'].includes(mime) &&
        Number.isSafeInteger(size) &&
        size > 6 * part &&
        size <= 128 * part,
      'Use MP4 or WebM up to 1 GB',
    )
    await db
      .prepare('INSERT INTO orbit_streams(id,size,mime,created,touched) VALUES(?,?,?,?,?)')
      .bind(id, size, mime, Date.now(), Date.now())
      .run()
    return { id, part }
  }
  const m = path.match(/^\/api\/watch\/uploads\/([a-z0-9-]+)\/(\d+)$/)
  requireValue(m && req.method === 'PUT', 'Invalid upload')
  const id = m[1],
    i = Number(m[2]),
    s = await db.prepare('SELECT * FROM orbit_streams WHERE id=? AND ready=0').bind(id).first()
  requireValue(s && i === s.next, 'Restart this upload.')
  const n = Math.min(part, s.size - i * part)
  requireValue(n > 0 && Number(req.headers.get('content-length')) === n, 'Wrong part size')
  const bytes = await req.arrayBuffer()
  requireValue(bytes.byteLength === n, 'Incomplete upload')
  if (i === 0) requireValue(matchesFormat(s.mime, bytes), 'That video does not match its format.', 415)
  const lock = await db
    .prepare(
      'UPDATE orbit_streams SET next=-1,touched=? WHERE id=? AND next=? AND ready=0 RETURNING id',
    )
    .bind(Date.now(), id, i)
    .first()
  requireValue(lock, 'Already uploaded')
  const end = (i + 1) * part >= s.size
  const key = id + '-' + i
  try {
    await bucket.put(key, bytes)
    const updates = [
      db
        .prepare(
          'UPDATE orbit_streams SET next=?, ready=?, touched=?, received=? WHERE id=? AND next=-1 AND ready=0',
        )
        .bind(i + 1, +end, Date.now(), i * part + n, id),
    ]
    if (end)
      updates.push(
        db
          .prepare('INSERT INTO media(id,mime,size,created) VALUES(?,?,?,?)')
          .bind(id, s.mime, s.size, Date.now()),
      )
    await db.batch(updates)
  } catch (error) {
    // Only the request that claimed the part can release it. On a crash the
    // unfinished stream remains available in Storage for manual removal.
    await bucket.delete(key)
    await db
      .prepare('UPDATE orbit_streams SET next=? WHERE id=? AND next=-1 AND ready=0')
      .bind(i, id)
      .run()
    throw error
  }
  return { id, ready: end }
}
