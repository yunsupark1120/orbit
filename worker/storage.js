import { requireValue, postById } from './model.js'
import { part } from './streams.js'

const day = 86400000
const defaults = {
  budget: 2,
  warning: 80,
  history: 14,
  watched: 90,
  autoHistory: false,
  autoWatched: false,
}
const stmt = (db, sql, ...args) => db.prepare(sql).bind(...args)
const meta = (db, key, value) =>
  stmt(db, 'INSERT OR REPLACE INTO orbit_meta(key,value) VALUES(?,?)', key, JSON.stringify(value))
const get = async (db, key) =>
  JSON.parse((await stmt(db, 'SELECT value FROM orbit_meta WHERE key=?', key).first())?.value || 'null')
const config = async (db) => ({ ...defaults, ...(await get(db, 'storage:config')) })
const total = async (db) =>
  (
    await db
      .prepare(
        'SELECT coalesce(sum(size),0)+(SELECT coalesce(sum(received),0) FROM orbit_streams WHERE ready<>1) AS bytes FROM media',
      )
      .first()
  ).bytes
export async function storageSummary(db) {
  const opt = await config(db)
  const bytes = await total(db)
  return {
    bytes,
    warn: bytes >= (opt.budget * 1e9 * opt.warning) / 100,
    auto: opt.autoHistory || opt.autoWatched,
  }
}
async function overview(db) {
  const all = async (sql) => (await db.prepare(sql).all()).results
  const [settings, media, posts, history, flags, incomplete] = await Promise.all([
    config(db),
    all('SELECT id,mime,size,created FROM media'),
    all(`SELECT id,version,archived,saved,pinned_at,json_extract(payload,'$.title') title,
      json_extract(payload,'$.kind') kind,json_extract(payload,'$.videoId') video,
      json_extract(payload,'$.removedAt') removed, length(trim(coalesce(json_extract(payload,'$.body'),''))) hasText
      FROM posts WHERE kind='short'`),
    all(
      "SELECT post_id,version,replaced,json_extract(media,'$.videoId') video FROM orbit_short_versions",
    ),
    all("SELECT key,value FROM orbit_meta WHERE key LIKE 'storage:%'"),
    all('SELECT id,received,touched,ready FROM orbit_streams WHERE ready<>1'),
  ])
  const tags = new Map(flags.map((r) => [r.key, JSON.parse(r.value)]))
  const byPost = new Map(posts.map((p) => [p.id, p])),
    refs = new Map()
  function link(video, p, rev) {
    if (!video || !p) return
    const list = refs.get(video) || []
    list.push({ p, rev })
    refs.set(video, list)
  }
  for (const p of posts) link(p.video, p)
  for (const r of history) link(r.video, byPost.get(r.post_id), r)
  let bytes = 0,
    recent = 0
  const now = Date.now(),
    groups = { short: 0, video: 0, history: 0, unused: 0, other: 0, partial: 0 },
    items = []
  for (const f of incomplete) {
    bytes += f.received
    groups.partial += f.received
    if (f.touched >= now - 30 * day) recent += f.received
    const locked = f.touched > now - day ? 'Recent upload' : null
    items.push({
      id: f.id,
      type: 'partial',
      title: 'Incomplete upload',
      size: f.received,
      created: f.touched,
      version: f.touched,
      locked,
      eligible: !locked,
      pending: f.ready === -1,
      auto: false,
    })
  }
  for (const f of media) {
    bytes += f.size
    if (f.created >= now - 30 * day) recent += f.size
    if (!f.mime.startsWith('video/')) {
      groups.other += f.size
      continue
    }
    const links = refs.get(f.id) || []
    const { p, rev } = links.find((l) => !l.rev) || links[0] || {}
    const type = !p ? 'unused' : rev ? 'history' : p.kind === 'video' ? 'video' : 'short'
    groups[type] += f.size
    const watched = p && tags.get('storage:end:' + p.id + ':' + f.id)
    const keep = p && !!tags.get('storage:keep:' + p.id)
    const pending = tags.has('storage:pending:' + f.id)
    const locked =
      links.length > 1
        ? 'Shared file'
        : p?.saved
          ? 'Saved'
          : p?.pinned_at
            ? 'Pinned'
            : keep
              ? 'Protected'
              : !p && !pending && now - f.created < day
                ? 'Recent upload'
                : null
    const eligible =
      !locked &&
      (rev
        ? rev.replaced <= now - settings.history * day
        : p
          ? !!(p.hasText && watched && watched <= now - settings.watched * day)
          : true)
    items.push({
      id: f.id,
      ext: f.mime === 'video/webm' ? 'webm' : 'mp4',
      size: f.size,
      created: rev?.replaced || f.created,
      type,
      post: p?.id,
      title: p?.title || 'Unlinked video',
      archived: !!p?.archived,
      version: rev?.version || p?.version,
      watched,
      keep,
      locked,
      eligible,
      pending,
      auto: eligible && !!p && (rev ? settings.autoHistory : settings.autoWatched),
    })
  }
  return {
    settings,
    bytes,
    recent,
    groups,
    items: items.sort((a, b) => b.size - a.size),
    removed: posts
      .filter((p) => p.removed)
      .map(({ id, title, removed, kind, version }) => ({ id, title, removed, kind, version })),
    last: tags.get('storage:last'),
  }
}

async function clearParts(bucket, id, size) {
  const count = Math.ceil(size / part)
  for (let i = 0; i < count; i += 8) {
    await Promise.all(
      Array.from({ length: Math.min(8, count - i) }, (_, j) => bucket.delete(id + '-' + (i + j))),
    )
  }
}
async function discardUpload(db, bucket, item) {
  const stream = await stmt(
    db,
    `UPDATE orbit_streams SET ready=-1 WHERE id=? AND touched=? AND touched<=? AND ready IN (0,-1)
    AND NOT EXISTS(SELECT 1 FROM media WHERE id=orbit_streams.id) RETURNING size`,
    item.id,
    item.version,
    Date.now() - day,
  ).first()
  requireValue(stream, 'This upload changed. Refresh and review it again.', 409)
  await clearParts(bucket, item.id, stream.size)
  const result = await stmt(db, 'DELETE FROM orbit_streams WHERE id=? AND ready=-1', item.id).run()
  return result.meta.changes ? item.size : 0
}

// Atomically detach the exact reviewed revision. Quarantine its media row before touching object storage.
// Failed bucket operations remain counted and can be retried, including multipart files.
async function remove(db, bucket, item, auto) {
  if (item.type === 'partial') return auto ? 0 : discardUpload(db, bucket, item)
  const { id, post, version, type } = item,
    key = 'storage:pending:' + id
  const batch = [],
    now = Date.now()
  const refs = `(SELECT count(*) FROM posts WHERE json_extract(payload,'$.videoId')=?)
      +(SELECT count(*) FROM orbit_short_versions WHERE json_extract(media,'$.videoId')=?)`
  const guard = `saved=0 AND coalesce(pinned_at,0)=0 AND NOT EXISTS(SELECT 1 FROM orbit_meta WHERE key='storage:keep:'||posts.id)`
  if (post) {
    if (type === 'history')
      batch.push(
        stmt(
          db,
          `DELETE FROM orbit_short_versions WHERE post_id=? AND version=?
      AND json_extract(media,'$.videoId')=? AND EXISTS(SELECT 1 FROM posts WHERE id=? AND ${guard}) AND ${refs}=1`,
          post,
          version,
          id,
          post,
          id,
          id,
        ),
      )
    else
      batch.push(
        stmt(
          db,
          `UPDATE posts SET payload=json_set(json_remove(payload,'$.videoId','$.duration'),'$.removedAt',?),
      version=version+1,updated=? WHERE id=? AND version=? AND json_extract(payload,'$.videoId')=?
      AND ${guard} AND ${refs}=1 AND (?=0 OR EXISTS(SELECT 1 FROM orbit_meta WHERE key=? AND value=?))`,
          now,
          now,
          post,
          version,
          id,
          id,
          id,
          +auto,
          'storage:end:' + post + ':' + id,
          String(item.watched || 0),
        ),
      )
  }
  batch.push(
    stmt(
      db,
      `INSERT OR REPLACE INTO orbit_meta(key,value) SELECT ?,? WHERE ${refs}=0
    AND EXISTS(SELECT 1 FROM media WHERE id=?) ${post ? 'AND changes()=1' : ''}`,
      key,
      String(item.size),
      id,
      id,
      id,
    ),
  )
  batch.push(
    stmt(
      db,
      `UPDATE media SET mime='video/pending' WHERE id=? AND ${refs}=0
    AND EXISTS(SELECT 1 FROM orbit_meta WHERE key=?)`,
      id,
      id,
      id,
      key,
    ),
  )
  const result = await db.batch(batch)
  if (!result.at(-1).meta.changes) return 0
  if (item.size <= 6 * part) await bucket.delete(id)
  else await clearParts(bucket, id, item.size)
  await db.batch([
    stmt(db, "DELETE FROM media WHERE id=? AND mime='video/pending'", id),
    stmt(db, 'DELETE FROM orbit_streams WHERE id=?', id),
    stmt(db, 'DELETE FROM orbit_resume WHERE video_id=?', id),
    stmt(db, 'DELETE FROM orbit_meta WHERE key=? OR key=?', key, 'storage:end:' + post + ':' + id),
  ])
  return item.size
}
export async function storage(db, bucket, a) {
  requireValue(a && typeof a === 'object', 'Choose a storage action.')
  if (a.action === 'status') return overview(db)
  if (a.action === 'finished') {
    const p = await postById(db, a.id)
    requireValue(p.videoId && p.videoId === a.videoId, 'This video changed.', 409)
    await meta(db, 'storage:end:' + p.id + ':' + p.videoId, Date.now()).run()
    return { ok: true }
  }
  if (a.action === 'keep') {
    const p = await postById(db, a.id)
    requireValue(typeof a.keep === 'boolean', 'Choose protection.')
    const key = 'storage:keep:' + p.id
    if (a.keep) await meta(db, key, true).run()
    else await stmt(db, 'DELETE FROM orbit_meta WHERE key=?', key).run()
  } else if (a.action === 'settings') {
    const s = a.settings
    requireValue(
      s &&
        Object.keys(defaults).every((k) => typeof s[k] === typeof defaults[k]) &&
        s.budget >= 0.01 &&
        s.budget <= 10000 &&
        Number.isInteger(s.warning) &&
        s.warning >= 1 &&
        s.warning <= 100 &&
        [s.watched, s.history].every((n) => Number.isInteger(n) && n >= 1 && n <= 3650),
      'Check the budget, warning and retention days.',
    )
    await meta(
      db,
      'storage:config',
      Object.fromEntries(Object.keys(defaults).map((k) => [k, s[k]])),
    ).run()
  } else {
    const auto = a.action === 'auto'
    requireValue(
      auto ||
        (a.action === 'remove' &&
          a.confirm === true &&
          Array.isArray(a.files) &&
          a.files.length > 0 &&
          a.files.length <= 8),
      'Review up to eight files and confirm removal.',
    )
    if (auto && (await get(db, 'storage:last'))?.at > Date.now() - day) return { freed: 0 }
    const view = await overview(db)
    const list = auto
      ? view.items.filter((f) => f.auto).slice(0, 8)
      : a.files.map((q) => {
          const f = view.items.find(
            (f) => f.id === q.id && f.version === q.version && f.post === q.post && f.type === q.type,
          )
          requireValue(
            f && !f.locked,
            'A selected file changed or is protected. Refresh and review.',
            409,
          )
          return f
        })
    let freed = 0
    for (const f of list) freed += await remove(db, bucket, f, auto)
    if (auto) {
      await meta(db, 'storage:last', { at: Date.now(), freed }).run()
      return { freed }
    }
    return { ...(await overview(db)), freed }
  }
  return overview(db)
}
