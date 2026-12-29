import { requireValue } from './model.js'
import { SITE } from './guide.js'

import { buildPushPayload } from '@block65/webcrypto-web-push'
const deviceKey = async (endpoint) => 'preview:' + (await receiptKey(endpoint))
async function remember(db, endpoint, keys) {
  if (!keys) return
  const { p256dh, auth } = keys
  requireValue(
    typeof p256dh === 'string' &&
      /^B[A-Za-z0-9_-]{86}$/.test(p256dh) &&
      typeof auth === 'string' &&
      /^[A-Za-z0-9_-]{22}$/.test(auth),
    'Invalid notification keys.',
  )
  await db
    .prepare('INSERT OR REPLACE INTO orbit_meta(key,value) VALUES(?,?)')
    .bind(await deviceKey(endpoint), JSON.stringify({ p256dh, auth }))
    .run()
}
async function forget(db, endpoint) {
  await db.prepare('DELETE FROM orbit_push WHERE endpoint=?').bind(endpoint).run()
  await db
    .prepare('DELETE FROM orbit_meta WHERE key IN (?,?)')
    .bind(await deviceKey(endpoint), await receiptKey(endpoint))
    .run()
}

const b64 = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
const encode = (s) => b64(new TextEncoder().encode(JSON.stringify(s)))
const curve = { name: 'ECDSA', namedCurve: 'P-256' }
async function signingKeys(db, bucket) {
  const lookup = () => db.prepare("SELECT value FROM orbit_meta WHERE key='push-key-v1'").first()
  let row = await lookup()
  if (!row) {
    const pair = await crypto.subtle.generateKey(curve, true, ['sign', 'verify'])
    const data = {
      publicKey: b64(await crypto.subtle.exportKey('raw', pair.publicKey)),
      jwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    }
    const ref = 'internal/push/' + crypto.randomUUID()
    await bucket.put(ref, new TextEncoder().encode(JSON.stringify(data)))
    const saved = await db
      .prepare("INSERT OR IGNORE INTO orbit_meta(key,value) VALUES('push-key-v1',?)")
      .bind(ref)
      .run()
    if (saved.meta.changes) return data
    await bucket.delete(ref)
    row = await lookup()
  }
  const obj = await bucket.get(row.value, { range: { offset: 0, length: 4096 } })
  requireValue(obj, 'Push keys unavailable. Try again later.', 503)
  return new Response(obj.body).json()
}
function provider(endpoint) {
  requireValue(
    typeof endpoint === 'string' && endpoint.length < 3000 && URL.canParse(endpoint),
    'Invalid push subscription.',
  )
  const u = new URL(endpoint)
  requireValue(
    u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.hash &&
      u.pathname.length > 12 &&
      ((u.hostname === 'fcm.googleapis.com' && /^\/(fcm|wp)\//.test(u.pathname)) ||
        u.hostname === 'updates.push.services.mozilla.com' ||
        u.hostname === 'web.push.apple.com' ||
        u.hostname.endsWith('.notify.windows.com')),
    'This browser’s push service is not supported.',
  )
  return u.origin
}
async function send(db, bucket, endpoint, preview) {
  const aud = provider(endpoint)
  const { publicKey, jwk } = await signingKeys(db, bucket)
  let payload
  if (preview) {
    const row = await db
      .prepare('SELECT value FROM orbit_meta WHERE key=?')
      .bind(await deviceKey(endpoint))
      .first()
    if (row)
      try {
        payload = await buildPushPayload(
          { data: preview, options: { ttl: 1800, urgency: 'high' } },
          { endpoint, keys: JSON.parse(row.value) },
          { subject: SITE, publicKey, privateKey: jwk.d },
        )
        delete payload.headers['content-length']
      } catch {
        console.warn('Preview unavailable, sending generic alert')
      }
  }
  if (!payload) {
    const key = await crypto.subtle.importKey('jwk', jwk, curve, false, ['sign'])
    const input =
      encode({ typ: 'JWT', alg: 'ES256' }) +
      '.' +
      encode({ aud, sub: SITE, exp: Math.floor(Date.now() / 1000) + 3600 })
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(input),
    )
    payload = {
      method: 'POST',
      headers: {
        Authorization: 'vapid t=' + input + '.' + b64(sig) + ', k=' + publicKey,
        TTL: '1800',
        Urgency: 'high',
      },
      body: new Uint8Array(0),
    }
  }
  let res
  try {
    res = await fetch(endpoint, { ...payload, redirect: 'error', signal: AbortSignal.timeout(7000) })
  } catch {
    return 0
  }
  if (res.status === 410 || res.status === 404) await forget(db, endpoint)
  return res.status
}
const accepted = (status) => status >= 200 && status < 300
async function receiptKey(endpoint) {
  return 'last-push:' + b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)))
}
async function deliver(db, bucket, endpoint, preview) {
  try {
    let status = await send(db, bucket, endpoint, preview)
    if (status === 0 || [500, 502, 503, 504].includes(status)) {
      await new Promise((done) => setTimeout(done, 400))
      status = await send(db, bucket, endpoint, preview)
    }
    return status
  } catch {
    return -1
  }
}
export async function broadcast(db, bucket, before = Date.now(), preview = null) {
  const { results } = await db
    .prepare('SELECT endpoint FROM orbit_push WHERE updated<=? ORDER BY updated DESC LIMIT 6')
    .bind(before)
    .all()
  const statuses = await Promise.all(
    results.map(async ({ endpoint }) => {
      const status = await deliver(db, bucket, endpoint, preview)
      if (!accepted(status)) console.warn('Automatic push failed', status)
      try {
        await db
          .prepare(
            'INSERT OR REPLACE INTO orbit_meta(key,value) SELECT ?,? WHERE EXISTS (SELECT 1 FROM orbit_push WHERE endpoint=?)',
          )
          .bind(
            await receiptKey(endpoint),
            JSON.stringify({ at: Date.now(), accepted: accepted(status), status }),
            endpoint,
          )
          .run()
      } catch {
        console.warn('Push receipt unavailable')
      }
      return status
    }),
  )
  return { statuses }
}
export async function device(db, bucket, { action, endpoint, keys }, previews = false) {
  if (action === 'key') return { publicKey: (await signingKeys(db, bucket)).publicKey }
  provider(endpoint)
  const exists = await db.prepare('SELECT 1 FROM orbit_push WHERE endpoint=?').bind(endpoint).first()
  if (action === 'device') {
    if (exists) await remember(db, endpoint, keys)
    const last =
      exists &&
      (await db
        .prepare('SELECT value FROM orbit_meta WHERE key=?')
        .bind(await receiptKey(endpoint))
        .first())
    return { registered: !!exists, last: last ? JSON.parse(last.value) : null }
  }
  if (action === 'subscribe') {
    await remember(db, endpoint, keys)
    await db
      .prepare('INSERT OR REPLACE INTO orbit_push(endpoint,updated) VALUES(?,?)')
      .bind(endpoint, Date.now())
      .run()
    const removed = await db
      .prepare(
        'DELETE FROM orbit_push WHERE endpoint IN (SELECT endpoint FROM orbit_push ORDER BY updated DESC,rowid DESC LIMIT -1 OFFSET 6) RETURNING endpoint',
      )
      .all()
    for (const row of removed.results) {
      await db
        .prepare(
          'DELETE FROM orbit_meta WHERE key IN (?,?) AND NOT EXISTS (SELECT 1 FROM orbit_push WHERE endpoint=?)',
        )
        .bind(await deviceKey(row.endpoint), await receiptKey(row.endpoint), row.endpoint)
        .run()
    }
  } else if (action === 'unsubscribe') await forget(db, endpoint)
  else if (action === 'test') {
    requireValue(exists, 'Enable this device first.')
    const preview = previews
      ? { title: 'Orbit test', body: 'New updates will show their title and a short preview here.' }
      : null
    requireValue(
      accepted(await deliver(db, bucket, endpoint, preview)),
      'The push service did not accept the test. Try reconnecting this device.',
      502,
    )
  } else requireValue(false, 'Unknown device action.')
  return { ok: true }
}
