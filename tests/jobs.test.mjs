import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getReports,
  parseReport,
  stageCounts,
  boardRows,
  listingURL,
  dayString,
} from '../common/jobs.js'
import { snapshot, partial } from './job-report.mjs'

test('Job reports keep the latest full board, date notes, grouped leads and role names with commas', () => {
  const first = { ...snapshot, created: 2, id: 'a' }
  const reports = getReports([
    first,
    { ...partial, id: 'b', created: 3 },
    { ...first, created: 30, archived: true },
    { ...first, library: true },
    { ...first, title: 'Jobs report on the local economy' },
  ])
  assert.equal(reports.length, 2)
  assert.equal(reports[0].complete, false)
  const current = reports.find((r) => r.complete)
  assert.deepEqual(stageCounts(current.jobs), {
    action: 3,
    applied: 2,
    interview: 1,
    hold: 1,
    offer: 0,
    closed: 0,
  })
  assert.equal(current.calendar.length, 2)
  assert.equal(current.groups.find((g) => g.key === 'found').count, 12)
  assert.equal(current.groups.find((g) => g.key === 'rejected').count, 2)
  assert.match(current.changes, /new design role/)
  assert.equal(current.jobs[1].role, 'Research Intern, Speech')
  assert.equal(current.jobs[2].due, '2027-04-12')
  assert.equal(current.jobs[2].url, 'https://example.org/role')
  assert.equal(current.jobs[0].location, 'Remote')
  assert.equal(current.jobs[3].company, 'Atlas Studio')
  assert.match(current.jobs[3].next, /portfolio/)
  assert.equal(
    parseReport({
      ...first,
      body: 'Your step (8)\n- One, Role, City.\nApplied (3)\n- Two, Role, City.',
    }).complete,
    false,
  )
})
test('Personal progress follows the same role only and never edits an agent report', () => {
  const report = parseReport(snapshot)
  const job = report.jobs[0]
  const draft = { ...job, stage: 'offer', next: 'My private note', manual: false }
  const manual = {
    company: 'Other',
    role: 'Role',
    location: 'City',
    manual: true,
    stage: 'action',
    due: '',
    next: '',
  }
  const rows = boardRows(report, [draft, manual])
  assert.equal(rows.length, report.jobs.length + 1)
  assert.equal(rows[0].stage, 'offer')
  assert.equal(rows[0].original.stage, 'interview')
  assert.equal(rows[4].stage, 'action')
  assert.ok(!JSON.stringify(report).includes('My private note'))
  assert.equal(boardRows(null, [draft, manual]).length, 1)
  assert.equal(boardRows(report)[0].stage, 'interview')
  const due = { ...job, fields: ['due'], due: '2027-04-07', manual: false }
  const nextReport = { jobs: [{ ...job, stage: 'offer', next: 'Check terms' }] }
  const revised = boardRows(nextReport, [due])[0]
  assert.equal(revised.stage, 'offer')
  assert.equal(revised.next, 'Check terms')
  assert.equal(revised.due, '2027-04-07')
})
test('Future posts support a single structured role, strict dates, direct links and international text', () => {
  const one = parseReport({
    ...snapshot,
    title: '지원 현황 · 1월',
    body: '## 지원 완료 (1)\n- 별빛 | 엔지니어 | 서울 | 답변 확인 | 2028-02-29 | https://example.org/jobs/42',
  })
  assert.equal(one.complete, true)
  assert.equal(one.jobs[0].stage, 'applied')
  assert.equal(one.jobs[0].due, '2028-02-29')
  assert.equal(dayString('2027-02-29'), '')
  assert.equal(listingURL('javascript:alert(1)'), '')
  const personalized = new URL('https://example.org/role')
  personalized.username = 'applicant'
  assert.equal(listingURL(personalized.href), '')
  assert.equal(listingURL('http://example.org'), '')
})

import { fixture } from './fixture.mjs'
test('Personal changes sync across refreshes, reject stale versions and remain unavailable through a connector', async (t) => {
  const f = fixture(t)
  await f.login()
  const writer = await f.agent('Career coach', ['publish', 'read', 'organize', 'discuss'])
  assert.match(
    (await f.tool(writer.token, 'orbit_posting_guide')).jobTracker,
    /Job application tracker/,
  )
  const post = await f.tool(writer.token, 'post_to_orbit', snapshot)
  assert.ok(post.trackerUrl.endsWith('#jobs/' + post.id))
  const alerts = await f.api('/api/alerts', { data: { action: 'list' } })
  assert.ok(alerts.items.some((event) => event.target === 'jobs/' + post.id))
  const get = () => f.api('/api/start', { data: {} })
  const first = await get()
  const rows = parseReport(first.posts.find((p) => p.id === post.id)).jobs
  const record = { ...rows[0], next: 'My private follow-up', manual: false, stage: 'offer' }
  const change = (value, version = 0, status = 200) =>
    f.api('/api/widgets/jobSteps', { method: 'PUT', data: { version, value } }, status)
  await change([record])
  const saved = await get()
  assert.equal(saved.widgets.jobSteps.version, 1)
  assert.equal(
    boardRows(parseReport(saved.posts.find((p) => p.id === post.id)), saved.widgets.jobSteps.value)[0]
      .stage,
    'offer',
  )
  assert.doesNotMatch(JSON.stringify(saved.posts), /My private follow-up/)
  await change([], 0, 409)
  for (const item of [
    { due: '2027-02-29' },
    { url: 'http://example.org' },
    { stage: 'unknown' },
    { company: '  ' },
  ]) {
    await change([{ ...record, ...item }], 1, 400)
  }
  await change([record, { ...record, company: record.company.toLowerCase() }], 1, 400)
  assert.equal(
    (
      await f.raw('/api/widgets/jobSteps', {
        method: 'PUT',
        data: { version: 1, value: [] },
        token: writer.token,
      })
    ).status,
    403,
  )
  for (const area of ['jobSteps', ['jobSteps']]) {
    const reply = await f.call(writer.token, 'read_orbit_utilities', { area })
    assert.ok(reply.error || reply.result.isError)
    assert.doesNotMatch(JSON.stringify(reply), /My private follow-up/)
  }
  const layout = saved.widgets.layout
  await f.api('/api/widgets/layout', {
    method: 'PUT',
    data: {
      version: layout.version,
      value: { ...layout.value, dashboard: ['jobs', ...layout.value.dashboard] },
    },
  })
  assert.equal((await get()).widgets.layout.value.dashboard[0], 'jobs')
  await change([], 1)
  assert.deepEqual((await get()).widgets.jobSteps.value, [])
})
