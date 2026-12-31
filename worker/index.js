import { bookmarks, editBookmarks } from './bookmarks.js'
import buildMetadata from '../package.json' with { type: 'json' }
import { listPanels, managePanel } from './panels.js'
import { readWork, organizeWork, requestWork } from './work.js'
import { alerts } from './alerts.js'
import { configure } from '../common/profile.js'
import { configureOrigin } from './guide.js'
import { readProfile, saveProfile } from './profile.js'
import {
  obj,
  InputError,
  requireValue,
  list,
  readSettings,
  saveSettings,
  projects,
  postById,
  insertPost,
  editPost,
  updateMark,
  upsertProject,
} from './model.js'
import { storage, storageSummary } from './storage.js'
import { mcp, guide, notifyChange } from './mcp.js'
import { mediaResponse, serveBytes, upload } from './media.js'
import { getAttachment } from './attachments.js'
import { shortVersions } from './shorts.js'
import { actionCall } from './actions.js'
import { listDates, saveDate, removeDate } from './dates.js'
import { ask, thread, recentThreads, shareQuestion, clearThread } from './questions.js'
import { assistantInfo } from './generation.js'
import { readUsage, recordUsage, removeUsage } from './usage.js'
import { watchRoute } from './watch.js'
import { readWidgets, saveWidget } from './widgets.js'
import { ownerDiscussion, postActivity, counts as discussionCounts } from './discussions.js'
import { files } from 'orbit:bundle'

const appVersion = buildMetadata.version
const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
}
const json = (value, status = 200) => Response.json(value, { status, headers })
const MAX_JSON = 128 * 1024
async function body(request) {
  const max = new URL(request.url).pathname === '/mcp' ? 256 * 1024 : MAX_JSON
  requireValue(
    request.headers.get('content-type')?.split(';')[0].trim() === 'application/json',
    'Use JSON for this action.',
    415,
  )
  requireValue(
    Number(request.headers.get('content-length') || 0) <= max,
    'Please shorten this request.',
    413,
  )
  let data
  try {
    const raw = await request.text()
    requireValue(raw.length <= max, 'Please shorten this request.', 413)
    data = JSON.parse(raw)
  } catch (e) {
    if (e.status) throw e
    throw new InputError('Check the JSON in the request.')
  }
  requireValue(obj(data), 'Expected a JSON object.')
  return data
}
function fileResponse(request, path, env) {
  const asset = files[path]
  const [mime, size, encoded, plain] = asset
  if (path === '/sw.js') {
    return new Response(request.method === 'HEAD' ? null : encoded, {
      headers: {
        ...headers,
        'content-type': mime,
        'service-worker-allowed': '/',
        'content-security-policy': "default-src 'none'; connect-src 'self'",
      },
    })
  }
  if (path === '/') {
    return new Response(request.method === 'HEAD' ? null : encoded, {
      headers: {
        ...headers,
        'content-type': mime,
        'content-security-policy':
          "default-src 'self'; manifest-src 'self'; worker-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      },
    })
  }
  return serveBytes(
    request,
    mime,
    size,
    (offset, length) => {
      if (plain)
        return offset === 0 && length === size
          ? encoded
          : new TextEncoder().encode(encoded).subarray(offset, offset + length)
      const block = Math.floor(offset / 3)
      const raw = atob(encoded.slice(block * 4, Math.ceil((offset + length) / 3) * 4))
      const start = offset - block * 3
      const bytes = new Uint8Array(length)
      for (let i = 0; i < length; i++) bytes[i] = raw.charCodeAt(i + start)
      return bytes
    },
    path.startsWith('/assets/') ? 86400 : 300,
  )
}
async function route(req, env) {
  const { method } = req
  const url = new URL(req.url),
    path = url.pathname
  const reading = method === 'GET' || method === 'HEAD'
  if (reading && path !== '/' && Object.hasOwn(files, path)) return fileResponse(req, path, env)
  const principal = env.PRINCIPAL
  requireValue(['agent', 'owner'].includes(principal?.kind), 'Sign in to Orbit.', 401)
  const db = env.DB
  configureOrigin(env.ORBIT_ORIGIN)
  const profile = configure(await readProfile(db))
  const user = principal.kind === 'owner' ? { name: profile.displayName } : null
  const resources = {
    bucket: env.BUCKET,
    builtins: files,
    principal,
    requestProjects: (a) => requestWork(db, env, a),
  }
  if (path === '/orbit-guide.json' && method === 'GET') return json(await guide(db, principal))
  if (!user) {
    if (path === '/api/media' && method === 'POST' && principal.scopes.includes('files'))
      return json(await upload(req, db, env.BUCKET), 201)
    requireValue(path === '/mcp' && method === 'POST', 'Agent access denied.', 403)
    const result = await mcp(db, principal, await body(req), resources)
    return result === null ? new Response(null, { status: 202, headers }) : json(result)
  }
  if (path === '/' && reading) return fileResponse(req, path, env)
  if (path === '/receive' && (method === 'POST' || reading))
    return new Response(null, { status: 303, headers: { ...headers, Location: '/#capture' } })
  if (path === '/api/panels' && ['PATCH', 'DELETE'].includes(method)) {
    const result = await managePanel(db, await body(req), method === 'DELETE')
    await notifyChange(db)
    return json(result)
  }
  if (path === '/api/profile' && method === 'PUT') {
    const updated = await saveProfile(db, await body(req))
    await notifyChange(db)
    return json({ profile: updated })
  }
  const apiPath = path.match(/^\/api\/posts\/([a-zA-Z0-9_-]+)$/)
  const assetPath = path.match(/^\/api\/posts\/([a-zA-Z0-9_-]+)\/assets\/(video|cover|file)$/)
  const history = path.match(/^\/api\/posts\/([a-zA-Z0-9_-]+)\/versions$/)
  if (path === '/api/bookmarks') {
    requireValue(user && method === 'POST', 'Owner only', 403)
    const input = await body(req)
    const result = await editBookmarks(db, input)
    if (input.action !== 'list') await notifyChange(db)
    return json(result)
  }
  if (path === '/api/discussions') {
    requireValue(user && method === 'POST', 'Owner only', 403)
    const request = await body(req)
    const response = await ownerDiscussion(db, request)
    if (response.created || response.changed) await notifyChange(db)
    return json(response)
  }
  if (path === '/api/alerts') {
    requireValue(method === 'POST', 'Owner only', 403)
    return json(await alerts(db, env.BUCKET, await body(req)))
  }
  if (path === '/api/storage') {
    requireValue(user, 'Owner only', 403)
    requireValue(method === 'GET' || method === 'POST', 'Choose a supported action.')
    const input = reading ? { action: 'status' } : await body(req)
    const result = await storage(db, env.BUCKET, input)
    if (result.freed) await notifyChange(db)
    return json(result)
  }
  if (path === '/api/watch' || path.startsWith('/api/watch/'))
    return json(await watchRoute(db, env.BUCKET, req, path, body))
  if (assetPath && reading) {
    const info = await getAttachment(
      db,
      { postId: assetPath[1], asset: assetPath[2], metadataOnly: true },
      { bucket: env.BUCKET, builtins: files },
    )
    const expected = url.searchParams.get('version')
    requireValue(
      expected === null || expected === String(info.version),
      'This attachment changed. Read the post again.',
      409,
    )
    const response = info.id
      ? await mediaResponse(req, db, env.BUCKET, info.id)
      : await fileResponse(req, new URL(info.url).pathname, env)
    response.headers.set('cache-control', 'private, no-store')
    return response
  }
  if (history && method === 'GET') {
    const cursor = url.searchParams.get('before')
    requireValue(!cursor || /^[1-9]\d{0,9}$/.test(cursor), 'Invalid version.')
    return json(
      await shortVersions(db, { id: history[1], beforeVersion: cursor ? Number(cursor) : undefined }),
    )
  }
  if (history && method === 'POST') {
    const args = await body(req)
    requireValue(
      !('file' in args || 'id' in args),
      'Use the post in the path and an existing videoId or restoreVersion.',
    )
    const receipt = await actionCall(
      db,
      'replace_orbit_short',
      { ...args, id: history[1] },
      { bucket: env.BUCKET },
    )
    await notifyChange(db)
    return json({ ...receipt, post: await postById(db, history[1], !!user) })
  }
  const change = async () =>
    (await db.prepare("SELECT value FROM orbit_meta WHERE key='plugin-change'").first())?.value || ''
  if (path === '/api/changes' && method === 'GET') return json({ revision: await change(), appVersion })
  if (path === '/api/start' && method === 'POST') {
    await body(req)
    const revision = await change()
    const [batch, projectList, settings, dates, threads, usage, widgets, work] = await Promise.all([
      list(db, null, 100),
      projects(db),
      readSettings(db),
      listDates(db),
      recentThreads(db),
      readUsage(db),
      readWidgets(db),
      readWork(db),
    ])
    return json({
      ...batch,
      appVersion,
      discussionCounts: await discussionCounts(db),
      postActivity: await postActivity(db),
      bookmarks: await bookmarks(db),
      storage: await storageSummary(db),
      projects: projectList,
      work,
      user,
      profile,
      githubEnabled: !!env.GITHUB,
      ...(await listPanels(db)),
      revision,
      settings,
      dates,
      threads,
      usage,
      widgets,
      assistant: assistantInfo(env),
    })
  }
  const widget = path.match(/^\/api\/widgets\/(\w+)$/)
  if (widget && method === 'PUT') {
    const saved = await saveWidget(db, widget[1], await body(req))
    if (widget[1] === 'jobSteps') await notifyChange(db)
    return json(saved)
  }
  if (path === '/api/work' && method === 'POST') {
    const a = await body(req)
    let status = {}
    if (['sync', 'connect', 'browse'].includes(a.action)) status = await requestWork(db, env, a)
    else if (a.action !== 'read') await organizeWork(db, a)
    return json({ ...status, work: await readWork(db), projects: await projects(db) })
  }
  if (path === '/api/usage') {
    if (method === 'GET') return json(await readUsage(db))
    if (method === 'POST') return json(await recordUsage(db, await body(req)))
    if (method === 'DELETE') return json(await removeUsage(db, await body(req)))
  }
  const chat = path.match(/^\/api\/posts\/([a-zA-Z0-9_-]+)\/questions$/)
  if (chat && method === 'GET') return json(await thread(db, chat[1], url.searchParams.get('before')))
  if (chat && method === 'POST') {
    const message = await ask(db, chat[1], await body(req), env)
    return json({ message }, 201)
  }
  if (chat && method === 'DELETE') return json(await clearThread(db, chat[1], await body(req)))
  const share = path.match(/^\/api\/questions\/([a-zA-Z0-9_-]+)\/share$/)
  if (share && method === 'POST')
    return json({ message: await shareQuestion(db, share[1], (await body(req)).shared) })
  if (path === '/api/dates' && method === 'POST')
    return json({ date: await saveDate(db, null, await body(req)) }, 201)
  const dateMatch = path.match(/^\/api\/dates\/([a-zA-Z0-9_-]+)$/)
  if (dateMatch && method === 'PUT')
    return json({ date: await saveDate(db, dateMatch[1], await body(req)) })
  if (dateMatch && method === 'DELETE')
    return json(await removeDate(db, dateMatch[1], (await body(req)).version))
  if (path === '/api/preferences' && method === 'PUT')
    return json({ settings: await saveSettings(db, await body(req)) })
  if (path === '/api/feed' && method === 'GET') {
    const cur = url.searchParams.get('cursor')
    requireValue(!cur || /^\d{1,16}:[a-zA-Z0-9_-]{1,80}$/.test(cur), 'Invalid page cursor.')
    return json(await list(db, cur ? cur.split(':') : null))
  }
  if (path === '/api/posts' && method === 'POST') {
    const data = await body(req)
    const result = await insertPost(db, data, 'You', env.BUCKET)
    const post = result.post
    return json(
      { created: result.created, post, id: post.id, url: post.url },
      result.created ? 201 : 200,
    )
  }
  if (apiPath) {
    const id = apiPath[1]
    if (method === 'GET') return json({ post: await postById(db, id, !!user) })
    if (method === 'PATCH') {
      const input = await body(req)
      const post = await updateMark(db, id, input)
      if (input.saved === undefined) return json({ post })
      await notifyChange(db)
      return json({ post, bookmarks: await bookmarks(db) })
    }
    if (method === 'PUT')
      return json({ post: await editPost(db, id, await body(req), { bucket: env.BUCKET }) })
  }
  if (path === '/api/projects' && method === 'POST')
    return json({ project: await upsertProject(db, null, await body(req)) }, 201)
  const projectMatch = path.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)$/)
  if (projectMatch && method === 'PUT')
    return json({ project: await upsertProject(db, projectMatch[1], await body(req)) })
  if (path === '/api/media' && method === 'POST') return json(await upload(req, db, env.BUCKET), 201)
  if (path.startsWith('/media/') && reading) return mediaResponse(req, db, env.BUCKET, path.slice(7))
  throw new InputError('Page not found.', 404)
}
export default {
  async fetch(req, env) {
    try {
      return await route(req, env)
    } catch (err) {
      if (err instanceof InputError) return json({ error: err.message }, err.status)
      console.error('Orbit request failed', err.name)
      return json({ error: 'Orbit couldn’t finish that action. Try again in a moment.' }, 500)
    }
  },
}
