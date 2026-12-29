import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync, statSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { serve } from '../server/start.mjs'
import { configuration } from '../server/config.mjs'
import { localEnv } from '../scripts/local.mjs'
import { issueAgent, rotateOwner } from '../server/auth.mjs'

const run = promisify(execFile)
const runtime = async (t) => {
  const cfg = configuration({}),
    backend = localEnv()
  const owner = rotateOwner(backend.sql)
  const server = serve(cfg, backend)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cfg.origin = 'http://127.0.0.1:' + server.address().port
  t.after(() => {
    server.close()
    server.closeAllConnections()
    backend.close()
  })
  const { token } = issueAgent(backend.sql, {
    name: 'Local example',
    scopes: ['read', 'publish', 'files', 'panels'],
  })
  return {
    origin: cfg.origin,
    owner,
    backend,
    env: { PATH: process.env.PATH, ORBIT_URL: cfg.origin, ORBIT_AGENT_TOKEN: token },
  }
}
test('HTTP limits work before large uploads and prevent unauthenticated writes', async (t) => {
  const { origin, owner, env } = await runtime(t)
  const large = Buffer.alloc(270000, 0x61)
  const post = (path, body, headers) =>
    fetch(origin + path, { method: 'POST', body, headers, redirect: 'manual' })
  const login = await post('/auth/login', new URLSearchParams({ secret: owner }), { origin })
  assert.equal(login.status, 303)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  assert.equal((await post('/api/start', large, { origin, cookie })).status, 413)
  assert.equal((await post('/api/media', large, { origin })).status, 401)
  const result = await post('/api/media', large, {
    'content-type': 'text/plain',
    authorization: 'Bearer ' + env.ORBIT_AGENT_TOKEN,
  })
  assert.equal(result.status, 201)
  const data = await result.json()
  assert.equal(data.size, large.length)
  const res = await fetch(origin + '/media/' + data.id, { headers: { cookie, range: 'bytes=5-7' } })
  assert.equal(res.status, 206)
  assert.equal(await res.text(), 'aaa')
  assert.equal(res.headers.get('content-length'), '3')
})
test('Documented client and stdio bridge use real HTTP without leaking tokens', async (t) => {
  const { env, backend } = await runtime(t)
  const example = (...args) => run(process.execPath, ['examples/try-orbit.mjs', ...args], { env })
  const result = await example()
  assert.match(result.stdout, /Connected as Local example/)
  assert.ok(!result.stdout.includes(env.ORBIT_AGENT_TOKEN))
  assert.equal(backend.sql.prepare('SELECT count(*) n FROM posts').get().n, 0)
  await example('--post', '--panel')
  assert.match((await example('--post')).stdout, /Already posted/)
  assert.equal(backend.sql.prepare('SELECT count(*) n FROM posts').get().n, 1)
  const bridge = spawn(process.execPath, ['scripts/stdio.mjs'], {
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const send = (msg) => bridge.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  let output = ''
  bridge.stdout.setEncoding('utf8').on('data', (s) => (output += s))
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })
  send({ method: 'notifications/initialized' })
  send({ id: 2, method: 'tools/list' })
  bridge.stdin.end()
  const [status] = await once(bridge, 'close')
  assert.equal(status, 0)
  const messages = output
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  assert.equal(messages.length, 2)
  assert.equal(messages[0].result.serverInfo.name, 'orbit')
  assert.ok(messages[1].result.tools.some((t) => t.name === 'post_to_orbit'))
  assert.ok(!output.includes(env.ORBIT_AGENT_TOKEN))
})
test('Python connection example only reads the guide', async (t) => {
  const { env, backend } = await runtime(t)
  try {
    const result = await run('python3', ['examples/orbit.py'], { env })
    assert.match(result.stdout, /Connected as Local example/)
    assert.ok(!result.stdout.includes(env.ORBIT_AGENT_TOKEN))
    assert.equal(backend.sql.prepare('SELECT count(*) n FROM posts').get().n, 0)
  } catch (e) {
    if (e.code === 'ENOENT') return t.skip('Python is optional.')
    throw e
  }
})
test('Fresh setup, restrictive data permissions, migrations and restart preserve records', async (t) => {
  const data = mkdtempSync(join(tmpdir(), 'orbit-test-'))
  t.after(() => rmSync(data, { recursive: true, force: true }))
  const env = { ORBIT_DATA: data, PATH: process.env.PATH, ORBIT_IGNORE_DOTENV: '1' }
  for (const command of ['init', 'rotate', 'agent']) {
    await assert.rejects(
      () => run(process.execPath, ['server/admin.mjs', command, 'Reader', 'read'], { env }),
      (err) => err.code === 1 && !err.stdout && /private interactive terminal/.test(err.stderr),
    )
  }
  assert.deepEqual(readdirSync(data), [])
  const init = await run(process.execPath, ['scripts/orbit.mjs', 'setup'], { env })
  assert.equal(JSON.parse(init.stdout).ownerStep, 'private-terminal')
  assert.doesNotMatch(init.stdout, /orb_owner_/)
  const db = localEnv(data)
  const expected = db.sql.prepare('SELECT count(*) n FROM migrations').get().n
  db.sql.prepare('INSERT INTO orbit_meta VALUES(?,?)').run('example', 'abc')
  await db.BUCKET.put('test', Buffer.from('sample text'))
  db.close()
  const again = localEnv(data)
  try {
    if (process.platform !== 'win32') {
      for (const file of ['orbit.sqlite', 'media/test'])
        assert.equal(statSync(join(data, file)).mode & 0o077, 0)
    }
    assert.equal(again.sql.prepare('SELECT count(*) n FROM migrations').get().n, expected)
    assert.equal(
      again.sql.prepare('SELECT value FROM orbit_meta WHERE key=?').get('example').value,
      'abc',
    )
    const result = await again.BUCKET.get('test', { range: { offset: 2, length: 3 } })
    assert.equal(result.body.toString(), 'mpl')
    await assert.rejects(
      () => again.BUCKET.put('../invalid', Buffer.from('data')),
      /Invalid object key/,
    )
  } finally {
    again.close()
  }
})
