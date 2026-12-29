import { localDay, profile } from '../common/profile.js'
import { SITE } from './guide.js'
import { clipDuration } from './video.js'

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export const requireValue = (ok, message, status) => {
  if (!ok) throw new InputError(message, status)
}
export const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
export function str(value, key, max, required = false) {
  if (value == null && !required) return ''
  requireValue(typeof value === 'string', key + ' must be text.')
  const v = value.replace(/\r\n?/g, '\n').trim()
  requireValue(v.length <= max, key + ' must be ' + max + ' characters or fewer.')
  requireValue(v.length || !required, key + ' is required.')
  return v
}
export const makeId = () => crypto.randomUUID()
export function getId(v) {
  requireValue(typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(v), 'Invalid identifier.')
  return v
}
const array = (value, name, max) => {
  if (value == null) return []
  requireValue(Array.isArray(value) && value.length <= max, 'Use up to ' + max + ' ' + name + '.')
  return value
}
export const workspaceDate = localDay
export function dateValue(value) {
  const date = str(value, 'Date', 10, true)
  requireValue(
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      !isNaN(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date,
    'Use a real date in YYYY-MM-DD format.',
  )
  return date
}
export const styles = ['dawn', 'agent', 'glass', 'steps', 'violet', 'tangerine', 'sea', 'ink']
export function validSource(raw) {
  const s = str(raw, 'Source URL', 1250, true)
  let link
  try {
    link = new URL(s)
  } catch {}
  requireValue(
    link?.protocol === 'https:' && !link.username && !link.password,
    'Each source must be a valid HTTPS link without login details.',
  )
  return link.href
}
export function normalizeEntry(data, author = 'You', previous = null) {
  requireValue(obj(data), 'A post object is required.')
  const kind = data.kind || 'note'
  requireValue(
    ['note', 'briefing', 'short', 'video'].includes(kind),
    'Choose a note, briefing or short.',
  )
  const p = { kind, author: previous?.author || author }
  if (kind === 'briefing') p.date = dateValue(data.date || workspaceDate())
  p.title = str(data.title || (kind === 'briefing' ? profile.briefingName : ''), 'Title', 110, true)
  p.topic =
    str(data.topic, 'Topic', 36) ||
    { note: 'Notes', video: 'Learning', short: 'Learning', briefing: profile.briefingName }[kind]
  p.summary = str(data.summary, 'Summary', 500)
  p.body = str(data.body, 'Body', 15000)
  p.cards = array(data.cards, 'cards', 8).map((card, i) => {
    requireValue(obj(card), 'Each card needs a title and text.')
    return {
      title: str(card.title, 'Card ' + (i + 1) + ' title', 90, true),
      text: str(card.text, 'Card ' + (i + 1) + ' text', 480, true),
    }
  })
  p.sources = [...new Set(array(data.sources, 'source links', 8).map(validSource))]
  p.cover = styles.includes(data.cover)
    ? data.cover
    : kind === 'briefing'
      ? 'dawn'
      : kind === 'short'
        ? 'glass'
        : 'violet'
  if (data.coverId) p.coverId = getId(data.coverId)
  if (kind === 'note' && (data.library === true || previous?.library)) {
    p.library = true
    if (data.fileId) {
      p.fileId = getId(data.fileId)
      p.fileName = str(data.fileName, 'File name', 180, true).replace(/[\\/\u0000-\u001f]/g, '_')
    }
  }
  if (previous?.removedAt && !data.videoId && !data.cards?.length) {
    p.removedAt = previous.removedAt
    return p
  }
  if (kind === 'video') requireValue(data.videoId, 'Select a video.')
  if (kind === 'short' || kind === 'video') {
    if (data.videoId) {
      p.videoId = getId(data.videoId)
      if (
        Number.isFinite(data.duration) &&
        data.duration > 0 &&
        data.duration <= (kind === 'video' ? 14400 : 600)
      )
        p.duration = data.duration
    }
    if (!p.videoId) {
      requireValue(p.cards.length >= 2, 'Add a video or at least two cards for a timed short.')
      for (const card of p.cards)
        requireValue(
          card.title.length <= 65 && card.text.length <= 220,
          'Keep each short card within 65 characters for the title and 220 for the text.',
        )
      p.duration = 5 * p.cards.length
    }
  } else
    requireValue(
      p.body ||
        p.summary ||
        p.cards.length ||
        p.coverId ||
        (p.library && (p.fileId || p.sources.length)),
      'Add some text, a card or an image.',
    )
  return p
}
export function normalizeProject(data) {
  requireValue(obj(data), 'A project is required.')
  const tasks = array(data.tasks, 'tasks', 250).map((t) => {
    requireValue(obj(t), 'Each task needs a title.')
    return {
      id: t.id ? getId(t.id) : makeId(),
      title: str(t.title, 'Task', 240, true),
      done: t.done === true,
    }
  })
  requireValue(new Set(tasks.map((t) => t.id)).size === tasks.length, 'Duplicate task identifiers.')
  return {
    title: str(data.title, 'Project name', 74, true),
    description: str(data.description, 'Description', 1200),
    icon: ['orbit', 'layers', 'code', 'book', 'target', 'idea', 'flask'].includes(data.icon)
      ? data.icon
      : 'target',
    color: ['violet', 'orange', 'blue', 'green', 'rose', 'sky'].includes(data.color)
      ? data.color
      : 'violet',
    tasks,
    links: [...new Set(array(data.links, 'linked posts', 400).map(getId))],
    archived: data.archived === true,
  }
}
export function fromPost(r, privateFields = true) {
  requireValue(r, 'Post not found.', 404)
  const payload = JSON.parse(r.payload)
  return {
    ...payload,
    id: r.id,
    kind: payload.kind === 'video' ? 'video' : r.kind,
    created: r.created,
    updated: r.updated,
    version: r.version,
    url: SITE + '/#post/' + r.id,
    ...(privateFields
      ? {
          liked: !!r.liked,
          saved: !!r.saved,
          viewed: !!r.viewed,
          archived: !!r.archived,
          memo: r.memo,
          pinnedAt: r.pinned_at || 0,
        }
      : {}),
  }
}
export function fromProject(r) {
  requireValue(r, 'Project not found.', 404)
  return { ...JSON.parse(r.payload), id: r.id, version: r.version, updated: r.updated }
}
const bind = (db, sql, ...params) => db.prepare(sql).bind(...params)
const first = (db, sql, ...params) => bind(db, sql, ...params).first()
export const postById = (db, id, privateFields = true) =>
  first(db, 'SELECT * FROM posts WHERE id=?', getId(id)).then((r) => fromPost(r, privateFields))
export const projectById = (db, id) =>
  first(db, 'SELECT * FROM projects WHERE id=?', getId(id)).then(fromProject)
export const projects = async (db) =>
  (await db.prepare('SELECT * FROM projects ORDER BY updated DESC, id').all()).results.map(fromProject)
export async function list(db, cursor, size = 60) {
  const query =
    'SELECT * FROM posts ' +
    (cursor ? 'WHERE (created, id) < (?, ?) ' : '') +
    'ORDER BY created DESC, id DESC LIMIT ?'
  const args = cursor ? [Number(cursor[0]), getId(cursor[1])] : []
  const { results } = await bind(db, query, ...args, size + 1).all()
  const last = results[size - 1]
  return {
    posts: results.slice(0, size).map((r) => fromPost(r)),
    cursor: results.length > size ? last.created + ':' + last.id : null,
  }
}
export async function findPosts(db, { kind, query = '', limit = 10, feedOnly = false }) {
  const key = str(query, 'Query', 140)
  const clauses = ['archived=0'],
    params = []
  if (feedOnly) clauses.push("coalesce(json_extract(payload,'$.library'),0)=0")
  if (kind) {
    requireValue(['note', 'briefing', 'short', 'video'].includes(kind), 'Unknown kind.')
    clauses.push("coalesce(json_extract(payload,'$.kind'),kind)=?")
    params.push(kind)
  }
  if (key) {
    clauses.push('instr(lower(payload),lower(?))>0')
    params.push(key)
  }
  requireValue(Number.isInteger(limit) && limit > 0 && limit <= 30, 'Limit must be between 1 and 30.')
  params.push(limit)
  return (
    await bind(
      db,
      'SELECT * FROM posts WHERE ' + clauses.join(' AND ') + ' ORDER BY created DESC,id DESC LIMIT ?',
      ...params,
    ).all()
  ).results.map((r) => {
    const { kind, id, title, summary, topic, date, author, url } = fromPost(r, false)
    return { kind, id, title, summary, topic, date, author, url }
  })
}
async function verifyFiles(db, p, bucket, oldVideoId) {
  if (p.fileId) {
    const info = await first(db, 'SELECT mime,size FROM media WHERE id=?', p.fileId)
    requireValue(
      info && ['application/pdf', 'text/plain', 'text/markdown'].includes(info.mime),
      'Upload a PDF or text file first.',
    )
    p.fileMime = info.mime
    p.fileSize = info.size
  }
  for (const [id, prefix] of [
    [p.coverId, 'image/'],
    [p.videoId, 'video/'],
  ]) {
    if (!id) continue
    const item = await first(db, 'SELECT mime,size FROM media WHERE id=?', id)
    requireValue(
      item?.mime.startsWith(prefix) && item.mime !== 'video/pending',
      'Upload a valid ' + prefix.replace('/', '') + ' file to Orbit first.',
    )
    if (prefix === 'video/' && oldVideoId !== id) {
      const info = item
      const seconds = await clipDuration(bucket, p.videoId, info)
      requireValue(
        Number.isFinite(seconds) && seconds >= 0,
        'Choose a readable MP4 or WebM with a video track.',
      )
      requireValue(
        seconds <= (p.kind === 'video' ? 14400 : 600),
        p.kind === 'video'
          ? 'Use a video up to four hours long.'
          : 'Use a video up to ten minutes long.',
      )
      if (seconds) p.duration = Math.max(0.001, Math.round(seconds * 1000) / 1000)
      else
        requireValue(
          p.duration,
          'Supply the video duration in seconds or export a video with a duration.',
        )
    }
  }
}
async function fingerprint(p) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(p)))
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
}
export async function insertPost(db, data, author = 'You', bucket, identity = 'owner') {
  const p = normalizeEntry(data, author)
  await verifyFiles(db, p, bucket)
  const explicit = str(data.requestId, 'Request ID', 160)
  const key =
    identity +
    ':' +
    (p.kind === 'briefing'
      ? 'briefing:' + p.date
      : explicit
        ? 'request:' + explicit
        : 'body:' + (await fingerprint(p)))
  const existing = await first(db, 'SELECT * FROM posts WHERE dedup=?', key)
  const check = (r) => {
    const prior = fromPost(r)
    requireValue(
      r.payload === JSON.stringify(p),
      'A different ' +
        (p.kind === 'briefing'
          ? 'briefing already exists for this date'
          : 'post already uses this request ID') +
        '. Open the original in Orbit to edit it.',
      409,
    )
    return { post: prior, created: false }
  }
  if (existing) return check(existing)
  const id = makeId(),
    now = Date.now()
  const stmts = [
    bind(
      db,
      `INSERT INTO posts (id,dedup,kind,payload,created,updated) SELECT ?,?,?,?,?,? WHERE
      ? IS NULL OR EXISTS(SELECT 1 FROM media WHERE id=? AND mime IN ('video/mp4','video/webm')) ON CONFLICT(dedup) DO NOTHING`,
      id,
      key,
      p.kind === 'video' ? 'short' : p.kind,
      JSON.stringify(p),
      now,
      now,
      p.videoId || null,
      p.videoId || null,
    ),
  ]
  if (data.projectId) {
    const proj = await projectById(db, data.projectId)
    requireValue(!proj.archived, 'Reopen the project before attaching posts.', 409)
    requireValue(proj.links.length < 400, 'Project already has 400 posts.', 409)
    stmts.push(
      bind(
        db,
        "UPDATE projects SET payload=json_insert(payload,'$.links[#]',?),version=version+1,updated=? WHERE id=? AND EXISTS(SELECT 1 FROM posts WHERE id=?)",
        id,
        now,
        proj.id,
        id,
      ),
    )
  }
  await db.batch(stmts)
  const row = await first(db, 'SELECT * FROM posts WHERE dedup=?', key)
  requireValue(row, 'This video is no longer available. Upload it again.', 409)
  return row.id === id ? { post: fromPost(row), created: true } : check(row)
}
export async function editPost(db, id, data, { allowMove = false, bucket } = {}) {
  const old = await postById(db, id)
  const conflict = 'Post changed on another device. Reload it and try again.'
  requireValue(obj(data) && old.version === data.version, conflict, 409)
  const previous = allowMove && data.library === false ? { ...old, library: false } : old
  const p = normalizeEntry({ ...data, kind: old.kind, date: old.date }, old.author, previous)
  await verifyFiles(db, p, bucket, old.videoId)
  const changed =
    ['short', 'video'].includes(old.kind) &&
    (old.videoId !== p.videoId || (!p.videoId && JSON.stringify(p.cards) !== JSON.stringify(old.cards)))
  const now = Date.now()
  const guard =
    " AND (? IS NULL OR EXISTS(SELECT 1 FROM media WHERE id=? AND mime IN ('video/mp4','video/webm')))"
  const video = p.videoId || null
  const write = bind(
    db,
    'UPDATE posts SET payload=?,updated=?,version=version+1 WHERE id=? AND version=?' + guard,
    JSON.stringify(p),
    now,
    id,
    old.version,
    video,
    video,
  )
  // A stale writer must leave neither a changed post nor a phantom revision.
  if (changed && !old.removedAt) {
    const { videoId, duration, cards, body } = old
    const snapshot = bind(
      db,
      'INSERT INTO orbit_short_versions (post_id, version, replaced, media) SELECT id,version,?,? FROM posts WHERE id=? AND version=?' +
        guard,
      now,
      JSON.stringify({ videoId, duration, cards, body }),
      id,
      old.version,
      video,
      video,
    )
    const [, r] = await db.batch([snapshot, write])
    requireValue(r.meta.changes, conflict, 409)
  } else {
    requireValue((await write.run()).meta.changes, conflict, 409)
  }
  return postById(db, id)
}
export async function updateMark(db, id, data) {
  requireValue(obj(data), 'Choose a post action.')
  const fields = [],
    args = []
  if (data.pinned !== undefined) {
    requireValue(typeof data.pinned === 'boolean', 'Choose whether to pin this post.')
    fields.push('pinned_at=?')
    args.push(data.pinned ? Date.now() : 0)
  }
  for (const key of ['liked', 'saved', 'viewed', 'archived', 'memo']) {
    if (data[key] === undefined) continue
    fields.push(key + '=?')
    if (key === 'memo') args.push(str(data[key], 'Reflection', 6000))
    else {
      requireValue(typeof data[key] === 'boolean', 'Expected a true or false value.')
      args.push(+data[key])
    }
  }
  requireValue(fields.length, 'Choose a post action.')
  const row = await first(
    db,
    'UPDATE posts SET ' + fields.join(',') + ' WHERE id=? RETURNING *',
    ...args,
    getId(id),
  )
  return fromPost(row)
}
export async function upsertProject(db, id, data) {
  const p = normalizeProject(data)
  const payload = JSON.stringify(p)
  if (id) {
    const r = await bind(
      db,
      'UPDATE projects SET payload=?,updated=?,version=version+1 WHERE id=? AND version=?',
      payload,
      Date.now(),
      getId(id),
      Number(data.version) || 0,
    ).run()
    requireValue(r.meta.changes, 'This project has changed. Refresh and try again.', 409)
  } else {
    id = makeId()
    await bind(
      db,
      'INSERT INTO projects (id,payload,updated) VALUES (?,?,?)',
      id,
      payload,
      Date.now(),
    ).run()
  }
  return projectById(db, id)
}
export async function readSettings(db) {
  const preferences = await db.prepare("SELECT value FROM orbit_meta WHERE key='preferences'").first()
  return preferences ? JSON.parse(preferences.value) : { favorites: [], topics: [] }
}
export async function saveSettings(db, data, expected) {
  const favorites = [
    ...new Set(array(data.favorites, 'preferred topics', 100).map((v) => str(v, 'Topic', 36, true))),
  ]
  const topics = [...new Set(array(data.topics, 'topics', 100).map((v) => str(v, 'Topic', 36, true)))]
  const settings = { favorites, topics }
  if (expected) {
    const result = await db
      .prepare(
        "INSERT INTO orbit_meta (key,value) VALUES ('preferences',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value=?",
      )
      .bind(JSON.stringify(settings), JSON.stringify(expected))
      .run()
    requireValue(result.meta.changes, 'Preferences changed. Read them again.', 409)
    return settings
  }
  await db
    .prepare("INSERT OR REPLACE INTO orbit_meta (key,value) VALUES ('preferences',?)")
    .bind(JSON.stringify(settings))
    .run()
  return settings
}
