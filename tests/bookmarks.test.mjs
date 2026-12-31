import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
test('Private collections sync across reads, preserve legacy flags and do not grant connector access', async (t) => {
  const { login, api, tool, agent, raw } = fixture(t)
  await login()
  const start = () => api('/api/start', { data: {} })
  const { token } = await agent('Researcher', ['read', 'publish', 'organize'])
  const action = (action, data = {}, status = 200) =>
    api('/api/bookmarks', { data: { action, ...data } }, status)
  assert.equal((await raw('/api/bookmarks', { token, data: { action: 'list' } })).status, 403)
  const { id } = await tool(token, 'post_to_orbit', {
    kind: 'note',
    title: 'A short history',
    body: 'Reference material.',
  })
  const read = () => tool(token, 'read_orbit', { id })
  const version = (await read()).post.version
  const patch = (data) => api('/api/posts/' + id, { method: 'PATCH', data })
  const agentSave = (saved) => tool(token, 'set_orbit_marks', { ids: [id], saved })
  const now = await start()
  assert.ok(now.bookmarks.groups.length === 0)
  const list = async () => (await action('list')).bookmarks
  const item = async () => (await list()).items.find((x) => x.id === id)
  const save = async (saved) => patch({ saved })
  await save(true)
  const stamp = (await item()).at
  assert.ok(stamp)
  const first = { id: 'first', title: 'Read later', postId: id }
  await action('create', first)
  await action('create', first)
  await action('create', { id: 'clash', title: '  read   LATER ' }, 409)
  await action('create', { id: 'empty', title: '   ' }, 400)
  await action('create', { id: 'second', title: '분석 노트' })
  await action('rename', { id: 'second', title: 'Read later' }, 409)
  await action('rename', { id: 'second', title: 'See also' })
  const choose = (group, add) => action('membership', { id: group, postId: id, add })
  await choose('second', true)
  await choose('second', true)
  assert.deepEqual((await item()).groups, ['first', 'second'])
  assert.equal((await item()).at, stamp)
  await choose('second', false)
  assert.deepEqual((await item()).groups, ['first'])
  await action('membership', { id: 'unknown', postId: id, add: true }, 409)
  await save(false)
  assert.equal(await item(), undefined)
  await action('restore', { id, groups: ['first', 'gone'], at: stamp })
  assert.equal((await item()).at, stamp)
  assert.deepEqual((await item()).groups, ['first'])
  await action('restore', { id, groups: [] }, 409)
  await action('delete', { id: 'first' })
  assert.deepEqual((await item()).groups, [])
  await choose('second', true)
  await agentSave(false)
  await agentSave(true)
  assert.deepEqual((await item()).groups, [])
  assert.equal((await start()).posts.find((p) => p.id === id).version, version)
  assert.doesNotMatch(JSON.stringify(await read()), /See also|saved_groups|saved_at|Read later/)
})
