import { getMedia } from './streams.js'
// Inspect headers before replacing a working cut. Skip MP4 media data even
// when moov is at the end, and keep parsing bounded for untrusted uploads.
const head = 512 * 1024
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength)
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n))
function mp4Box(b, i, end) {
  if (i + 8 > b.length) return null
  const data = view(b),
    length = data.getUint32(i)
  const size = length === 1 ? Number(data.getBigUint64(i + 8)) : length || end - i
  const start = i + (length === 1 ? 16 : 8)
  if (!Number.isSafeInteger(size) || i + size < start || i + size > end) return null
  return { type: ascii(b, i + 4, 4), start, end: i + size }
}
function children(b, start, end) {
  const list = []
  for (let i = start; i < end && list.length < 256;) {
    const box = mp4Box(b, i, end)
    if (!box) break
    list.push(box)
    i = box.end
  }
  return list
}
function movie(data) {
  const boxes = children(data, 0, data.length)
  const mvhd = boxes.find((b) => b.type === 'mvhd')
  const video = boxes
    .filter((b) => b.type === 'trak')
    .some((track) => {
      const mdia = children(data, track.start, track.end).find((b) => b.type === 'mdia')
      const h = mdia && children(data, mdia.start, mdia.end).find((b) => b.type === 'hdlr')
      return h && h.start + 12 <= h.end && ascii(data, h.start + 8, 4) === 'vide'
    })
  if (!video || !mvhd) return null
  const v = view(data)
  const long = data[mvhd.start] === 1
  const pos = mvhd.start + (long ? 20 : 12)
  if (pos + (long ? 12 : 8) > mvhd.end) return null
  const scale = v.getUint32(pos),
    duration = long ? Number(v.getBigUint64(pos + 4)) : v.getUint32(pos + 4)
  return scale && duration ? duration / scale : 0
}
async function mp4(size, read) {
  const first = await read(0, Math.min(size, head))
  let i = 0,
    seconds = null,
    payload = false
  for (let n = 0; n < 64 && i + 8 <= size; n++) {
    const part = i + 16 <= first.length ? first.subarray(i) : await read(i, Math.min(16, size - i))
    const box = mp4Box(part, 0, size - i)
    if (!box) return null
    if (box.type === 'mdat' && box.end - box.start > 8) payload = true
    if (box.type === 'moov') {
      const len = box.end - box.start
      if (len > 16 * 1024 * 1024) return null
      seconds = movie(
        i + box.end <= first.length
          ? first.subarray(i + box.start, i + box.end)
          : await read(i + box.start, len),
      )
    }
    if (payload && seconds !== null) return seconds
    i += box.end
  }
  return null
}
function vint(bytes, at, id = false) {
  const first = bytes[at]
  if (!first) return null
  const count = 1 + Math.clz32(first) - 24
  if (count > (id ? 4 : 8) || at + count > bytes.length) return null
  let n = id ? first : first & (255 >> count)
  for (let i = 1; i < count; i++) n = n * 256 + bytes[at + i]
  return { value: n, next: at + count }
}
function elements(bytes, pos = 0, end = bytes.length) {
  const list = []
  while (pos < end && list.length < 160) {
    const id = vint(bytes, pos, true)
    const len = id && vint(bytes, id.next)
    if (!len) break
    const start = len.next
    pos = Math.min(start + len.value, end)
    list.push({ id: id.value, start, end: pos })
  }
  return list
}
function webm(bytes) {
  const v = view(bytes)
  const get = (b) => elements(bytes, b.start, b.end)
  const uint = (b) => bytes.subarray(b.start, b.end).reduce((n, c) => n * 256 + c, 0)
  const segment = elements(bytes).find((b) => b.id === 0x18538067)
  if (!segment) return null
  const parts = get(segment)
  const tracks = parts.find((b) => b.id === 0x1654ae6b)
  const info = parts.find((b) => b.id === 0x1549a966)
  if (
    !info ||
    !tracks ||
    !parts.some((p) => p.id === 0x1f43b675 && p.end - p.start > 8) ||
    !get(tracks).some((t) => t.id === 0xae && get(t).some((e) => e.id === 0x83 && uint(e) === 1))
  )
    return null
  const fields = get(info),
    scale = fields.find((b) => b.id === 0x2ad7b1),
    duration = fields.find((b) => b.id === 0x4489)
  if (!duration) return 0
  const len = duration.end - duration.start
  const ticks =
    len === 4 ? v.getFloat32(duration.start) : len === 8 ? v.getFloat64(duration.start) : NaN
  return (ticks * (scale ? uint(scale) : 1000000)) / 1000000000
}

export async function clipDuration(bucket, id, info) {
  const read = async (offset, length) => {
    const object = await getMedia(bucket, id, info.size, offset, length)
    if (!object) throw Error('Missing video')
    return new Uint8Array(await new Response(object.body).arrayBuffer())
  }
  try {
    if (info.mime === 'video/mp4') return await mp4(info.size, read)
    if (info.mime === 'video/webm') return webm(await read(0, Math.min(head, info.size)))
  } catch {}
  return null
}
