// A conservative preflight for source distributions. Never print matched values.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { relative, resolve, sep } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 16 * 1024 * 1024 })
const inGit = existsSync(resolve(root, '.git'))
const staged = process.argv.includes('--staged')
if (staged && !inGit) throw new Error('The staged scan needs a Git checkout.')
function extracted(dir = root) {
  const paths = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      ['.git', 'node_modules', 'dist', 'coverage', 'test-results', 'playwright-report'].includes(
        entry.name,
      )
    )
      continue
    const path = resolve(dir, entry.name)
    if (entry.isDirectory()) paths.push(...extracted(path))
    else paths.push(relative(root, path).split(sep).join('/'))
  }
  return paths
}
const files = inGit
  ? git('ls-files', '-z', '--cached', ...(staged ? [] : ['--others', '--exclude-standard']))
      .toString()
      .split('\0')
      .filter(Boolean)
  : extracted()
const problems = []
const reject = (path, why) => problems.push(why + ' in ' + JSON.stringify(path))
const allowedRoot = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'CHANGELOG.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'LICENSE',
  'Dockerfile',
  'compose.yaml',
  '.dockerignore',
  '.gitignore',
  'node.env.example',
  '.dev.vars.example',
  'wrangler.jsonc',
  '.editorconfig',
  '.prettierrc.json',
  '.prettierignore',
  'package.json',
  'package-lock.json',
])
const patterns = [
  ['private key', /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  [
    'credential',
    /\b(?:orb_(?:owner|agent|refresh)_|github_pat_|gh[pousr]_|sk-(?:proj-|ant-)?|xox[baprs]-)[\w-]{23,}/,
  ],
  ['local agent credential', /"token"\s*:\s*"orb_agent_[^"]{20,}"/i],
  ['cloud credential', /\b(?:ASIA|AKIA)[A-Z\d]{16}\b/],
  ['authorization value', /\bBearer [a-zA-Z0-9_.-]{24,}/i],
  ['embedded login', /https?:\/\/[^/\s<>"']+:[^/\s<>"']+@/i],
  [
    'operator secret',
    /^\s*(?:export\s+)?(?:ORBIT_[A-Z_]*(?:SECRET|TOKEN|KEY)|OPENAI_API_KEY|ANTHROPIC_API_KEY)\s*=\s*["']?[a-z0-9._-]{16,}/im,
  ],
  ['instance identifier', /\b(?:org-|proj_|gprj_|appgprj_)[A-Za-z0-9_-]{14,}/],
  ['private deployment', /[a-z0-9-]+\.chatgpt\.site\b/i],
  ['home directory', /(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)[a-z\d_.-]+[\\/]/i],
  ['email address', /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i],
]
for (const p of files) {
  const path = resolve(root, p)
  if (!path.startsWith(root) || /[\x00-\x1F]/.test(p)) {
    reject(p, 'unsafe filename')
    continue
  }
  if (
    !allowedRoot.has(p) &&
    !(
      /^(?:cloudflare|common|scripts|server|worker|web|tests|examples|public|drizzle|docs|\.github)\/[a-zA-Z0-9/_.-]+\.(?:mjs|js|jsx|html|svg|css|webmanifest|md|sql|yml|toml|json|py)$/.test(
        p,
      ) ||
      /^\.agents\/skills\/orbit-(?:setup|contribute)\/(?:SKILL\.md|agents\/openai\.yaml)$/.test(p) ||
      p === 'public/notices.txt' ||
      /^(?:public\/icons|docs\/images)\/[a-z0-9-]+\.png$/.test(p)
    )
  ) {
    reject(p, 'unreviewed file type or location')
    continue
  }
  if (
    /(^|\/)(?:node_modules|\.env(?!\.example$)|credentials|\.openai|\.git|(?:data|media|backups)(?=\/)|\.local|\.secrets)([./]|$)/i.test(
      p,
    )
  ) {
    reject(p, 'local configuration or data')
    continue
  }
  if (staged) {
    if (!git('ls-files', '--stage', '--', p).toString().startsWith('100')) {
      reject(p, 'link or submodule')
      continue
    }
  } else {
    if (!existsSync(path)) continue
    if (!lstatSync(path).isFile()) {
      reject(p, 'link or non-regular file')
      continue
    }
  }
  const raw = staged ? git('show', ':' + p) : readFileSync(path)
  if (raw.length > 2 * 1024 * 1024) {
    reject(p, 'large binary')
    continue
  }
  if (p.endsWith('.png')) {
    let i = 8
    if (!raw.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) reject(p, 'invalid PNG')
    while (i + 12 <= raw.length) {
      const tag = raw.toString('ascii', i + 4, i + 8)
      if (!['IHDR', 'IDAT', 'IEND', 'PLTE', 'tRNS', 'sRGB', 'gAMA', 'pHYs', 'cHRM'].includes(tag))
        reject(p, 'unreviewed image metadata')
      i += 12 + raw.readUInt32BE(i)
      if (tag === 'IEND') break
    }
    if (i !== raw.length) reject(p, 'invalid PNG length')
    continue
  }
  if (raw.includes(0)) {
    reject(p, 'unexpected binary')
    continue
  }
  const content = raw.toString()
  for (const [label, rule] of patterns) {
    // Preserve attribution exactly as distributed by dependency authors.
    if (label === 'email address' && p === 'public/notices.txt') continue
    if (rule.test(content)) reject(p, label)
  }
}
if (!files.includes('LICENSE') || !files.includes('package.json'))
  problems.push('Incomplete source tree')
if (problems.length) {
  for (const error of problems) console.error(error)
  process.exitCode = 1
} else
  console.log('Checked ' + files.length + ' source files. No disallowed files or credentials detected.')
