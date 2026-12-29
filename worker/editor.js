import { workBrief } from './work.js'
import {
  obj,
  requireValue,
  getId,
  editPost,
  postById,
  projects,
  projectById,
  upsertProject,
  updateMark,
} from './model.js'
import { listDates, saveDate } from './dates.js'
import { MODULES } from '../common/layout.js'
import { readWidgets, saveWidget } from './widgets.js'
import { SITE } from './guide.js'
import { readUsage, recordUsage, removeUsage, usageGuide } from './usage.js'

const record = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const str = (maxLength = 80) => ({ type: 'string', maxLength })
const pick = (values) => ({ type: 'string', enum: values })
const list = (items, maxItems) => ({ type: 'array', items, maxItems })
const bool = { type: 'boolean' }
const rev = { type: 'integer', minimum: 1 }
const tool = (name, title, description, inputSchema = record({}), readOnlyHint = true) => ({
  name,
  title,
  description,
  inputSchema,
  annotations: {
    readOnlyHint,
    openWorldHint: false,
    ...(!readOnlyHint && { destructiveHint: name.startsWith('edit_'), idempotentHint: false }),
  },
})
const change = (properties) =>
  record({ id: str(), version: rev, changes: record(properties) }, ['id', 'version', 'changes'])
const projectFields = {
  title: str(74),
  archived: bool,
  description: str(1200),
  color: pick(['violet', 'orange', 'blue', 'green', 'rose', 'sky']),
  icon: pick(['orbit', 'layers', 'code', 'book', 'target', 'idea', 'flask']),
  tasks: list(record({ id: str(), title: str(240), done: bool }, ['title', 'done']), 250),
  links: list(str(), 400),
}
const dateFields = {
  title: str(110),
  day: str(10),
  clock: str(5),
  postId: str(),
  projectId: str(),
  done: bool,
}
const postEditable = [
  'title',
  'body',
  'summary',
  'topic',
  'cards',
  'sources',
  'cover',
  'coverId',
  'videoId',
  'duration',
  'fileId',
  'fileName',
  'library',
]
const moduleList = list(pick(Object.keys(MODULES)), Object.keys(MODULES).length)
export function extraTools(schema) {
  return [
    tool(
      'edit_orbit_post',
      'Edit an Orbit post',
      'Edit an Orbit post or material in place. Call read_orbit first. Send its ID, version and only changed fields. Arrays replace the full array. Use library true to move a note into the library, false to return it to the feed. Re-read to verify.',
      change(Object.fromEntries(postEditable.map((k) => [k, schema.properties[k]]))),
      false,
    ),
    tool(
      'pin_orbit_post',
      'Pin or unpin a post',
      'On an explicit request, pin or unpin an Orbit post or material. Pinned items appear in the pinned posts module. Does not change other marks.',
      record({ id: str(), pinned: bool }, ['id', 'pinned']),
      false,
    ),
    tool(
      'read_orbit_workspace',
      'Read Orbit projects, dates or layout',
      'Read the requested section with stable IDs and versions before editing. Includes project tasks, GitHub updates, agent handoffs and linked post IDs, dashboard dates, pinned titles or the module layout. No personal scratch notes or billing settings.',
      record({ area: pick(['projects', 'dates', 'pins', 'layout']) }, ['area']),
    ),
    tool(
      'edit_orbit_project',
      'Edit an Orbit project',
      'Read projects first. Update fields using the current version. Archive or reopen with archived true or false. Arrays replace the complete list. For individual changes prefer edit_orbit_task or link_orbit_posts.',
      change(projectFields),
      false,
    ),
    tool(
      'edit_orbit_dday',
      'Edit an Orbit D-day',
      'Use read_orbit_workspace dates first. Update just the requested fields of one countdown, including completion or reopening. Dates and times use the workspace time zone. Verify the new version.',
      change(dateFields),
      false,
    ),
    tool(
      'edit_orbit_layout',
      'Customize Orbit modules',
      'Read the layout first. Change only the requested surface. Supply its full ordered list of modules to display. Preserve other modules and verify the result.',
      record({ version: { type: 'integer', minimum: 0 }, dashboard: moduleList, feed: moduleList }, [
        'version',
      ]),
      false,
    ),
    tool(
      'orbit_usage_guide',
      'Usage instructions',
      'Read the format for reporting actual quota observations.',
    ),
    tool(
      'read_orbit_usage',
      'Read usage',
      'List saved counters. Check observedAt before relying on them.',
    ),
    tool(
      'record_orbit_usage',
      'Report usage',
      'Report observed units remaining and total allowance. Use your own counter name and original observation time. Never send credentials.',
      record(
        {
          name: str(60),
          unit: str(24),
          remaining: { type: 'number', minimum: 0 },
          allowance: { type: 'number', minimum: 0 },
          observedAt: str(40),
          resetAt: str(40),
        },
        ['name', 'remaining', 'allowance', 'unit', 'observedAt'],
      ),
      false,
    ),
    tool(
      'remove_orbit_usage',
      'Remove a counter',
      'Remove a counter reported by this connection. Use its exact last observation time.',
      record({ name: str(60), observedAt: str(40) }, ['name', 'observedAt']),
      false,
    ),
  ]
}

function changes(args, original, fields) {
  requireValue(
    args.version === original.version,
    'This item changed. Read the current version and reconcile the edit.',
    409,
  )
  requireValue(
    obj(args.changes) &&
      Object.keys(args.changes).length > 0 &&
      Object.keys(args.changes).every((k) => fields.includes(k)),
    'Provide only supported changed fields.',
  )
  return { ...original, ...args.changes, version: args.version }
}
export async function editorCall(db, name, args, resources) {
  switch (name) {
    case 'edit_orbit_post': {
      const post = await postById(db, args.id, false)
      const next = changes(args, post, postEditable)
      requireValue(
        !('fileId' in args.changes || 'fileName' in args.changes) ||
          next.library ||
          (post.library && !next.fileId && !next.fileName),
        'Only library notes can hold a document.',
      )
      requireValue(
        !('videoId' in args.changes || 'duration' in args.changes) ||
          ['short', 'video'].includes(post.kind),
        'This post does not accept a replacement video.',
      )
      if ('library' in args.changes) {
        requireValue(
          post.kind === 'note' && typeof next.library === 'boolean',
          'Only notes can move between feed and library.',
        )
        requireValue(
          next.library || !next.fileId,
          'Keep this attachment in the library or explicitly detach the file before moving.',
        )
      }
      if ('videoId' in args.changes && next.videoId !== post.videoId && !('duration' in args.changes))
        delete next.duration
      await editPost(db, post.id, next, { allowMove: true, bucket: resources.bucket })
      return { post: await postById(db, post.id, false) }
    }
    case 'pin_orbit_post': {
      requireValue(typeof args.pinned === 'boolean', 'Set pinned to true or false.')
      const old = await postById(db, args.id)
      requireValue(!old.archived || !args.pinned, 'Restore the archived post before pinning it.')
      const p =
        !!old.pinnedAt === args.pinned ? old : await updateMark(db, args.id, { pinned: args.pinned })
      return { id: p.id, title: p.title, url: p.url, pinned: !!p.pinnedAt }
    }
    case 'read_orbit_workspace': {
      if (args.area === 'projects') {
        const list = await projects(db)
        const updates = (await workBrief(db, {}, list)).projects.filter((p) => p.repo || p.handoff)
        return { projects: list, updates }
      }
      if (args.area === 'dates') return { dates: await listDates(db) }
      if (args.area === 'pins')
        return {
          pins: (
            await db
              .prepare(
                'SELECT id,json_extract(payload,?) AS title FROM posts WHERE pinned_at>0 AND archived=0 ORDER BY pinned_at DESC',
              )
              .bind('$.title')
              .all()
          ).results,
        }
      if (args.area === 'layout') return { layout: (await readWidgets(db)).layout, modules: MODULES }
      requireValue(false, 'Choose projects, dates, pins or layout.')
      break
    }
    case 'edit_orbit_project': {
      const old = await projectById(db, args.id)
      const next = changes(args, old, Object.keys(projectFields))
      requireValue(
        typeof next.archived === 'boolean' || !('archived' in args.changes),
        'Choose archived or open.',
      )
      if ('links' in args.changes) {
        requireValue(
          Array.isArray(next.links) && next.links.length <= 400,
          'Choose valid project links.',
        )
        const keys = next.links.map(getId)
        const count = await db
          .prepare('SELECT COUNT(*) AS n FROM posts WHERE id IN (SELECT value FROM json_each(?))')
          .bind(JSON.stringify(keys))
          .first()
        requireValue(count.n === keys.length, 'Check linked post IDs for missing or duplicate items.')
      }
      const project = await upsertProject(db, args.id, next)
      return { project, url: SITE + '/#project/' + args.id }
    }
    case 'edit_orbit_dday': {
      const d = (await listDates(db)).find((x) => x.id === args.id)
      requireValue(d, 'Date not found.', 404)
      const next = changes(args, d, Object.keys(dateFields))
      requireValue(typeof next.done === 'boolean', 'Choose completed or open.')
      return { date: await saveDate(db, d.id, next), url: SITE + '/#dates' }
    }
    case 'edit_orbit_layout': {
      const current = (await readWidgets(db)).layout
      requireValue(args.version === current.version, 'Read the current layout first.', 409)
      requireValue(args.dashboard || args.feed, 'Provide at least one ordered module list.')
      return {
        layout: (
          await saveWidget(db, 'layout', {
            version: args.version,
            value: {
              dashboard: args.dashboard ?? current.value.dashboard,
              feed: args.feed ?? current.value.feed,
            },
          })
        ).widget,
        url: SITE + '/#dashboard',
      }
    }
    case 'orbit_usage_guide':
      return usageGuide
    case 'read_orbit_usage':
      return readUsage(db, false)
    case 'record_orbit_usage':
      return recordUsage(db, args, resources.principal)
    case 'remove_orbit_usage':
      return removeUsage(db, args, resources.principal)
  }
}
