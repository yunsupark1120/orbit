import { request } from 'node:http'
import { Readable } from 'node:stream'
import { configuration, loopback } from './config.mjs'
import { localAddress, handoff } from './installation.mjs'
import { readAgentFile } from './private-files.mjs'
import { expect, CommandError } from './cli-support.mjs'
import { roles, canCall, toolScopes, permissions } from '../common/permissions.js'

// Verify a local process behind a proxy without sending it credentials. Retain
// the configured Host just as the proxy must. This does not test the outer route.
function internalProbe(cfg, path, params = {}) {
  const hostname = localAddress(cfg.host)
  expect(loopback(hostname) || hostname === '::1', 'BIND_ADDRESS', 'Expected a local listener.')
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname,
        port: cfg.port,
        path,
        method: params.method || 'GET',
        headers: { ...params.headers, host: new URL(cfg.origin).host },
        signal: AbortSignal.timeout(10000),
        agent: false,
      },
      (response) => {
        if (response.statusCode >= 300 && response.statusCode < 400) {
          response.destroy()
          return reject(Error())
        }
        resolve({
          status: response.statusCode,
          headers: new Headers(response.headers),
          body: Readable.toWeb(response),
        })
      },
    )
    req.once('error', reject)
    req.end(params.body)
  })
}

// Do not redirect a bearer token or copy private guide fields to an agent transcript.
export async function verify(opts, defaultOrigin, { listener, container = false } = {}) {
  expect(
    !listener || (!opts.url && !opts['agent-file'] && !opts.role),
    'INVALID_ARGUMENTS',
    'Use --listener by itself. Verify a client only against its actual URL.',
  )
  const file = opts['agent-file'] ? readAgentFile(opts['agent-file']) : null
  let origin
  try {
    origin = configuration({ ORBIT_ORIGIN: opts.url || file?.origin || defaultOrigin }).origin
  } catch {
    throw new CommandError(
      'INVALID_ORIGIN',
      'Use the root HTTPS or loopback HTTP origin without a path, credentials or query.',
    )
  }
  expect(
    !file || origin === file.origin,
    'ORIGIN_MISMATCH',
    'The credential belongs to another origin.',
  )
  expect(
    !opts.role || (file && Object.hasOwn(roles, opts.role)),
    'INVALID_ROLE',
    'To check a role, supply an agent file and a known role.',
  )
  const resource = origin + '/mcp'
  async function probe(path, params) {
    try {
      const response = listener
        ? await internalProbe(listener, path, params)
        : await fetch(origin + path, {
            redirect: 'error',
            signal: AbortSignal.timeout(10000),
            cache: 'no-store',
            ...params,
          })
      // Only read bounded protocol metadata. Never print server or proxy error pages.
      const reader = response.body?.getReader()
      const chunks = []
      let length = 0
      if (reader) {
        try {
          for (;;) {
            const { value, done } = await reader.read()
            if (done) break
            length += value.length
            if (length > 524288) throw Error()
            chunks.push(value)
          }
        } finally {
          await reader.cancel().catch(() => {})
        }
      }
      const raw = Buffer.concat(chunks).toString()
      let data
      try {
        data = JSON.parse(raw)
      } catch {}
      return { status: response.status, headers: response.headers, data, raw }
    } catch {
      throw new CommandError(
        'UNREACHABLE',
        'Orbit did not respond directly.',
        'Check the process, HTTPS certificate, proxy, port and ORBIT_ORIGIN. Redirects are not followed.',
      )
    }
  }
  const home = await probe('/')
  const ready = home.status === 200 && home.raw.includes('action="/auth/login"')
  const marker =
    home.status === 200 && home.raw.match(/data-orbit-setup="(browser|terminal|prepare|trial)"/)?.[1]
  const legacy = home.status === 503 && home.raw.includes('Set up your workspace')
  const pending = marker || legacy
  const ownerStep = ready
    ? 'none'
    : marker === 'browser' || marker === 'trial'
      ? marker
      : marker === 'prepare' || (legacy && home.raw.includes('npm run setup'))
        ? 'prepare'
        : 'private-terminal'
  expect(
    ready || pending,
    'OWNER_GATE',
    'The owner login or setup page was not found. Check ORBIT_ORIGIN and the proxy Host header.',
  )
  const metadata = await probe('/.well-known/oauth-protected-resource/mcp')
  const auth = await probe('/.well-known/oauth-authorization-server')
  expect(
    metadata.status === 200 &&
      metadata.data?.resource === resource &&
      metadata.data?.authorization_servers?.includes(origin) &&
      auth.status === 200 &&
      auth.data?.issuer === origin &&
      auth.data?.code_challenge_methods_supported?.includes('S256') &&
      auth.data?.token_endpoint === origin + '/oauth/token',
    'DISCOVERY',
    'Check the public OAuth metadata and resource origin.',
  )
  const locked = await probe('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  expect(
    locked.status === 401 &&
      locked.headers
        .get('www-authenticate')
        ?.includes(origin + '/.well-known/oauth-protected-resource/mcp'),
    'MCP_GATE',
    'Orbit should reject unauthenticated MCP requests and advertise OAuth discovery.',
  )
  const result = {
    origin,
    mcp: resource,
    owner: ready ? 'configured' : 'pending',
    ready,
    checks: ['owner-gate', 'oauth-discovery', 'mcp-authentication'],
    agentChecked: false,
    httpStatus: home.status,
    checkedVia: listener ? 'listener' : 'origin',
    ownerStep,
    ...(ownerStep === 'trial' ? { temporary: true, installed: false } : {}),
    handoff: handoff(origin, ownerStep, {
      container,
      listener: !!listener,
      remote: !!(opts.url || file),
    }),
  }
  if (!file) return result
  expect(ready, 'OWNER_REQUIRED', 'The owner must finish setup first.')
  const rpc = async (id, method, params = {}) => {
    const res = await probe('/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: 'Bearer ' + file.token,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    })
    expect(
      res.status !== 401,
      'AGENT_REJECTED',
      'The local connection is invalid or was revoked. Review it in Settings before reconnecting.',
    )
    expect(
      res.status === 200 && res.data?.id === id && res.data.result && !res.data.result.isError,
      'MCP_RESPONSE',
      'The MCP client check did not complete.',
    )
    return res.data.result
  }
  const init = await rpc(1, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'orbit-check', version: '1' },
  })
  expect(
    init.serverInfo?.name === 'orbit' && init.capabilities?.tools,
    'MCP_RESPONSE',
    'Expected an Orbit MCP server with tool discovery.',
  )
  const list = await rpc(2, 'tools/list')
  const guide = (await rpc(3, 'tools/call', { name: 'orbit_posting_guide', arguments: {} }))
    .structuredContent
  expect(
    guide?.destination === origin &&
      Array.isArray(guide.permissions) &&
      guide.permissions.every((p) => typeof p === 'string' && Object.hasOwn(permissions, p)) &&
      Array.isArray(guide.availableTools) &&
      Array.isArray(list.tools),
    'MCP_RESPONSE',
    'The posting guide does not identify this workspace.',
  )
  const tools = list.tools.map((t) => t.name).sort()
  const expected = Object.keys(toolScopes)
    .filter((n) => canCall(guide.permissions, n))
    .sort()
  expect(
    JSON.stringify(tools) === JSON.stringify(expected) &&
      JSON.stringify([...guide.availableTools].sort()) === JSON.stringify(expected),
    'MCP_PERMISSIONS',
    'The granted permissions and tool list differ. Check the client and server versions.',
  )
  if (opts.role)
    expect(
      JSON.stringify([...guide.permissions].sort()) ===
        JSON.stringify([...roles[opts.role].scopes].sort()),
      'ROLE_MISMATCH',
      'The connection has different permissions from the requested role.',
    )
  return {
    ...result,
    agentChecked: true,
    checks: [...result.checks, 'initialize', 'tools/list', 'orbit_posting_guide'],
    permissions: guide.permissions,
    tools,
  }
}
