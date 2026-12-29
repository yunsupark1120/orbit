import { localDay } from '../common/profile.js'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync, mkdirSync, chmodSync } from 'node:fs'
import { open, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const migrations = fileURLToPath(new URL('../drizzle/', import.meta.url))
export function localEnv(base) {
  if (base) {
    mkdirSync(join(base, 'media'), { recursive: true, mode: 0o700 })
    mkdirSync(join(base, 'internal', 'push'), { recursive: true, mode: 0o700 })
  }
  const conn = new DatabaseSync(base ? join(base, 'orbit.sqlite') : ':memory:')
  if (base) chmodSync(join(base, 'orbit.sqlite'), 0o600)
  conn.function('orbit_day', (when, zone) => localDay(when, zone))
  conn.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  conn.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY NOT NULL)')
  for (const file of readdirSync(migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    conn.exec('BEGIN IMMEDIATE')
    try {
      if (!conn.prepare('SELECT name FROM migrations WHERE name=?').get(file)) {
        conn.exec(readFileSync(join(migrations, file), 'utf8'))
        conn.prepare('INSERT INTO migrations VALUES (?)').run(file)
      }
      conn.exec('COMMIT')
    } catch (e) {
      conn.exec('ROLLBACK')
      throw e
    }
  }
  // Small D1-compatible surface. The same application code runs against SQLite.
  function prepare(sql, args = []) {
    const stmt = conn.prepare(sql)
    return {
      bind: (...values) => prepare(sql, values),
      run: () => ({ meta: stmt.run(...args) }),
      all: () => ({ results: stmt.all(...args) }),
      first: async () => stmt.get(...args) || null,
    }
  }
  const DB = {
    prepare,
    batch: async (statements) => {
      conn.exec('BEGIN IMMEDIATE')
      try {
        const values = statements.map((s) => s.run())
        conn.exec('COMMIT')
        return values
      } catch (e) {
        conn.exec('ROLLBACK')
        throw e
      }
    },
  }
  const data = new Map()
  const path = (id) => {
    if (!/^(?:internal\/push\/)?[a-zA-Z0-9_-]{1,110}$/.test(id)) throw Error('Invalid object key')
    return id.startsWith('internal/') ? join(base, id) : join(base, 'media', id)
  }
  const BUCKET = {
    async put(id, bytes) {
      const buf = Buffer.from(bytes)
      if (base) await writeFile(path(id), buf, { mode: 0o600, flag: 'wx' })
      else data.set(id, buf)
    },
    async get(id, { range }) {
      if (!base) {
        const bytes = data.get(id)
        return bytes ? { body: bytes.subarray(range.offset, range.offset + range.length) } : null
      }
      let fd
      try {
        fd = await open(path(id), 'r')
        const size = Math.max(0, Math.min((await fd.stat()).size - range.offset, range.length))
        const buffer = Buffer.alloc(size)
        let count = 0
        while (count < size) {
          const { bytesRead } = await fd.read(buffer, count, size - count, range.offset + count)
          if (!bytesRead) break
          count += bytesRead
        }
        return { body: buffer.subarray(0, count) }
      } catch (e) {
        if (e.code === 'ENOENT') return null
        throw e
      } finally {
        await fd?.close()
      }
    },
    async delete(id) {
      if (base)
        try {
          await unlink(path(id))
        } catch (e) {
          if (e.code !== 'ENOENT') throw e
        }
      else data.delete(id)
    },
  }
  return { DB, BUCKET, sql: conn, close: () => conn.close() }
}
