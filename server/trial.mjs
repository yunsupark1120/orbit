import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configuration } from './config.mjs'
import { preferences, provision } from './provision.mjs'
import { verify } from './verify.mjs'

// Use neither the operator's settings nor the default data directory. The
// listener gets an OS-assigned loopback port and never has a login credential.
export async function trial() {
  const scratch = mkdtempDisposableSync(join(tmpdir(), 'orbit-trial-'))
  let server
  try {
    const cfg = configuration({ ORBIT_DATA: scratch.path, ORBIT_HOST: '127.0.0.1' })
    cfg.port = 0
    provision(cfg, await preferences({}), {})
    const { listen } = await import('./start.mjs')
    server = await listen(cfg)
    cfg.port = server.address().port
    cfg.origin = 'http://127.0.0.1:' + cfg.port
    const { checks, httpStatus } = await verify({}, cfg.origin, { listener: cfg })
    return {
      temporary: true,
      installed: false,
      listening: false,
      ownerCreated: false,
      checks,
      httpStatus,
      next: 'Trial complete. The test server stopped and its data was removed. Choose a host the owner can reach before installing.',
    }
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve))
    scratch.remove()
  }
}
