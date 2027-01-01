// Keep rows small enough for SQLite and stream only requested ranges.
const chunk = 256 * 1024
export function backend(storage, migrations) {
  const exec = (query, ...args) => storage.sql.exec(query, ...args)
  const transaction = (fn) => storage.transactionSync(fn)
  transaction(() => {
    exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY NOT NULL)')
    for (const [file, query] of migrations) {
      if (exec('SELECT name FROM migrations WHERE name=?', file).toArray().length) continue
      exec(query)
      exec('INSERT INTO migrations VALUES (?)', file)
    }
    exec(
      'CREATE TABLE IF NOT EXISTS orbit_blob (id TEXT,part INTEGER,data BLOB NOT NULL, PRIMARY KEY(id,part))',
    )
  })
  function statement(query) {
    const get = (...args) => exec(query, ...args).toArray()[0]
    const run = (...args) => {
      const c = exec(query, ...args)
      c.toArray()
      return { changes: c.rowsWritten }
    }
    return { get, run, all: (...args) => exec(query, ...args).toArray() }
  }
  const sql = { prepare: statement, exec }
  function prepare(query, args = []) {
    const s = statement(query)
    return {
      bind: (...values) => prepare(query, values),
      first: async () => s.get(...args) ?? null,
      run: () => ({ meta: s.run(...args) }),
      all: () => ({ results: s.all(...args) }),
    }
  }
  const DB = { prepare, batch: async (list) => transaction(() => list.map((s) => s.run())) }
  const BUCKET = {
    async put(id, input) {
      const data =
        input instanceof ArrayBuffer
          ? new Uint8Array(input)
          : new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      transaction(() => {
        if (storage.sql.databaseSize + data.byteLength > 750000000)
          throw Object.assign(Error('Storage limit. Clear unused media in Settings.'), { status: 413 })
        exec('DELETE FROM orbit_blob WHERE id=?', id)
        for (let start = 0; start < data.byteLength; start += chunk)
          exec(
            'INSERT INTO orbit_blob VALUES (?,?,?)',
            id,
            start / chunk,
            data.slice(start, start + chunk).buffer,
          )
      })
    },
    async delete(id) {
      exec('DELETE FROM orbit_blob WHERE id=?', id)
    },
    async get(id, { range: { offset, length } }) {
      const read = () =>
        exec(
          'SELECT data FROM orbit_blob WHERE id=? AND part=?',
          id,
          Math.floor(offset / chunk),
        ).toArray()[0]?.data
      let bytes = read()
      if (!bytes) return null
      return {
        body: new ReadableStream({
          pull(controller) {
            bytes ??= read()
            if (!bytes) throw Error('Incomplete media')
            const start = offset % chunk
            const n = Math.min(length, bytes.byteLength - start)
            if (n <= 0) throw Error('Unexpected end of media')
            controller.enqueue(new Uint8Array(bytes, start, n))
            offset += n
            length -= n
            if (!length || bytes.byteLength < chunk) controller.close()
            bytes = null
          },
        }),
      }
    },
  }
  return { sql, DB, BUCKET }
}
