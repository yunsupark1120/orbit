import { stages, dayString, listingURL, identity, adjustable } from '../common/jobs.js'
import { repository } from '../common/work.js'
import { normalizeLayout } from '../common/workspace.js'
import { defaultWidgets } from '../common/layout.js'
import { validTimer, speeds } from '../common/timer.js'
import { str, getId, requireValue, obj } from './model.js'

const normalize = {
  jobSteps(value) {
    requireValue(Array.isArray(value) && value.length <= 180, 'Keep up to 180 personal job updates.')
    const items = value.map((v) => {
      requireValue(
        obj(v) &&
          typeof v.stage === 'string' &&
          Object.hasOwn(stages, v.stage) &&
          typeof v.manual === 'boolean',
        'Choose a job stage.',
      )
      const item = {
        company: str(v.company, 'Company', 100, true),
        role: str(v.role, 'Role', 200, true),
        location: str(v.location, 'Location', 100),
        stage: v.stage,
        manual: v.manual,
        next: str(v.next, 'Next step', 900),
        due: str(v.due, 'Follow-up', 10),
        url: str(v.url, 'Posting link', 1200),
      }
      requireValue(!item.due || dayString(item.due), 'Choose a valid follow-up date.')
      requireValue(!item.url || listingURL(item.url), 'Use a public HTTPS job link.')
      if (!v.manual && v.fields !== undefined) {
        requireValue(
          Array.isArray(v.fields) &&
            v.fields.length > 0 &&
            v.fields.length <= adjustable.length &&
            v.fields.every((k) => adjustable.includes(k)),
          'Choose supported application fields.',
        )
        item.fields = [...new Set(v.fields)]
      }
      return item
    })
    requireValue(
      new Set(items.map(identity)).size === items.length,
      'This application is already on the board.',
    )
    return items
  },
  layout: normalizeLayout,
  timer(value) {
    requireValue(validTimer(value), 'Choose a valid focus timer.')
    return { minutes: value.minutes, remaining: value.remaining, end: value.end }
  },
  playback(value) {
    requireValue(speeds.includes(value), 'Choose a supported playback speed.')
    return value
  },
  scratch: (value) => str(value, 'Quick note', 6000),
  hiddenDates(value) {
    requireValue(
      Array.isArray(value) &&
        value.length <= 500 &&
        value.every((key) => typeof key === 'string' && /^\d{4}-\d\d-\d\d@(?:\d\d:\d\d)?$/.test(key)),
      'Choose a valid suggested date.',
    )
    return [...new Set(value)]
  },
  checklist(value) {
    requireValue(Array.isArray(value) && value.length <= 100, 'Keep up to 100 focus tasks.')
    const items = value.map((t) => {
      requireValue(obj(t), 'Check this task.')
      const item = {
        id: getId(t.id),
        title: str(t.title, 'Focus task', 240, true),
        done: t.done === true,
      }
      if (t.github) {
        const { projectId, repo, kind, number, sha } = t.github
        requireValue(
          repo &&
            repository(repo) === repo &&
            (kind === 'commit'
              ? typeof sha === 'string' && /^[a-f0-9]{40}$/i.test(sha)
              : ['issue', 'pr'].includes(kind) &&
                Number.isSafeInteger(number) &&
                number > 0 &&
                number <= 2147483647),
          'Check the GitHub reference.',
        )
        item.github = {
          projectId: getId(projectId),
          repo,
          kind,
          ...(kind === 'commit' ? { sha } : { number }),
        }
      }
      return item
    })
    requireValue(new Set(items.map((t) => t.id)).size === items.length, 'Duplicate focus task.')
    return items
  },
}
function widget(row) {
  return { value: JSON.parse(row.payload), version: row.version, updated: row.updated }
}
export async function readWidgets(db) {
  const rows = await db.prepare('SELECT * FROM orbit_widgets').all()
  return { ...defaultWidgets, ...Object.fromEntries(rows.results.map((r) => [r.name, widget(r)])) }
}
export async function saveWidget(db, name, data) {
  requireValue(Object.hasOwn(normalize, name), 'Unknown module.')
  const value = normalize[name](data.value)
  const version = data.version
  requireValue(Number.isInteger(version) && version >= 0, 'Include the current module version.')
  if (version !== 0)
    requireValue(
      await db.prepare('SELECT name FROM orbit_widgets WHERE name=?').bind(name).first(),
      'This module has no saved version yet.',
      409,
    )
  const r = await db
    .prepare(
      'INSERT INTO orbit_widgets (name,payload,updated) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload,updated=excluded.updated,version=orbit_widgets.version+1 WHERE orbit_widgets.version=? RETURNING *',
    )
    .bind(name, JSON.stringify(value), Date.now(), version)
    .first()
  requireValue(r, 'This module changed on another device. Review the latest version first.', 409)
  return { name, widget: widget(r) }
}
