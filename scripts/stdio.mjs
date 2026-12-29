#!/usr/bin/env node
// Start this file from an MCP client. Reserve stdout for JSON-RPC.
import { createInterface } from 'node:readline'
import { configuration } from '../server/config.mjs'

import { readAgentFile } from '../server/private-files.mjs'

function credentials() {
  const path = process.env.ORBIT_AGENT_FILE
  if (path) {
    if (process.env.ORBIT_AGENT_TOKEN) throw Error('Choose one Orbit credential source.')
    const file = readAgentFile(path)
    if (
      process.env.ORBIT_URL &&
      configuration({ ORBIT_ORIGIN: process.env.ORBIT_URL }).origin !== file.origin
    )
      throw Error('Orbit origin differs from the agent file.')
    return file
  }
  const token = process.env.ORBIT_AGENT_TOKEN
  if (!/^orb_agent_[\w-]{43}$/.test(token || ''))
    throw Error('Set ORBIT_AGENT_TOKEN or ORBIT_AGENT_FILE.')
  return { origin: configuration({ ORBIT_ORIGIN: process.env.ORBIT_URL }).origin, token }
}
let token, origin
try {
  ;({ token, origin } = credentials())
} catch {
  console.error('Check the Orbit credential source, file permissions and origin.')
  process.exit(1)
}
for await (const line of createInterface({ input: process.stdin })) {
  let msg
  try {
    msg = JSON.parse(line)
    const result = await fetch(origin + '/mcp', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(msg),
    })
    if (result.status === 202) continue
    if (!result.ok) throw Error()
    console.log(JSON.stringify(await result.json()))
  } catch {
    if (msg?.id !== undefined)
      console.log(
        JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32000, message: 'Orbit request failed. Check the URL, access and server.' },
        }),
      )
    else console.error('Orbit notification could not be delivered.')
  }
}
