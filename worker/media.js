import { getMedia } from './streams.js'
import { requireValue, makeId, getId } from './model.js'
export const MAX = 48 * 1024 * 1024
const signatures = {
  'image/jpeg': (b) => b[0] === 255 && b[1] === 216 && b[2] === 255,
  'image/png': (b) => [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => n === b[i]),
  'image/webp': (b) =>
    String.fromCharCode(...b.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
  'video/mp4': (b) => String.fromCharCode(...b.slice(4, 8)) === 'ftyp',
  'video/webm': (b) => [26, 69, 223, 163].every((n, i) => n === b[i]),
  'application/pdf': (b) => [37, 80, 68, 70, 45].every((n, i) => n === b[i]),
  'text/plain': (b) => !b.includes(0),
  'text/markdown': (b) => !b.includes(0),
}
export function matchesFormat(mime, data) {
  return (
    Object.hasOwn(signatures, mime) &&
    signatures[mime](data instanceof Uint8Array ? data : new Uint8Array(data))
  )
}
export async function upload(req, db, bucket) {
  const mime = req.headers.get('content-type')?.split(';')[0]
  requireValue(
    Object.hasOwn(signatures, mime),
    'Choose an image, video, PDF, plain text or Markdown file.',
    415,
  )
  const size = Number(req.headers.get('content-length'))
  const text = mime.startsWith('text/')
  requireValue(
    size >= (text ? 1 : 12) && size <= (text ? 1024 * 1024 : MAX),
    text ? 'Choose a text file up to 1 MB.' : 'Choose a file up to 48 MB.',
    413,
  )
  const data = await req.arrayBuffer()
  return storeBytes(db, bucket, mime, data, size)
}
export async function storeBytes(db, bucket, mime, data, size = data.byteLength) {
  requireValue(Object.hasOwn(signatures, mime), 'Choose a supported file format.', 415)
  const text = mime.startsWith('text/')
  requireValue(
    size >= (text ? 1 : 12) && size <= (text ? 1024 * 1024 : MAX),
    'Check the attachment size.',
    413,
  )
  requireValue(
    data.byteLength === size && matchesFormat(mime, data),
    'That file does not match its format.',
    415,
  )
  if (text) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(data)
    } catch {
      requireValue(false, 'Use a UTF-8 text file.', 415)
    }
  }
  const id = makeId()
  await bucket.put(id, data, { httpMetadata: { contentType: mime } })
  try {
    await db
      .prepare('INSERT INTO media (id,mime,size,created) VALUES (?,?,?,?)')
      .bind(id, mime, size, Date.now())
      .run()
  } catch (error) {
    await bucket.delete(id)
    throw error
  }
  return { id, mime, size }
}
export function rangeFor(request, size) {
  const range = request.headers.get('range')
  if (!range) return { start: 0, end: size - 1, status: 200, length: size }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(size - Number(m[2]), 0)
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size)
    return null
  return { start, end, length: end - start + 1, status: 206 }
}
export async function serveBytes(request, mime, size, read, ttl = 600) {
  const range = rangeFor(request, size)
  if (!range)
    return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size } })
  const { start, end, length, status } = range
  const headers = {
    'content-type': mime,
    'content-length': String(length),
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=' + ttl,
    'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
  }
  if (status === 206) headers['content-range'] = 'bytes ' + start + '-' + end + '/' + size
  return new Response(request.method === 'HEAD' ? null : await read(start, length), { status, headers })
}
export async function mediaResponse(req, db, bucket, id) {
  const meta = await db.prepare('SELECT * FROM media WHERE id=?').bind(getId(id)).first()
  requireValue(meta && meta.mime !== 'video/pending', 'Media not found.', 404)
  const response = await serveBytes(req, meta.mime, meta.size, async (offset, length) => {
    const o = await getMedia(bucket, id, meta.size, offset, length)
    requireValue(o, 'Upload not found.', 404)
    return o.body
  })
  response.headers.set('cache-control', 'private, no-store')
  response.headers.set('content-security-policy', "default-src 'none'; sandbox")
  if (meta.mime.startsWith('text/') || meta.mime === 'application/pdf') {
    response.headers.set('content-disposition', 'attachment')
  }
  return response
}
