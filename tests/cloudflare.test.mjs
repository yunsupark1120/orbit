import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localEnv } from '../scripts/local.mjs'
import { backend } from '../cloudflare/store.js'
import { transfer, tables } from '../cloudflare/transfer.js'
import { digest } from '../server/auth.mjs'
import { createHash } from 'node:crypto'
function fixture(t) {
  const env = localEnv()
  t.after(() => env.close())
  const sql = env.sql
  const storage = {
    transactionSync(fn) {
      sql.exec('BEGIN')
      try {
        const v = fn()
        sql.exec('COMMIT')
        return v
      } catch (e) {
        sql.exec('ROLLBACK')
        throw e
      }
    },
    sql: {
      databaseSize: 0,
      exec(query, ...args) {
        if (!args.length && query.includes(';')) {
          sql.exec(query)
          return
        }
        const s = sql.prepare(query)
        if (!s.columns().length) {
          const { changes } = s.run(...args)
          return { rowsWritten: changes, toArray: () => [] }
        }
        return {
          toArray: () =>
            s.all(...args).map((row) => ({ ...row, ...(row.data && { data: row.data.buffer }) })),
        }
      },
    },
  }
  return { storage, data: backend(storage, []) }
}
test('Cloudflare media ranges cross blob boundaries, enforce the storage reserve and delete', async (t) => {
  const {
    storage,
    data: { BUCKET: b },
  } = fixture(t)
  const input = Buffer.alloc(512 * 1024, 3)
  input[262144] = 11
  await b.put('video', input)
  const r = await b.get('video', { range: { offset: 262143, length: 3 } })
  assert.deepEqual([...new Uint8Array(await new Response(r.body).arrayBuffer())], [3, 11, 3])
  storage.sql.databaseSize = 750000000
  await assert.rejects(() => b.put('video', input), { status: 413 })
  await b.delete('video')
  assert.equal(await b.get('video', { range: { offset: 0, length: 3 } }), null)
})
test('Cloudflare transfer requires the owner, checks bytes, resumes, and rejects occupied workspaces', async (t) => {
  const { data, storage } = fixture(t)
  data.sql.prepare('INSERT INTO sessions VALUES(?,?)').run(digest('example'), Date.now() + 60000)
  const origin = 'https://example.org'
  const submit = (op, body, cookie = '__Host-orbit=example', site = origin) =>
    transfer(
      new Request(origin + '/import/' + op, {
        method: 'POST',
        headers: { cookie, origin: site },
        body,
      }),
      data,
      storage,
    )
  const rows = Object.fromEntries(tables.map((k) => [k, []]))
  const f = { id: 'file', size: 3 }
  rows.media.push({ ...f, mime: 'text/plain', created: 1 })
  const header = JSON.stringify({
    format: 1,
    rows,
    files: [{ ...f, hash: createHash('sha256').update('abc').digest('hex') }],
  })
  assert.equal((await submit('begin', header, '')).status, 401)
  assert.equal((await submit('begin', header, undefined, 'https://other.test')).status, 403)
  const { id } = await (await submit('begin', header)).json()
  assert.equal((await submit(id + '/finish', header)).status, 409)
  assert.equal((await submit(id + '/0', 'bad')).status, 400)
  assert.equal((await submit(id + '/0', 'abc')).status, 200)
  assert.deepEqual((await (await submit('begin', header)).json()).done, [0])
  assert.equal((await submit(id + '/finish', header)).status, 200)
  assert.equal((await submit('begin', header)).status, 409)
})
