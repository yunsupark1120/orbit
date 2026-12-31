import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { planFor, changes } from '../scripts/contribute.mjs'

test('Contributor plan chooses focused suites and browser coverage without running a deployment', () => {
  const first = planFor([], false, 'media')
  assert.ok(first.focused[1].includes('tests/media.test.mjs'))
  assert.ok(planFor(['server/auth.mjs'], false, 'media').areas.includes('access'))
  assert.throws(() => planFor([], false, 'unknown'), { code: 'AREA' })
  const documentation = planFor(['docs/setup.md', 'README.md'])
  assert.equal(documentation.browser, false)
  assert.ok(documentation.focused[1].includes('tests/distribution.test.mjs'))
  const agent = planFor(['common/permissions.js', 'server/router.mjs'])
  assert.equal(agent.browser, true)
  assert.ok(agent.focused[1].includes('tests/access.test.mjs'))
  assert.equal(agent.regenerate, 'npm run docs')
  const jobs = planFor(['tests/jobs-browser.mjs'])
  assert.equal(jobs.browser, true)
  assert.ok(jobs.focused[1].includes('tests/jobs.test.mjs'))
  const bookmarks = planFor(['tests/interaction-browser.mjs'])
  assert.equal(bookmarks.browser, true)
  assert.ok(bookmarks.focused[1].includes('tests/bookmarks.test.mjs'))
  const discussions = planFor(['tests/discussion-browser.mjs'])
  assert.equal(discussions.browser, true)
  assert.ok(discussions.focused[1].includes('tests/discussions.test.mjs'))
  assert.ok(planFor(['common/releases.json']).focused[1].includes('tests/channel.test.mjs'))
  const migration = planFor(['drizzle/0005_demo.sql'])
  assert.ok(migration.manual.some((step) => step.includes('backup')))
  for (const testName of planFor([], true).focused[1].split(' ').slice(2))
    assert.ok(existsSync(testName))
  for (const doc of planFor([], true).guides) assert.ok(existsSync(doc))
})
test(
  'Planning with a comparison base sees branch, index, working tree and untracked files',
  { skip: spawnSync('git', ['--version']).status !== 0 },
  (t) => {
    const dir = mkdtempDisposableSync(join(tmpdir(), 'orbit-review-'))
    t.after(() => dir.remove())
    const git = (...args) =>
      execFileSync('git', args, {
        cwd: dir.path,
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'Tester',
          GIT_AUTHOR_EMAIL: 'tester',
          GIT_COMMITTER_NAME: 'Tester',
          GIT_COMMITTER_EMAIL: 'tester',
          GIT_CONFIG_GLOBAL: join(dir.path, 'unused'),
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_INDEX_FILE: join(dir.path, '.git/index'),
        },
      }).trim()
    git('init', '-q', '-b', 'main')
    const write = (name, content = 'one') => writeFileSync(join(dir.path, name), content + '\n')
    write('tracked.md')
    write('staged.md')
    git('add', '--', 'tracked.md', 'staged.md')
    git('commit', '--only', '-qm', 'Initial', '--', 'tracked.md', 'staged.md')
    const before = git('rev-parse', 'HEAD')
    write('committed.md')
    git('add', '--', 'committed.md')
    git('commit', '--only', '-qm', 'Branch', '--', 'committed.md')
    write('staged.md', 'two')
    git('add', '--', 'staged.md')
    write('staged.md', 'one')
    write('tracked.md', 'three')
    write('untracked.md')
    const existing = git('status', '--porcelain')
    const plan = changes(before, dir.path)
    assert.equal(plan.base, before)
    assert.deepEqual(plan.paths.sort(), ['committed.md', 'staged.md', 'tracked.md', 'untracked.md'])
    assert.equal(git('status', '--porcelain'), existing)
    assert.throws(() => changes('--all', dir.path), { code: 'BASE' })
    const tip = git('rev-parse', 'HEAD')
    git('update-ref', 'refs/remotes/origin/main', before)
    git('update-ref', 'refs/remotes/origin/develop', tip)
    assert.equal(changes(undefined, dir.path).base, before)
    for (const branch of ['develop', 'feature/reader', 'release/0.4.0', 'hotfix/reader']) {
      git('switch', '-q', '-c', branch)
      const expected = /^(release|hotfix)\//.test(branch) ? before : tip
      assert.equal(changes(undefined, dir.path).base, expected)
      assert.equal(changes('origin/main', dir.path).base, before)
    }
    const source = join(dir.path, 'archive')
    mkdirSync(source)
    assert.equal(changes(undefined, source).inGit, false)
    assert.throws(() => changes('main', source), { code: 'NO_GIT' })
  },
)
test('Agent entry points ship with both skills and a single shared repository guide', () => {
  const resolveSkill = (name) => join('.agents', 'skills', name)
  for (const name of ['orbit-setup', 'orbit-contribute']) {
    const folder = resolveSkill(name)
    const text = readFileSync(join(folder, 'SKILL.md'), 'utf8')
    assert.ok(text.includes('name: ' + name + '\n'))
    assert.ok(!text.includes('[TODO'))
    assert.ok(readFileSync(join(folder, 'agents', 'openai.yaml'), 'utf8').includes('$' + name))
    assert.ok(readFileSync('AGENTS.md', 'utf8').includes(name))
  }
  for (const file of ['CLAUDE.md', '.github/copilot-instructions.md'])
    assert.ok(readFileSync(file, 'utf8').includes('AGENTS.md'))
})
