import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import { permissions } from '../common/permissions.js'

const box = (name, ...parts) => {
  const bytes = Buffer.concat([Buffer.alloc(4), Buffer.from(name), ...parts])
  bytes.writeUInt32BE(bytes.length)
  return bytes
}
// Only the metadata and payload markers used by the bounded parser. No real media.
function sampleVideo(seconds) {
  const timing = Buffer.alloc(20)
  timing.writeUInt32BE(1000, 12)
  timing.writeUInt32BE(1000 * seconds, 16)
  return boxSet(timing)
}
function boxSet(timing) {
  return Buffer.concat([
    box('ftyp', Buffer.from('isom')),
    box(
      'moov',
      box('mvhd', timing),
      box('trak', box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from('vide')))),
    ),
    box('mdat', Buffer.alloc(20)),
  ])
}
test('Agent documents have private links and bounded reads. Remote downloads are unavailable', async (t) => {
  const f = fixture(t)
  await f.login()
  const { token } = await f.agent('Docs', ['read', 'publish', 'files'])
  const doc = await f.tool(token, 'save_orbit_document', {
    fileName: 'notes.md',
    text: 'Welcome to the workshop 🌿',
  })
  const { id } = await f.tool(token, 'post_to_orbit', {
    title: 'Agenda',
    kind: 'note',
    library: true,
    fileId: doc.fileId,
    fileName: doc.fileName,
  })
  const args = { postId: id, asset: 'file', limit: 10 }
  const part = await f.tool(token, 'read_orbit_file', args)
  assert.equal(part.text, 'Welcome to')
  const rest = await f.tool(token, 'read_orbit_file', { ...args, offset: part.nextOffset, limit: 50 })
  assert.equal(rest.text, ' the workshop 🌿')
  assert.equal(rest.nextOffset, null)
  const path = '/media/' + doc.fileId
  assert.equal((await f.raw(path)).status, 401)
  assert.equal((await f.raw(path, { token })).status, 403)
  const raw = await f.raw(path, { signed: true, headers: { range: 'bytes=1-5' } })
  assert.equal(raw.status, 206)
  assert.equal(await raw.text(), 'elcom')
  assert.match(raw.headers.get('content-security-policy'), /sandbox/)
  assert.equal(raw.headers.get('content-disposition'), 'attachment')
  assert.match(raw.headers.get('cache-control'), /no-store/)
  assert.equal((await f.raw(path, { signed: true, headers: { range: 'bytes=850-' } })).status, 416)
  const invalid = await f.call(token, 'upload_orbit_file', {
    file: { name: 'test.md', url: 'https://example.com' },
  })
  assert.equal(invalid.result.isError, true)
  const duplicate = await f.tool(token, 'upload_orbit_file', {
    file: { name: 'another.txt', base64: Buffer.from('hello').toString('base64') },
  })
  assert.equal(duplicate.mime, 'text/plain')
  await f.api(
    '/api/media',
    {
      token,
      signed: false,
      headers: { 'content-type': 'image/png' },
      body: 'this is a plain text string',
    },
    415,
  )
  await f.api(
    '/api/media',
    { token, signed: false, headers: { 'content-type': 'image/svg+xml' }, body: '<svg></svg>' },
    415,
  )
})
test('Short replacement and restoration keep the original post, marks and media history', async (t) => {
  const f = fixture(t)
  await f.login()
  const token = (await f.agent('Studio', Object.keys(permissions))).token
  const upload = (body) =>
    f.api('/api/media', { token, signed: false, headers: { 'content-type': 'video/mp4' }, body }, 201)
  const video = await upload(sampleVideo(12))
  const next = await upload(sampleVideo(18))
  const tooLong = await upload(sampleVideo(601))
  const args = { title: 'One concept', body: 'Transcript', kind: 'short', videoId: video.id }
  const { id } = await f.tool(token, 'post_to_orbit', args)
  await f.api('/api/posts/' + id, { method: 'PATCH', data: { saved: true, pinned: true } })
  const version = (await f.tool(token, 'read_orbit', { id })).post.version
  const change = { id, version, videoId: next.id, transcript: 'Second draft' }
  assert.equal(
    (await f.call(token, 'replace_orbit_short', { ...change, videoId: tooLong.id })).result.isError,
    true,
  )
  const replaced = await f.tool(token, 'replace_orbit_short', change)
  assert.equal(replaced.duration, 18)
  assert.equal(replaced.videoId, next.id)
  assert.equal(replaced.id, id)
  assert.equal((await f.call(token, 'replace_orbit_short', change)).result.isError, true)
  const history = await f.tool(token, 'read_orbit_short_versions', { id })
  assert.equal(history.versions[0].videoId, video.id)
  const restored = await f.tool(token, 'replace_orbit_short', {
    id,
    version: replaced.version,
    restoreVersion: version,
    restoreTranscript: true,
  })
  assert.equal(restored.videoId, video.id)
  const saved = (await f.tool(token, 'read_orbit', { id, personal: true })).post
  assert.ok(saved.pinnedAt && saved.saved)
  assert.equal(saved.body, 'Transcript')
  const view = await f.api('/api/storage')
  assert.equal(view.bytes, sampleVideo(1).length * 3)
  assert.equal(view.settings.autoWatched, false)
  const long = await f.tool(token, 'post_to_orbit', {
    kind: 'video',
    title: 'Lesson',
    videoId: tooLong.id,
  })
  await f.api('/api/watch', {
    method: 'PUT',
    data: { id: long.id, videoId: tooLong.id, position: 234 },
  })
  const watching = await f.api('/api/watch')
  assert.equal(watching.items[0].position, 234)
})

test('Interrupted long videos count toward storage, expire for manual review and protect recent changes', async (t) => {
  const f = fixture(t)
  await f.login()
  const size = 48 * 1024 * 1024 + 20
  const { id, part } = await f.api('/api/watch/uploads', { data: { size, mime: 'video/mp4' } })
  const send = (index, body, status) =>
    f.api('/api/watch/uploads/' + id + '/' + index, { method: 'PUT', body }, status)
  const chunk = Buffer.alloc(part)
  await send(0, chunk, 415)
  sampleVideo(850).copy(chunk)
  await send(0, chunk)
  const review = async () => (await f.api('/api/storage')).items.find((item) => item.id === id)
  const discard = (file, status) =>
    f.api(
      '/api/storage',
      {
        data: {
          action: 'remove',
          confirm: true,
          files: [{ id, type: 'partial', version: file.version }],
        },
      },
      status,
    )
  const locked = await review()
  assert.equal(locked.type, 'partial')
  assert.equal(locked.size, part)
  assert.equal(locked.locked, 'Recent upload')
  assert.equal((await f.api('/api/storage')).bytes, part)
  await discard(locked, 409)
  const age = () =>
    f.sql.prepare('UPDATE orbit_streams SET touched=? WHERE id=?').run(Date.now() - 90000000, id)
  age()
  const old = await review()
  assert.ok(old.eligible && !old.auto)
  await send(1, chunk)
  await discard(old, 409)
  age()
  const result = await discard(await review())
  assert.equal(result.freed, 2 * part)
  assert.equal(result.bytes, 0)
  assert.equal(result.items.length, 0)
  assert.equal(await f.backend.BUCKET.get(id + '-0', { range: { offset: 0, length: 12 } }), null)
  await send(2, chunk, 400)
})
test('Long video ranges cross part boundaries and finalized uploads are protected from stale removal', async (t) => {
  const f = fixture(t)
  await f.login()
  const size = 48 * 1024 * 1024 + 4
  const { id, part } = await f.api('/api/watch/uploads', { data: { size, mime: 'video/mp4' } })
  const chunk = Buffer.alloc(part)
  const send = async (i) => {
    const body = i === 6 ? Buffer.from('tail') : chunk.fill(i)
    if (!i) sampleVideo(700).copy(body)
    return f.api('/api/watch/uploads/' + id + '/' + i, { method: 'PUT', body })
  }
  await send(0)
  const stale = (await f.api('/api/storage')).items[0]
  for (let i = 1; i <= 6; i++) assert.equal((await send(i)).ready, i === 6)
  const storage = await f.api('/api/storage')
  assert.equal(storage.items.length, 1)
  assert.equal(storage.groups.partial, 0)
  assert.equal(storage.items[0].type, 'unused')
  assert.equal(storage.bytes, size)
  await f.api('/api/storage', { data: { action: 'remove', confirm: true, files: [stale] } }, 409)
  const end = await f.raw('/media/' + id, { signed: true, headers: { range: 'bytes=-6' } })
  assert.equal(end.status, 206)
  assert.deepEqual(Buffer.from(await end.arrayBuffer()), Buffer.from([5, 5, 116, 97, 105, 108]))
})
