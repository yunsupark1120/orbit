// Owner handoff and local MCP credentials are private, out-of-tree files.
import {
  constants,
  openSync,
  writeFileSync,
  closeSync,
  fsyncSync,
  realpathSync,
  lstatSync,
  fstatSync,
  readFileSync,
  unlinkSync,
  existsSync,
} from 'node:fs'
import { dirname, resolve, isAbsolute, relative, sep, basename } from 'node:path'
import { configuration } from './config.mjs'
import { CommandError, expect, root } from './cli-support.mjs'

export function inside(parent, target) {
  const rel = relative(parent, target)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}
export function canonical(path) {
  let cur = resolve(path)
  const tail = []
  while (!existsSync(cur)) {
    const parent = dirname(cur)
    if (parent === cur) throw new CommandError('PATH', 'Cannot inspect this location.')
    tail.unshift(basename(cur))
    cur = parent
  }
  return resolve(realpathSync(cur), ...tail)
}
function safeMode(stats) {
  return (
    typeof process.getuid === 'function' && stats.uid === process.getuid() && (stats.mode & 0o077) === 0
  )
}
export function privatePath(raw, data) {
  expect(
    typeof raw === 'string' && isAbsolute(raw) && !/[\u0000-\u001f]/.test(raw),
    'PRIVATE_PATH',
    'Choose an absolute file path in a private directory.',
  )
  const path = resolve(raw),
    parent = dirname(path)
  const dir = lstatSync(parent, { throwIfNoEntry: false })
  expect(
    dir?.isDirectory() && safeMode(dir),
    'PRIVATE_DIRECTORY',
    'Use an existing directory owned by this account with mode 0700.',
    'Create a private directory outside the checkout and data directory. On systems without POSIX permissions, use the owner terminal and OAuth.',
  )
  const resolved = resolve(realpathSync(parent), basename(path))
  expect(
    !inside(realpathSync(root), resolved) &&
      !inside(root, path) &&
      (!data || !inside(canonical(data), resolved)),
    'PRIVATE_PATH',
    'Keep credential files outside the checkout and Orbit data directory.',
  )
  const item = lstatSync(path, { throwIfNoEntry: false })
  expect(
    !item || (item.isFile() && item.nlink === 1 && safeMode(item)),
    'PRIVATE_FILE',
    'Expected a private regular file without links.',
  )
  return { path: resolved, exists: !!item }
}
// The issuer creates only a new file. Rollback never removes a pre-existing file.
export function writeNew(path, value) {
  let fd, identity
  const rollback = () => {
    const current = lstatSync(path, { throwIfNoEntry: false })
    if (identity && current?.dev === identity.dev && current.ino === identity.ino) unlinkSync(path)
  }
  try {
    fd = openSync(
      path,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    )
    identity = fstatSync(fd)
    writeFileSync(fd, value + '\n', 'utf8')
    fsyncSync(fd)
    return rollback
  } catch {
    rollback()
    throw new CommandError(
      'WRITE_FAILED',
      'Could not create a new private file. Existing files are never overwritten.',
    )
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
export function readAgentFile(raw) {
  const { path, exists } = privatePath(raw)
  expect(exists, 'AGENT_FILE', 'Agent file missing. Check the client configuration.')
  let fd
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const info = fstatSync(fd)
    if (!info.isFile() || info.nlink !== 1 || !safeMode(info) || info.size > 4096) throw Error()
    const data = JSON.parse(readFileSync(fd, 'utf8'))
    if (
      data.version !== 1 ||
      typeof data.origin !== 'string' ||
      configuration({ ORBIT_ORIGIN: data.origin }).origin !== data.origin ||
      typeof data.token !== 'string' ||
      !/^orb_agent_[a-zA-Z0-9_-]{43}$/.test(data.token)
    )
      throw Error()
    return { origin: data.origin, token: data.token }
  } catch {
    throw new CommandError('AGENT_FILE', 'Use an unmodified Orbit agent file with mode 0600.')
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
