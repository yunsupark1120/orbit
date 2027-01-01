import test from 'node:test'
import assert from 'node:assert/strict'
import { updateOrbit } from '../cloudflare/update.js'
import { router } from '../server/router.mjs'
import { openSession } from '../server/auth.mjs'
import { localEnv } from '../scripts/local.mjs'
const env = { ORBIT_UPDATE_REPO: 'example/personal', ORBIT_UPDATE_TOKEN: 'test-only' }
const oid = (n) => n.toString(16).padStart(40, '0')
const file = (path, n) => ({ path, type: 'blob', mode: '100644', sha: oid(n), size: 1 })
const tree = (n, files) => ({ sha: oid(n), truncated: false, tree: files })
const before = [
  'package.json',
  'package-lock.json',
  'common/releases.json',
  'wrangler.jsonc',
  'cloudflare/index.js',
  'web/local.jsx',
  'web/remove.jsx',
].map(file)
function fixture() {
  const local = tree(10, [
    ...before.filter((f) => f.path !== 'wrangler.jsonc' && f.path !== 'web/local.jsx'),
    file('wrangler.jsonc', 40),
    file('web/local.jsx', 41),
    file('custom.jsx', 42),
  ])
  const release = tree(11, [...before.slice(1, -1), file('package.json', 21), file('web/new.jsx', 22)])
  const latest = { draft: false, prerelease: false, tag_name: 'v0.5.0' }
  const branch = { object: { sha: local.sha, type: 'commit' } }
  const calls = []
  const request = async (url, options) => {
    assert.equal(new URL(url).hostname, 'api.github.com')
    assert.equal(options.redirect, 'manual')
    if (options.method === 'POST') {
      assert.equal(url, 'https://api.github.com/graphql')
      calls.push(JSON.parse(options.body).variables.input)
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: oid(91) } } } })
    }
    if (url.endsWith('/latest')) return Response.json(latest)
    if (url.includes('/git/ref/heads/main')) return Response.json(branch)
    if (url.includes('/git/trees/')) {
      if (url.includes('example/personal')) return Response.json(local)
      return Response.json(url.includes('/v0.4.1?') ? tree(9, before) : release)
    }
    const sha = url.split('/').at(-1)
    return Response.json({
      sha,
      encoding: 'base64',
      size: 1,
      content: btoa(sha === oid(21) ? '{"version":"0.5.0"}' : 'x'),
    })
  }
  const run = (approval = null) => updateOrbit(env, '0.4.1', approval, request)
  return { run, local, release, calls, latest, branch, request }
}
test('One owner action updates a stable release atomically and retains custom files, bindings and edits', async () => {
  const { run, calls, local, release } = fixture()
  const preview = await run()
  assert.equal(preview.state, 'ready')
  assert.equal(preview.count, 3)
  assert.equal(calls.length, 0)
  assert.ok(!JSON.stringify(preview).includes(env.ORBIT_UPDATE_TOKEN))
  const sent = await run(preview.proposal)
  assert.equal(sent.state, 'building')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].expectedHeadOid, local.sha)
  assert.deepEqual(calls[0].branch, {
    repositoryNameWithOwner: env.ORBIT_UPDATE_REPO,
    branchName: 'main',
  })
  assert.deepEqual(
    calls[0].fileChanges.additions.map((x) => x.path),
    ['package.json', 'web/new.jsx'],
  )
  assert.deepEqual(calls[0].fileChanges.deletions, [{ path: 'web/remove.jsx' }])
  local.tree = release.tree
  assert.equal((await run(preview.proposal)).state, 'building')
  assert.equal(calls.length, 1)
})
test('Conflicting edits, migrations, file collisions and stale or retargeted approvals never write', async () => {
  for (const path of ['package.json', 'web/new.jsx', 'web/remove.jsx', 'web/new.jsx/custom']) {
    const { local, calls, run } = fixture()
    const { proposal } = await run()
    local.tree = local.tree.filter((f) => f.path !== path).concat(file(path, 800))
    assert.equal((await run(proposal)).state, 'review')
    assert.equal(calls.length, 0)
  }
  for (const path of [
    'drizzle/0009.sql',
    'wrangler.jsonc',
    '.github/workflows/build.yml',
    'cloudflare/store.js',
  ]) {
    const { release, run, calls } = fixture()
    const { proposal } = await run()
    release.tree = release.tree.filter((f) => f.path !== path).concat(file(path, 888))
    assert.equal((await run(proposal)).state, 'review')
    assert.equal(calls.length, 0)
  }
  const { run, release, calls, branch } = fixture()
  const { proposal } = await run()
  await assert.rejects(run({ ...proposal, repo: 'elsewhere/test' }), /changed/)
  branch.object.sha = oid(55)
  await assert.rejects(run(proposal), /changed/)
  release.truncated = true
  await assert.rejects(run(proposal), /Incomplete/)
  assert.equal(calls.length, 0)
})
test('No implicit writes on checks, stale releases, development builds, missing credentials or API errors', async () => {
  const { request, latest, calls, run } = fixture()
  assert.equal((await updateOrbit({}, '0.4.1')).state, 'setup')
  assert.equal((await updateOrbit(env, '0.4.2-dev.1')).state, 'development')
  latest.tag_name = 'v0.4.0'
  assert.equal((await run()).state, 'current')
  latest.prerelease = true
  await assert.rejects(run(), /stable/)
  latest.prerelease = false
  latest.tag_name = 'v0.5.0'
  const { proposal } = await run()
  await assert.rejects(
    updateOrbit(env, '0.4.1', proposal, (url, o) =>
      o.method === 'POST'
        ? Response.json({ errors: [{ message: 'sensitive detail' }] })
        : request(url, o),
    ),
    /protection/,
  )
  assert.equal(calls.length, 0)
})
test('Only a signed-in owner can authorize an update from the same origin', async (t) => {
  const data = localEnv()
  t.after(() => data.close())
  const origin = 'https://example.org'
  let writes = 0
  const handle = router(
    {
      origin,
      secure: true,
      updateRelease: (a) => {
        if (a) writes++
        return { state: 'current' }
      },
    },
    data,
    {},
  )
  const cookie = openSession(data.sql, { secure: true }).split(';')[0]
  const submit = (headers) =>
    handle(
      new Request(origin + '/api/release-update', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin, ...headers },
        body: '{"head":"test"}',
      }),
    )
  assert.equal((await submit({})).status, 401)
  assert.equal((await submit({ cookie, origin: 'https://other.example' })).status, 403)
  assert.equal((await submit({ cookie, authorization: 'Bearer test' })).status, 401)
  assert.equal(writes, 0)
  assert.equal((await submit({ cookie })).status, 200)
  assert.equal(writes, 1)
})
