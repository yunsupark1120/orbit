import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto'
import { containsCredential } from '../common/input.js'
import { permissions } from '../common/permissions.js'
export const minute = 60000,
  day = 86400000
export const random = () => randomBytes(32).toString('base64url')
export const digest = (s) => createHash('sha256').update(s).digest('base64url')
export const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status })
}
export const must = (ok, message, status) => {
  if (!ok) fail(message, status)
}
export const safeHeaders = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
}
export const json = (value, status = 200, headers = {}) =>
  Response.json(value, { status, headers: { ...safeHeaders, ...headers } })
export const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const redirect = (to, headers = {}) =>
  new Response(null, { status: 303, headers: { ...safeHeaders, location: to, ...headers } })
export function page(title, content, status = 200) {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' +
      escape(title) +
      ' · Orbit</title><link rel="icon" href="/icon.svg"><style> *{box-sizing:border-box}body{background:#f6f5fa;color:#201d30;margin:0;padding:6vh 16px;font:16px/1.55 system-ui,sans-serif}main{margin:auto;max-width:460px;padding:clamp(22px,5vw,36px);border-radius:22px;border:1px solid #e5e1ef;background:#fff;box-shadow:0 6px 28px #25125708;overflow-wrap:anywhere}header{display:flex;align-items:center;gap:9px;font-size:20px;font-weight:700}h1{margin:26px 0 12px;font-size:26px;letter-spacing:-.6px;line-height:1.2}p,small{color:#535063}label{display:block;font-size:15px;margin:16px 0 4px}input[type=password],input[type=text]{border:1px solid #bcb8cf;border-radius:12px;padding:12px;width:100%;font:inherit}input[type=checkbox]{width:17px;height:17px;accent-color:#6849df;vertical-align:middle}button{display:block;color:white;background:#6545d6;border:0;border-radius:12px;width:100%;padding:14px;font:inherit;font-weight:600;cursor:pointer;margin:20px 0 0}button.secondary{background:#f5f3fc;color:#45338a;margin:8px 0}code{background:#f3f2f9;padding:2px 4px;border-radius:4px}a{color:#5232b0} .action{display:block;margin:20px 0 0;background:#6545d6;color:white;font-weight:600;text-decoration:none;border-radius:12px;padding:14px;text-align:center} summary{cursor:pointer;color:#5232b0;font-weight:600} details{margin-top:20px} h1{font-size:clamp(25px,5vw,32px);line-height:1.16;letter-spacing:-.04em;margin-bottom:14px} .code,textarea,pre{display:block;background:#f3f2f9;color:#30225d;border:1px solid #e4e0f4;border-radius:12px;text-align:left;padding:12px;white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.5 ui-monospace,monospace;user-select:all} .code{font-weight:700;letter-spacing:.06em;font-size:clamp(17px,4vw,22px);text-align:center} textarea{resize:vertical;width:100%;font-size:16px;margin-top:6px} [role=alert]{color:#b23229} </style></head><body><main><header><img src="/icon.svg" alt="" width="36" height="36">Orbit</header><h1>' +
      escape(title) +
      '</h1>' +
      content +
      '</main></body></html>',
    {
      status,
      headers: {
        ...safeHeaders,
        'referrer-policy': 'same-origin',
        'content-type': 'text/html; charset=utf-8',
      },
    },
  )
}
export function form(req) {
  must(
    req.headers.get('content-type')?.split(';')[0] === 'application/x-www-form-urlencoded',
    'Expected a form.',
    415,
  )
  return req.text().then((s) => new URLSearchParams(s))
}
export async function payload(req) {
  must(req.headers.get('content-type')?.split(';')[0] === 'application/json', 'Expected JSON.', 415)
  try {
    const data = await req.json()
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  fail('Invalid request.')
}
export function isTrial(sql) {
  return !!sql.prepare("SELECT 1 FROM orbit_meta WHERE key='setup:trial'").get()
}
// Caller owns the transaction. All three initial handoffs invalidate outstanding
// approvals before the first owner can sign in. Only recovery may replace a key.
export function writeOwner(sql, replace = false) {
  must(!isTrial(sql), 'A setup trial cannot create an owner.', 409)
  if (!replace)
    must(
      !sql.prepare("SELECT 1 FROM credentials WHERE key='owner'").get(),
      'Already configured. Use npm run admin -- rotate to replace the owner key.',
    )
  const token = 'orb_owner_' + random()
  sql.prepare("INSERT OR REPLACE INTO credentials VALUES('owner',?)").run(digest(token))
  sql.exec(
    "DELETE FROM sessions; DELETE FROM grants; UPDATE agents SET revoked=unixepoch()*1000 WHERE revoked IS NULL; DELETE FROM orbit_push; DELETE FROM orbit_meta WHERE key='setup:browser' OR key LIKE 'preview:%' OR key LIKE 'last-push:%';",
  )
  return token
}
export function rotateOwner(sql, replace = false) {
  sql.exec('BEGIN IMMEDIATE')
  try {
    const token = writeOwner(sql, replace)
    sql.exec('COMMIT')
    return token
  } catch (e) {
    sql.exec('ROLLBACK')
    throw e
  }
}
function cookieName(secure) {
  return secure ? '__Host-orbit' : 'orbit-local'
}
function cookie(cfg, token = '', seconds = 0) {
  return (
    cookieName(cfg.secure) +
    '=' +
    token +
    '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    seconds +
    (cfg.secure ? '; Secure' : '')
  )
}
export function session(req, sql, cfg) {
  const part = (req.headers.get('cookie') || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookieName(cfg.secure) + '='))
  if (!part) return null
  const id = digest(part.slice(part.indexOf('=') + 1))
  return sql.prepare('SELECT digest FROM sessions WHERE digest=? AND expires>?').get(id, Date.now())
    ?.digest
}
export function setupStep(sql) {
  if (sql.prepare("SELECT 1 FROM credentials WHERE key='owner'").get()) return 'complete'
  if (!sql.prepare("SELECT 1 FROM orbit_meta WHERE key='setup:v1'").get()) return 'prepare'
  return sql.prepare("SELECT 1 FROM orbit_meta WHERE key='setup:browser'").get()
    ? 'browser'
    : 'terminal'
}
function setupPage(step) {
  const terminal =
    '<p>In a private terminal on the server, open the Orbit folder and run</p><pre>npm run owner</pre><p>For Docker Compose, use</p><pre>docker compose exec orbit npm run owner</pre><p>Save the owner key in your password manager. Keep it out of chat.</p><a class="action" href="/">Continue to sign-in</a>'
  const button =
    '<form method="post" action="/auth/setup/request"><button>Get setup code</button></form>'
  const details = {
    trial:
      '<p>Try pairing this browser with your installer. This temporary trial ends before a key or account is created.</p>' +
      button,
    prepare:
      '<p>The server is running. Ask your installer to prepare the workspace with <code>npm run setup</code> on this host.</p><a class="action" href="/">Check again</a>',
    terminal,
    browser:
      '<p>Get a code to pair this browser with your installer. You’ll receive your private owner key here after approval.</p>' +
      button +
      '<details><summary>Use a private terminal instead</summary>' +
      terminal +
      '</details>',
  }
  return page(
    step === 'trial' ? 'Try browser setup' : 'Set up your workspace',
    '<section data-orbit-setup="' + step + '">' + details[step] + '</section>',
  )
}
export function loginPage(sql, next = '', message = '', cloud = false) {
  const step = setupStep(sql)
  if (step !== 'complete') return setupPage(isTrial(sql) ? 'trial' : step)
  return page(
    cloud ? (next === '/import' ? 'Sign in to import' : 'Sign in to Orbit') : 'Welcome back',
    (cloud
      ? '<p>Use the password you saved as <code>ORBIT_OWNER_KEY</code> in Cloudflare.</p>'
      : '<p>Sign in with the owner key you saved during setup.</p>') +
      '<form method="post" action="/auth/login"><input type="hidden" name="next" value="' +
      escape(next) +
      '"><label for="secret">Owner key</label><input required type="password" id="secret" name="secret" autocomplete="current-password" autofocus maxlength="150">' +
      (message ? '<p role="alert">' + escape(message) + '</p>' : '') +
      '<button>' +
      (cloud && next === '/import' ? 'Continue to import' : 'Open Orbit') +
      '</button></form>' +
      (cloud && !next
        ? '<p><a href="/import">Moving from another Orbit? Import your archive</a></p>'
        : '') +
      '<p><small>' +
      (cloud
        ? 'Lost your key? Change the ORBIT_OWNER_KEY secret in Cloudflare Worker settings.'
        : 'Lost your key? Restore access on your server with <code>npm run admin -- rotate</code>.') +
      ' This revokes all sessions and agent connections.</small></p>',
    message ? 401 : 200,
  )
}
export async function login(req, sql, cfg) {
  const data = await form(req)
  const owner = sql.prepare("SELECT value FROM credentials WHERE key='owner'").get()?.value
  const next = data.get('next') || ''
  must(owner, 'Finish owner setup first.', 409)
  if (!timingSafeEqual(Buffer.from(owner), Buffer.from(digest((data.get('secret') || '').trim()))))
    return loginPage(sql, next, 'That owner key didn’t match.', cfg.cloud)
  return redirect(
    (cfg.cloud && next === '/import') || /^\/oauth\/authorize\?[^\\\s#]*$/.test(next) ? next : '/',
    {
      'set-cookie': openSession(sql, cfg),
    },
  )
}
export function openSession(sql, cfg) {
  const token = random()
  sql.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
  sql.prepare('INSERT INTO sessions VALUES(?,?)').run(digest(token), Date.now() + 30 * day)
  return cookie(cfg, token, 30 * 86400)
}
export function logout(sql, cfg, sessionID) {
  sql.prepare('DELETE FROM sessions WHERE digest=?').run(sessionID)
  return json({ ok: true }, 200, { 'set-cookie': cookie(cfg), 'clear-site-data': '"cache", "storage"' })
}
export function grantInput(name, scopes) {
  must(
    typeof name === 'string' &&
      name.trim().length >= 1 &&
      name.length <= 40 &&
      !containsCredential(name) &&
      !/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/u.test(name) &&
      !['you', 'owner', 'orbit'].includes(name.trim().toLowerCase()),
    'Choose an agent name up to 40 characters.',
  )
  must(
    Array.isArray(scopes) &&
      scopes.length > 0 &&
      scopes.every((k) => typeof k === 'string' && Object.hasOwn(permissions, k)),
    'Choose at least one permission.',
  )
  return { name: name.trim(), scopes: [...new Set(scopes)] }
}
export function issueAgent(sql, fields, client = null, audience = null) {
  const { name, scopes } = grantInput(fields.name, fields.scopes)
  const id = randomUUID(),
    now = Date.now()
  const token = 'orb_agent_' + random(),
    refresh = client ? 'orb_refresh_' + random() : null
  const instructions = instructionText(fields.instructions ?? '')
  must(!client || audience, 'OAuth grants require a target resource.')
  const kind = client ? 'oauth' : 'token'
  sql
    .prepare(
      'INSERT INTO agents(id,name,kind,digest,scopes,created,expires,client,refresh,refresh_expires,audience,instructions) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    )
    .run(
      id,
      name,
      kind,
      digest(token),
      JSON.stringify(scopes),
      now,
      client ? now + 60 * minute : null,
      client,
      refresh && digest(refresh),
      client ? now + 30 * day : null,
      audience,
      instructions,
    )
  return { token, refresh, id }
}
function instructionText(text) {
  must(typeof text === 'string' && text.length <= 3000, 'Use up to 3,000 characters.')
  must(!containsCredential(text), 'Remove credentials from agent instructions.')
  return text.trim()
}
export function editInstructions(sql, fields) {
  must(
    typeof fields.id === 'string' && Number.isSafeInteger(fields.version),
    'Choose a connection and version.',
  )
  const row = sql
    .prepare('SELECT scopes FROM agents WHERE id=? AND version=? AND revoked IS NULL')
    .get(fields.id, fields.version)
  must(row, 'Connection changed. Refresh and try again.', 409)
  const scopes = new Set(JSON.parse(row.scopes))
  if (Object.hasOwn(fields, 'discuss')) {
    must(typeof fields.discuss === 'boolean', 'Choose whether this agent may join discussions.')
    if (fields.discuss) scopes.add('discuss')
    else scopes.delete('discuss')
    must(scopes.size, 'Revoke this connection to remove its last permission.')
  }
  const result = sql
    .prepare(
      'UPDATE agents SET instructions=?,scopes=?,version=version+1 WHERE id=? AND version=? AND revoked IS NULL',
    )
    .run(instructionText(fields.instructions), JSON.stringify([...scopes]), fields.id, fields.version)
  must(result.changes, 'Connection changed. Refresh and try again.', 409)
}
export function agentFrom(req, sql) {
  const auth = req.headers.get('authorization') || ''
  if (!/^Bearer orb_agent_[a-zA-Z0-9_-]{43}$/i.test(auth)) return null
  const row = sql
    .prepare(
      'SELECT id,name,scopes,used,instructions FROM agents WHERE digest=? AND revoked IS NULL AND (expires IS NULL OR expires>?) AND (client IS NULL OR audience=?)',
    )
    .get(digest(auth.slice(7)), Date.now(), new URL(req.url).origin + '/mcp')
  if (!row) return null
  if (!row.used || Date.now() - row.used > minute)
    sql.prepare('UPDATE agents SET used=? WHERE id=?').run(Date.now(), row.id)
  return {
    kind: 'agent',
    id: row.id,
    name: row.name,
    instructions: row.instructions,
    scopes: JSON.parse(row.scopes),
  }
}
export function listAgents(sql) {
  return sql
    .prepare(
      'SELECT id,name,scopes,kind,used,created,expires,refresh_expires,instructions,version FROM agents WHERE revoked IS NULL ORDER BY created DESC',
    )
    .all()
    .map((a) => ({ ...a, scopes: JSON.parse(a.scopes) }))
}
export function revoke(sql, id) {
  must(
    typeof id === 'string' &&
      sql.prepare('UPDATE agents SET revoked=? WHERE id=? AND revoked IS NULL').run(Date.now(), id)
        .changes,
    'No matching agent.',
    404,
  )
}
export function limited() {
  const requests = new Map()
  return (key, max, interval) => {
    const now = Date.now()
    if (requests.size > 3000) for (const [k, v] of requests) if (v.until <= now) requests.delete(k)
    if (requests.size > 6000 && !requests.has(key)) fail('Too many requests. Try again soon.', 429)
    const v = requests.get(key)
    if (!v || v.until <= now) {
      requests.set(key, { count: 1, until: now + interval })
      return
    }
    must(++v.count <= max, 'Too many requests. Try again soon.', 429)
  }
}
