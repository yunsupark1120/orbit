import {
  addBookmarkFields,
  dateValue,
  workspaceDate,
  fromPost,
  getId,
  makeId,
  normalizeProject,
  postById,
  projectById,
  readSettings,
  requireValue,
  saveSettings,
  str,
  upsertProject,
} from './model.js'
import { localDay } from '../common/profile.js'
import { SITE } from './guide.js'
import { listDates, removeDate } from './dates.js'
import { readWidgets, saveWidget } from './widgets.js'
import { dateKey, suggestions } from '../common/context.js'
import { timerView, focusAction } from '../common/timer.js'

export const collections = [
  'active',
  'all',
  'feed',
  'library',
  'saved',
  'unread',
  'liked',
  'pinned',
  'reflections',
  'archived',
  'files',
  'videos',
]
const rules = {
  active: 'archived=0',
  all: '1',
  archived: 'archived=1',
  feed: "COALESCE(json_extract(payload,'$.library'),0)=0",
  library: "json_extract(payload,'$.library')=1",
  saved: 'saved=1',
  unread: 'viewed=0',
  liked: 'liked=1',
  pinned: 'pinned_at>0',
  reflections: "memo<>''",
  files: "json_extract(payload,'$.fileId') IS NOT NULL",
  videos: "kind='short' AND json_extract(payload,'$.videoId') IS NOT NULL",
}
const flags = (p) => ({
  id: p.id,
  liked: p.liked,
  saved: p.saved,
  viewed: p.viewed,
  archived: p.archived,
  pinned: !!p.pinnedAt,
})
async function revision(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
export async function personalItem(db, id) {
  const post = await postById(db, id)
  return { post: { ...post, reflectionVersion: await revision(post.memo) } }
}

export async function personalSearch(db, args, { principal }) {
  const { collection = 'active', limit = 15 } = args
  const personal = principal.scopes.includes('organize')
  requireValue(
    personal || ['active', 'all', 'feed', 'library', 'files', 'videos'].includes(collection),
    'Personal collections require the organize permission.',
    403,
  )
  const where = [rules[collection]],
    vals = []
  if (!['all', 'archived', 'active'].includes(collection)) where.push('archived=0')
  for (const k of ['kind', 'topic', 'author'])
    if (args[k]) {
      where.push(
        k === 'kind'
          ? "coalesce(json_extract(payload,'$.kind'),kind)=?"
          : "json_extract(payload,'$." + k + "')=? COLLATE NOCASE",
      )
      vals.push(args[k])
    }
  if (args.date) {
    // SQLite on Workers does not support user-defined functions. Compute
    // the two local day boundaries once, including DST transitions.
    const day = dateValue(args.date)
    function boundary(after) {
      const noon = Date.parse(day + 'T12:00:00Z')
      let lo = noon - 48 * 3600000,
        hi = noon + 48 * 3600000
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        const d = localDay(mid)
        if (d < day || (after && d === day)) lo = mid + 1
        else hi = mid
      }
      return lo
    }
    where.push(
      "(json_extract(payload,'$.date')=? OR (json_extract(payload,'$.date') IS NULL AND created>=? AND created<?))",
    )
    vals.push(day, boundary(false), boundary(true))
  }
  if (args.projectId) {
    where.push('id IN (SELECT value FROM json_each(?))')
    vals.push(JSON.stringify((await projectById(db, args.projectId)).links))
  }
  if (args.query?.trim()) {
    where.push('instr(lower(payload),lower(?))>0')
    vals.push(args.query.trim())
  }
  const order = collection === 'pinned' ? 'pinned_at' : 'created'
  if (args.cursor) {
    const m = args.cursor.match(/^(\d{1,16}):([a-zA-Z0-9_-]+)$/)
    requireValue(m && Number.isSafeInteger(+m[1]), 'Use the returned cursor.')
    where.push('(' + order + ',id)<(?,?)')
    vals.push(+m[1], getId(m[2]))
  }
  const rows = (
    await db
      .prepare(
        'SELECT * FROM posts WHERE ' +
          where.join(' AND ') +
          ' ORDER BY ' +
          order +
          ' DESC,id DESC LIMIT ?',
      )
      .bind(...vals, limit + 1)
      .all()
  ).results
  const posts = rows.slice(0, limit).map((row) => {
    const p = fromPost(row)
    return {
      ...(personal ? flags(p) : { id: p.id }),
      kind: p.kind,
      title: p.title,
      summary: p.summary?.slice(0, 220),
      topic: p.topic,
      author: p.author,
      date: p.date || workspaceDate(p.created),
      version: p.version,
      library: !!p.library,
      ...(personal ? { hasReflection: !!p.memo } : {}),
      fileName: p.fileName,
      url: p.url,
    }
  })
  return {
    posts,
    nextCursor: rows.length > limit ? rows[limit - 1][order] + ':' + rows[limit - 1].id : null,
  }
}

async function verifiedIds(db, ids, max = 50) {
  requireValue(ids.length > 0 && ids.length <= max, 'Choose at least one item.')
  const values = JSON.stringify(ids.map(getId))
  const rows = (
    await db
      .prepare('SELECT id,archived FROM posts WHERE id IN (SELECT value FROM json_each(?))')
      .bind(values)
      .all()
  ).results
  requireValue(rows.length === ids.length, 'Check for missing or duplicate post IDs.')
  return { values, rows }
}
export async function changeFlags(db, { ids, ...data }) {
  const { values, rows } = await verifiedIds(db, ids)
  requireValue(
    !data.pinned ||
      (data.archived !== true && (data.archived === false || !rows.some((r) => r.archived))),
    'Restore archived items before pinning.',
  )
  const fields = [],
    params = []
  for (const key of ['saved', 'liked', 'viewed', 'archived'])
    if (Object.hasOwn(data, key)) {
      fields.push(key + '=?')
      params.push(Number(data[key]))
    }
  if (data.pinned !== undefined) {
    fields.push('pinned_at=CASE WHEN ?=0 THEN 0 ELSE COALESCE(NULLIF(pinned_at,0),?) END')
    params.push(Number(data.pinned), Date.now())
  }
  addBookmarkFields(fields, params, data.saved)
  requireValue(fields.length, 'Choose one or more marks.')
  const result = await db
    .prepare(
      'UPDATE posts SET ' +
        fields.join(',') +
        ' WHERE id IN (SELECT value FROM json_each(?)) RETURNING id,liked,saved,viewed,archived,pinned_at AS pinnedAt',
    )
    .bind(...params, values)
    .all()
  return {
    items: result.results.map((row) =>
      flags({
        ...row,
        liked: !!row.liked,
        saved: !!row.saved,
        viewed: !!row.viewed,
        archived: !!row.archived,
      }),
    ),
  }
}
export async function reflection(db, { id, action, reflectionVersion, text }) {
  const current = await postById(db, id)
  requireValue(
    (await revision(current.memo)) === reflectionVersion,
    'The reflection changed. Read the current personal post first.',
    409,
  )
  const value = action === 'clear' ? '' : str(text, 'Reflection', 6000, true)
  const memo = str(
    action === 'append' ? [current.memo, value].filter(Boolean).join('\n\n') : value,
    'Reflection',
    6000,
  )
  const saved = await db
    .prepare('UPDATE posts SET memo=? WHERE id=? AND memo=? RETURNING id,memo')
    .bind(memo, id, current.memo)
    .first()
  requireValue(saved, 'The reflection changed. Read it again.', 409)
  return { ...saved, reflectionVersion: await revision(saved.memo), url: current.url }
}

const projectResult = (project) => ({ project, url: SITE + '/#project/' + project.id })
export async function createProject(db, { requestId, ...data }) {
  const id = getId(requestId)
  if (data.links?.length) await verifiedIds(db, data.links, 400)
  const project = normalizeProject({
    ...data,
    tasks: data.tasks?.map((t, i) => ({ ...t, id: t.id || 'task-' + (i + 1) })),
  })
  const payload = JSON.stringify(project)
  const inserted = await db
    .prepare('INSERT INTO projects (id,payload,updated) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING')
    .bind(id, payload, Date.now())
    .run()
  const saved = await db.prepare('SELECT payload FROM projects WHERE id=?').bind(id).first()
  requireValue(
    saved?.payload === payload,
    'That request ID already has a different project. Read it before editing.',
    409,
  )
  return { ...projectResult(await projectById(db, id)), created: !!inserted.meta.changes }
}
function sameVersion(current, version) {
  requireValue(
    current.version === version,
    'This changed. Read the latest version and reconcile the edit.',
    409,
  )
}
export async function projectLinks(db, { projectId, version, action, ids }) {
  const p = await projectById(db, projectId)
  sameVersion(p, version)
  if (action === 'link') {
    requireValue(!p.archived, 'Reopen this project first.')
    await verifiedIds(db, ids)
  } else
    requireValue(
      ids.length && ids.every((id) => p.links.includes(id)),
      'Choose items linked to the project.',
    )
  const links =
    action === 'link' ? [...new Set([...p.links, ...ids])] : p.links.filter((id) => !ids.includes(id))
  if (links.length === p.links.length) return projectResult(p)
  return projectResult(await upsertProject(db, p.id, { ...p, links }))
}
export async function editTask(db, { projectId, version, taskId, action, title, done, position }) {
  const id = getId(taskId)
  const target = projectId ? await projectById(db, projectId) : (await readWidgets(db)).checklist
  sameVersion(target, version)
  const list = [...(projectId ? target.tasks : target.value)]
  const index = list.findIndex((t) => t.id === id)
  if (action === 'add') {
    requireValue(index < 0, 'That task ID already exists.')
    list.push({ id, title: str(title, 'Task', 240, true), done: done ?? false })
  } else {
    requireValue(index >= 0, 'Task not found.', 404)
    if (action === 'remove') {
      requireValue(
        !position && title === undefined && done === undefined,
        'Remove only the selected task.',
      )
      list.splice(index, 1)
    }
    if (action === 'edit') {
      requireValue(title !== undefined || done !== undefined, 'Provide a title or completion status.')
      list[index] = {
        ...list[index],
        id,
        title: title === undefined ? list[index].title : str(title, 'Task', 240, true),
        done: done ?? list[index].done,
      }
    }
    if (action === 'move')
      requireValue(position && title === undefined && done === undefined, 'Provide the new position.')
  }
  if (position) {
    requireValue(position <= list.length, 'Choose a position within the list.')
    list.splice(
      position - 1,
      0,
      list.splice(
        list.findIndex((t) => t.id === id),
        1,
      )[0],
    )
  }
  if (projectId) {
    const p = await upsertProject(db, projectId, { ...target, tasks: list })
    return {
      projectId,
      version: p.version,
      task: p.tasks.find((t) => t.id === id) || null,
      position: p.tasks.findIndex((t) => t.id === id) + 1,
      total: p.tasks.length,
      url: SITE + '/#project/' + p.id,
    }
  }
  const saved = await saveWidget(db, 'checklist', { version, value: list })
  return {
    version: saved.widget.version,
    task: list.find((t) => t.id === id) || null,
    position: list.findIndex((t) => t.id === id) + 1,
    total: list.length,
    url: SITE + '/#dashboard',
  }
}
export async function removeCountdown(db, { id, version }) {
  const old = (await listDates(db)).find((d) => d.id === id)
  requireValue(old, 'D-day not found.', 404)
  sameVersion(old, version)
  await removeDate(db, id, version)
  return { removed: old, url: SITE + '/#dates' }
}

export async function readUtilities(db, { area }) {
  requireValue(
    ['scratch', 'checklist', 'timer', 'playback', 'hiddenDates', 'suggestions', 'topics'].includes(
      area,
    ),
    'Choose a supported utility.',
    403,
  )
  if (area === 'topics') {
    const settings = await readSettings(db)
    const seen = (
      await db
        .prepare(
          "SELECT DISTINCT json_extract(payload,'$.topic') AS topic FROM posts WHERE archived=0 ORDER BY topic",
        )
        .all()
    ).results
    return { settings, revision: await revision(settings), inUse: seen.map((r) => r.topic) }
  }
  const widgets = await readWidgets(db)
  if (area === 'suggestions') {
    const [posts, dates] = await Promise.all([
      db.prepare('SELECT * FROM posts WHERE archived=0 ORDER BY created DESC').all(),
      listDates(db),
    ])
    const found = suggestions(
      posts.results.map((row) => fromPost(row, false)),
      dates,
      workspaceDate(),
      widgets.hiddenDates.value,
    )
    return {
      suggestions: found.map((d) => ({ ...d, dateKey: dateKey(d) })).slice(0, 60),
      hiddenVersion: widgets.hiddenDates.version,
    }
  }
  const widget = widgets[area]
  return { area, ...widget, ...(area === 'timer' && { current: timerView(widget.value) }) }
}
export async function editUtility(db, args) {
  requireValue(
    ['scratch', 'checklist', 'timer', 'playback', 'hiddenDates'].includes(args.area),
    'Choose a supported utility.',
    403,
  )
  const { area, version, action } = args
  const current = (await readWidgets(db))[area]
  sameVersion(current, version)
  let value
  if (area === 'scratch') {
    if (action === 'clear') value = ''
    if (action === 'set' || action === 'append') {
      const text = str(args.text, 'Quick note', 6000, true)
      value = action === 'append' ? [current.value, text].filter(Boolean).join('\n\n') : text
    }
  } else if (area === 'checklist') {
    if (action === 'set' && args.tasks)
      value = args.tasks.map((t) => ({ id: t.id || makeId(), title: t.title, done: t.done ?? false }))
    if (action === 'clear_completed') value = current.value.filter((t) => !t.done)
  } else if (area === 'hiddenDates') {
    const parts = args.dateKey?.split('@')
    requireValue(
      parts?.length === 2 &&
        dateValue(parts[0]) &&
        (!parts[1] || /^([01]\d|2[0-3]):[0-5]\d$/.test(parts[1])),
      'Use the dateKey from read_orbit_utilities.',
    )
    if (action === 'hide') value = [...current.value, args.dateKey]
    if (action === 'restore') value = current.value.filter((k) => k !== args.dateKey)
  } else if (area === 'timer') value = focusAction(current.value, action, args.minutes)
  else if (area === 'playback' && action === 'set') value = args.speed
  requireValue(value != null, 'Choose a valid action and value for this utility.')
  const result = await saveWidget(db, area, { value, version })
  return { ...result, url: SITE + (area === 'playback' ? '/#shorts' : '/#dashboard') }
}
export async function editSettings(db, args) {
  const current = await readSettings(db)
  requireValue(
    (await revision(current)) === args.revision,
    'Topic preferences changed. Read the latest list.',
    409,
  )
  requireValue(args.topics || args.favorites, 'Supply custom topics or favorites.')
  const settings = await saveSettings(
    db,
    { topics: args.topics ?? current.topics, favorites: args.favorites ?? current.favorites },
    current,
  )
  return { settings, revision: await revision(settings), url: SITE + '/#feed' }
}
