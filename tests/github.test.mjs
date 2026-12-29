import { fixture } from './fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readGitHub, gitViewer, summary } from '../worker/github.js'
import { itemState, attention, repository, relatedPosts, sortWork, agentBrief } from '../common/work.js'

const when = '2025-03-27T17:51:38Z'
const commit = (name, c, date = when) => ({
  name,
  target: { oid: c.repeat(40), committedDate: date, messageHeadline: 'New work on ' + name },
})
const issue = (number, more = {}) => ({
  number,
  title: 'Work ' + number,
  updatedAt: when,
  state: 'OPEN',
  ...more,
})
const raw = () => ({
  nameWithOwner: 'team/project',
  isArchived: false,
  defaultBranchRef: commit('main', '1', '2025-03-01T00:00:00Z'),
  refs: { nodes: [commit('same-sha', '1')], pageInfo: { hasNextPage: true, endCursor: 'second' } },
  open: { totalCount: 100 },
  assigned: {
    totalCount: 4,
    nodes: [
      issue(3, {
        assignees: { nodes: [{ login: 'owner' }] },
        labels: { nodes: [{ name: 'blocked' }] },
      }),
    ],
  },
  issues: { nodes: [issue(2, { state: 'CLOSED', stateReason: 'NOT_PLANNED' }), issue(4)] },
  pulls: {
    totalCount: 2,
    nodes: [
      issue(5, {
        headRefName: 'feature/main',
        reviewRequests: { nodes: [{ requestedReviewer: { login: 'owner' } }] },
      }),
      issue(6, {
        author: { login: 'OWNER' },
        mergeable: 'CONFLICTING',
        commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] },
      }),
    ],
  },
  finished: { nodes: [issue(9, { state: 'CLOSED' })] },
  watch0: { ...issue(7, { state: 'MERGED' }), __typename: 'PullRequest' },
})
test('Only GitHub repository names are accepted and matching sources exclude near matches and archived posts', () => {
  for (const name of ['x/y', 'https://github.com/x/y/', 'x/y.git'])
    assert.equal(repository(name), 'x/y')
  for (const v of [
    'owner/.',
    'x/../abc',
    'x/..',
    'x/y/issues/4',
    'https://github.com.evil/x/y',
    'http://github.com/x/y',
    'https://key@' + 'github.com/x/y',
    'https://github.com/x/y?key=x',
    'x/y#frag',
    'x/🤑',
  ])
    assert.equal(repository(v), '')
  const post = { sources: ['https://github.com/X/y/pull/4'] }
  assert.deepEqual(
    relatedPosts(
      [
        post,
        { ...post, archived: true },
        { sources: ['https://github.com/x/yy'] },
        { ...post, removedAt: 100 },
      ],
      'x/y',
    ),
    [post],
  )
})
test('Only fixed read-only queries run. Branches, closed versus merged, blocked and owner-specific attention survive', async () => {
  const calls = []
  const send = async (url, o) => {
    assert.equal(url, 'https://api.github.com/graphql')
    assert.equal(o.redirect, 'error')
    assert.equal(o.headers.authorization, undefined)
    const { query, variables } = JSON.parse(o.body)
    calls.push(variables)
    assert.match(query, /^query /)
    assert.doesNotMatch(query, /\b(mutation|body|diff|patch|email|comments)\b/)
    return Response.json({
      data: {
        viewer: { login: 'owner' },
        repository: variables.cursor
          ? {
              refs: {
                nodes: [commit('feature/reader', '2', '2025-03-29T01:00:00Z')],
                pageInfo: { hasNextPage: false },
              },
            }
          : raw(),
      },
    })
  }
  const viewer = await gitViewer(send)
  const data = await readGitHub('team/project', [7, 12], viewer, send)
  assert.deepEqual(calls, [
    {},
    { owner: 'team', name: 'project', login: 'owner' },
    { owner: 'team', name: 'project', cursor: 'second' },
  ])
  assert.deepEqual(data.missing, [12])
  assert.equal(data.moreBranches, false)
  assert.equal(data.items[0].branch, 'feature/reader')
  assert.equal(data.items.filter((x) => x.kind === 'commit').length, 2)
  const find = (n) => data.items.find((x) => x.number === n)
  assert.equal(itemState(find(2)), 'Not planned')
  assert.equal(itemState(find(9)), 'Closed without merge')
  assert.equal(itemState(find(7)), 'Merged')
  assert.equal(attention(find(3)), 'Blocked')
  assert.equal(attention(find(5)), 'Your review')
  assert.equal(attention({ ...find(5), draft: true }), '')
  assert.equal(attention(find(6)), 'Checks failed')
  assert.equal(attention({ ...find(6), mine: false }), '')
  assert.equal(attention({ ...find(6), state: 'MERGED' }), '')
  assert.equal(data.issues, 100)
})
test('Fail closed on changed identity, bad input, throttling, or incomplete results', async () => {
  const send = (d) => async () => Response.json(d)
  await assert.rejects(
    readGitHub('bogus', [], 'owner', () => assert.fail('invalid input')),
    /invalid/,
  )
  await assert.rejects(
    readGitHub('team/project', [0], 'owner', () => assert.fail('invalid number')),
    /invalid/,
  )
  await assert.rejects(
    readGitHub(
      'team/project',
      [],
      'owner',
      send({ data: { viewer: { login: 'someone' }, repository: raw() } }),
    ),
    /access/,
  )
  await assert.rejects(
    readGitHub(
      'team/project',
      [],
      'owner',
      send({ data: { viewer: { login: 'owner' }, repository: raw() }, errors: [{ type: 'OTHER' }] }),
    ),
    /unavailable/,
  )
  await assert.rejects(
    gitViewer(async () => new Response('', { status: 429 })),
    /limited/,
  )
  await assert.rejects(
    gitViewer(async () => new Response('', { status: 401 })),
    /access/,
  )
})
test('Keep selected targets even on busy boards, avoid duplicate rows, bound unicode and provide a scoped brief', () => {
  const input = raw()
  const followed = [1, 2, 3, 4, 5, 6]
  const huge = '🥝'.repeat(211)
  followed.forEach(
    (n, i) =>
      (input['watch' + i] = {
        ...issue(n, { title: huge, headRefName: huge }),
        __typename: 'PullRequest',
      }),
  )
  input.pulls.nodes = Array.from({ length: 32 }, (_, i) =>
    issue(11 + i, { title: huge, author: { login: 'owner' }, mergeable: 'CONFLICTING' }),
  )
  const data = summary(input, 'owner', followed)
  assert.ok(Buffer.byteLength(JSON.stringify(data)) <= 8300)
  for (const n of followed) assert.equal(data.items.filter((i) => i.number === n).length, 1)
  const track = {
    repo: 'team/project',
    snapshot: data,
    following: followed,
    observed: Date.now(),
    seen: Date.now(),
  }
  const p = { id: 'p', title: 'Project', tasks: [{ title: 'Check release' }] }
  const h = { next: 'Approve release?', needsOwner: true, agent: 'Writer', created: Date.now() }
  const rows = sortWork([{ id: 'a' }, p], { tracking: { p: track }, handoffs: { p: h } })
  assert.equal(rows[0].title, h.next)
  const text = agentBrief(
    p,
    track,
    h,
    data.items.find((r) => r.number === 1),
  )
  assert.match(text, /github.com\/team\/project\/pull\/1/)
  assert.match(text, /Check release/)
  assert.match(text, /Approve release/)
  assert.doesNotMatch(text, /\/pull\/2/)
})
test('A brief gateway outage retries once. Throttling and sign-in errors never retry', async () => {
  let count = 0
  const send = async () =>
    ++count === 1
      ? new Response('', { status: 502 })
      : Response.json({ data: { viewer: { login: 'owner' } } })
  assert.equal(await gitViewer(send), 'owner')
  assert.equal(count, 2)
  for (const status of [401, 403, 429]) {
    count = 0
    await assert.rejects(
      gitViewer(async () => {
        count++
        return new Response('', { status })
      }),
    )
    assert.equal(count, 1)
  }
})
test('Workspace GitHub access stays server side and a failed refresh retains the prior observation', async (t) => {
  const f = fixture(t, { ORBIT_GITHUB_TOKEN: 'test-github-value' })
  await f.login()
  let deny = false
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options })
    if (deny) return new Response(null, { status: 403 })
    const repository = raw()
    repository.refs.pageInfo = { hasNextPage: false }
    return Response.json({
      data: {
        viewer: {
          login: 'owner',
          repositories: {
            nodes: [{ nameWithOwner: 'team/project' }, { nameWithOwner: 'team/not-selected' }],
          },
        },
        repository,
      },
    })
  })
  const work = (data) => f.api('/api/work', { data })
  const browse = await work({ action: 'browse' })
  assert.ok(browse.choices.includes('team/project'))
  const result = await work({ action: 'connect', repo: 'team/project' })
  const id = result.projects[0].id
  assert.equal(result.results[id], 'ok')
  const observed = result.work.tracking[id].observed
  assert.ok(observed)
  const state = await f.api('/api/start', { data: {} })
  assert.equal(state.githubEnabled, true)
  assert.doesNotMatch(JSON.stringify(state), /test-github-value|not-selected/)
  assert.ok(
    calls.every(
      (c) =>
        c.url === 'https://api.github.com/graphql' &&
        c.options.redirect === 'error' &&
        c.options.headers.authorization === 'Bearer test-github-value',
    ),
  )
  deny = true
  const failed = await work({ action: 'sync' })
  assert.equal(failed.results[id], 'access')
  assert.equal(failed.work.tracking[id].observed, observed)
  assert.equal(failed.work.tracking[id].failure, 'access')
})
