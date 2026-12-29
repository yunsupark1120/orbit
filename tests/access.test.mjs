import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import { configuration } from '../server/config.mjs'
import { rotateOwner, digest } from '../server/auth.mjs'
import { permissions, toolScopes } from '../common/permissions.js'

test('No implicit operator, trust in forwarded identity or automatic paid features', async (t) => {
  const f = fixture(t)
  for (const path of ['/api/feed', '/api/agents', '/orbit-guide.json', '/media/fake', '/api/usage']) {
    const r = await f.raw(path, {
      headers: {
        'x-forwarded-user': 'owner',
        'x-orbit-client': 'server',
        'x-forwarded-host': 'orbit.example',
      },
    })
    assert.equal(r.status, 401)
  }
  const publicPage = await f.raw('/')
  assert.match(await publicPage.text(), /Owner key/)
  assert.match(publicPage.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(
    (await f.raw('/api/start', { data: {}, headers: { origin: 'https://other.example' } })).status,
    403,
  )
  assert.equal((await f.raw('/', { headers: { host: 'other.example' } })).status, 421)
  assert.equal((await f.raw('/auth/login', { form: { secret: f.key } })).status, 403)
  assert.equal((await f.raw('/auth/login', { signed: true, form: { secret: 'bad' } })).status, 401)
  const response = await f.login(f.key, '//other.example')
  assert.equal(response.headers.get('location'), '/')
  assert.match(
    response.headers.get('set-cookie'),
    /^__Host-orbit=.+HttpOnly; SameSite=Lax; Path=\/; Max-Age=\d+; Secure$/,
  )
  assert.equal(
    f.sql.prepare("SELECT value FROM credentials WHERE key='owner'").get().value,
    digest(f.key),
  )
  await f.api('/api/start', { data: {}, headers: { origin: null } }, 403)
  await f.api('/api/start', { data: {}, headers: { 'sec-fetch-site': 'cross-site' } }, 403)
  const state = await f.api('/api/start', { data: {} })
  assert.deepEqual(state.posts, [])
  assert.deepEqual(state.projects, [])
  assert.deepEqual(state.usage, { counters: [] })
  assert.equal(state.githubEnabled, false)
  assert.equal(state.assistant.enabled, false)
  assert.equal(state.profile.timeZone, 'UTC')
  await f.api('/api/work', { data: { action: 'browse' } }, 503)
  await f.api('/api/agents', { data: { name: 'Owner', scopes: ['read'] } }, 400)
  await f.api('/api/agents', { data: { name: 'Writer', scopes: ['root'] } }, 400)
  await f.api('/auth/logout', { data: {} })
  await f.api('/api/agents', {}, 401)
})

test('The operator may rotate the key and invalidate sessions and all agent access', async (t) => {
  const f = fixture(t)
  await f.login()
  const a = await f.agent('Writer', ['publish'])
  assert.throws(() => rotateOwner(f.sql), /Already configured/)
  f.sql.exec("INSERT INTO orbit_meta VALUES('preview:sample','{}'),('last-push:sample','{}');")
  const replacement = rotateOwner(f.sql, true)
  assert.equal(
    f.sql.prepare("SELECT count(*) AS n FROM orbit_meta WHERE key LIKE '%:sample'").get().n,
    0,
  )
  await f.api('/api/feed', {}, 401)
  assert.equal((await f.raw('/mcp', { data: {}, token: a.token })).status, 401)
  assert.equal((await f.raw('/auth/login', { form: { secret: f.key }, signed: true })).status, 401)
  await f.login(replacement)
  assert.deepEqual((await f.api('/api/agents')).agents, [])
})

test('Scopes control both tool discovery and invocation, including fields on shared tools', async (t) => {
  const f = fixture(t)
  await f.login()
  const w = await f.agent('Digest', ['publish'])
  const read = await f.agent('Reader', ['read'])
  const all = await f.agent('Trusted assistant', Object.keys(permissions))
  assert.deepEqual((await f.rpc(w.token, 'tools/list')).result.tools.map((t) => t.name).sort(), [
    'orbit_posting_guide',
    'post_to_orbit',
  ])
  assert.deepEqual(
    (await f.rpc(all.token, 'tools/list')).result.tools.map((t) => t.name).sort(),
    Object.keys(toolScopes).sort(),
  )
  assert.equal((await f.call(w.token, 'read_orbit')).error.code, -32602)
  assert.equal((await f.call(read.token, 'post_to_orbit')).error.code, -32602)
  assert.equal(
    (await f.call(read.token, 'read_orbit', { personal: true, id: 'no' })).result.isError,
    true,
  )
  assert.equal(
    (await f.call(read.token, 'search_orbit', { collection: 'reflections' })).result.isError,
    true,
  )
  assert.equal(
    (await f.call(w.token, 'post_to_orbit', { kind: 'note', title: 'bad', body: 'bad', author: 'You' }))
      .result.isError,
    true,
  )
  assert.equal(
    (
      await f.call(w.token, 'post_to_orbit', {
        kind: 'note',
        title: 'bad',
        body: 'bad',
        projectId: 'p',
      })
    ).result.isError,
    true,
  )
  for (const path of ['/api/feed', '/api/agents', '/api/start', '/api/profile', '/media/test']) {
    assert.equal((await f.raw(path, { token: all.token, signed: true })).status, 403)
  }
  const list = await f.api('/api/agents')
  assert.ok(!JSON.stringify(list).includes('orb_agent_'))
  const secrets = f.sql.prepare('SELECT digest FROM agents WHERE id=?').get(w.id)
  assert.equal(secrets.digest, digest(w.token))
  await f.api('/api/agents', { method: 'DELETE', data: { id: w.id } })
  assert.equal((await f.raw('/mcp', { token: w.token, data: {} })).status, 401)
  assert.equal((await f.raw('/api/media', { body: 'text', token: read.token })).status, 403)
  assert.equal((await f.raw('/mcp', { signed: true, data: {} })).status, 401)
  assert.equal((await f.raw('/mcp', { token: all.token })).status, 405)
})

test('Nonlocal HTTP origins and unsafe endpoint configurations are rejected', () => {
  for (const ORBIT_ORIGIN of [
    'http://lan.example',
    'https://site.example/path',
    'https://user@' + 'site.example',
    'file:///',
    'http://localhost.other.example',
  ]) {
    assert.throws(() => configuration({ ORBIT_ORIGIN }))
  }
  assert.throws(() =>
    configuration({
      ORBIT_AI_URL: 'http://provider.example',
      ORBIT_AI_MODELS: 'model',
      ORBIT_AI_DAILY_REQUESTS: '1',
    }),
  )
  assert.throws(() => configuration({ ORBIT_AI_URL: 'https://example.org/v1/chat/completions' }))
  assert.equal(configuration({ ORBIT_ORIGIN: 'http://127.0.0.1:4242' }).secure, false)
})
test('Recognizable credentials cannot be shared in the profile or agent instructions', async (t) => {
  const f = fixture(t)
  await f.login()
  const writer = await f.agent('Workshop writer', ['publish'])
  const failures = [
    await f.api('/api/profile', { method: 'PUT', data: { briefing: 'Use ' + f.key } }, 400),
    await f.api(
      '/api/agents',
      { data: { name: 'Newsletter', scopes: ['publish'], instructions: writer.token } },
      400,
    ),
    await f.api(
      '/api/agents',
      {
        method: 'PATCH',
        data: { id: writer.id, version: 1, instructions: 'Bearer ' + 'y'.repeat(40) },
      },
      400,
    ),
  ]
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM agents').get().n, 1)
  const guide = await f.tool(writer.token, 'orbit_posting_guide')
  const output = JSON.stringify([failures, guide])
  for (const text of [f.key, writer.token, 'y'.repeat(40)]) assert.ok(!output.includes(text))
})
test('Only the intended connection receives its own role instructions', async (t) => {
  const f = fixture(t)
  await f.login()
  const primary = await f.agent('Weekly digest', ['publish'])
  const secondary = await f.agent('Other', ['publish'])
  const data = { id: primary.id, version: 1, instructions: 'Cover Friday workshops only.' }
  await f.api('/api/agents', { method: 'PATCH', data })
  await f.api('/api/agents', { method: 'PATCH', data }, 409)
  const mine = await f.tool(primary.token, 'orbit_posting_guide')
  const other = await f.tool(secondary.token, 'orbit_posting_guide')
  assert.equal(mine.connectionInstructions, data.instructions)
  assert.ok(!JSON.stringify(other).includes(data.instructions))
  assert.equal(
    (await f.raw('/api/agents', { method: 'PATCH', data, token: primary.token })).status,
    403,
  )
})
