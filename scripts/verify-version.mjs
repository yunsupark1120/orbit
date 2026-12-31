import { readFileSync } from 'node:fs'

const read = (file) => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))
export function checkVersions(
  manifest = read('package.json'),
  lock = read('package-lock.json'),
  releases = read('common/releases.json'),
) {
  const { version } = manifest
  if (
    !version ||
    version !== lock.version ||
    version !== lock.packages?.['']?.version ||
    version !== releases[0]?.version
  )
    throw new Error(
      'Match package.json, both package-lock.json versions and the newest entry in common/releases.json.',
    )
  const part = '(0|[1-9][0-9]*)'
  const pattern = new RegExp('^' + part + '[.]' + part + '[.]' + part + '(?:-dev[.]' + part + ')?$')
  let previous,
    time = Infinity
  for (const entry of releases) {
    const match = pattern.exec(entry.version)
    if (!match) throw new Error('Use X.Y.Z or X.Y.Z-dev.N in update history.')
    const current = match.slice(1).map((n) => (n === undefined ? Infinity : Number(n)))
    const index = previous?.findIndex((n, i) => n !== current[i])
    if (previous && (index < 0 || previous[index] < current[index]))
      throw new Error('List versions newest first, without duplicates.')
    const date = Date.parse(entry.date)
    if (
      !Number.isFinite(date) ||
      new Date(date).toISOString() !== entry.date.replace(/Z$/, '.000Z') ||
      date > time
    )
      throw new Error('Use ordered, valid UTC timestamps with seconds in update history.')
    if (
      !entry.title?.trim() ||
      !Array.isArray(entry.changes) ||
      !entry.changes.length ||
      entry.changes.some((s) => !s.trim())
    )
      throw new Error('Each version needs a title and a description of what changed.')
    if (
      entry.link &&
      (!entry.link.label?.trim() ||
        typeof entry.link.route !== 'string' ||
        !/^[a-z][a-z0-9_-]*(\/[a-z0-9_-]+)*$/.test(entry.link.route))
    )
      throw new Error('Use a labeled Orbit route for an update link.')
    time = date
    previous = current
  }
  return version
}
