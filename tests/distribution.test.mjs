import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (path) => readFileSync(path, 'utf8')
test('Local documentation links, example JSON and section anchors are usable', () => {
  let count = 0
  for (const dir of [
    root,
    join(root, 'docs'),
    join(root, '.github'),
    ...['orbit-setup', 'orbit-contribute'].map((name) => join(root, '.agents', 'skills', name)),
  ]) {
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.md'))) {
      const path = join(dir, file)
      const content = read(path)
      for (const [tag] of content.matchAll(/<(?:img|source)\s[^>]+>/gi)) {
        if (/^<img/i.test(tag))
          assert.match(tag, /alt="[^"]*\S[^"]*"/, file + ' missing image description')
        for (const [, value] of tag.matchAll(/(?:src|srcset)="([^"]+)"/g)) {
          for (const src of value.split(',')) {
            const target = src.trim().split(/\s+/)[0]
            if (target.startsWith('https://')) continue
            const dest = resolve(dirname(path), target)
            assert.ok(
              dest.startsWith(resolve(root) + sep) && existsSync(dest),
              file + ' missing ' + target,
            )
          }
        }
      }
      for (const [, snippet] of content.matchAll(/```json\s*\n([\s\S]*?)```/g)) JSON.parse(snippet)
      for (const [, link] of content.matchAll(/\]\(([^()\s]+)\)/g)) {
        if (link.startsWith('https://') || link.startsWith('http://localhost:')) continue
        const [target, fragment] = link.split('#')
        const dest = target ? resolve(dirname(path), target) : path
        assert.ok(dest.startsWith(resolve(root) + sep) && existsSync(dest), file + ' missing ' + link)
        if (fragment) {
          const ids = [...read(dest).matchAll(/^#+ (.+)$/gm)].map((m) =>
            m[1]
              .toLowerCase()
              .replace(/[^\p{L}\p{N} -]/gu, '')
              .replaceAll(' ', '-'),
          )
          assert.ok(ids.includes(fragment), file + ' missing section in ' + link)
        }
        count++
      }
    }
  }
  assert.ok(count >= 15)
})
test('Source scanner rejects private configuration, data and credentials without printing values', (t) => {
  const scratch = mkdtempDisposableSync(join(tmpdir(), 'orbit-distribution-'))
  t.after(() => scratch.remove())
  const dir = scratch.path
  const scripts = join(dir, 'scripts')
  mkdirSync(scripts)
  const scan = join(scripts, 'release-scan.mjs')
  copyFileSync(join(root, 'scripts', 'release-scan.mjs'), scan)
  const run = () => spawnSync(process.execPath, [scan], { encoding: 'utf8', cwd: dir })
  writeFileSync(join(dir, 'LICENSE'), 'Test license')
  writeFileSync(join(dir, 'package.json'), '{}')
  assert.equal(run().status, 0)
  const fake = 'orb_' + 'owner_' + 'x'.repeat(43)
  writeFileSync(join(dir, 'README.md'), 'Do not upload ' + fake)
  writeFileSync(join(dir, '.env'), '')
  writeFileSync(join(dir, 'workspace.sqlite'), '')
  const res = run()
  assert.equal(res.status, 1)
  assert.match(res.stderr, /credential in "README.md"/)
  assert.match(res.stderr, /\.env/)
  assert.match(res.stderr, /workspace.sqlite/)
  assert.ok(!res.stderr.includes(fake))
})

test('Each README links to every other language and the same guides and demos', () => {
  const docs = join(root, 'docs')
  const english = join(root, 'README.md')
  const pages = [
    english,
    ...readdirSync(docs)
      .filter((name) => /^README\.[\w-]+\.md$/.test(name))
      .map((name) => join(docs, name)),
  ]
  const destinations = (file) => {
    const links = Array.from(read(file).matchAll(/\]\(([^()\s]+)\)/g), ([, url]) =>
      url.startsWith('https://') ? url : resolve(dirname(file), url),
    )
    const languages = links.filter((url) => pages.includes(url))
    assert.deepEqual(languages.sort(), pages.filter((page) => page !== file).sort(), file)
    return links.filter((url) => !pages.includes(url)).sort()
  }
  const expected = destinations(english)
  for (const file of pages.slice(1)) assert.deepEqual(destinations(file), expected, file)
})
