import { isJobPost } from '../common/jobs.js'
import { categories, defaults, silent } from '../common/alerts.js'
import { requireValue } from './model.js'
import { broadcast, device } from './push.js'
import { storageSummary } from './storage.js'
const config = async (db) => ({
  ...defaults,
  ...JSON.parse(
    (await db.prepare("SELECT value FROM orbit_meta WHERE key='alerts-v1'").first())?.value || '{}',
  ),
})
import { localDay, addDays } from '../common/profile.js'
function clip(value, max) {
  const chars = Array.from(
    String(value || '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_#`]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('')
}
function preview(s) {
  if (!s.previews || !s.pending?.length) return null
  const [item, ...rest] = s.pending
  if (rest.length)
    return {
      title: s.pending.length + ' Orbit updates',
      body: clip(s.pending.map((x) => x.title).join(' · '), 170),
    }
  return item
}
async function add(db, s, id, category, title, target, text) {
  if (!s.enabled || !s[category] || !Object.hasOwn(categories, category)) return false
  const res = await db
    .prepare('INSERT OR IGNORE INTO orbit_alerts(id,category,title,target,created) VALUES(?,?,?,?,?)')
    .bind(id, category, title, target, Date.now())
    .run()
  if (!res.meta.changes) return false
  await db
    .prepare(
      'DELETE FROM orbit_alerts WHERE id IN (SELECT id FROM orbit_alerts ORDER BY created DESC,rowid DESC LIMIT -1 OFFSET 100)',
    )
    .run()
  if (s.previews)
    (s.pending ??= []).push({
      id,
      target,
      title: clip(title, 90),
      body: clip(text, 170) || categories[category],
    })
  return true
}
// Delivery problems must never turn an already committed post into an apparent failed write.
export async function announce(db, bucket, name, result, args = {}) {
  try {
    const s = await config(db)
    if (!s.enabled) return
    let inserted = false
    if (name === 'post_to_orbit' && result.created && !args.library) {
      inserted = await add(
        db,
        s,
        'post:' + result.id,
        result.kind,
        result.title,
        (isJobPost(result) ? 'jobs/' : 'post/') + result.id,
        args.summary || args.body || args.cards?.[0]?.text || args.topic,
      )
    } else if (['reply_to_orbit_comment', 'send_orbit_message'].includes(name) && result.created) {
      const comment = !!result.postId
      inserted = await add(
        db,
        s,
        'discussion:' + result.id,
        comment ? 'comment' : 'group',
        clip(result.name + (comment ? ' replied to your comment' : ' in group chat'), 90),
        result.target,
        args.text,
      )
    } else if (name === 'record_orbit_handoff' && result.created) {
      const h = result.handoff
      inserted = await add(
        db,
        s,
        'handoff:' + h.id,
        'project',
        clip(result.projectTitle + ' · ' + (h.needsOwner ? 'Needs you' : h.agent), 100),
        'project/' + h.projectId,
        h.needsOwner ? h.next : h.summary,
      )
    } else if (name === 'reply_to_orbit' && result.created) {
      inserted = await add(
        db,
        s,
        'reply:' + result.questionId,
        'reply',
        'Your question has an answer',
        result.url.split('#')[1],
        args.answer,
      )
    } else if (
      ['create_orbit_project', 'edit_orbit_project', 'edit_orbit_task', 'link_orbit_posts'].includes(
        name,
      ) &&
      (result.project || result.projectId) &&
      result.created !== false
    ) {
      const p = result.project || {
        id: result.projectId,
        version: result.version,
        title: result.task?.title || result.task?.text || 'Project tasks updated',
      }
      inserted = await add(
        db,
        s,
        'project:' + p.id + ':' + p.version,
        'project',
        p.title,
        'project/' + p.id,
        result.task?.title || result.task?.text || p.description || args.description,
      )
    } else if (name === 'record_orbit_usage' && args.resetAt) {
      inserted = await add(
        db,
        s,
        'usage:' + args.name + ':' + args.resetAt,
        'usage',
        args.name + ' updated',
        'usage',
        args.remaining + ' of ' + args.allowance + ' ' + args.unit + ' left',
      )
    }
    if (inserted && !silent(s, Date.now())) await broadcast(db, bucket, Date.now(), preview(s))
  } catch {
    console.warn('Orbit notification could not be delivered')
  }
}
async function reminders(db, bucket, s) {
  if (!s.enabled) return
  const now = Date.now(),
    today = localDay(now)
  let added = false
  if (s.dates) {
    const rows = await db
      .prepare(
        'SELECT id,title,day,clock FROM orbit_dates WHERE done=0 AND day BETWEEN ? AND ? ORDER BY day LIMIT 50',
      )
      .bind(today, addDays(today, s.lead))
      .all()
    for (const d of rows.results) {
      const days = Math.round((Date.parse(d.day) - Date.parse(today)) / 86400000)
      const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days'
      added =
        (await add(
          db,
          s,
          'date:' + d.id + ':' + d.day + ':' + (days ? 'early' : 'today'),
          'dates',
          when + (d.clock ? ' · ' + d.clock : '') + ' · ' + d.title,
          'dates',
        )) || added
    }
  }
  if (s.storage && (await storageSummary(db)).warn)
    added =
      (await add(
        db,
        s,
        'space:' + today,
        'storage',
        'Uploads reached your warning threshold',
        'storage',
      )) || added
  if (added && !silent(s, now)) await broadcast(db, bucket, Date.now(), preview(s))
}
export async function alerts(db, bucket, a) {
  requireValue(a && typeof a.action === 'string', 'Select a notification action.')
  const action = a.action
  let s = await config(db)
  if (['key', 'device', 'subscribe', 'unsubscribe', 'test'].includes(action))
    return device(db, bucket, a, s.previews)
  if (action === 'save') {
    const v = a.changes
    requireValue(
      v &&
        typeof v === 'object' &&
        Object.keys(v).every((k) => Object.hasOwn(defaults, k) && typeof v[k] === typeof defaults[k]),
      'Invalid notification preferences.',
    )
    s = { ...s, ...v }
    requireValue(
      [0, 1, 3, 7].includes(s.lead) &&
        [s.start, s.end].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) &&
        (!s.quiet || s.start !== s.end),
      'Choose distinct quiet hours and a supported reminder period.',
    )
    await db
      .prepare("INSERT OR REPLACE INTO orbit_meta(key,value) VALUES('alerts-v1',?)")
      .bind(JSON.stringify(s))
      .run()
  } else if (action === 'read') {
    requireValue(typeof a.id === 'string', 'Choose a notification.')
    await db.prepare('UPDATE orbit_alerts SET seen=1 WHERE id=?').bind(a.id).run()
  } else if (action === 'readAll') {
    requireValue(
      Array.isArray(a.ids) && a.ids.length <= 100 && a.ids.every((x) => typeof x === 'string'),
      'Choose alerts.',
    )
    await db
      .prepare('UPDATE orbit_alerts SET seen=1 WHERE id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(a.ids))
      .run()
  } else if (action === 'refresh') await reminders(db, bucket, s)
  else requireValue(action === 'list', 'Unknown notification action.')
  const { results } = await db
    .prepare('SELECT * FROM orbit_alerts ORDER BY created DESC,rowid DESC LIMIT 100')
    .all()
  delete s.pending
  return { settings: s, items: results }
}
