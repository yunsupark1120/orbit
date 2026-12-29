import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture } from './fixture.mjs'
import { addDays, localClock, localDay } from '../common/profile.js'
import { layouts, selectedLayout, MODULES } from '../common/layout.js'
import { findDates } from '../common/context.js'
import { permissions } from '../common/permissions.js'

const note = {
  kind: 'note',
  title: 'A better index',
  body: 'Start with a short README.',
  topic: 'Guides',
  requestId: 'intro',
}
const now = () => new Date().toISOString()
const full = async (f) => (await f.agent('Writer', Object.keys(permissions))).token
const start = (f) => f.api('/api/start', { data: {} })
test('Custom briefing guidance and personal preferences are stored locally and validated', async (t) => {
  const f = fixture(t)
  await f.login()
  const profile = {
    name: 'Observatory',
    displayName: 'Personal label',
    agentLabel: 'Journal',
    timeZone: 'America/Toronto',
    accent: 'ocean',
    language: 'French',
    instructions: 'Use short paragraphs.',
    videoInstructions: 'Show a worked example.',
    briefingName: 'Résumé',
    briefing: 'Start with the date.',
    topics: ['Reading', 'Reading', 'Research'],
    secret: 'ignored',
  }
  const updated = (await f.api('/api/profile', { method: 'PUT', data: profile })).profile
  assert.deepEqual(updated.topics, ['Reading', 'Research'])
  assert.ok(!('secret' in updated))
  assert.deepEqual((await start(f)).profile, updated)
  await f.api('/api/profile', { method: 'PUT', data: { timeZone: 'Bad/Test' } }, 400)
  await f.api('/api/profile', { method: 'PUT', data: { accent: 'constructor' } }, 400)
  const { token } = await f.agent('Digest', ['publish'])
  const guide = await f.tool(token, 'orbit_posting_guide')
  assert.equal(guide.author, 'Digest')
  assert.equal(guide.language, 'French')
  assert.match(guide.briefing, /Start with the date/)
  assert.match(guide.shorts, /Show a worked example/)
  assert.doesNotMatch(JSON.stringify(guide), /Personal label/)
  assert.equal(guide.today, localDay(Date.now(), profile.timeZone))
  const body = { kind: 'briefing', title: 'Friday edition', body: 'Pick a topic for next week.' }
  const first = await f.tool(token, 'post_to_orbit', body)
  assert.equal((await f.tool(token, 'post_to_orbit', body)).created, false)
  assert.equal(
    (await f.call(token, 'post_to_orbit', { ...body, title: 'Different' })).result.isError,
    true,
  )
  const other = await f.agent('News', ['publish'])
  const second = await f.tool(other.token, 'post_to_orbit', body)
  assert.notEqual(first.id, second.id)
  const { posts } = await start(f)
  assert.equal(posts.length, 2)
  assert.equal(posts[0].topic, 'Résumé')
  assert.equal(posts[0].date, guide.today)
  const inbox = await f.api('/api/alerts', { data: { action: 'list' } })
  assert.equal(inbox.items.length, 2)
  assert.equal(inbox.settings.previews, false)
})
test('Local dates follow daylight saving transitions and date-only calculations use calendar days', () => {
  assert.equal(localClock('2025-03-09T06:59:00Z', 'America/New_York'), '2025-03-09T01:59')
  assert.equal(localClock('2025-03-09T07:01:00Z', 'America/New_York'), '2025-03-09T03:01')
  assert.equal(addDays('2024-02-28', 1), '2024-02-29')
  assert.equal(addDays('2025-12-31', 1), '2026-01-01')
  const dates = findDates({
    ...note,
    date: '2025-03-11',
    body: 'First draft due March 18, 2025 at 14:20.\nNext release on 2025-03-21.',
  })
  assert.equal(dates[0].day, '2025-03-18')
  assert.equal(dates[0].clock, '14:20')
})
test('Retry-safe publishing, version checks, cards and owner-only reflections', async (t) => {
  const f = fixture(t)
  await f.login()
  const a = await full(f),
    reader = (await f.agent('Reader', ['read'])).token
  const payload = {
    ...note,
    cards: [
      { title: 'Choose', text: 'First idea' },
      { title: 'Write', text: 'Then begin' },
    ],
    sources: ['https://example.org/index'],
  }
  const results = await Promise.all([
    f.tool(a, 'post_to_orbit', payload),
    f.tool(a, 'post_to_orbit', payload),
  ])
  assert.equal(results.filter((i) => i.created).length, 1)
  const { id, url } = results[0]
  assert.equal(url, f.origin + '/#post/' + id)
  const p = (await f.tool(a, 'read_orbit', { id })).post
  assert.equal(p.author, 'Writer')
  assert.equal(p.cards.length, 2)
  await f.api('/api/posts/' + id, {
    method: 'PATCH',
    data: { memo: 'projected comments', saved: true },
  })
  const privatePost = (await f.tool(a, 'read_orbit', { id, personal: true })).post
  assert.equal(privatePost.memo, 'projected comments')
  assert.ok(!('memo' in (await f.tool(reader, 'read_orbit', { id })).post))
  assert.equal((await f.tool(reader, 'search_orbit', { query: 'projected comments' })).posts.length, 0)
  const found = (await f.tool(reader, 'search_orbit', { author: 'Writer' })).posts
  assert.equal(found.length, 1)
  assert.ok(!('saved' in found[0]))
  const change = { id, version: p.version, changes: { title: 'Updated' } }
  const updated = await f.tool(a, 'edit_orbit_post', change)
  assert.equal(updated.post.version, p.version + 1)
  assert.equal((await f.call(a, 'edit_orbit_post', change)).result.isError, true)
  assert.equal(
    (await f.call(a, 'post_to_orbit', { ...note, sources: ['http://example.org'] })).result.isError,
    true,
  )
  assert.equal(
    (
      await f.call(a, 'post_to_orbit', {
        ...note,
        sources: ['https://user:pass' + '@' + 'example.org'],
      })
    ).result.isError,
    true,
  )
  assert.equal((await f.tool(a, 'pin_orbit_post', { id, pinned: true })).pinned, true)
  const local = await f.api('/api/posts', { data: { ...note, author: 'Writer' } }, 201)
  assert.equal(local.post.author, 'You')
  assert.notEqual(local.id, id)
})
test('Owner controls panel visibility. Another connection cannot read or replace this report', async (t) => {
  const f = fixture(t)
  await f.login()
  const a = (await f.agent('Report', ['panels'])).token
  const b = (await f.agent('Second', ['panels'])).token
  const input = {
    key: 'updates',
    title: 'A report',
    summary: 'A short update',
    rows: [{ label: 'Next', value: 'Review' }],
    observedAt: new Date(Date.now() - 5000).toISOString(),
    staleAfterHours: 24,
  }
  const p = await f.tool(a, 'report_orbit_panel', input)
  assert.ok(p.updated)
  assert.equal((await f.tool(a, 'report_orbit_panel', input)).updated, false)
  assert.deepEqual((await f.tool(b, 'read_orbit_panels')).panels, [])
  const other = await f.tool(b, 'report_orbit_panel', input)
  assert.notEqual(p.id, other.id)
  const hidden = await f.api('/api/panels', {
    method: 'PATCH',
    data: { id: p.id, version: p.version, hidden: true },
  })
  assert.ok(hidden.panels.find((x) => x.id === p.id).hidden)
  assert.equal(
    (await f.call(a, 'report_orbit_panel', { ...input, source: 'javascript:void(0)' })).result.isError,
    true,
  )
  const next = await f.tool(a, 'report_orbit_panel', {
    ...input,
    observedAt: now(),
    summary: 'Complete',
  })
  assert.equal((await f.call(a, 'report_orbit_panel', input)).result.isError, true)
  const state = await start(f)
  assert.equal(state.panels.length, 2)
  assert.ok(state.panels.find((x) => x.id === p.id).hidden)
  assert.equal(state.panels.find((x) => x.id === other.id).summary, input.summary)
  await f.api('/api/panels', { method: 'DELETE', data: p }, 409)
  const removed = await f.api('/api/panels', { method: 'DELETE', data: next })
  assert.equal(removed.panels.length, 1)
})
test('Project handoffs, tasks, dates and layout changes use stable references', async (t) => {
  const f = fixture(t)
  await f.login()
  const token = await full(f)
  const project = (
    await f.tool(token, 'create_orbit_project', { requestId: 'reading', title: 'Reading log' })
  ).project
  const projectId = project.id
  const result = await f.tool(token, 'edit_orbit_task', {
    projectId,
    version: project.version,
    action: 'add',
    taskId: 'one',
    title: 'Write the next entry',
  })
  assert.equal(result.task.done, false)
  const w = (await f.agent('Reporter', ['publish'])).token
  assert.deepEqual((await f.tool(w, 'orbit_posting_guide')).projects, [])
  const post = await f.tool(token, 'post_to_orbit', { ...note, projectId })
  const date = (
    await f.tool(token, 'add_orbit_dday', {
      requestId: 'review',
      title: 'Review',
      projectId,
      postId: post.id,
      day: '2030-02-28',
    })
  ).date
  assert.equal(date.projectId, projectId)
  const handoff = await f.tool(token, 'record_orbit_handoff', {
    projectId,
    requestId: 'first',
    summary: 'A note is ready.',
    next: 'Choose an editor.',
    needsOwner: true,
  })
  assert.equal(handoff.handoff.agent, 'Writer')
  const brief = await f.tool(token, 'read_orbit_work', { projectId })
  assert.equal(brief.projects[0].handoff.next, 'Choose an editor.')
  assert.equal(brief.projects[0].nextTask, 'Write the next entry')
  const { layout } = await f.tool(token, 'read_orbit_workspace', { area: 'layout' })
  const edited = await f.tool(token, 'edit_orbit_layout', {
    version: layout.version,
    feed: ['days', 'panels', 'pins'],
  })
  assert.deepEqual(edited.layout.value.feed, ['days', 'panels', 'pins'])
  await f.api(
    '/api/widgets/layout',
    {
      method: 'PUT',
      data: { version: edited.layout.version, value: { dashboard: ['usage', 'usage'], feed: [] } },
    },
    400,
  )
})
test('Usage reports have timestamps, reject stale updates and only permit removal by reporter or owner', async (t) => {
  const f = fixture(t)
  await f.login()
  const token = (await f.agent('Meter', ['usage'])).token
  const other = (await f.agent('Another meter', ['usage'])).token
  const clock = Date.now()
  const data = {
    name: 'Requests',
    unit: 'calls',
    remaining: 12,
    allowance: 50,
    observedAt: new Date(clock).toISOString(),
    resetAt: new Date(clock + 86400000).toISOString(),
  }
  const saved = await f.tool(token, 'record_orbit_usage', data)
  assert.equal(saved.counters[0].reporter, 'Meter')
  assert.equal(saved.counters[0].resetAt, data.resetAt)
  assert.equal(
    (await f.call(token, 'record_orbit_usage', { ...data, remaining: 100 })).result.isError,
    true,
  )
  assert.equal(
    (
      await f.call(token, 'record_orbit_usage', {
        ...data,
        observedAt: new Date(clock - 1).toISOString(),
      })
    ).result.isError,
    true,
  )
  const remove = { name: data.name, observedAt: data.observedAt }
  assert.equal((await f.call(other, 'remove_orbit_usage', remove)).result.isError, true)
  assert.equal((await f.tool(token, 'remove_orbit_usage', remove)).counters.length, 0)
})
test('Starter layouts contain unique known modules and allow custom orders', () => {
  for (const [key, layout] of Object.entries(layouts)) {
    for (const page of ['dashboard', 'feed']) {
      assert.equal(new Set(layout[page]).size, layout[page].length)
      assert.ok(layout[page].every((k) => Object.hasOwn(MODULES, k)))
      assert.equal(selectedLayout(page, layout[page]), key)
    }
  }
  assert.equal(selectedLayout('dashboard', ['pins', 'timer']), '')
})
