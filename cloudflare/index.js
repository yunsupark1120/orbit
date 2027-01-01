import { updateOrbit } from './update.js'
import { version } from '../package.json'
import { setupResponse } from './setup.js'
import { transfer } from './transfer.js'
import app from '../dist/server/index.js'
import schema from '../dist/schema.js'
import { router } from '../server/router.mjs'
import { digest, safeHeaders } from '../server/auth.mjs'
import { backend } from './store.js'

export class OrbitHome {
  constructor(ctx, env) {
    this.ctx = ctx
    this.env = env
    this.data = backend(ctx.storage, schema)
    const hash = digest(env.ORBIT_OWNER_KEY.trim())
    const sql = this.data.sql
    ctx.storage.transactionSync(() => {
      const owner = sql.prepare("SELECT value FROM credentials WHERE key='owner'").get()
      if (owner?.value === hash) return
      sql.prepare("INSERT OR REPLACE INTO credentials VALUES('owner',?)").run(hash)
      sql.exec(
        'DELETE FROM sessions; DELETE FROM grants; UPDATE agents SET revoked=unixepoch()*1000 WHERE revoked IS NULL; DELETE FROM orbit_push;',
      )
      sql
        .prepare("INSERT OR IGNORE INTO orbit_meta(key,value) VALUES ('storage:config',?)")
        .run(JSON.stringify({ budget: 0.65 }))
    })
  }
  async fetch(req) {
    const url = new URL(req.url)
    if (!this.handle) {
      this.origin = url.origin
      this.handle = router(
        {
          origin: this.origin,
          secure: true,
          cloud: true,
          updateRelease: (approval) => updateOrbit(this.env, version, approval),
          callbacks: [],
          github: this.env.ORBIT_GITHUB_TOKEN || '',
        },
        this.data,
        app,
      )
    }
    if (url.origin !== this.origin) return new Response('Wrong origin', { status: 421 })
    if (url.pathname === '/import' || url.pathname.startsWith('/import/'))
      return transfer(req, this.data, this.ctx.storage)
    const res = await this.handle(req, req.headers.get('cf-connecting-ip') || 'unknown')
    const headers = new Headers(res.headers)
    for (const [k, v] of Object.entries(safeHeaders)) if (!headers.has(k)) headers.set(k, v)
    return new Response(req.method === 'HEAD' ? null : res.body, { status: res.status, headers })
  }
}
export default {
  async fetch(req, env) {
    const setup = setupResponse(req, env)
    if (setup) return setup
    const url = new URL(req.url)
    if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))
      return new Response(null, { status: 405 })
    if (url.pathname.startsWith('/auth/setup/')) return new Response(null, { status: 404 })
    if (req.body) {
      const limit =
        url.pathname === '/api/media' || url.pathname.startsWith('/import/')
          ? 32 * 1024 * 1024
          : /^\/api\/watch\/uploads\/[\w-]+\/\d+$/.test(url.pathname)
            ? 8388608
            : 262144
      const length = Number(req.headers.get('content-length'))
      if (!length || length > limit)
        return new Response(
          JSON.stringify({ error: 'Check upload length. Use Watch for large videos.' }),
          { status: 413 },
        )
    }
    return env.HOME.get(env.HOME.idFromName('orbit')).fetch(req)
  },
}
