import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channelInfo } from '../scripts/channel.mjs'

function candidate(version, target, heading = version, locked = version) {
  return channelInfo({
    version,
    target,
    lock: { version, packages: { '': { version: locked } } },
    changelog: '# Changelog\n\n## ' + heading + '\n',
  })
}
test('Development builds cannot use stable destinations or tags', () => {
  const dev = '0.4.0-dev.1'
  assert.equal(candidate(dev, 'develop', 'Unreleased').tag, null)
  for (const target of ['main', 'release/0.4.0', 'v0.4.0', 'v' + dev])
    assert.throws(() => candidate(dev, target, 'Unreleased'))
  assert.throws(() => candidate(dev, 'develop'), { code: 'CHANGELOG' })
  assert.throws(() => candidate('0.4.0', 'develop'), { code: 'CHANNEL' })
})
test('A stable promotion matches the tag, release branch, lockfile and changelog', () => {
  for (const target of ['main', 'release/0.4.0', 'v0.4.0'])
    assert.equal(candidate('0.4.0', target).tag, 'v0.4.0')
  for (const target of ['v0.3.0', 'release/0.4.1', 'developing', ''])
    assert.throws(() => candidate('0.4.0', target), { code: 'RELEASE_TARGET' })
  assert.throws(() => candidate('0.4.0', 'main', 'Unreleased'), { code: 'CHANGELOG' })
  assert.throws(() => candidate('0.4.0', 'main', '0.4.0', '0.3.0'), { code: 'LOCK_VERSION' })
  for (const version of ['0.04.0', '1.2', '0.4.0-dev.01', '1.0.0-beta'])
    assert.throws(() => candidate(version, 'main'), { code: 'VERSION' })
})

import { checkVersions } from '../scripts/verify-version.mjs'
import manifest from '../package.json' with { type: 'json' }
import history from '../common/releases.json' with { type: 'json' }

test('Every build has a current dated history, ordered by semantic version and timestamp', () => {
  assert.equal(checkVersions(), manifest.version)
  const current = history[0]
  const check = (entries) => checkVersions(manifest, undefined, entries)
  assert.throws(() => check([]), /Match/)
  assert.throws(() => check([current, current]), /duplicates/)
  for (const date of ['2026-02-30T12:00:00Z', 'today', '', null])
    assert.throws(() => check([{ ...current, date }]))
  assert.throws(() => check([{ ...current, changes: [] }]), /description/)
  assert.throws(
    () => check([{ ...current, link: { label: 'External', route: 'https://example.org' } }]),
    /route/,
  )
  const candidate = (v, d = current.date) => ({ ...current, version: v, date: d })
  const validate = (first, second) =>
    checkVersions({ version: first }, { version: first, packages: { '': { version: first } } }, [
      candidate(first),
      candidate(second),
    ])
  assert.equal(validate('1.3.0', '1.3.0-dev.24'), '1.3.0')
  assert.equal(validate('1.3.0-dev.10', '1.3.0-dev.9'), '1.3.0-dev.10')
  assert.throws(() => validate('1.3.0-dev.8', '1.3.0-dev.9'))
  assert.throws(() => validate('1.3.0-dev.5', '1.3.0'))
})
