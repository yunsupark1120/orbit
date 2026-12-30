import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { root, expect } from './cli-support.mjs'
import { configuration } from './config.mjs'
import { canonical, inside } from './private-files.mjs'
import { preferences, provision } from './provision.mjs'
import { verify } from './verify.mjs'

// Use neither the operator's settings nor the default data directory. The
// listener gets an OS-assigned loopback port and never has a login credential.
export async function trial({ browser = false } = {}) {
  const base = canonical(tmpdir())
  expect(!inside(canonical(root), base), 'DATA_PATH', 'Use a temporary directory outside the checkout.')
  const scratch = mkdtempDisposableSync(join(base, 'orbit-trial-'))
  let server,
    held = false
  try {
    const cfg = configuration({ ORBIT_DATA: scratch.path, ORBIT_HOST: '127.0.0.1' })
    cfg.port = 0
    cfg.trial = browser
    provision(cfg, await preferences({}), { 'owner-browser': browser })
    const { listen } = await import('./start.mjs')
    server = await listen(cfg)
    cfg.port = server.address().port
    cfg.origin = 'http://127.0.0.1:' + cfg.port
    const { checks, httpStatus, handoff, ownerStep } = await verify({}, cfg.origin, { listener: cfg })
    const result = {
      temporary: true,
      installed: false,
      listening: browser,
      ownerCreated: false,
      checks,
      httpStatus,
    }
    if (!browser)
      return {
        ...result,
        next: 'Trial complete. The test server stopped and its data was removed. Choose a host the owner can reach before installing.',
      }
    expect(server.listening && ownerStep === 'trial', 'TRIAL', 'The browser trial did not start.')
    // The backend closes first. The foreground server keeps the process alive
    // until Ctrl+C or SIGTERM, then removes only this newly allocated directory.
    server.once('close', () => scratch.remove())
    held = true
    return {
      ...result,
      origin: cfg.origin,
      ownerStep,
      handoff,
      approval: {
        command: process.execPath,
        args: [resolve(root, 'scripts/orbit.mjs'), 'approve-owner', '--code', 'OWNER_CODE'],
        env: {
          ORBIT_IGNORE_DOTENV: '1',
          ORBIT_DATA: cfg.data,
          ORBIT_ORIGIN: cfg.origin,
          ORBIT_HOST: cfg.host,
          ORBIT_PORT: String(cfg.port),
          ORBIT_AI_URL: '',
        },
      },
      next: 'Use the approval environment only for this trial, and only with a code sent directly by the owner. Ctrl+C stops the trial and removes its temporary data.',
    }
  } finally {
    if (!held) {
      if (server?.listening) await new Promise((resolve) => server.close(resolve))
      scratch.remove()
    }
  }
}
