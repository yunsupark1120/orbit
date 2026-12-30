import { randomBytes } from 'node:crypto'
import {
  digest,
  random,
  form,
  isTrial,
  minute,
  must,
  openSession,
  page,
  setupStep,
  writeOwner,
} from './auth.mjs'
import { expect } from './cli-support.mjs'

// A short reference identifies an approval request for the server operator.
// Completing it also requires an independent 256-bit secret held by this browser.
const ttl = 10 * minute
const reference = (origin, code) => digest('owner-setup\n' + origin + '\n' + code)
const cookieName = (cfg) =>
  cfg.secure ? '__Host-orbit-setup' : 'orbit-setup-' + new URL(cfg.origin).port
function cookie(cfg, value = '') {
  return (
    cookieName(cfg) +
    '=' +
    value +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    (value ? ttl / 1000 : 0) +
    (cfg.secure ? '; Secure' : '')
  )
}
function activeRequest(req, sql, cfg) {
  const name = cookieName(cfg) + '='
  const item = (req.headers.get('cookie') || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(name))
  const token = item?.slice(name.length)
  if (!token || !/^[A-F0-9]{12}\.[A-Za-z0-9_-]{43}$/.test(token)) return null
  const code = token.slice(0, 12)
  const row = sql
    .prepare(
      "SELECT type, expires FROM grants WHERE digest=? AND value=? AND type IN ('owner-request','owner-approved') AND expires>?",
    )
    .get(reference(cfg.origin, code), digest(token), Date.now())
  return row ? { ...row, code } : null
}
function codePage(request, trial, waiting = false) {
  const remaining = Math.max(1, Math.ceil((request.expires - Date.now()) / minute))
  const approved = request.type === 'owner-approved'
  const code = request.code.match(/.{4}/g).join('-')
  return page(
    approved ? 'Browser approved' : 'Pair this browser',
    (trial ? '<p><strong>Setup trial</strong> · No key or account will be created.</p>' : '') +
      (waiting
        ? '<p role="status">Waiting for your installer to approve this code. Try again after they confirm.</p>'
        : '') +
      (approved
        ? trial
          ? '<p>Finish the trial in this browser.</p>'
          : '<p>Finish setup here to receive your private owner key.</p>'
        : '<p>Send only this setup code to the agent installing Orbit in your private conversation.</p>' +
          '<code class="code" translate="no">' +
          code +
          '</code>' +
          '<p>Use your own code. After your agent approves it, finish in this browser.</p>') +
      '<small>Expires in about ' +
      remaining +
      ' minute' +
      (remaining === 1 ? '' : 's') +
      '.</small>' +
      '<form method="post" action="/auth/setup/finish"><button>Finish setup</button></form>',
  )
}
function requestCode(req, sql, cfg) {
  const existing = activeRequest(req, sql, cfg)
  if (existing) return codePage(existing, isTrial(sql))
  sql
    .prepare("DELETE FROM grants WHERE type IN ('owner-request','owner-approved') AND expires<=?")
    .run(Date.now())
  const pending = sql
    .prepare("SELECT COUNT(*) n FROM grants WHERE type IN ('owner-request','owner-approved')")
    .get().n
  must(pending < 32, 'Too many pending requests. Wait ten minutes or use a private terminal.', 429)
  const code = randomBytes(6).toString('hex').toUpperCase()
  const token = code + '.' + random()
  const expires = Date.now() + ttl
  sql
    .prepare("INSERT INTO grants (digest,type,value,expires) VALUES(?,'owner-request',?,?)")
    .run(reference(cfg.origin, code), digest(token), expires)
  const res = codePage({ code, expires }, isTrial(sql))
  res.headers.set('set-cookie', cookie(cfg, token))
  return res
}
// CLI only. The caller holds a write transaction on the selected local store.
export function approveRequest(sql, cfg, raw) {
  const code = String(raw || '')
    .trim()
    .toUpperCase()
  expect(
    /^[A-F0-9]{4}-?[A-F0-9]{4}-?[A-F0-9]{4}$/.test(code),
    'SETUP_CODE',
    'Supply only the setup code sent by the owner of the requesting browser.',
  )
  expect(
    setupStep(sql) === 'browser',
    'OWNER_STATE',
    'This workspace is not awaiting a browser handoff.',
  )
  const id = reference(cfg.origin, code.replaceAll('-', ''))
  const now = Date.now()
  const row = sql
    .prepare(
      "SELECT type,expires FROM grants WHERE digest=? AND type IN ('owner-request','owner-approved') AND expires>?",
    )
    .get(id, now)
  expect(
    row,
    'SETUP_CODE',
    'No current request matches this code and origin. Ask the owner to check their browser.',
  )
  expect(
    !sql
      .prepare("SELECT 1 FROM grants WHERE type='owner-approved' AND expires>? AND digest<>?")
      .get(now, id),
    'APPROVAL_PENDING',
    'A different browser already has approval. Let it finish or wait for expiry.',
  )
  sql.prepare("UPDATE grants SET type='owner-approved' WHERE digest=?").run(id)
  return {
    origin: cfg.origin,
    approved: true,
    expiresAt: new Date(row.expires).toISOString(),
    owner: 'pending',
    next: isTrial(sql)
      ? 'Ask the owner to select Finish setup to end the rehearsal. Stop the trial with Ctrl+C when done.'
      : 'Ask the owner to select Finish setup in the same browser and save the key privately. Then run verify.',
  }
}
function finish(req, sql, cfg) {
  const request = activeRequest(req, sql, cfg)
  if (!request)
    return page(
      'Request a new code',
      '<p>Use the same browser with cookies enabled. If the code expired, request another.</p><a class="action" href="/">Back to setup</a>',
      409,
    )
  const trial = isTrial(sql)
  if (request.type !== 'owner-approved') return codePage(request, trial, true)
  if (trial) {
    sql.prepare("DELETE FROM grants WHERE type IN ('owner-request','owner-approved')").run()
    const result = page(
      'Trial complete',
      '<p>Your installer approved this browser. On a real installation, you would now save your private owner key.</p><p>No account or key was created. You can close this tab and ask your installer to stop the trial.</p>',
    )
    result.headers.append('set-cookie', cookie(cfg))
    return result
  }
  const key = writeOwner(sql)
  const res = page(
    'Save your owner key',
    '<p>You’re signed in. Save this key in your password manager now. You’ll need it to sign in on other devices.</p>' +
      '<label for="owner-key">Private owner key</label><textarea id="owner-key" rows="3" readonly spellcheck="false" autocomplete="off" translate="no">' +
      key +
      '</textarea>' +
      '<p>This key appears once. Never send it to your agent.</p><a class="action" href="/">Open Orbit</a>',
  )
  res.headers.append('set-cookie', cookie(cfg))
  res.headers.append('set-cookie', openSession(sql, cfg))
  return res
}
export async function browserSetup(req, sql, cfg, step) {
  await form(req)
  sql.exec('BEGIN IMMEDIATE')
  try {
    must(setupStep(sql) === 'browser', 'Browser setup is unavailable. Return to the sign-in page.', 409)
    const response = step === 'request' ? requestCode(req, sql, cfg) : finish(req, sql, cfg)
    sql.exec('COMMIT')
    return response
  } catch (error) {
    sql.exec('ROLLBACK')
    throw error
  }
}
