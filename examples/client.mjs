// Minimal client for an agent that can run Node.js but has no MCP integration.
// This file is self-contained. It reads the token only from the environment.
function settings() {
  const url = new URL(process.env.ORBIT_URL || 'http://localhost:4242')
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.hash ||
    url.search ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw Error('Set ORBIT_URL to your root HTTPS URL or a loopback HTTP address.')
  const token = process.env.ORBIT_AGENT_TOKEN
  if (!/^orb_agent_[a-zA-Z0-9_-]{43}$/.test(token || ''))
    throw Error('Set ORBIT_AGENT_TOKEN to a dedicated agent token.')
  return { origin: url.origin, authorization: 'Bearer ' + token }
}
async function request(path, type, body) {
  const { origin, authorization } = settings()
  const response = await fetch(origin + path, {
    method: 'POST',
    headers: { authorization, 'content-type': type, accept: 'application/json, text/event-stream' },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  })
  if (!response.ok)
    throw Error(
      'Orbit returned HTTP ' + response.status + '. Check the server URL, token and permissions.',
    )
  return response.json()
}
export async function call(name, args = {}) {
  const result = await request(
    '/mcp',
    'application/json',
    JSON.stringify({
      jsonrpc: '2.0',
      id: crypto.randomUUID(),
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  )
  if (result.error) throw Error(result.error.message)
  if (result.result?.isError) throw Error(result.result?.content?.[0]?.text || 'Tool failed.')
  return result.result.structuredContent
}
export async function upload(bytes, mime) {
  if (bytes.byteLength > 48 * 1024 * 1024) throw Error('Use the Orbit web uploader for larger videos.')
  return request('/api/media', mime, bytes)
}
