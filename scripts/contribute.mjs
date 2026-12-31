#!/usr/bin/env node
// Local-only. Print a machine-readable plan or run it without staging or publishing.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { command, child, expect, flags, root } from '../server/cli-support.mjs'

const areas = [
  [
    'setup',
    /^(server\/(provision|private-files|cli-support|verify|pairing|installation|trial)|scripts\/(orbit|stdio)|examples\/setup|docs\/setup|tests\/(setup|first-run))/,
    ['setup', 'http', 'access'],
    'docs/setup.md',
  ],
  [
    'access',
    /^(server\/|common\/permissions|tests\/(access|oauth|http))/,
    ['access', 'oauth', 'http'],
    'SECURITY.md',
  ],
  [
    'tools',
    /^(worker\/(mcp|actions|organize|editor|guide)|common\/permissions|scripts\/(stdio|document-tools)|examples\/)/,
    ['access', 'workspace', 'http'],
    'docs/tools.md',
  ],
  [
    'media',
    /^(worker\/(video|media|storage|streams|watch|shorts|attachments)|web\/(storage|viewer|Watch)|tests\/media)/,
    ['media'],
    'docs/customize.md',
  ],
  [
    'jobs',
    /^(common\/(jobs|layout)|worker\/(widgets|organize)|web\/(jobs|widgets)|tests\/job)/,
    ['jobs', 'workspace', 'notifications'],
    'docs/jobs.md',
  ],
  [
    'projects',
    /^(worker\/(github|work|dates)|web\/(work|projects|dates)|common\/work\.js|tests\/github)/,
    ['github', 'workspace'],
    'docs/customize.md',
  ],
  [
    'bookmarks',
    /^(worker\/(bookmarks|organize|model)|web\/(interactions|feed|library|Watch|inbox)|tests\/(bookmarks|interaction-browser)|drizzle\/0007_collections)/,
    ['bookmarks', 'workspace', 'discussions'],
    'docs/reading.md',
  ],
  [
    'discussions',
    /^(worker\/(members|discussions)|web\/(messages|agents)|tests\/discussion|drizzle\/0005_discussions|common\/permissions|server\/auth)/,
    ['discussions', 'access', 'notifications'],
    'docs/discussions.md',
  ],
  [
    'questions',
    /^(worker\/(questions|answers|generation)|web\/chat|common\/context|tests\/questions)/,
    ['questions'],
    'docs/agents.md',
  ],
  [
    'notifications',
    /^(worker\/(alerts|push)|common\/alerts|public\/sw|web\/notifications|tests\/notifications)/,
    ['notifications'],
    'docs/hosting.md',
  ],
  [
    'workspace',
    /^(web\/|common\/|worker\/|public\/|tests\/(workspace|browser))/,
    ['workspace'],
    'docs/customize.md',
  ],
  ['storage', /^(drizzle\/|scripts\/local)/, ['http', 'setup', 'media'], 'docs/hosting.md'],
  [
    'packaging',
    /^(Dockerfile|compose\.yaml|\.dockerignore|package(-lock)?\.json|tests\/channel|common\/releases|web\/updates|scripts\/(validate-artifact|build|release-scan|channel|verify-version))/,
    ['distribution', 'setup', 'channel'],
    'docs/hosting.md',
  ],
  [
    'contributing',
    /^(\.agents\/|\.github\/|AGENTS\.md|CLAUDE\.md|CONTRIBUTING\.md|scripts\/contribute|tests\/contribut)/,
    ['contribution', 'distribution'],
    'CONTRIBUTING.md',
  ],
  ['docs', /^(docs\/|.*\.md$)/, ['distribution'], 'README.md'],
]
export function planFor(paths, all = false, requested) {
  expect(
    !requested || areas.some(([name]) => name === requested),
    'AREA',
    'Choose an area listed by node scripts/contribute.mjs help.',
  )
  const matches = areas.filter(
    ([name, pattern]) => all || requested === name || paths.some((path) => pattern.test(path)),
  )
  const focusSuites = [...new Set(matches.flatMap(([, , tests]) => tests))].sort()
  const browser =
    all ||
    (!!requested && !['docs', 'contributing'].includes(requested)) ||
    paths.some((path) =>
      /^(common\/|web\/|public\/|server\/|worker\/|drizzle\/|scripts\/(orbit|stdio|build)|tests\/(browser|first-run|discussion-browser|interaction-browser|job-report|jobs-browser)|package(-lock)?\.json)/.test(
        path,
      ),
    )
  const regenerate = paths.some((path) =>
    /^(common\/(layout|workspace|permissions|profile)|worker\/(mcp|actions|editor)|scripts\/document-tools)/.test(
      path,
    ),
  )
  return {
    areas: matches.map(([area]) => area),
    guides: [...new Set(matches.map(([, , , doc]) => doc))],
    focused: focusSuites.length
      ? [
          'npm run build',
          'node --test ' + focusSuites.map((name) => 'tests/' + name + '.test.mjs').join(' '),
        ]
      : [],
    regenerate: regenerate ? 'npm run docs' : null,
    browser,
    manual: [
      ...(matches.some(([key]) => key === 'storage')
        ? ['Verify a clean install and an upgrade from a disposable backup.']
        : []),
      ...(matches.some(([key]) => key === 'packaging')
        ? ['Verify the affected installation paths on a clean copy.']
        : []),
      ...(browser ? ['Review the affected screen at phone width and check keyboard access.'] : []),
      'Review the diff for unrelated work, private material and changes to permissions.',
    ],
  }
}
export function changes(base, directory = root) {
  const git = (...args) => child('git', args, { cwd: directory })
  const inGit = existsSync(join(directory, '.git'))
  if (!inGit) {
    expect(!base, 'NO_GIT', 'A comparison base requires a Git checkout.')
    return { inGit, base: null, paths: [] }
  }
  const read = (...args) => {
    const result = git(...args)
    expect(
      result.status === 0,
      'GIT',
      'Cannot inspect the Git worktree. Check the selected branch or comparison base.',
    )
    return result.stdout
  }
  function defaultBase() {
    const branch = git('symbolic-ref', '--quiet', '--short', 'HEAD').stdout?.trim()
    const stable = !branch || branch === 'main' || /^(release|hotfix)\//.test(branch)
    for (const name of stable ? ['main'] : ['develop', 'main']) {
      const ref = 'refs/remotes/origin/' + name
      if (git('rev-parse', '--verify', '--quiet', ref).status === 0) return ref
    }
    return 'HEAD'
  }
  const ref = base ?? defaultBase()
  expect(
    /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(ref),
    'BASE',
    'Choose a local commit, branch, remote tracking branch or tag.',
  )
  const target = read('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
  const compare = read('merge-base', target, 'HEAD').trim()
  const paths = new Set()
  // Include files even if a working-tree edit cancels out a staged change.
  for (const out of [
    read('diff', '--name-only', '--no-renames', '-z', compare, '--'),
    read('diff', '--name-only', '--no-renames', '-z', '--cached', compare, '--'),
    read('ls-files', '--others', '--exclude-standard', '-z'),
  ]) {
    for (const path of out.split('\0')) if (path) paths.add(path)
  }
  return { inGit, base: compare, paths: [...paths] }
}
function steps({ inGit, base }, browser) {
  const commands = [['npm', 'run', 'check']]
  if (browser) commands.push(['npm', 'run', 'test:browser'])
  if (inGit) {
    commands.push(
      ['git', 'diff', '--check', base, '--'],
      ['git', 'diff', '--cached', '--check'],
      ['node', 'scripts/release-scan.mjs', '--staged'],
    )
  }
  return commands
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [action = 'plan', ...args] = process.argv.slice(2)
  const known = ['plan', 'check', 'help', '--help'].includes(action)
  await command(known ? action : 'unknown', async () => {
    expect(known, 'INVALID_ARGUMENTS', 'Use node scripts/contribute.mjs plan or check.')
    if (['help', '--help'].includes(action))
      return {
        commands: ['plan', 'check'],
        options: ['--all', '--base <ref>', '--area <name>'],
        areas: areas.map(([name]) => name),
        guide: 'CONTRIBUTING.md',
      }
    const opts = flags(args, {
      base: { type: 'string' },
      all: { type: 'boolean' },
      area: { type: 'string' },
    })
    const diff = changes(opts.base)
    const plan = planFor(diff.paths, opts.all || !diff.inGit, opts.area)
    const checks = steps(diff, plan.browser)
    const result = {
      base: diff.base,
      changedFiles: diff.inGit ? diff.paths.length : null,
      ...plan,
      checks: checks.map((c) => c.join(' ')),
    }
    if (action === 'plan') return result
    const executed = []
    for (const [program, ...params] of checks) {
      const outcome = child(program === 'node' ? process.execPath : program, params, {
        timeout: 600000,
      })
      const commandName = [program, ...params].join(' ')
      const success = outcome.status === 0
      executed.push({ command: commandName, passed: success })
      if (!success) {
        process.exitCode = 1
        return {
          ok: false,
          ...result,
          executed,
          error: {
            code: 'CHECK_FAILED',
            message: 'A required check failed. Rerun it locally for diagnostics.',
            next: commandName,
          },
        }
      }
    }
    return { ...result, executed }
  })
}
