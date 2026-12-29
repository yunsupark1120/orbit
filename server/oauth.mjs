import { defaultScopes, permissions } from '../common/permissions.js'
import {
  minute,
  day,
  random,
  digest,
  escape,
  json,
  redirect,
  must,
  form,
  payload,
  page,
  loginPage,
  grantInput,
  issueAgent,
} from './auth.mjs'
import { loopback } from './config.mjs'

const methods = ['none', 'client_secret_post', 'client_secret_basic']
const one = (query, key) => {
  must(query.getAll(key).length <= 1, 'Duplicate parameter.')
  return query.get(key)
}
const allowed = (raw, cfg) => {
  try {
    const u = new URL(raw)
    if (
      typeof raw !== 'string' ||
      raw.length > 1024 ||
      /[\s\\#\p{Cc}\p{Cf}]/u.test(raw) ||
      u.username ||
      u.password ||
      u.searchParams.has('code') ||
      u.searchParams.has('state') ||
      u.searchParams.has('iss') ||
      u.searchParams.has('error')
    )
      return false
    if (u.protocol === 'http:' && loopback(u.hostname))
      return !cfg.secure || cfg.callbacks.includes(raw)
    if (u.protocol !== 'https:') return false
    return (
      cfg.callbacks.includes(raw) ||
      [
        'https://claude.ai/api/mcp/auth_callback',
        'https://claude.com/api/mcp/auth_callback',
        'https://chatgpt.com/connector_platform_oauth_redirect',
      ].includes(raw) ||
      /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(raw)
    )
  } catch {
    return false
  }
}
export function discovery(path, origin) {
  if (
    ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource'].includes(
      path,
    )
  )
    return json({
      resource: origin + '/mcp',
      authorization_servers: [origin],
      scopes_supported: ['orbit', 'offline_access'],
      bearer_methods_supported: ['header'],
      resource_name: 'Orbit',
    })
  if (path === '/.well-known/oauth-authorization-server')
    return json({
      issuer: origin,
      authorization_response_iss_parameter_supported: true,
      authorization_endpoint: origin + '/oauth/authorize',
      registration_endpoint: origin + '/oauth/register',
      token_endpoint: origin + '/oauth/token',
      revocation_endpoint: origin + '/oauth/revoke',
      grant_types_supported: ['authorization_code', 'refresh_token'],
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: methods,
      scopes_supported: ['orbit', 'offline_access'],
    })
}
async function register(req, sql, cfg) {
  const data = await payload(req)
  const redirects = data.redirect_uris
  const method = data.token_endpoint_auth_method || 'none'
  if (!methods.includes(method)) return json({ error: 'invalid_client_metadata' }, 400)
  if (
    !Array.isArray(redirects) ||
    !redirects.length ||
    redirects.length > 8 ||
    !redirects.every((r) => allowed(r, cfg))
  )
    return json(
      {
        error: 'invalid_redirect_uri',
        error_description:
          'Ask your Orbit administrator to allow the exact callback in ORBIT_OAUTH_REDIRECTS.',
      },
      400,
    )
  const name = String(data.client_name || 'MCP client')
    .trim()
    .slice(0, 70)
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
  const id = 'oc_' + random(),
    now = Date.now(),
    secret = method === 'none' ? null : random()
  sql
    .prepare(
      'DELETE FROM oauth_clients WHERE created<? AND NOT EXISTS (SELECT 1 FROM agents WHERE client=oauth_clients.id AND revoked IS NULL AND refresh_expires>?)',
    )
    .run(now - 30 * day, now)
  must(
    sql.prepare('SELECT count(*) AS n FROM oauth_clients').get().n < 5000,
    'Registration limit reached.',
    429,
  )
  sql
    .prepare('INSERT INTO oauth_clients VALUES(?,?,?,?,?,?)')
    .run(id, name, JSON.stringify(redirects), method, secret && digest(secret), now)
  return json(
    {
      client_id: id,
      client_name: name,
      client_id_issued_at: Math.floor(now / 1000),
      redirect_uris: redirects,
      token_endpoint_auth_method: method,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
    201,
  )
}
function storeGrant(sql, type, data, minutes) {
  const value = random()
  sql.prepare('DELETE FROM grants WHERE expires<=?').run(Date.now())
  sql
    .prepare('INSERT INTO grants VALUES(?,?,?,?)')
    .run(digest(value), type, JSON.stringify(data), Date.now() + minutes * minute)
  return value
}
function consume(sql, type, value) {
  const row = sql
    .prepare('DELETE FROM grants WHERE digest=? AND type=? AND expires>? RETURNING value')
    .get(digest(value || ''), type, Date.now())
  return row && JSON.parse(row.value)
}
function authorize(req, sql, cfg, session) {
  const url = new URL(req.url),
    q = url.searchParams
  const client = sql.prepare('SELECT * FROM oauth_clients WHERE id=?').get(one(q, 'client_id'))
  const uri = one(q, 'redirect_uri'),
    challenge = one(q, 'code_challenge'),
    state = one(q, 'state')
  const resource = one(q, 'resource') || cfg.origin + '/mcp'
  const scope = (one(q, 'scope') || 'orbit').split(' ').filter(Boolean)
  must(
    client && JSON.parse(client.redirects).includes(uri) && allowed(uri, cfg),
    'Unregistered callback.',
  )
  must(
    scope.every((s) => ['orbit', 'offline_access'].includes(s)) && resource === cfg.origin + '/mcp',
    'Invalid scope or resource.',
  )
  must(
    one(q, 'response_type') === 'code' &&
      one(q, 'code_challenge_method') === 'S256' &&
      /^[\w-]{43}$/.test(challenge || ''),
    'Authorization requires PKCE with S256.',
  )
  must((state || '').length <= 1024 && url.search.length < 5000, 'Request too long.')
  if (!session) return loginPage(sql, url.pathname + url.search)
  const nonce = storeGrant(
    sql,
    'consent',
    { client: client.id, uri, state, challenge, session, scope: scope.join(' ') },
    5,
  )
  const boxes = Object.entries(permissions)
    .map(
      ([key, label]) =>
        '<label><input type="checkbox" name="scopes" value="' +
        key +
        '" ' +
        (defaultScopes.includes(key) ? 'checked' : '') +
        '> ' +
        escape(label) +
        '</label>',
    )
    .join('')
  const result = page(
    'Connect an agent',
    '<p>A client calling itself <strong>' +
      escape(client.name) +
      '</strong> wants to connect. Only continue if you started this request. Verify the return address below.</p><p><code>' +
      escape(uri) +
      '</code></p><form action="/oauth/approve" method="post"><input type="hidden" name="grant" value="' +
      nonce +
      '"><label>Author name<input type="text" name="name" required maxlength="40" value="' +
      escape(client.name.slice(0, 40)) +
      '"></label><p>This connection can read your workspace posting guide and instructions you write for this agent. You can revoke access in Settings at any time.</p>' +
      boxes +
      '<button name="decision" value="allow">Allow selected access</button><button name="decision" value="deny" formnovalidate class="secondary">Cancel</button></form>',
  )
  // Some browsers apply form-action to the return hop after a 303.
  const header = 'content-security-policy'
  result.headers.set(header, result.headers.get(header) + ' ' + new URL(uri).origin)
  return result
}
async function approve(req, sql, cfg, session) {
  must(session, 'Sign in again.', 401)
  const data = await form(req),
    grant = consume(sql, 'consent', one(data, 'grant'))
  must(
    grant && grant.session === session && allowed(grant.uri, cfg),
    'This request expired. Start again in your agent.',
    403,
  )
  const target = new URL(grant.uri)
  target.searchParams.set('iss', cfg.origin)
  if (grant.state !== null) target.searchParams.set('state', grant.state)
  if (one(data, 'decision') === 'allow') {
    const who = grantInput(one(data, 'name'), data.getAll('scopes'))
    const code = storeGrant(
      sql,
      'code',
      { ...who, uri: grant.uri, client: grant.client, challenge: grant.challenge, scope: grant.scope },
      2,
    )
    target.searchParams.set('code', code)
  } else target.searchParams.set('error', 'access_denied')
  return redirect(target.href)
}
function authenticateClient(data, req, sql) {
  let id = one(data, 'client_id'),
    secret = one(data, 'client_secret'),
    method = secret ? 'client_secret_post' : 'none'
  const auth = req.headers.get('authorization')
  if (auth) {
    if (!auth.startsWith('Basic ') || secret) return null
    const [client, basic, ...extra] = Buffer.from(auth.slice(6), 'base64').toString().split(':')
    if (extra.length || !basic || !client) return null
    if (id && client !== id) return null
    id = client
    secret = basic
    method = 'client_secret_basic'
  }
  if (!id) return null
  const row = sql.prepare('SELECT * FROM oauth_clients WHERE id=?').get(id)
  if (row && row.auth === method && (method === 'none' || (secret && digest(secret) === row.secret)))
    return row
  return null
}
const tokens = (token, refresh, scope) =>
  json({ access_token: token, token_type: 'Bearer', refresh_token: refresh, expires_in: 3600, scope })
async function exchange(req, sql, cfg, revoke) {
  const data = await form(req),
    client = authenticateClient(data, req, sql)
  if (!client) return json({ error: 'invalid_client' }, 401)
  if (revoke) {
    const hash = digest(one(data, 'token') || '')
    sql
      .prepare('UPDATE agents SET revoked=? WHERE client=? AND (digest=? OR refresh=?)')
      .run(Date.now(), client.id, hash, hash)
    return json({})
  }
  const audience = one(data, 'resource')
  if (audience && audience !== cfg.origin + '/mcp') return json({ error: 'invalid_target' }, 400)
  const invalid = () => json({ error: 'invalid_grant' }, 400)
  switch (one(data, 'grant_type')) {
    case 'authorization_code': {
      const info = consume(sql, 'code', one(data, 'code')),
        v = one(data, 'code_verifier') || ''
      if (
        !info ||
        client.id !== info.client ||
        one(data, 'redirect_uri') !== info.uri ||
        !allowed(info.uri, cfg) ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(v) ||
        digest(v) !== info.challenge
      )
        return invalid()
      const result = issueAgent(sql, info, client.id, cfg.origin + '/mcp')
      return tokens(result.token, result.refresh, info.scope)
    }
    case 'refresh_token': {
      const old = digest(one(data, 'refresh_token') || ''),
        now = Date.now()
      const token = 'orb_agent_' + random(),
        refresh = 'orb_refresh_' + random()
      const change = sql
        .prepare(
          'UPDATE agents SET digest=?, expires=?, refresh=?, refresh_expires=? WHERE client=? AND refresh=? AND refresh_expires>? AND revoked IS NULL AND audience=?',
        )
        .run(
          digest(token),
          now + 60 * minute,
          digest(refresh),
          now + 30 * day,
          client.id,
          old,
          now,
          cfg.origin + '/mcp',
        )
      return change.changes ? tokens(token, refresh, 'orbit') : invalid()
    }
    default:
      return json({ error: 'unsupported_grant_type' }, 400)
  }
}
export async function oauth(req, path, sql, cfg, session) {
  if (path === '/oauth/authorize' && req.method === 'GET') return authorize(req, sql, cfg, session)
  if (req.method === 'POST') {
    if (path === '/oauth/approve') return approve(req, sql, cfg, session)
    if (path === '/oauth/register') return register(req, sql, cfg)
    if (path === '/oauth/token' || path === '/oauth/revoke')
      return exchange(req, sql, cfg, path === '/oauth/revoke')
  }
  return json({ error: 'invalid_request' }, 400)
}
