#!/usr/bin/env node
// No dependencies are needed for the first run. All machine commands print one JSON object.
import { command, flags, expect, CommandError } from '../server/cli-support.mjs'
import { describeTarget } from '../server/installation.mjs'
import { roles } from '../common/permissions.js'
import { accents, defaults } from '../common/profile.js'
import { layouts, MODULES } from '../common/layout.js'

const string = { type: 'string' }
const boolean = { type: 'boolean' }
const setup = { layout: string, config: string, 'owner-key-file': string, 'owner-browser': boolean }
const commands = {
  help: {},
  trial: { browser: boolean },
  plan: setup,
  setup,
  up: setup,
  owner: {},
  'approve-owner': { code: string },
  'cancel-pairing': {},
  doctor: {},
  connect: {
    name: string,
    role: string,
    'agent-file': string,
    'instructions-stdin': { type: 'boolean' },
  },
  verify: { url: string, 'agent-file': string, role: string, listener: boolean },
}
const [name = 'help', ...args] = process.argv.slice(2)
const action = name === '--help' ? 'help' : name
const known = Object.hasOwn(commands, action)
await command(known ? action : 'unknown', async () => {
  expect(known, 'INVALID_ARGUMENTS', 'Unknown Orbit command. Run node scripts/orbit.mjs help.')
  const opts = flags(args, commands[action])
  if (action === 'help') {
    return {
      commands: Object.fromEntries(
        Object.entries(commands).map(([name, flags]) => [
          name,
          Object.keys(flags).map((k) => '--' + k),
        ]),
      ),
      setup: {
        schema: 'docs/setup.schema.json',
        example: 'examples/setup.json',
        profileFields: Object.keys(defaults),
        layouts: Object.keys(layouts),
        modules: Object.keys(MODULES),
        accents: Object.keys(accents),
      },
      roles,
      owner: {
        default: 'private-terminal',
        browser:
          'Use --owner-browser for owners who can open the URL without server terminal access. Only approve a code the owner sent directly from their browser.',
      },
      guide: 'docs/setup.md',
      contributing: 'node scripts/contribute.mjs plan',
      sequence: [
        'plan',
        'setup',
        'start with npm start or Docker Compose',
        'verify',
        'private owner handoff',
        'optional connect with explicit permissions',
        'verify the connection',
      ],
    }
  }
  if (action === 'trial') {
    const { trial } = await import('../server/trial.mjs')
    return trial(opts)
  }
  const {
    configured,
    plan,
    provision,
    claim,
    pairing,
    connect,
    inspect,
    preferences,
    checkBuild,
    container,
  } = await import('../server/provision.mjs')
  if (action === 'verify') {
    const { verify } = await import('../server/verify.mjs')
    const local = opts.url || opts['agent-file'] ? undefined : configured()
    expect(!opts.listener || local, 'INVALID_ARGUMENTS', 'Use --listener by itself.')
    return verify(opts, local?.origin, { container, listener: opts.listener ? local : undefined })
  }
  const cfg = configured()
  if (action === 'doctor') {
    const workspace = inspect(cfg)
    const runtime = checkBuild()
    const target = await describeTarget(cfg, container)
    const supported = ['prepared', 'existing'].includes(workspace.state)
    return {
      origin: cfg.origin,
      mcp: cfg.origin + '/mcp',
      runtime,
      workspace,
      target,
      readyToStart: supported && runtime.built && target.portState === 'available',
      next: ['upgrade', 'unmanaged'].includes(workspace.state)
        ? 'review-backup'
        : target.portState === 'occupied'
          ? 'verify-existing-listener'
          : target.portState !== 'available'
            ? 'review-listener'
            : !supported || !runtime.built
              ? 'setup'
              : workspace.browserSetup
                ? 'browser-handoff'
                : workspace.owner !== 'configured'
                  ? 'private-owner-handoff'
                  : 'verify',
    }
  }
  if (action === 'approve-owner' || action === 'cancel-pairing') return pairing(cfg, action, opts.code)
  if (action === 'owner') return claim(cfg)
  if (action === 'connect') return connect(cfg, opts)
  const settings = await preferences(opts)
  if (action === 'plan')
    return { ...plan(cfg, inspect(cfg), opts, settings), target: await describeTarget(cfg, container) }
  expect(
    action !== 'up' || !container,
    'CONTAINER',
    'Use docker compose up -d to start this container.',
  )
  const result = provision(cfg, settings, opts)
  if (action === 'setup') return result
  const { listen } = await import('../server/start.mjs')
  let server
  try {
    server = await listen(cfg)
  } catch (e) {
    if (e.code === 'EADDRINUSE')
      throw new CommandError(
        'PORT_IN_USE',
        'Setup completed but the port is in use.',
        'Verify the existing service or choose a free ORBIT_PORT and matching ORBIT_ORIGIN.',
      )
    throw e
  }
  try {
    const { verify } = await import('../server/verify.mjs')
    const verification = await verify({}, cfg.origin, { listener: cfg })
    return { ...result, listening: true, verification }
  } catch (error) {
    server.close()
    throw error
  }
})
