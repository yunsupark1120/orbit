import { resolve, join } from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function loadLocalSettings() {
  const file = fileURLToPath(new URL('../.env', import.meta.url))
  if (process.env.ORBIT_IGNORE_DOTENV !== '1' && existsSync(file)) process.loadEnvFile(file)
}
export const loopback = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host)
export function configuration(env = process.env) {
  const port = Number(env.ORBIT_PORT || 4242)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Choose a valid ORBIT_PORT.')
  const url = new URL(env.ORBIT_ORIGIN || 'http://localhost:' + port)
  if (
    url.pathname !== '/' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url.hostname)))
  )
    throw Error('Use a root HTTPS origin or a loopback HTTP origin for ORBIT_ORIGIN.')
  const origin = url.origin
  const host = env.ORBIT_HOST || '127.0.0.1'
  if (!['127.0.0.1', '0.0.0.0', '::1', '::', 'localhost'].includes(host))
    throw Error('Invalid ORBIT_HOST.')
  const data = resolve(env.ORBIT_DATA || join(homedir(), '.local', 'share', 'orbit'))
  const callbacks = (env.ORBIT_OAUTH_REDIRECTS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const aiModels = [
    ...new Set(
      (env.ORBIT_AI_MODELS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ]
  const aiLimit = Number(env.ORBIT_AI_DAILY_REQUESTS || 0)
  const endpoint = env.ORBIT_AI_URL
  let ai
  if (endpoint) {
    const u = new URL(endpoint)
    if (
      (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback(u.hostname))) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !aiModels.length ||
      aiModels.length > 20 ||
      aiModels.some((m) => m.length > 100) ||
      !Number.isSafeInteger(aiLimit) ||
      aiLimit < 1 ||
      aiLimit > 10000
    )
      throw Error('Review the AI endpoint, allowed models and daily request limit.')
    ai = { endpoint: u.href, models: aiModels, limit: aiLimit, token: env.ORBIT_AI_TOKEN }
  }
  return {
    port,
    host,
    origin,
    data,
    callbacks,
    secure: url.protocol === 'https:',
    ai,
    github: env.ORBIT_GITHUB_TOKEN || '',
  }
}
