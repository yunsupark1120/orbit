// Keep machine output stable. Underlying errors can contain paths, tokens and private input.
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { spawnSync } from 'node:child_process'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const metadata = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
export class CommandError extends Error {
  constructor(code, message, next) {
    super(message)
    this.code = code
    this.next = next
  }
}
export function expect(condition, code, message, next) {
  if (!condition) throw new CommandError(code, message, next)
}
export function flags(args, options) {
  let result
  try {
    result = parseArgs({ args, options, strict: true, tokens: true })
  } catch {
    throw new CommandError(
      'INVALID_ARGUMENTS',
      'Unsupported or missing arguments.',
      'Check the help command.',
    )
  }
  const seen = new Set()
  for (const t of result.tokens) {
    expect(
      t.kind === 'option' && !seen.has(t.name) && t.value !== '',
      'INVALID_ARGUMENTS',
      'Check for missing or duplicate options.',
    )
    seen.add(t.name)
  }
  return result.values
}
export async function command(name, handler) {
  process.umask(0o077)
  const base = { schemaVersion: 1, version: metadata.version, command: name }
  try {
    const [major, minor] = process.versions.node.split('.').map(Number)
    expect(
      major > 24 || (major === 24 && minor >= 13),
      'NODE_VERSION',
      'Use Node.js 24.13 or newer.',
      'Install the latest Node.js 24 LTS or use Docker Compose.',
    )
    const result = await handler()
    if (result !== undefined) console.log(JSON.stringify({ ...base, ok: true, ...result }))
  } catch (e) {
    const error =
      e instanceof CommandError
        ? { code: e.code, message: e.message, next: e.next }
        : {
            code: 'COMMAND_FAILED',
            message: 'The command could not finish.',
            next: 'Check storage permissions, available disk space and the configured environment.',
          }
    console.log(JSON.stringify({ ...base, ok: false, error }))
    process.exitCode = 1
  }
}
// Use fixed executables and arguments only. Never pass configured service credentials
// to test, dependency or build child processes.
export function child(cmd, args, options = {}) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (/^(ORBIT_|OPENAI_|ANTHROPIC_|GITHUB_TOKEN$|GH_TOKEN$)/i.test(key)) delete env[key]
  }
  const windowsNpm = process.platform === 'win32' && cmd === 'npm'
  return spawnSync(windowsNpm ? 'npm.cmd' : cmd, args, {
    cwd: root,
    encoding: 'utf8',
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 180000,
    maxBuffer: 4 * 1024 * 1024,
    shell: windowsNpm,
    ...options,
  })
}
