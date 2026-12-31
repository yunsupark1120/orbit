// Read-only release preflight. The destination is explicit when checking a
// promotion from another branch or verifying an extracted release archive.
import { checkVersions } from './verify-version.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { child, command, expect, metadata, root } from '../server/cli-support.mjs'

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-dev\.(0|[1-9]\d*))?$/

export function channelInfo({ target, version, lock, changelog }) {
  const match = versionPattern.exec(version)
  expect(match, 'VERSION', 'Use X.Y.Z for a release or X.Y.Z-dev.N for development.')
  expect(
    lock.version === version && lock.packages?.['']?.version === version,
    'LOCK_VERSION',
    'Both lockfile version fields must match package.json.',
  )
  const development = match[4] !== undefined
  const channel = development ? 'develop' : 'main'
  const destination = target ?? channel
  if (destination === 'main' || destination === 'develop') {
    expect(channel === destination, 'CHANNEL', 'This version does not match the destination branch.')
  } else {
    expect(
      !development && (destination === 'v' + version || destination === 'release/' + version),
      'RELEASE_TARGET',
      'Use main, develop, or a release branch or tag matching a stable package version.',
    )
  }
  const heading = changelog.match(/^## ([^\r\n]+)\r?$/m)?.[1]
  expect(
    heading === (development ? 'Unreleased' : version),
    'CHANGELOG',
    'Start the changelog with Unreleased for development or the exact release version for stable.',
  )
  return { channel, destination, tag: development ? null : 'v' + version }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await command('channel', () => {
    expect(process.argv.length <= 3, 'ARGUMENTS', 'Specify at most one destination.')
    checkVersions()
    const branch = existsSync(join(root, '.git'))
      ? child('git', ['symbolic-ref', '--quiet', '--short', 'HEAD']).stdout?.trim()
      : undefined
    const known = ['main', 'develop'].includes(branch) || branch?.startsWith('release/')
    const read = (file) => readFileSync(join(root, file), 'utf8')
    return channelInfo({
      target: process.argv[2] ?? (known ? branch : undefined),
      version: metadata.version,
      lock: JSON.parse(read('package-lock.json')),
      changelog: read('CHANGELOG.md'),
    })
  })
}
