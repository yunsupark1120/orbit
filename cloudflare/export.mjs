// Export only portable content, never server credentials or active connections.
import { createHash } from 'node:crypto'
import { openSync, writeFileSync, closeSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { tables } from './transfer.js'
const [, , dir, target] = process.argv
if (!dir || !target)
  throw Error('Use node cloudflare/export.mjs DATA_DIRECTORY OUTPUT.orbit with Orbit stopped.')
const db = new DatabaseSync(join(dir, 'orbit.sqlite'), { readOnly: true })
const rows = Object.fromEntries(tables.map((t) => [t, db.prepare('SELECT * FROM ' + t).all()]))
db.close()
for (const q of rows.orbit_questions) q.shared = 0
function blob(id, size) {
  if (!/^[\w-]{1,110}$/.test(id) || size > 33554432)
    throw Error('File exceeds the 32 MiB transfer limit.')
  const buf = readFileSync(join(dir, 'media', id))
  if (buf.length !== size) throw Error('Media size mismatch.')
  return buf
}
const files = rows.media.map(({ id, size }) => ({
  id,
  size,
  hash: createHash('sha256').update(blob(id, size)).digest('hex'),
}))
const header = Buffer.from(JSON.stringify({ format: 1, rows, files }))
if (header.length > 4000000 || files.reduce((n, f) => n + f.size, 0) > 650000000)
  throw Error('The workspace exceeds single-file import capacity.')
const length = Buffer.alloc(4)
length.writeUInt32BE(header.length)
const fd = openSync(target, 'wx', 0o600)
try {
  writeFileSync(fd, length)
  writeFileSync(fd, header)
  for (const f of files) writeFileSync(fd, blob(f.id, f.size))
} finally {
  closeSync(fd)
}
console.log('Exported', rows.posts.length, 'posts and', files.length, 'media files.')
