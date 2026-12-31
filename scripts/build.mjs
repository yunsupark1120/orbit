import { checkVersions } from './verify-version.mjs'
import { build } from 'esbuild'
import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { extname, join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 12)
export async function buildOrbit({ dev = false } = {}) {
  checkVersions()
  const files = {}
  const add = (name, type, buf) => {
    // Preserve UTF-8 assets verbatim so the hosted bundle can compress the
    // shared CSS/JS vocabulary. Binary media stays seekable via base64 ranges.
    const plain = type.startsWith('text/') || type === 'application/manifest+json'
    files[name] = [type, buf.length, buf.toString(plain ? 'utf8' : 'base64'), plain]
  }
  const publicFiles = await readdir('public', { recursive: true, withFileTypes: true })
  const types = {
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.txt': 'text/plain; charset=utf-8',
  }
  for (const f of publicFiles) {
    if (
      !f.isFile() ||
      !types[extname(f.name)] ||
      !/^(?:icon[.]svg|manifest[.]webmanifest|notices[.]txt|orbit-.*[.]png|apple-touch-icon[.]png|favicon[.]png|(?:glass|dawn|steps|agent)[.]svg)$/.test(
        f.name,
      )
    )
      continue
    const path = join(f.parentPath, f.name)
    add(
      '/' + relative('public', path).split(sep).join('/'),
      types[extname(f.name)],
      await readFile(path),
    )
  }
  add('/sw.js', 'text/javascript; charset=utf-8', await readFile('public/sw.js'))
  const manifest = JSON.parse(await readFile('public/manifest.webmanifest', 'utf-8'))
  for (const icon of manifest.icons) {
    if (files[icon.src]?.[0] !== 'image/png') throw new Error('Missing launcher icon ' + icon.src)
  }
  for (const [id, name] of [
    ['sans', 'dm-sans'],
    ['serif', 'newsreader'],
  ]) {
    add(
      '/fonts/' + id + '.woff2',
      'font/woff2',
      await readFile(
        'node_modules/@fontsource-variable/' + name + '/files/' + name + '-latin-wght-normal.woff2',
      ),
    )
  }
  const res = await build({
    entryPoints: ['web/main.jsx', 'web/styles.css'],
    bundle: true,
    jsx: 'automatic',
    format: 'esm',
    platform: 'browser',
    minify: true,
    external: ['/fonts/*', '/covers/*'],
    outdir: 'assets',
    target: 'es2021',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  let page = await readFile('web/index.html', 'utf-8')
  for (const file of res.outputFiles) {
    const buf = Buffer.from(file.contents)
    const style = file.path.endsWith('.css')
    const path = '/assets/' + digest(buf) + (style ? '.css' : '.js')
    add(path, style ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', buf)
    page = page.replace(style ? 'STYLE_PATH' : 'SCRIPT_PATH', path)
  }
  add('/', 'text/html; charset=utf-8', Buffer.from(page))
  const worker = await build({
    entryPoints: ['worker/index.js'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false,
    minify: true,
    target: 'es2022',
    plugins: [
      {
        name: 'orbit-content',
        setup(b) {
          b.onResolve({ filter: /^orbit:bundle$/ }, () => ({
            path: 'orbit:bundle',
            namespace: 'internal',
          }))
          b.onLoad({ filter: /.*/, namespace: 'internal' }, () => ({
            contents: 'export const files=' + JSON.stringify(files),
          }))
        },
      },
    ],
  })
  const src = Buffer.from(worker.outputFiles[0].contents)
  if (dev) return src
  await mkdir('dist/server', { recursive: true })
  await writeFile('dist/server/index.js', src)
  await cp('drizzle', 'dist/drizzle', { recursive: true })
  const metadata = JSON.parse(await readFile('package.json', 'utf8'))
  await writeFile('dist/server/version', metadata.version + '\n')
  console.log('Orbit Worker built', src.length, 'bytes,', gzipSync(src).length, 'gzip bytes.')
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await buildOrbit()
