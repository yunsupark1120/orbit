import {
  minute,
  must,
  json,
  limited,
  payload,
  session,
  login,
  loginPage,
  logout,
  agentFrom,
  issueAgent,
  editInstructions,
  listAgents,
  revoke,
} from './auth.mjs'
import { browserSetup } from './pairing.mjs'
import { discovery, oauth } from './oauth.mjs'

const asset =
  /^\/(?:icon\.svg|assets\/[a-f0-9]+\.(?:js|css)|fonts\/\w+\.woff2|icons\/[\w-]+\.png|covers\/[\w-]+\.svg|notices\.txt|sw\.js|manifest\.webmanifest)$/
export function router(cfg, backend, app) {
  const { sql, DB, BUCKET } = backend,
    limit = limited()
  const run = (req, principal) =>
    app.fetch(req, {
      DB,
      BUCKET,
      PRINCIPAL: principal,
      ORBIT_ORIGIN: cfg.origin,
      AI: cfg.ai,
      GITHUB: cfg.github,
    })
  async function route(req, ip) {
    const url = new URL(req.url),
      path = url.pathname,
      h = req.headers,
      method = req.method
    const reading = method === 'GET' || method === 'HEAD'
    must(
      url.origin === cfg.origin && (!h.has('host') || h.get('host').toLowerCase() === url.host),
      'Wrong origin. Check ORBIT_ORIGIN and your proxy Host header.',
      421,
    )
    if (reading && asset.test(path)) return run(req, null)
    if (reading && path.startsWith('/.well-known/'))
      return discovery(path, cfg.origin) || json({ error: 'Unknown metadata.' }, 404)
    const remote =
      path === '/mcp' || ['/oauth/register', '/oauth/token', '/oauth/revoke'].includes(path)
    const authorized = h.has('authorization')
    if (!reading || remote) {
      must(!h.get('origin') || h.get('origin') === cfg.origin, 'Origin does not match.', 403)
      must(
        ['same-origin', 'none', null].includes(h.get('sec-fetch-site')),
        'Cross-site request denied.',
        403,
      )
      if (!remote && !authorized) must(h.get('origin') === cfg.origin, 'Origin required.', 403)
    }
    if (path === '/mcp' || (authorized && !path.startsWith('/oauth/'))) {
      const agent = agentFrom(req, sql)
      if (!agent) {
        limit('invalid:' + ip, 100, minute)
        return json({ error: 'Agent access required.' }, 401, {
          'www-authenticate':
            'Bearer resource_metadata="' + cfg.origin + '/.well-known/oauth-protected-resource/mcp"',
        })
      }
      limit('agent:' + agent.id, 180, minute)
      if (path === '/mcp' && method !== 'POST')
        return json({ error: 'Send a JSON-RPC POST.' }, 405, { allow: 'POST' })
      must(
        path === '/mcp' ||
          (path === '/orbit-guide.json' && reading) ||
          (path === '/api/media' && method === 'POST' && agent.scopes.includes('files')),
        'This connection cannot access this endpoint.',
        403,
      )
      return run(req, agent)
    }
    const owner = session(req, sql, cfg)
    if (path.startsWith('/oauth/')) {
      limit(path + ':' + ip, path === '/oauth/register' ? 25 : 100, minute)
      return oauth(req, path, sql, cfg, owner)
    }
    if (method === 'POST' && (path === '/auth/setup/request' || path === '/auth/setup/finish')) {
      limit(path + ':' + ip, path.endsWith('request') ? 8 : 20, minute)
      return browserSetup(req, sql, cfg, path.endsWith('request') ? 'request' : 'finish')
    }
    if (path === '/auth/login' && method === 'POST') {
      limit('login:' + ip, 12, minute)
      return login(req, sql, cfg)
    }
    if (!owner)
      return reading && path === '/'
        ? loginPage(sql, '', '', cfg.cloud)
        : json({ error: 'Sign in to your workspace.' }, 401)
    if (path === '/api/release-update') {
      if (!cfg.updateRelease) return json({ state: 'external' })
      must(method === 'GET' || method === 'POST', 'Unsupported method.', 405)
      limit('releases:' + ip, 15, minute)
      const approval = method === 'POST' ? await payload(req) : null
      if (method === 'POST')
        must(approval && typeof approval === 'object' && approval.head, 'Check for updates first.', 400)
      return json(await cfg.updateRelease(approval))
    }
    if (path === '/auth/logout' && method === 'POST') return logout(sql, cfg, owner)
    if (path === '/api/agents') {
      if (method === 'GET') return json({ agents: listAgents(sql) })
      if (method === 'POST') {
        limit('connect:' + ip, 20, minute)
        return json(issueAgent(sql, await payload(req)), 201)
      }
      if (method === 'PATCH') {
        editInstructions(sql, await payload(req))
        return json({ agents: listAgents(sql) })
      }
      if (method === 'DELETE') {
        revoke(sql, (await payload(req)).id)
        return json({ ok: true })
      }
      return json({ error: 'Unsupported action.' }, 405)
    }
    return run(req, { kind: 'owner', name: 'You' })
  }
  return async (req, ip = 'local') => {
    try {
      return await route(req, ip)
    } catch (error) {
      if (error.status >= 400 && error.status < 500) return json({ error: error.message }, error.status)
      console.error('Request failed.', error.name)
      return json({ error: 'Unable to complete this request.' }, 500)
    }
  }
}
