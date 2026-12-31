import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { tools } from '../worker/mcp.js'
import { permissions, toolScopes } from '../common/permissions.js'
import { layouts, MODULES } from '../common/layout.js'
import { accents } from '../common/profile.js'
import { profileLimits, optionalText } from '../common/workspace.js'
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
  '- `discuss` includes the shared room history and comments on posts from this connection. See [inbox examples](discussions.md#tool-examples) for routing and retries.',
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

const textProps = Object.fromEntries(
  Object.entries(profileLimits).map(([field, maxLength]) => [
    field,
    {
      type: 'string',
      maxLength,
      ...(optionalText.includes(field) ? {} : { minLength: 1, pattern: '\\S' }),
    },
  ]),
)
textProps.timeZone.description = 'An IANA time zone recognized by the server, such as UTC.'
textProps.language.description = 'The preferred language for agent writing.'
const moduleList = { type: 'array', uniqueItems: true, items: { enum: Object.keys(MODULES) } }
const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Orbit first-run preferences',
  description:
    'Preferences for a new workspace. Agent instructions can be read by every approved connection. Never include credentials.',
  type: 'object',
  additionalProperties: false,
  properties: {
    schemaVersion: { const: 1 },
    profile: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ...textProps,
        accent: { enum: Object.keys(accents) },
        topics: {
          type: 'array',
          maxItems: 20,
          items: { type: 'string', minLength: 1, maxLength: 36, pattern: '\\S' },
        },
      },
    },
    layout: {
      oneOf: [
        { enum: Object.keys(layouts) },
        {
          type: 'object',
          required: ['dashboard', 'feed'],
          additionalProperties: false,
          properties: { dashboard: moduleList, feed: moduleList },
        },
      ],
    },
  },
}
const setupFile = new URL('../docs/setup.schema.json', import.meta.url)
const asJson = JSON.stringify(schema, null, 2) + '\n'
if (process.argv.includes('--check'))
  assert.equal(
    readFileSync(setupFile, 'utf8'),
    asJson,
    'Regenerate the setup schema with npm run docs.',
  )
else writeFileSync(setupFile, asJson)
