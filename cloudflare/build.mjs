import { buildOrbit } from '../scripts/build.mjs'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
await buildOrbit()
const migrations = readdirSync('drizzle')
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => [f, readFileSync('drizzle/' + f, 'utf8')])
writeFileSync('dist/schema.js', 'export default ' + JSON.stringify(migrations))
