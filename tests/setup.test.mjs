import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { createServer } from 'node:net'
import { createServer as httpServer } from 'node:http'
import { verify } from '../server/verify.mjs'
import { DatabaseSync } from 'node:sqlite'
import { join, resolve } from 'node:path'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { metadata } from '../server/cli-support.mjs'
import { defaults } from '../common/profile.js'
import { layouts } from '../common/layout.js'
import { revoke } from '../server/auth.mjs'

const script = 'scripts/orbit.mjs'
const posix = typeof process.getuid === 'function'
function isolated(t) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'orbit-setup-'))
  t.after(() => tmp.remove())
  const dir = tmp.path,
    store = join(dir, 'private-data')
  const owner = join(dir, 'owner.key'),
    agent = join(dir, 'client.orbit-agent.json')
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('ORBIT_')) delete env[key]
  Object.assign(env, {
    ORBIT_IGNORE_DOTENV: '1',
    ORBIT_DATA: store,
    ORBIT_ORIGIN: 'http://127.0.0.1:4242',
    ORBIT_PORT: '4242',
    ORBIT_HOST: '127.0.0.1',
    ORBIT_AI_URL: '',
    ORBIT_GITHUB_TOKEN: '',
    ORBIT_AI_TOKEN: '',
    ORBIT_OAUTH_REDIRECTS: '',
  })
  const cli = (args, input, code) => {
    const res = spawnSync(process.execPath, [script, ...args], {
      input,
      env,
      encoding: 'utf8',
      timeout: 30000,
    })
    assert.ok(
      !/orb_(?:owner|agent|refresh)_/.test(res.stdout + res.stderr),
      'Command emitted a credential',
    )
    assert.equal(res.stderr, '')
    const out = JSON.parse(res.stdout)
    assert.equal(out.schemaVersion, 1)
    assert.equal(out.version, metadata.version)
    assert.equal(out.ok, !code, JSON.stringify(out))
    assert.equal(res.status, code ? 1 : 0)
    if (code) assert.equal(out.error.code, code)
    return out
  }
  const sql = () => {
    const db = new DatabaseSync(join(store, 'orbit.sqlite'))
    t.after(() => db.close())
    return db
  }
  return { cli, env, dir, store, owner, agent, sql }
}
test('Plan validates the public example without creating any files or exposing personal fields', (t) => {
  const f = isolated(t)
  const plan = f.cli(['plan', '--config', 'examples/setup.json'])
  assert.equal(plan.workspace.state, 'new')
  assert.equal(plan.target.dataDirectory, f.store)
  assert.equal(plan.target.host, '127.0.0.1')
  assert.equal(plan.target.port, 4242)
  assert.equal(plan.target.access, 'host-only')
  assert.deepEqual(plan.layout, { requested: 'reading', effective: 'reading', action: 'apply' })
  assert.equal(plan.runtime.buildAction, 'reuse')
  assert.ok(plan.actions.includes('apply-preferences'))
  const doc = JSON.parse(readFileSync('docs/setup.schema.json', 'utf8'))
  const help = f.cli(['help'])
  assert.deepEqual(Object.keys(doc.properties.profile.properties).sort(), Object.keys(defaults).sort())
  assert.deepEqual(doc.properties.layout.oneOf[0].enum, help.setup.layouts)
  assert.ok(!JSON.stringify(plan).includes('Reading room'))
  assert.equal(f.cli(['doctor']).readyToStart, false)
  const samples = [
    '{malformed-private-value',
    JSON.stringify({ profile: { timeZone: 'Invalid/Time_Zone' } }),
    JSON.stringify({ profile: { token: 'private-value' } }),
    JSON.stringify({ profile: { briefing: 'Paste ' + 'orb_owner_' + 'x'.repeat(43) } }),
    JSON.stringify({ profile: { topics: ['sk-' + 'x'.repeat(28)] } }),
    JSON.stringify({ layout: { dashboard: ['pins', 'pins'], feed: [] } }),
    JSON.stringify({ profile: { topics: ['a'.repeat(37)] } }),
    JSON.stringify({ profile: { instructions: 'x'.repeat(66000) } }),
    JSON.stringify({ schemaVersion: 2 }),
    JSON.stringify({ permissions: ['read'] }),
    '{"__proto__":{"allow":true}}',
  ]
  for (const input of samples) {
    const out = f.cli(['setup', '--config', '-'], input, 'INVALID_CONFIG')
    assert.ok(!JSON.stringify(out).includes('private-value'))
  }
  f.cli(['plan', '--layout', 'constructor'], undefined, 'INVALID_LAYOUT')
  f.cli(['plan', '--layout', 'reading', '--layout', 'projects'], undefined, 'INVALID_ARGUMENTS')
  f.cli(['setup', '--arbitrary-command'], undefined, 'INVALID_ARGUMENTS')
  f.cli(['owner'], undefined, 'PRIVATE_TERMINAL')
  assert.ok(!existsSync(f.store))
})
test('Setup applies the owner’s preferences once and preserves edits, keys and layout on retry', async (t) => {
  const f = isolated(t)
  const config = JSON.stringify({
    schemaVersion: 1,
    profile: {
      name: 'Private changes',
      timeZone: 'Europe/Paris',
      accent: 'ocean',
      language: 'French',
      topics: ['Reading'],
      instructions: 'Show editions',
    },
    layout: 'reading',
  })
  const out = f.cli(['setup', '--config', '-'], config)
  assert.equal(out.preferencesApplied, true)
  assert.ok(!JSON.stringify(out).includes('Private changes'))
  assert.equal(out.ownerStep, 'private-terminal')
  const db = f.sql()
  assert.equal(db.prepare('SELECT count(*) n FROM credentials').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM agents').get().n, 0)
  const profile = () =>
    JSON.parse(db.prepare("SELECT value FROM orbit_meta WHERE key='profile'").get().value)
  const layout = () =>
    JSON.parse(db.prepare("SELECT payload FROM orbit_widgets WHERE name='layout'").get().payload)
  assert.equal(profile().timeZone, 'Europe/Paris')
  assert.deepEqual(layout(), { dashboard: layouts.reading.dashboard, feed: layouts.reading.feed })
  db.prepare("UPDATE orbit_meta SET value=? WHERE key='profile'").run(
    JSON.stringify({ ...profile(), name: 'Owner chose this' }),
  )
  assert.deepEqual(f.cli(['plan', '--layout', 'projects']).layout, {
    requested: 'projects',
    effective: 'reading',
    action: 'preserve',
  })
  assert.equal(f.cli(['setup', '--layout', 'projects']).preferencesApplied, false)
  assert.equal(profile().name, 'Owner chose this')
  assert.deepEqual(layout().feed, layouts.reading.feed)
  f.cli(
    ['connect', '--role', 'briefing', '--name', 'Editor', '--agent-file', f.agent],
    undefined,
    'OWNER_REQUIRED',
  )
  // A developer can be running Orbit on the default port while these tests run.
  await useAvailablePort(f)
  assert.equal(f.cli(['doctor']).next, 'private-owner-handoff')
})
test('Installer fails closed on other data, wrong origin, links and unsupported schemas', (t) => {
  const f = isolated(t)
  f.env.ORBIT_DATA = resolve('tests')
  f.cli(['setup'], undefined, 'DATA_PATH')
  f.env.ORBIT_DATA = f.store
  f.env.ORBIT_ORIGIN = 'http://public.example'
  f.cli(['plan'], undefined, 'CONFIGURATION')
  f.env.ORBIT_ORIGIN = 'http://localhost:4242'
  mkdirSync(f.store)
  writeFileSync(join(f.store, 'unrelated.txt'), 'existing')
  f.cli(['setup'], undefined, 'UNRECOGNIZED_DATA')
  const db = f.sql()
  db.exec("CREATE TABLE migrations(name TEXT); INSERT INTO migrations VALUES('unknown')")
  f.cli(['setup'], undefined, 'DATABASE_VERSION')
  assert.equal(db.prepare('SELECT count(*) n FROM migrations').get().n, 1)
  if (posix) {
    const alias = join(f.dir, 'alias')
    symlinkSync(f.store, alias)
    f.env.ORBIT_DATA = alias
    f.cli(['setup'], undefined, 'DATA_PATH')
  }
})
test(
  'Credential files require private permissions. Existing keys, links and names are preserved',
  { skip: !posix },
  (t) => {
    const f = isolated(t)
    const outside = join(f.dir, 'shared')
    mkdirSync(outside)
    chmodSync(outside, 0o755)
    f.cli(['setup', '--owner-key-file', join(outside, 'key')], undefined, 'PRIVATE_DIRECTORY')
    f.cli(['setup', '--owner-key-file', 'owner.key'], undefined, 'PRIVATE_PATH')
    const other = join(f.dir, 'existing')
    writeFileSync(other, 'do not overwrite', { mode: 0o600 })
    f.cli(['setup', '--owner-key-file', other], undefined, 'FILE_EXISTS')
    assert.equal(readFileSync(other, 'utf8'), 'do not overwrite')
    symlinkSync(other, join(f.dir, 'linked'))
    f.cli(['setup', '--owner-key-file', join(f.dir, 'linked')], undefined, 'PRIVATE_FILE')
    const install = f.cli(['setup', '--owner-key-file', f.owner])
    assert.equal(install.ownerFileCreated, true)
    assert.equal(statSync(f.owner).mode & 0o777, 0o600)
    const key = readFileSync(f.owner, 'utf8')
    assert.ok(key.startsWith('orb_owner_'))
    assert.equal(f.cli(['setup', '--owner-key-file', f.owner]).ownerFileCreated, false)
    assert.ok(readFileSync(f.owner, 'utf8') === key)
    const run = ['connect', '--role', 'panels', '--name', 'Tracker', '--agent-file', f.agent]
    f.cli([...run, '--instructions-stdin'], 'Secret ' + key, 'INSTRUCTIONS')
    assert.ok(!existsSync(f.agent))
    const client = f.cli([...run, '--instructions-stdin'], 'Write a private report.')
    assert.equal(client.instructionsApplied, true)
    assert.ok(!JSON.stringify(client).includes('private report'))
    assert.equal(client.created, true)
    assert.deepEqual(client.permissions, ['panels'])
    assert.equal(statSync(f.agent).mode & 0o777, 0o600)
    const again = f.cli([...run, '--instructions-stdin'], 'Replacement preference')
    assert.equal(again.created, false)
    assert.equal(again.instructionsApplied, false)
    const db = f.sql()
    assert.equal(db.prepare('SELECT count(*) n FROM agents').get().n, 1)
    assert.equal(
      db.prepare('SELECT instructions FROM agents').get().instructions,
      'Write a private report.',
    )
    f.cli([...run.slice(0, -1), join(f.dir, 'new')], undefined, 'DUPLICATE_AGENT')
    f.cli(
      run.map((s) => (s === 'panels' ? 'reader' : s)),
      undefined,
      'GRANT_MISMATCH',
    )
    f.cli(
      ['verify', '--agent-file', f.agent, '--url', 'https://different.example'],
      undefined,
      'ORIGIN_MISMATCH',
    )
    chmodSync(f.agent, 0o644)
    f.cli(run, undefined, 'PRIVATE_FILE')
    chmodSync(f.agent, 0o600)
    revoke(db, db.prepare('SELECT id FROM agents').get().id)
    f.cli(run, undefined, 'GRANT_MISMATCH')
    assert.equal(db.prepare('SELECT count(*) n FROM agents WHERE revoked IS NULL').get().n, 0)
  },
)
async function useAvailablePort(f, externalOrigin) {
  const portServer = createServer().listen(0, '127.0.0.1')
  await once(portServer, 'listening')
  const port = String(portServer.address().port)
  portServer.close()
  await once(portServer, 'close')
  const origin = 'http://127.0.0.1:' + port
  Object.assign(f.env, { ORBIT_PORT: port, ORBIT_ORIGIN: externalOrigin || origin })
  return origin
}
async function start(f, flags = [], externalOrigin) {
  const origin = await useAvailablePort(f, externalOrigin)
  const server = spawn(process.execPath, [script, 'up', '--layout', 'projects', ...flags], {
    env: f.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    const lines = createInterface({ input: server.stdout })
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(10000) })
    const welcome = JSON.parse(line)
    assert.equal(welcome.listening, true, JSON.stringify(welcome))
    assert.ok(!line.includes('orb_owner_'))
    assert.equal(welcome.verification.checkedVia, 'listener')
    assert.equal(welcome.verification.httpStatus, 200)
    assert.equal(welcome.verification.agentChecked, false)
    return { server, origin }
  } catch (e) {
    server.kill('SIGTERM')
    throw e
  }
}
test(
  'A real owner handoff, live verification and a file-backed stdio client work without posting samples',
  { skip: !posix },
  async (t) => {
    const f = isolated(t)
    const { server, origin } = await start(f)
    try {
      const pending = f.cli(['verify'])
      assert.equal(pending.ready, false)
      assert.equal(pending.ownerStep, 'private-terminal')
      assert.equal(pending.handoff.ownerCommand, 'npm run owner')
      assert.match(pending.handoff.message, /Other devices/)
      assert.equal(f.cli(['verify', '--listener']).checkedVia, 'listener')
      f.cli(['verify', '--listener', '--url', origin], undefined, 'INVALID_ARGUMENTS')
      const login = await fetch(origin)
      assert.equal(login.status, 200)
      assert.match(await login.text(), /npm run owner/)
      f.cli(['setup', '--owner-key-file', f.owner])
      const secret = readFileSync(f.owner, 'utf8').trim()
      const signed = await fetch(origin + '/auth/login', {
        method: 'POST',
        headers: { origin },
        redirect: 'manual',
        body: new URLSearchParams({ secret }),
      })
      assert.equal(signed.status, 303)
      const cookie = signed.headers.get('set-cookie').split(';')[0]
      const info = await (
        await fetch(origin + '/api/start', {
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: '{}',
        })
      ).json()
      assert.deepEqual(info.widgets.layout.value.dashboard, layouts.projects.dashboard)
      const connected = f.cli([
        'connect',
        '--role',
        'briefing',
        '--name',
        'New writer',
        '--agent-file',
        f.agent,
      ])
      const verify = ['verify', '--agent-file', f.agent, '--role', 'briefing']
      const checked = f.cli(verify)
      assert.deepEqual(checked.tools, ['orbit_posting_guide', 'post_to_orbit'])
      assert.equal(checked.ready, true)
      assert.equal(checked.agentChecked, true)
      f.cli(
        verify.map((v) => (v === 'briefing' ? 'reader' : v)),
        undefined,
        'ROLE_MISMATCH',
      )
      const stdio = connected.mcpServers.orbit
      const bridge = spawn(stdio.command, stdio.args, {
        env: { ...f.env, ...stdio.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      let data = ''
      bridge.stdout.setEncoding('utf8').on('data', (s) => {
        data += s
      })
      bridge.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n')
      assert.equal((await once(bridge, 'close'))[0], 0)
      assert.deepEqual(
        JSON.parse(data)
          .result.tools.map((t) => t.name)
          .sort(),
        checked.tools,
      )
      const db = f.sql()
      assert.equal(db.prepare('SELECT count(*) n FROM posts').get().n, 0)
      revoke(db, db.prepare('SELECT id FROM agents').get().id)
      f.cli(verify, undefined, 'AGENT_REJECTED')
    } finally {
      if (server.exitCode === null) {
        server.kill('SIGTERM')
        await once(server, 'exit')
      }
    }
  },
)
test('A private proxy installation checks its listener separately and does not send an agent credential', async (t) => {
  const f = isolated(t)
  const { server } = await start(f, ['--owner-browser'], 'https://private.example')
  try {
    const info = f.cli(['verify', '--listener'])
    assert.equal(info.checkedVia, 'listener')
    assert.equal(info.handoff.access, 'https')
    assert.match(info.handoff.message, /internal listener/)
    assert.equal(info.origin, 'https://private.example')
    assert.equal(info.ownerStep, 'browser')
    assert.equal(info.agentChecked, false)
    f.cli(['verify', '--listener', '--agent-file', f.agent], undefined, 'INVALID_ARGUMENTS')
    assert.equal(f.cli(['doctor']).readyToStart, false)
  } finally {
    if (server.exitCode === null) {
      server.kill('SIGTERM')
      await once(server, 'exit')
    }
  }
})
test('Verification rejects a redirect or a different login service and does not forward requests', async (t) => {
  const requests = []
  const server = httpServer((req, res) => {
    requests.push(req.url)
    if (requests.length === 1) {
      res.writeHead(302, { location: '/elsewhere' })
      res.end()
    } else {
      res.writeHead(200)
      res.end('A different site')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  await assert.rejects(verify({ url }), { code: 'UNREACHABLE' })
  assert.deepEqual(requests, ['/'])
  await assert.rejects(verify({ url }), { code: 'OWNER_GATE' })
  await assert.rejects(verify({ url: url + '/mcp' }), { code: 'INVALID_ORIGIN' })
  assert.deepEqual(requests, ['/', '/'])
})
test('A busy port leaves the existing listener alone and the prepared workspace reusable', async (t) => {
  const f = isolated(t)
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  f.env.ORBIT_PORT = String(server.address().port)
  f.env.ORBIT_ORIGIN = 'http://127.0.0.1:' + server.address().port
  assert.equal(f.cli(['plan']).target.portState, 'occupied')
  assert.equal(f.cli(['doctor']).next, 'verify-existing-listener')
  f.cli(['up', '--layout', 'reports'], undefined, 'PORT_IN_USE')
  assert.equal(server.listening, true)
  assert.equal(f.cli(['doctor']).workspace.owner, 'pending')
  assert.equal(f.cli(['setup', '--layout', 'focus']).preferencesApplied, false)
  const db = f.sql()
  assert.deepEqual(
    JSON.parse(db.prepare("SELECT payload FROM orbit_widgets WHERE name='layout'").get().payload)
      .dashboard,
    layouts.reports.dashboard,
  )
})
test(
  'Owner handoff files are refused inside the data store and plans omit provider secrets',
  { skip: !posix },
  (t) => {
    const f = isolated(t)
    f.cli(['setup'])
    f.cli(['setup', '--owner-key-file', join(f.store, 'owner.key')], undefined, 'PRIVATE_PATH')
    assert.equal(f.cli(['doctor']).workspace.owner, 'pending')
    assert.ok(!existsSync(join(f.store, 'owner.key')))
    const origin = f.env.ORBIT_ORIGIN
    f.env.ORBIT_AI_TOKEN = 'private-provider-value'
    f.env.ORBIT_GITHUB_TOKEN = 'private-different-value'
    const plan = f.cli(['plan'])
    assert.equal(plan.externalServices.githubConfigured, true)
    assert.ok(
      !JSON.stringify(plan).includes('private-provider-value') &&
        !JSON.stringify(plan).includes('private-different-value'),
    )
    assert.equal(plan.origin, origin)
  },
)

test('A disposable trial ignores the operator environment, removes temporary data and never starts an installation', (t) => {
  const f = isolated(t)
  const dir = join(f.dir, 'isolated')
  mkdirSync(dir)
  Object.assign(f.env, {
    TMPDIR: dir,
    TEMP: dir,
    TMP: dir,
    ORBIT_ORIGIN: 'https://invalid.example/private',
    ORBIT_AI_URL: 'unsupported',
    ORBIT_PORT: 'invalid',
  })
  const result = f.cli(['trial'])
  assert.ok(result.temporary && !result.installed && !result.listening && !result.ownerCreated)
  assert.equal(result.httpStatus, 200)
  assert.deepEqual(result.checks, ['owner-gate', 'oauth-discovery', 'mcp-authentication'])
  assert.deepEqual(readdirSync(dir), [])
  assert.ok(!existsSync(f.store))
  f.cli(['trial', '--owner-key-file', f.owner], undefined, 'INVALID_ARGUMENTS')
})
test('An interactive trial rehearses approval on an isolated port without creating an account', async (t) => {
  const f = isolated(t)
  const dir = join(f.dir, 'interactive-trial')
  mkdirSync(dir)
  f.cli(['setup'])
  const env = {
    ...f.env,
    TMPDIR: dir,
    TEMP: dir,
    TMP: dir,
    ORBIT_ORIGIN: 'invalid',
    ORBIT_AI_URL: 'invalid',
  }
  const server = spawn(process.execPath, [script, 'trial', '--browser'], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    const lines = createInterface({ input: server.stdout })
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(12000) })
    const result = JSON.parse(line)
    assert.ok(
      result.ok && result.temporary && result.listening && !result.installed && !result.ownerCreated,
    )
    assert.match(result.origin, /^http:\/\/127\.0\.0\.1:\d+$/)
    assert.match(result.next, /Ctrl\+C/)
    assert.equal(result.ownerStep, 'trial')
    assert.ok(!line.includes('orb_owner_'))
    const { origin, approval } = result
    assert.equal(approval.command, process.execPath)
    assert.deepEqual(approval.args, [resolve(script), 'approve-owner', '--code', 'OWNER_CODE'])
    const [subdir] = readdirSync(dir)
    assert.ok(subdir.startsWith('orbit-trial-'))
    const db = new DatabaseSync(join(dir, subdir, 'orbit.sqlite'), { readOnly: true })
    try {
      const info = f.cli(['verify', '--url', origin])
      assert.equal(info.ownerStep, 'trial')
      assert.ok(info.temporary && !info.installed && !info.ready)
      assert.match(info.handoff.message, /temporary setup trial/)
      const check = spawnSync(
        posix ? 'npm' : 'npm.cmd',
        ['run', '--silent', 'verify', '--', '--url', origin],
        {
          env: f.env,
          shell: !posix,
          encoding: 'utf8',
          timeout: 10000,
        },
      )
      assert.equal(check.status, 0)
      assert.deepEqual(JSON.parse(check.stdout), info)
      const home = await (await fetch(origin)).text()
      assert.match(home, /Try browser setup/)
      assert.ok(!home.includes('npm run owner'))
      const post = (step, cookie = '') =>
        fetch(origin + '/auth/setup/' + step, {
          method: 'POST',
          headers: { origin, cookie },
          body: new URLSearchParams(),
        })
      const response = await post('request')
      const html = await response.text()
      assert.match(html, /Setup trial/)
      const code = html.match(/[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}/)?.[0]
      const cookie = response.headers.get('set-cookie').split(';')[0]
      assert.match(await (await post('finish', cookie)).text(), /Waiting for/)
      f.cli(['approve-owner', '--code', code], undefined, 'OWNER_STATE')
      const approvalResult = spawnSync(approval.command, [...approval.args.slice(0, -1), code], {
        env: { ...env, ...approval.env },
        encoding: 'utf8',
        timeout: 10000,
      })
      assert.equal(approvalResult.status, 0)
      assert.match(JSON.parse(approvalResult.stdout).next, /rehearsal/)
      const done = await post('finish', cookie)
      assert.equal(done.status, 200)
      assert.match(await done.text(), /No account or key was created/)
      assert.equal(done.headers.getSetCookie().length, 1)
      assert.match(done.headers.get('set-cookie'), /Max-Age=0/)
      assert.equal((await post('finish', cookie)).status, 409)
      assert.equal((await fetch(origin + '/api/agents')).status, 401)
      for (const table of ['credentials', 'agents', 'sessions', 'grants'])
        assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get().n, 0)
      assert.equal(f.cli(['doctor']).workspace.browserSetup, false)
    } finally {
      db.close()
    }
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const end = once(server, 'exit', { signal: AbortSignal.timeout(10000) })
      server.kill('SIGTERM')
      await end
    }
  }
  if (posix) assert.deepEqual(readdirSync(dir), [])
})
test('Browser approval is opt-in, tied to one browser and expires without creating an owner', async (t) => {
  const f = isolated(t)
  f.cli(['plan', '--owner-browser', '--owner-key-file', f.owner], undefined, 'INVALID_ARGUMENTS')
  f.cli(['approve-owner', '--code', 'FFFF-FFFF-FFFF'], undefined, 'OWNER_STATE')
  assert.ok(!existsSync(f.store))
  const { server, origin } = await start(f)
  t.after(async () => {
    if (server.exitCode === null) {
      server.kill('SIGTERM')
      await once(server, 'exit')
    }
  })
  const post = (path, cookie = '', site = origin) =>
    fetch(origin + '/auth/setup/' + path, {
      method: 'POST',
      headers: { origin: site, cookie },
      body: new URLSearchParams(),
      redirect: 'manual',
    })
  const request = async (cookie) => {
    const res = await post('request', cookie)
    assert.equal(res.status, 200)
    const html = await res.text()
    assert.ok(!html.includes('orb_owner_'))
    const code = html.match(/[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}/)?.[0]
    assert.ok(code)
    const header = res.headers.get('set-cookie')
    if (!cookie) assert.ok(header.includes('HttpOnly') && header.includes('SameSite=Strict'))
    return { code, cookie: header?.split(';')[0] || cookie }
  }
  const approve = (code, error) => f.cli(['approve-owner', '--code', code], undefined, error)
  assert.equal((await post('request')).status, 409)
  assert.equal(f.cli(['setup', '--owner-browser']).ownerStep, 'browser')
  assert.equal(f.cli(['setup']).ownerStep, 'browser')
  const info = f.cli(['verify'])
  assert.equal(info.ownerStep, 'browser')
  assert.ok(!info.ready)
  assert.match(info.handoff.message, /Get setup code/)
  assert.equal((await post('request', '', 'https://other.example')).status, 403)
  const first = await request()
  const db = f.sql()
  const data = JSON.stringify(db.prepare('SELECT * FROM grants').all())
  assert.ok(
    !data.includes(first.code.replaceAll('-', '')) && !data.includes(first.cookie.split('.')[1]),
  )
  assert.equal((await request(first.cookie)).code, first.code)
  assert.match(await (await post('finish', first.cookie)).text(), /Waiting for/)
  assert.equal(db.prepare('SELECT count(*) n FROM credentials').get().n, 0)
  approve('bad', 'SETUP_CODE')
  const original = f.env.ORBIT_ORIGIN
  f.env.ORBIT_ORIGIN = 'https://elsewhere.example'
  approve(first.code, 'SETUP_CODE')
  f.env.ORBIT_ORIGIN = original
  db.prepare('UPDATE grants SET expires=0').run()
  approve(first.code, 'SETUP_CODE')
  assert.equal((await post('finish', first.cookie)).status, 409)
  const canceled = await request()
  approve(canceled.code)
  assert.equal(f.cli(['cancel-pairing']).browserSetup, false)
  assert.equal((await post('finish', canceled.cookie)).status, 409)
  assert.equal(f.cli(['setup', '--owner-browser']).ownerStep, 'browser')
  approve(canceled.code, 'SETUP_CODE')
  const a = await request(),
    b = await request()
  assert.equal(approve(a.code).owner, 'pending')
  assert.ok(approve(a.code.toLowerCase()).approved)
  approve(b.code, 'APPROVAL_PENDING')
  assert.equal((await post('finish')).status, 409)
  assert.equal((await post('finish', a.cookie, 'https://other.example')).status, 403)
  assert.match(await (await post('finish', b.cookie)).text(), /Waiting for/)
  assert.equal(f.cli(['verify']).ready, false)
  const winner = await post('finish', a.cookie)
  assert.equal(winner.status, 200)
  assert.match(winner.headers.get('cache-control'), /no-store/)
  const key = (await winner.text()).match(/orb_owner_[\w-]{43}/)?.[0]
  assert.ok(key)
  const cookies = winner.headers.getSetCookie()
  assert.ok(cookies.some((c) => c.includes('Max-Age=0')))
  const login = cookies.find((c) => c.startsWith('orbit-local='))?.split(';')[0]
  assert.ok(login)
  const api = async (cookie) => (await fetch(origin + '/api/agents', { headers: { cookie } })).status
  assert.equal(await api(login), 200)
  assert.equal(await api(b.cookie), 401)
  assert.equal((await post('finish', a.cookie)).status, 409)
  assert.equal((await post('request')).status, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM grants').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM agents').get().n, 0)
  assert.equal(f.cli(['setup', '--owner-browser']).ownerStep, 'none')
  approve(a.code, 'OWNER_STATE')
  assert.equal(f.cli(['verify']).ready, true)
  assert.equal(
    (
      await fetch(origin + '/auth/login', {
        method: 'POST',
        headers: { origin },
        redirect: 'manual',
        body: new URLSearchParams({ secret: key }),
      })
    ).status,
    303,
  )
})
