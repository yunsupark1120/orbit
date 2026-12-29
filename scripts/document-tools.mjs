import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { tools } from '../worker/mcp.js'
import { permissions, toolScopes } from '../common/permissions.js'
const code = (s) => '`' + s + '`'
const join = (arr) => arr.map(code).join(', ') || '—'
const file = new URL('../docs/tools.md', import.meta.url)
assert.deepEqual(tools.map((t) => t.name).sort(), Object.keys(toolScopes).sort())
const rows = tools
  .sort((a, b) => a.name.localeCompare(b.name, 'en'))
  .map((t) => {
    const scopes = toolScopes[t.name]
    assert.ok(scopes.every((s) => Object.hasOwn(permissions, s)))
    return (
      '| ' +
      code(t.name) +
      ' | ' +
      t.title +
      ' | ' +
      join(scopes) +
      ' | ' +
      join(t.inputSchema.required || []) +
      ' |'
    )
  })
const doc = [
  '# Orbit tool reference',
  '',
  'Orbit offers ' +
    tools.length +
    ' tools in total. Your client sees the tools allowed for its connection. Call `tools/list` for the complete input schemas, limits and annotations. The table lists required fields at the top level. Some actions require extra fields or permissions depending on the arguments.',
  '',
  'Start with the [agent setup guide](agents.md). Call `orbit_posting_guide` before writing so you have the current instructions, time zone and enabled tools.',
  '',
  '| Tool | Purpose | Permissions | Required fields |',
  '| --- | --- | --- | --- |',
  ...rows,
  '',
  '## Additional permissions',
  '',
  '- Linking a new post to a project also requires `projects`. Adding or replacing a file, cover or video requires `files`.',
  '- Reading marks, reflections, pins or layout requires `organize` alongside `read`. Editing the dashboard focus list through the task tool also requires `organize`.',
  '- Topic lists and date suggestions in the utilities tool require `read` alongside `organize`.',
  '- Tools that read or update panels work only on reports from the same connection. The owner decides which appear on the dashboard.',
  '- The owner grants question access by connection. Any agent with `questions` and a shared question ID can see its context. Stop sharing in the conversation to close that access.',
  '',
  'Regenerate this table from the tool definitions with `npm run docs`.',
  '',
].join('\n')
if (process.argv.includes('--check'))
  assert.equal(readFileSync(file, 'utf8'), doc, 'Update the reference with npm run docs.')
else writeFileSync(file, doc)
