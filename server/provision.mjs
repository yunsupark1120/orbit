import { DatabaseSync } from 'node:sqlite'
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join, resolve, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import { localEnv } from '../scripts/local.mjs'
import { roles } from '../common/permissions.js'
import { obj, InputError, containsCredential } from '../common/input.js'
import { defaults } from '../common/profile.js'
import { layouts, selectedLayout } from '../common/layout.js'
import { normalizeLayout, normalizeProfile } from '../common/workspace.js'
import { digest, issueAgent, writeOwner, rotateOwner, grantInput, setupStep } from './auth.mjs'
import { approveRequest } from './pairing.mjs'
import { configuration, loopback, loadLocalSettings } from './config.mjs'
import { canonical, inside, privatePath, readAgentFile, writeNew } from './private-files.mjs'
import { root, expect, CommandError, child, metadata } from './cli-support.mjs'

const dbfile = 'orbit.sqlite'
const prepared = 'setup:v1'
const migrations = readdirSync(join(root, 'drizzle'))
  .filter((name) => name.endsWith('.sql'))
  .sort()
export const container =
  !existsSync(join(root, 'scripts/build.mjs')) && existsSync(join(root, 'dist/server/version'))
export function configured() {
  let cfg
  try {
    loadLocalSettings()
    cfg = configuration()
  } catch {
    throw new CommandError(
      'CONFIGURATION',
      'Review ORBIT_ORIGIN, port, listener and any optional model settings.',
      'See docs/hosting.md for valid settings.',
    )
  }
  expect(
    !process.env.ORBIT_DATA || isAbsolute(process.env.ORBIT_DATA),
    'DATA_PATH',
    'Use an absolute ORBIT_DATA path.',
  )
  expect(
    container || cfg.secure || loopback(cfg.host) || cfg.host === '::1',
    'BIND_ADDRESS',
    'Use a loopback listener for a local install. For a server configure HTTPS behind a reverse proxy.',
  )
  const dir = canonical(cfg.data)
  expect(
    !inside(realpathSync(root), dir) &&
      !inside(dir, realpathSync(root)) &&
      !inside(dir, canonical(homedir())),
    'DATA_PATH',
    'Use a dedicated data directory outside the checkout.',
  )
  for (const part of [
    '',
    dbfile,
    dbfile + '-wal',
    dbfile + '-shm',
    dbfile + '-journal',
    'media',
    'internal',
    'internal/push',
  ]) {
    const entry = lstatSync(join(cfg.data, part), { throwIfNoEntry: false })
    if (entry) {
      const file = part.startsWith(dbfile)
      expect(
        file ? entry.isFile() && entry.nlink === 1 : entry.isDirectory(),
        'DATA_PATH',
        'Use a dedicated workspace without redirected storage paths.',
      )
    }
  }
  return cfg
}
function ownerState(sql) {
  return !!sql.prepare("SELECT 1 FROM credentials WHERE key='owner'").get()
}
function marked(sql) {
  return !!sql.prepare('SELECT 1 FROM orbit_meta WHERE key=?').get(prepared)
}
function fresh(sql) {
  // A new database or an interrupted first initialization may have no owner.
  // Do not adopt an existing installation where someone removed credentials.
  return (
    !ownerState(sql) &&
    !marked(sql) &&
    ['agents', 'orbit_meta', 'posts', 'projects', 'orbit_widgets', 'media', 'sessions'].every(
      (table) => !sql.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get(),
    )
  )
}
function layoutName(layout) {
  const dashboard = selectedLayout('dashboard', layout.dashboard)
  return dashboard && selectedLayout('feed', layout.feed) === dashboard ? dashboard : 'custom'
}
function storedLayout(sql) {
  const value = sql.prepare("SELECT payload FROM orbit_widgets WHERE name='layout'").get()?.payload
  if (!value) return 'default'
  try {
    return layoutName(normalizeLayout(JSON.parse(value)))
  } catch {
    return 'custom'
  }
}
function outputState(sql) {
  return {
    owner: ownerState(sql) ? 'configured' : 'pending',
    browserSetup: setupStep(sql) === 'browser',
    layout: storedLayout(sql),
    state: marked(sql) ? 'prepared' : ownerState(sql) ? 'existing' : fresh(sql) ? 'empty' : 'unmanaged',
  }
}
export function inspect(cfg) {
  const db = join(cfg.data, dbfile)
  if (!existsSync(db)) {
    expect(
      !existsSync(cfg.data) || readdirSync(cfg.data).length === 0,
      'UNRECOGNIZED_DATA',
      'This directory has files but no Orbit database. Choose an empty directory or verify your backup.',
    )
    return { state: 'new', owner: 'absent', migrationsPending: migrations.length }
  }
  let sql
  try {
    sql = new DatabaseSync(db, { readOnly: true })
    const applied = new Set(
      sql
        .prepare('SELECT name FROM migrations')
        .all()
        .map((row) => row.name),
    )
    expect(
      applied.size > 0 && [...applied].every((name) => migrations.includes(name)),
      'DATABASE_VERSION',
      'The database belongs to a different or newer installation. Check the source version before continuing.',
    )
    const missing = migrations.filter((name) => !applied.has(name))
    if (missing.length) return { state: 'upgrade', owner: 'unknown', migrationsPending: missing.length }
    return { ...outputState(sql), migrationsPending: 0 }
  } catch (error) {
    if (error instanceof CommandError) throw error
    throw new CommandError(
      'DATABASE_UNREADABLE',
      'Could not verify the existing Orbit database. Check the path and permissions. No setup changes were made.',
    )
  } finally {
    sql?.close()
  }
}
function assertUsable(state) {
  expect(
    !['unmanaged', 'upgrade'].includes(state.state),
    'REVIEW_EXISTING',
    'An existing workspace needs review. Back it up before upgrading.',
    'Follow docs/hosting.md. Setup will not migrate an unknown or older installation.',
  )
}
function strict(data, keys) {
  expect(
    obj(data) && Object.keys(data).every((k) => keys.includes(k)),
    'INVALID_CONFIG',
    'Unexpected setup fields. Use the setup schema and keep credentials out of this file.',
  )
}
async function readText(path) {
  try {
    let text = ''
    const limit = 65536
    if (path === '-') {
      process.stdin.setEncoding('utf8')
      for await (const chunk of process.stdin) {
        text += chunk
        if (Buffer.byteLength(text) > limit) throw Error()
      }
    } else {
      const info = statSync(path)
      if (!info.isFile() || info.size > limit) throw Error()
      text = readFileSync(path, 'utf8')
    }
    return text
  } catch {
    throw new CommandError('INVALID_CONFIG', 'Use a readable setup JSON object of at most 64 KiB.')
  }
}
async function input(path) {
  try {
    return JSON.parse(await readText(path))
  } catch {
    throw new CommandError('INVALID_CONFIG', 'Supply one valid JSON object up to 64 KiB.')
  }
}
export async function preferences(opts) {
  expect(!(opts.layout && opts.config), 'INVALID_ARGUMENTS', 'Choose either --layout or --config.')
  const data = opts.config ? await input(opts.config) : { layout: opts.layout || 'default' }
  strict(data, ['schemaVersion', 'profile', 'layout'])
  expect(
    !Object.hasOwn(data, 'schemaVersion') || data.schemaVersion === 1,
    'INVALID_CONFIG',
    'Expected setup schemaVersion 1.',
  )
  const profile = Object.hasOwn(data, 'profile') ? data.profile : {}
  strict(profile, Object.keys(defaults))
  expect(
    Object.values(profile).every((v) => typeof v === 'string' || Array.isArray(v)),
    'INVALID_CONFIG',
    'Use plain text profile values and a list of topics.',
  )
  const chosen = Object.hasOwn(data, 'layout') ? data.layout : 'default'
  let layout
  if (typeof chosen === 'string') {
    expect(
      Object.hasOwn(layouts, chosen),
      'INVALID_LAYOUT',
      'Choose a known starter layout. Run the help command for choices.',
    )
    layout = layouts[chosen]
  } else {
    strict(chosen, ['dashboard', 'feed'])
    layout = chosen
  }
  try {
    return { profile: normalizeProfile(profile), layout: normalizeLayout(layout) }
  } catch (e) {
    if (e instanceof InputError) throw new CommandError('INVALID_CONFIG', e.message)
    throw e
  }
}

function missingRuntime() {
  return (
    !existsSync(join(root, 'dist/server/index.js')) ||
    !existsSync(join(root, 'dist/server/version')) ||
    readFileSync(join(root, 'dist/server/version'), 'utf8').trim() !== metadata.version
  )
}
export function checkBuild() {
  const built = !missingRuntime()
  const dependencies =
    container ||
    Object.keys(metadata.dependencies).every((name) =>
      existsSync(join(root, 'node_modules', name, 'package.json')),
    )
  return { built, dependencies, container, buildAction: built ? 'reuse' : 'build' }
}
export function prepareRuntime() {
  const initial = checkBuild()
  if (container) {
    expect(
      initial.built,
      'BUILD',
      'The image lacks this version of the application. Rebuild the image.',
    )
    return
  }
  if (!initial.dependencies) {
    expect(
      !existsSync(join(root, 'node_modules')),
      'DEPENDENCIES',
      'Existing dependencies are incomplete. Check this checkout before reinstalling.',
      'Run npm ci --ignore-scripts in a clean checkout.',
    )
    expect(
      child('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund']).status === 0,
      'INSTALL',
      'The locked dependencies could not be installed.',
      'Check npm and registry access. Retry npm ci --ignore-scripts.',
    )
  }
  if (!initial.built) {
    expect(
      child(process.execPath, ['scripts/build.mjs']).status === 0 && !missingRuntime(),
      'BUILD',
      'The Orbit build failed.',
      'Check npm run build in a clean checkout.',
    )
  }
  expect(
    child(process.execPath, ['scripts/validate-artifact.mjs']).status === 0,
    'BUILD',
    'The generated application could not load. Rebuild it.',
  )
}

function transaction(sql, run) {
  let undo
  sql.exec('BEGIN IMMEDIATE')
  try {
    const result = run((file, value) => {
      undo = writeNew(file, value)
    })
    sql.exec('COMMIT')
    return result
  } catch (error) {
    sql.exec('ROLLBACK')
    undo?.()
    throw error
  }
}
export function plan(cfg, state, opts, settings) {
  assertUsable(state)
  const fresh = ['new', 'empty'].includes(state.state)
  const eligible = fresh || (state.state === 'prepared' && state.owner === 'pending')
  const requested = opts['owner-key-file']
  expect(
    !(requested && opts['owner-browser']),
    'INVALID_ARGUMENTS',
    'Choose either --owner-browser or --owner-key-file.',
  )
  const browser = eligible && !requested && !!(state.browserSetup || opts['owner-browser'])
  if (requested && eligible) {
    const dest = privatePath(requested, cfg.data)
    expect(
      !dest.exists,
      'FILE_EXISTS',
      'The owner handoff requires a new file. Existing files will not be overwritten.',
    )
  }
  const runtime = checkBuild()
  return {
    runtime,
    workspace: state,
    layout: {
      requested: layoutName(settings.layout),
      effective: fresh ? layoutName(settings.layout) : state.layout,
      action: fresh ? 'apply' : 'preserve',
    },
    actions: [
      ...(!runtime.dependencies ? ['install-dependencies'] : []),
      ...(!runtime.built ? ['build'] : []),
      ...(fresh ? ['initialize', 'apply-preferences'] : ['preserve-workspace']),
      ...(browser && !state.browserSetup ? ['enable-browser-setup'] : []),
      ...(requested && eligible ? ['write-owner-file'] : []),
    ],
    origin: cfg.origin,
    mcp: cfg.origin + '/mcp',
    externalServices: { modelConfigured: !!cfg.ai, githubConfigured: !!cfg.github },
    ownerStep: !eligible
      ? 'none'
      : requested
        ? 'private-file'
        : browser
          ? 'browser'
          : 'private-terminal',
  }
}
export function provision(cfg, settings, opts) {
  const before = inspect(cfg)
  plan(cfg, before, opts, settings)
  prepareRuntime()
  // Recheck because another installer could have completed during a build.
  assertUsable(inspect(cfg))
  const backend = localEnv(cfg.data)
  const sql = backend.sql
  try {
    return transaction(sql, (save) => {
      const apply = fresh(sql)
      if (apply) {
        const store = sql.prepare('INSERT INTO orbit_meta(key,value) VALUES(?,?)')
        store.run('profile', JSON.stringify(settings.profile))
        store.run(prepared, '1')
        if (cfg.trial) store.run('setup:trial', '1')
        sql
          .prepare("INSERT INTO orbit_widgets(name,payload,updated) VALUES('layout',?,?)")
          .run(JSON.stringify(settings.layout), Date.now())
      }
      const current = outputState(sql)
      assertUsable(current)
      if (opts['owner-browser'] && !ownerState(sql) && marked(sql))
        sql.prepare("INSERT OR IGNORE INTO orbit_meta(key,value) VALUES('setup:browser','1')").run()
      let written = false
      if (opts['owner-key-file'] && !ownerState(sql) && marked(sql)) {
        const dest = privatePath(opts['owner-key-file'], cfg.data)
        const token = writeOwner(sql)
        save(dest.path, token)
        written = true
      }
      return {
        origin: cfg.origin,
        mcp: cfg.origin + '/mcp',
        preferencesApplied: apply,
        ownerFileCreated: written,
        workspace: outputState(sql),
        start: container ? 'docker compose up -d' : 'npm start',
        ownerStep: written
          ? 'private-file'
          : ownerState(sql)
            ? 'none'
            : setupStep(sql) === 'browser'
              ? 'browser'
              : 'private-terminal',
      }
    })
  } finally {
    backend.close()
  }
}
export function pairing(cfg, action, code) {
  const state = inspect(cfg)
  expect(
    state.state === 'prepared' && state.browserSetup && state.owner === 'pending',
    'OWNER_STATE',
    'This workspace is not awaiting a browser handoff.',
  )
  const backend = localEnv(cfg.data)
  try {
    return transaction(backend.sql, () => {
      const sql = backend.sql
      if (action === 'approve-owner') return approveRequest(sql, cfg, code)
      expect(
        action === 'cancel-pairing' && setupStep(sql) === 'browser',
        'OWNER_STATE',
        'No pending browser setup.',
      )
      sql.exec(
        "DELETE FROM grants WHERE type IN ('owner-request','owner-approved');DELETE FROM orbit_meta WHERE key='setup:browser';",
      )
      return {
        origin: cfg.origin,
        owner: 'pending',
        ownerStep: 'private-terminal',
        browserSetup: false,
      }
    })
  } finally {
    backend.close()
  }
}
export function claim(cfg) {
  expect(
    process.stdout.isTTY && process.stdin.isTTY,
    'PRIVATE_TERMINAL',
    'Only the owner should run this command in a private interactive terminal. Never relay keys via chat.',
  )
  const state = inspect(cfg)
  expect(
    state.state === 'prepared' && state.owner === 'pending',
    'OWNER_STATE',
    'No pending owner handoff. Setup never rotates an existing key.',
  )
  const backend = localEnv(cfg.data)
  try {
    const secret = rotateOwner(backend.sql)
    process.stdout.write(
      'Save this owner key in your password manager. It appears once.\n' +
        secret +
        '\n\nOpen ' +
        cfg.origin +
        ' to sign in.\n',
    )
  } finally {
    backend.close()
  }
}
export async function connect(cfg, opts) {
  const state = inspect(cfg)
  assertUsable(state)
  expect(
    state.owner === 'configured',
    'OWNER_REQUIRED',
    'The owner must finish setup before connecting an agent.',
  )
  expect(
    Object.hasOwn(roles, opts.role),
    'INVALID_ROLE',
    'Choose an approved role. Run help to see the permissions.',
  )
  const { scopes } = roles[opts.role]
  const instructions = opts['instructions-stdin'] ? (await readText('-')).trim() : ''
  expect(
    instructions.length <= 3000,
    'INSTRUCTIONS',
    'Use at most 3,000 characters for connection instructions.',
  )
  expect(
    !containsCredential(instructions),
    'INSTRUCTIONS',
    'Remove credentials from agent instructions.',
  )
  let name
  try {
    name = grantInput(opts.name, scopes).name
  } catch {
    throw new CommandError('AGENT_NAME', 'Choose a distinct author name of up to 40 characters.')
  }
  const dest = privatePath(opts['agent-file'], cfg.data)
  const backend = localEnv(cfg.data)
  const { sql } = backend
  try {
    return transaction(sql, (save) => {
      expect(ownerState(sql), 'OWNER_REQUIRED', 'Finish owner setup first.')
      if (dest.exists) {
        const { origin, token } = readAgentFile(dest.path)
        const row = sql
          .prepare("SELECT scopes,name FROM agents WHERE digest=? AND revoked IS NULL AND kind='token'")
          .get(digest(token))
        expect(
          origin === cfg.origin && row?.name === name && row?.scopes === JSON.stringify(scopes),
          'GRANT_MISMATCH',
          'The file does not match this active connection. Check the origin, author, role and revocation state.',
        )
      } else {
        const duplicate = sql
          .prepare('SELECT 1 FROM agents WHERE name=? COLLATE NOCASE AND revoked IS NULL')
          .get(name)
        expect(
          !duplicate,
          'DUPLICATE_AGENT',
          'There is an active agent with that name. Locate its original file or review the connection in Settings.',
        )
        const grant = issueAgent(sql, { name, scopes, instructions })
        save(dest.path, JSON.stringify({ version: 1, origin: cfg.origin, token: grant.token }))
      }
      const stdio = {
        command: process.execPath,
        args: [resolve(root, 'scripts/stdio.mjs')],
        env: { ORBIT_AGENT_FILE: dest.path },
      }
      return {
        created: !dest.exists,
        instructionsApplied: !dest.exists && !!instructions,
        role: opts.role,
        permissions: scopes,
        origin: cfg.origin,
        mcp: cfg.origin + '/mcp',
        mcpServers: { orbit: stdio },
      }
    })
  } finally {
    backend.close()
  }
}
