import assert from 'node:assert/strict'
import { localEnv } from '../scripts/local.mjs'
import { configuration } from '../server/config.mjs'
import { router } from '../server/router.mjs'
import { rotateOwner } from '../server/auth.mjs'
import app from '../dist/server/index.js'

export function fixture(t, overrides = {}, base) {
  const cfg = configuration({ ORBIT_ORIGIN: 'https://orbit.example', ...overrides })
  const backend = localEnv(base)
  t.after(() => backend.close())
  const { sql } = backend,
    origin = cfg.origin
  const handle = router(cfg, backend, app)
  const fresh = !sql.prepare('SELECT 1 FROM credentials').get()
  const key = fresh ? rotateOwner(sql) : null
  let cookie = ''
  async function raw(
    path,
    { method, headers = {}, data, form, body, token, signed = false, host = origin } = {},
  ) {
    method = method || (data || form || body ? 'POST' : 'GET')
    const h = new Headers()
    if (signed) {
      if (cookie) h.set('cookie', cookie)
      h.set('origin', origin)
    }
    if (token) h.set('authorization', 'Bearer ' + token)
    if (data) {
      body = JSON.stringify(data)
      h.set('content-type', 'application/json')
    }
    if (form) {
      body = new URLSearchParams(form).toString()
      h.set('content-type', 'application/x-www-form-urlencoded')
    }
    if (body) h.set('content-length', String(Buffer.byteLength(body)))
    for (const [k, v] of Object.entries(headers)) v === null ? h.delete(k) : h.set(k, v)
    return handle(new Request(host + path, { method, headers: h, body }))
  }
  async function login(secret = key, next = '') {
    const res = await raw('/auth/login', { signed: true, form: { secret, next } })
    assert.equal(res.status, 303)
    cookie = res.headers.get('set-cookie').split(';')[0]
    return res
  }
  async function api(path, params = {}, status = 200) {
    const res = await raw(path, { signed: true, ...params })
    const result = await res.json()
    assert.equal(res.status, status, path + ' ' + JSON.stringify(result.error || res.status))
    return result
  }
  const agent = (name, scopes) => api('/api/agents', { data: { name, scopes } }, 201)
  const rpc = (token, method, params = {}, id = 1) =>
    api('/mcp', { signed: false, token, data: { jsonrpc: '2.0', method, id, params } })
  const call = (token, name, args = {}) => rpc(token, 'tools/call', { name, arguments: args })
  async function tool(token, name, args = {}) {
    const { result, error } = await call(token, name, args)
    assert.ok(!error, name + ' ' + error?.message)
    assert.equal(result.isError, false, name + ' ' + (result.isError ? result.content[0].text : ''))
    return result.structuredContent
  }
  return { cfg, sql, backend, origin, raw, login, key, api, agent, rpc, call, tool }
}
