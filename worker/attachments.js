import { getMedia } from './streams.js'
import { requireValue, postById, str } from './model.js'
import { storeBytes } from './media.js'
import { SITE } from './guide.js'

const formats = {
  md: 'text/markdown',
  txt: 'text/plain',
  markdown: 'text/markdown',
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  png: 'image/png',
  mp4: 'video/mp4',
  webm: 'video/webm',
}
const fileName = (raw) => str(raw, 'File name', 180, true).replace(/[\\/\u0000-\u001F]/g, '_')
const mimeFrom = (name) => formats[name.toLowerCase().split('.').at(-1)]
function attachment(info, name) {
  const key = info.mime.startsWith('video/')
    ? 'videoId'
    : info.mime.startsWith('image/')
      ? 'coverId'
      : 'fileId'
  return { ...info, [key]: info.id, fileName: name, url: SITE + '/media/' + info.id }
}
export async function storeText(db, args, { bucket }) {
  const name = fileName(args.fileName),
    mime = mimeFrom(name)
  requireValue(
    mime === 'text/plain' || mime === 'text/markdown',
    'Use a .txt, .md or .markdown file name.',
  )
  const bytes = new TextEncoder().encode(args.text)
  return attachment(await storeBytes(db, bucket, mime, bytes), name)
}

export async function storeFile(db, { file, videoOnly = false }, { bucket }) {
  const raw = file.base64
  requireValue(
    typeof raw === 'string' &&
      raw.length <= 200000 &&
      raw.length % 4 === 0 &&
      /^[a-zA-Z0-9+/]+={0,2}$/.test(raw),
    'Supply up to 150,000 bytes in base64.',
  )
  const data = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
  const mime = mimeFrom(file.name)
  requireValue(mime, 'Choose PDF, Markdown, text, JPEG, PNG, WebP, MP4 or WebM.')
  requireValue(!videoOnly || mime.startsWith('video/'), 'Choose an MP4 or WebM video.')
  const name = fileName(file.name)
  const info = await storeBytes(db, bucket, mime, data)
  return attachment(info, name)
}

export async function getAttachment(
  db,
  { postId, asset, offset = 0, limit = 12000, binary = false, metadataOnly = false },
  { bucket, builtins },
) {
  const p = await postById(db, postId, false)
  const id = p[asset + 'Id']
  const local =
    asset === 'cover' && !id && ['agent', 'glass', 'dawn', 'steps'].includes(p.cover)
      ? '/covers/' + p.cover + '.svg'
      : null
  const file = local ? builtins?.[local] : null
  const meta = id
    ? await db.prepare('SELECT mime,size FROM media WHERE id=?').bind(id).first()
    : file
      ? { mime: file[0], size: file[1] }
      : null
  requireValue(meta, 'No matching attachment is available on this post.', 404)
  const info = {
    postId,
    asset,
    id: id || undefined,
    name: asset === 'file' ? p.fileName : local?.split('/').at(-1),
    ...meta,
    url: SITE + (local || '/media/' + id),
    download: SITE + '/api/posts/' + postId + '/assets/' + asset + '?version=' + p.version,
    version: p.version,
  }
  const text = meta.mime.startsWith('text/')
  if (metadataOnly || (!text && !binary)) return info
  const get = async (start, length) => {
    if (file) {
      const block = Math.floor(start / 3)
      const src = atob(file[2].slice(block * 4, Math.ceil((start + length) / 3) * 4))
      return Uint8Array.from(src.slice(start - block * 3, start - block * 3 + length), (c) =>
        c.charCodeAt(0),
      )
    }
    const data = await getMedia(bucket, id, meta.size, start, length)
    requireValue(data, 'This attachment is unavailable.', 404)
    return new Uint8Array(await new Response(data.body).arrayBuffer())
  }
  if (text && !binary) {
    const chars = Array.from(new TextDecoder().decode(await get(0, meta.size)))
    requireValue(offset < chars.length, 'Choose a valid text offset.')
    return {
      ...info,
      text: chars.slice(offset, offset + limit).join(''),
      nextOffset: chars.length > offset + limit ? offset + limit : null,
    }
  }
  requireValue(offset < meta.size, 'Choose a valid byte offset.')
  const buf = await get(offset, Math.min(limit, meta.size - offset))
  return {
    ...info,
    base64: btoa(String.fromCharCode(...buf)),
    nextOffset: offset + buf.length < meta.size ? offset + buf.length : null,
  }
}
