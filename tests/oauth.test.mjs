import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import { digest, random } from '../server/auth.mjs'

const callback = 'https://client.example/orbit/callback'
async function client(t, method = 'none') {
  const f = fixture(t, { ORBIT_OAUTH_REDIRECTS: callback })
  const result = await f.api(
    '/oauth/register',
    {
      signed: false,
      data: {
        client_name: 'Test <agent>',
        token_endpoint_auth_method: method,
        redirect_uris: [callback],
      },
    },
    201,
  )
  const verifier = random()
  const params = new URLSearchParams({
    client_id: result.client_id,
    response_type: 'code',
    state: 'state-with-encoding&!',
    redirect_uri: callback,
    code_challenge_method: 'S256',
    code_challenge: digest(verifier),
    resource: f.origin + '/mcp',
    scope: 'orbit offline_access',
  })
  const url = '/oauth/authorize?' + params
  const fields = {
    client_id: result.client_id,
    redirect_uri: callback,
    code_verifier: verifier,
    grant_type: 'authorization_code',
  }
  const auth = method === 'client_secret_post' ? { client_secret: result.client_secret } : {}
  const headers =
    method === 'client_secret_basic'
      ? {
          authorization:
            'Basic ' + Buffer.from(result.client_id + ':' + result.client_secret).toString('base64'),
        }
      : {}
  async function consent(decision = 'allow') {
    const page = await f.raw(url, { signed: true })
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.ok(html.includes('Test &lt;agent&gt;'))
    assert.ok(!html.includes('<agent>'))
    const nonce = html.match(/name="grant" value="([^"]+)"/)[1]
    const form = { grant: nonce, decision, name: 'News', scopes: 'publish' }
    const res = await f.raw('/oauth/approve', { form, signed: true })
    assert.equal(res.status, 303)
    const dest = new URL(res.headers.get('location'))
    assert.equal(dest.origin + dest.pathname, callback)
    assert.equal(dest.searchParams.get('iss'), f.origin)
    assert.equal(dest.searchParams.get('state'), params.get('state'))
    return { form, code: dest.searchParams.get('code'), error: dest.searchParams.get('error') }
  }
  const exchange = (data = {}, status = 200) =>
    f.api('/oauth/token', { signed: false, form: { ...fields, ...auth, ...data }, headers }, status)
  return { ...f, client: result, verifier, consent, url, params, exchange, fields }
}
test('Discovery and dynamic registration only trust explicit return destinations', async (t) => {
  const f = fixture(t)
  const unauthorized = await f.raw('/mcp', { data: {} })
  assert.equal(unauthorized.status, 401)
  assert.equal(
    unauthorized.headers.get('www-authenticate'),
    'Bearer resource_metadata="' + f.origin + '/.well-known/oauth-protected-resource/mcp"',
  )
  const protectedResource = await f.api('/.well-known/oauth-protected-resource/mcp', { signed: false })
  assert.equal(protectedResource.resource, f.origin + '/mcp')
  const meta = await f.api('/.well-known/oauth-authorization-server', { signed: false })
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256'])
  for (const url of [
    'https://arbitrary.example/callback',
    'https://chatgpt.com.evil.example/connector/oauth/code',
    'https://chatgpt.com/connector/oauth/id?state=a',
    'http://localhost:3210/return',
    'https://claude.ai/api/mcp/auth_callback#other',
  ]) {
    await f.api('/oauth/register', { signed: false, data: { redirect_uris: [url] } }, 400)
  }
  for (const url of [
    'https://chatgpt.com/connector_platform_oauth_redirect',
    'https://chatgpt.com/connector/oauth/demo',
    'https://claude.ai/api/mcp/auth_callback',
  ]) {
    await f.api('/oauth/register', { signed: false, data: { redirect_uris: [url] } }, 201)
  }
})
test('Consent is mandatory, bound to the owner session, one-use, and safely cancellable', async (t) => {
  const c = await client(t)
  assert.match(await (await c.raw(c.url)).text(), /Owner key/)
  assert.equal((await c.login(c.key, c.url)).headers.get('location'), c.url)
  for (const [k, v] of [
    ['redirect_uri', callback + '/other'],
    ['resource', 'https://other.example/mcp'],
    ['code_challenge_method', 'plain'],
    ['scope', 'admin'],
  ]) {
    const params = new URLSearchParams(c.params)
    params.set(k, v)
    assert.equal((await c.raw('/oauth/authorize?' + params, { signed: true })).status, 400)
  }
  const denied = await c.consent('deny')
  assert.equal(denied.error, 'access_denied')
  assert.equal(denied.code, null)
  assert.equal(
    (await c.raw('/oauth/approve', { signed: true, form: { ...denied.form, decision: 'allow' } }))
      .status,
    403,
  )
  const html = await (await c.raw(c.url, { signed: true })).text()
  const grant = html.match(/name="grant" value="([^"]+)"/)[1]
  await c.login()
  const form = { grant, name: 'Unexpected', decision: 'allow', scopes: 'read' }
  assert.equal((await c.raw('/oauth/approve', { signed: true, form })).status, 403)
  assert.equal((await c.api('/api/agents')).agents.length, 0)
})
test('PKCE, callback, resource, expiry and one-use authorization codes', async (t) => {
  const c = await client(t)
  await c.login()
  const bad = await c.consent()
  await c.exchange({ code: bad.code, code_verifier: random() }, 400)
  await c.exchange({ code: bad.code }, 400)
  await c.exchange({ code: (await c.consent()).code, redirect_uri: 'https://other.example' }, 400)
  await c.exchange({ code: (await c.consent()).code, resource: 'https://other.example/mcp' }, 400)
  const late = await c.consent()
  c.sql.exec('UPDATE grants SET expires=1')
  await c.exchange({ code: late.code }, 400)
  assert.equal((await c.api('/api/agents')).agents.length, 0)
})
for (const method of ['none', 'client_secret_post', 'client_secret_basic']) {
  test('OAuth access expires and refresh rotates with ' + method, async (t) => {
    const c = await client(t, method)
    await c.login()
    const { code } = await c.consent()
    if (method !== 'none')
      await c.api('/oauth/token', { signed: false, form: { ...c.fields, code } }, 401)
    const a = await c.exchange({ code })
    await c.exchange({ code }, 400)
    assert.equal(a.expires_in, 3600)
    const view = await c.tool(a.access_token, 'orbit_posting_guide')
    assert.equal(view.author, 'News')
    assert.deepEqual(view.permissions, ['publish'])
    const all = (await c.api('/api/agents')).agents
    assert.equal(all.length, 1)
    assert.equal(all[0].kind, 'oauth')
    c.sql.exec('UPDATE agents SET expires=1')
    const denied = async (token) => assert.equal((await c.raw('/mcp', { data: {}, token })).status, 401)
    await denied(a.access_token)
    const refresh = (refresh_token) => ({ grant_type: 'refresh_token', refresh_token })
    const next = await c.exchange(refresh(a.refresh_token))
    assert.notEqual(a.refresh_token, next.refresh_token)
    await c.exchange(refresh(a.refresh_token), 400)
    await c.tool(next.access_token, 'orbit_posting_guide')
    await c.api('/api/agents', { method: 'DELETE', data: { id: all[0].id } })
    await denied(next.access_token)
    await c.exchange(refresh(next.refresh_token), 400)
  })
}
test('OAuth client revocation disables both bearer and refresh', async (t) => {
  const f = await client(t)
  await f.login()
  const a = await f.exchange({ code: (await f.consent()).code })
  await f.api('/oauth/revoke', {
    signed: false,
    form: { client_id: f.client.client_id, token: a.access_token },
  })
  assert.equal((await f.raw('/mcp', { data: {}, token: a.access_token })).status, 401)
  await f.exchange({ grant_type: 'refresh_token', refresh_token: a.refresh_token }, 400)
})
