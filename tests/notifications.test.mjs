import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fixture } from './fixture.mjs'

async function device(t) {
  const f = fixture(t)
  await f.login()
  const send = (action, fields = {}, status) =>
    f.api('/api/alerts', { data: { action, ...fields } }, status)
  const endpoint = 'https://fcm.googleapis.com/wp/disposable-browser'
  const recipient = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const keys = {
    p256dh: Buffer.from(await crypto.subtle.exportKey('raw', recipient.publicKey)).toString(
      'base64url',
    ),
    auth: randomBytes(16).toString('base64url'),
  }
  const received = []
  let response = 201
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    received.push({ url, init })
    return new Response(null, { status: response })
  })
  return { ...f, endpoint, keys, received, send, status: (n) => (response = n) }
}

test('Push restricts destinations, keeps previews off until enabled and forgets expired devices', async (t) => {
  const { endpoint, keys, send, agent, tool, received, status, sql } = await device(t)
  for (const url of [
    'https://example.com/wp/not-a-provider',
    'http://fcm.googleapis.com/wp/plain-text',
    'https://fcm.googleapis.com.example/wp/unknown',
    'https://fcm.googleapis.com:444/wp/unknown',
  ]) {
    await send('subscribe', { endpoint: url }, 400)
  }
  assert.equal(received.length, 0)
  await send('subscribe', { endpoint, keys })
  const { token } = await agent('Author', ['publish'])
  const publish = (title) =>
    tool(token, 'post_to_orbit', { title, body: 'Private material for the reader', kind: 'note' })
  await publish('First note')
  assert.equal(received.length, 1)
  assert.equal(received[0].url, endpoint)
  assert.equal(received[0].init.redirect, 'error')
  assert.equal(received[0].init.body.byteLength, 0)
  await publish('First note')
  assert.equal(received.length, 1, 'A retry must not alert twice')
  await send('save', { changes: { previews: true } })
  await publish('Second note')
  const payload = received[1].init
  assert.ok(payload.body.byteLength > 0)
  assert.ok(!Buffer.from(payload.body).includes('Private material'))
  assert.equal(new Headers(payload.headers).get('content-encoding'), 'aes128gcm')
  await send('save', { changes: { note: false } })
  await publish('Quiet note')
  assert.equal(received.length, 2)
  await send('save', { changes: { note: true } })
  status(410)
  await publish('Last note')
  assert.equal(received.length, 3)
  assert.equal((await send('device', { endpoint })).registered, false)
  assert.equal(
    sql.prepare("SELECT count(*) AS n FROM orbit_meta WHERE key LIKE '%last-push:%'").get().n,
    0,
  )
})
test('Removing a device or reaching the limit discards unused preview keys', async (t) => {
  const { endpoint, keys, send, sql } = await device(t)
  for (let i = 0; i < 7; i++) await send('subscribe', { endpoint: endpoint + i, keys })
  const count = () =>
    sql.prepare("SELECT count(*) AS n FROM orbit_meta WHERE key LIKE 'preview:%'").get().n
  assert.equal(count(), 6)
  assert.equal((await send('device', { endpoint: endpoint + 0 })).registered, false)
  await send('unsubscribe', { endpoint: endpoint + 6 })
  assert.equal(count(), 5)
})
