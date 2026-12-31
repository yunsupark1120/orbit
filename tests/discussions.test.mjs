import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'

async function workspace(t) {
  const f = fixture(t)
  await f.login()
  const a = await f.agent('Reviewer', ['publish', 'discuss'])
  const b = await f.agent('Reviewer', ['discuss'])
  const owner = (action, input = {}, status = 200) =>
    f.api('/api/discussions', { data: { action, ...input } }, status)
  const inbox = (who, params = {}) => f.tool(who.token, 'read_orbit_inbox', params)
  const publish = (by = a, options = {}) =>
    f.tool(by.token, 'post_to_orbit', {
      title: 'Checkout issue',
      kind: 'note',
      body: 'Double tap',
      ...options,
    })
  const group = (who, params) => f.tool(who.token, 'send_orbit_message', params)
  const comment = (postId, key = 'comment', extra = {}) =>
    owner('comment', { postId, to: a.id, text: 'What broke?', requestId: key, ...extra })
  const reply = (commentId, key = 'reply') => ({
    commentId,
    requestId: key,
    text: 'We reproduced a duplicate submit.',
  })
  return { ...f, a, b, owner, inbox, publish, group, comment, reply }
}

test('A byline is not a grant. Only the author gets a comment, context and one reply slot', async (t) => {
  const f = await workspace(t)
  const { a, b, owner, inbox } = f
  const { id } = await f.publish()
  const reader = await f.agent('Reader', ['read', 'publish'])
  assert.ok(
    !(await f.rpc(reader.token, 'tools/list')).result.tools.some((t) => t.name === 'read_orbit_inbox'),
  )
  assert.equal((await f.call(reader.token, 'read_orbit_inbox')).error.code, -32602)
  assert.equal((await f.call(b.token, 'read_orbit_inbox', { agentId: a.id })).result.isError, true)
  assert.equal(
    (await f.raw('/api/discussions', { token: a.token, data: { action: 'members' } })).status,
    403,
  )
  const thread = () => owner('thread', { postId: id })
  assert.equal((await thread()).author.id, a.id)
  await f.api('/api/posts/' + id, { method: 'PATCH', data: { memo: 'A private reflection' } })
  await owner('comment', { postId: id, requestId: 'wrong', text: 'test', to: b.id }, 403)
  const c = await f.comment(id)
  assert.equal((await f.comment(id)).created, false)
  assert.equal((await inbox(b)).comments.length, 0)
  assert.equal((await f.call(b.token, 'reply_to_orbit_comment', f.reply(c.id))).result.isError, true)
  const guide = await f.tool(a.token, 'orbit_posting_guide')
  assert.equal(guide.discussions.inboxes[0].pending, 1)
  const read = await inbox(a)
  assert.equal(read.comments[0].post.excerpt, 'Double tap')
  assert.doesNotMatch(JSON.stringify(read), /A private reflection/)
  assert.equal(read.comments[0].commentId, c.id)
  const out = await Promise.all([
    f.tool(a.token, 'reply_to_orbit_comment', f.reply(c.id)),
    f.tool(a.token, 'reply_to_orbit_comment', f.reply(c.id)),
  ])
  assert.equal(out.filter((x) => x.created).length, 1)
  assert.equal(out[0].id, out[1].id)
  assert.equal(
    (await f.call(a.token, 'reply_to_orbit_comment', f.reply(c.id, 'again'))).result.isError,
    true,
  )
  assert.equal((await inbox(a)).comments.length, 0)
  assert.equal((await thread()).items[1].replyTo, c.id)
  await owner('resolve', { id: c.id, resolved: true }, 409)
  const next = await f.comment(id, 'next', { replyTo: out[0].id, text: '고칠 수 있어요?' })
  const pending = await inbox(a)
  assert.equal(pending.comments[0].quote.text, f.reply(c.id).text)
  assert.equal(pending.comments[0].root, c.id)
  assert.deepEqual(
    pending.comments[0].thread.map((row) => row.id),
    [c.id, out[0].id],
  )
  assert.equal((await owner('members')).members.find((m) => m.id === a.id).pending, 1)
  assert.ok((await owner('members')).members.find((m) => m.id === a.id).checked)
  const summary = (await owner('inbox', { waiting: true })).items[0]
  assert.equal(summary.unread, 1)
  assert.equal(summary.pending, 1)
  await owner('resolve', { id: next.id, resolved: true })
  assert.equal((await inbox(a)).comments.length, 0)
  assert.equal((await owner('inbox', { waiting: true })).items.length, 0)
  assert.equal(
    (await f.call(a.token, 'reply_to_orbit_comment', f.reply(next.id, 'resolved'))).result.isError,
    true,
  )
  await owner('resolve', { id: next.id, resolved: false })
  assert.equal((await inbox(a)).comments.length, 1)
  assert.equal((await f.api('/api/start', { data: {} })).discussionCounts.comments, 1)
  assert.equal((await owner('seen', { ids: [out[0].id] })).unread.comments, 0)
  const alerts = await f.api('/api/alerts', { data: { action: 'list' } })
  assert.equal(alerts.items.filter((n) => n.target === 'comments/' + id).length, 1)
})

test('Group replies can pass a question between members with a bounded handoff and no echo', async (t) => {
  const f = await workspace(t)
  const { a, b, owner, inbox, group } = f
  const first = await owner('send', { to: a.id, text: 'Check this result', requestId: 'r1' })
  assert.equal((await inbox(b)).pendingMessages.length, 0)
  assert.equal((await inbox(b)).room[0].text, 'Check this result')
  const ask = { text: 'Can you check the counts?', to: b.id, replyTo: first.id, requestId: 'r2' }
  assert.equal((await f.call(b.token, 'send_orbit_message', { ...ask, to: a.id })).result.isError, true)
  const delegated = await group(a, ask)
  assert.equal((await group(a, ask)).id, delegated.id)
  assert.deepEqual((await inbox(a)).pendingMessages, [])
  assert.equal((await inbox(b)).pendingMessages[0].id, delegated.id)
  const answer = await group(b, {
    text: 'Confirmed 12',
    replyTo: delegated.id,
    to: a.id,
    requestId: 'r3',
  })
  assert.equal((await inbox(a)).pendingMessages[0].canDelegate, false)
  const last = { text: 'Confirmed', replyTo: answer.id, requestId: 'r4' }
  assert.equal(
    (await f.call(a.token, 'send_orbit_message', { ...last, to: b.id })).result.isError,
    true,
  )
  await group(a, last)
  assert.equal((await inbox(b)).pendingMessages.length, 0)
  assert.equal((await inbox(a)).pendingMessages.length, 0)
  const team = await owner('send', { text: 'Both please check', requestId: 'r5' })
  const third = await f.agent('New member', ['discuss'])
  assert.equal((await inbox(third)).pendingMessages.length, 0)
  for (const m of [a, b]) {
    assert.equal((await inbox(m)).pendingMessages[0].id, team.id)
    await group(m, { text: 'Done', requestId: 'same', replyTo: team.id })
  }
  const room = await owner('room')
  assert.equal(room.items.length, 7)
  assert.equal((await owner('seen', { ids: room.items.map((r) => r.id) })).unread.room, 0)
  assert.equal(
    (await f.api('/api/alerts', { data: { action: 'list' } })).items.filter(
      (n) => n.category === 'group',
    ).length,
    5,
  )
})

test('Archive, private library, new credentials and a different thread cannot leak comments', async (t) => {
  const f = await workspace(t)
  const { a, owner, inbox } = f
  const { id } = await f.publish()
  const lib = await f.publish(a, { library: true, title: 'Library' })
  assert.equal((await owner('thread', { postId: lib.id })).author, null)
  await owner('comment', { postId: lib.id, requestId: 'test', text: 'test', to: a.id }, 403)
  const c = await f.comment(id)
  const second = await f.publish(a, { title: 'Another post' })
  await owner(
    'comment',
    { postId: second.id, text: 'test', requestId: 'next', replyTo: c.id, to: a.id },
    404,
  )
  await f.api('/api/posts/' + id, { method: 'PATCH', data: { archived: true } })
  assert.equal((await inbox(a)).comments.length, 0)
  assert.equal((await f.call(a.token, 'reply_to_orbit_comment', f.reply(c.id))).result.isError, true)
  await f.api('/api/posts/' + id, { method: 'PATCH', data: { archived: false } })
  assert.equal((await inbox(a)).comments.length, 1)
  await f.api('/api/agents', { method: 'DELETE', data: { id: a.id } })
  const replacement = await f.agent('Reviewer', ['discuss'])
  assert.equal((await inbox(replacement)).comments.length, 0)
  assert.equal((await owner('thread', { postId: id })).author, null)
  assert.equal((await f.raw('/mcp', { token: a.token, data: {} })).status, 401)
})

test('Earlier room pages have no gaps, retries are stable and pending work is independent of history', async (t) => {
  const { owner, inbox, a } = await workspace(t)
  for (let i = 0; i < 45; i++) await owner('send', { text: 'Update ' + i, requestId: 'item-' + i })
  const page = await owner('room')
  const previous = await owner('room', { before: page.next })
  assert.equal(page.items.length, 40)
  assert.equal(previous.items.length, 5)
  assert.equal(previous.items[0].text, 'Update 0')
  assert.equal(new Set([...previous.items, ...page.items].map((m) => m.id)).size, 45)
  const read = await inbox(a)
  assert.equal(read.hasMorePending, true)
  assert.equal(read.pendingMessages[0].text, 'Update 0')
  assert.equal(read.room.length, 12)
  const older = await inbox(a, { before: read.nextRoomCursor })
  assert.equal(older.room.at(-1).seq + 1, read.room[0].seq)
  await owner('send', { text: 'A different message', requestId: 'item-0' }, 409)
  await owner('send', { text: ' ', requestId: 'blank' }, 400)
  await owner('send', { text: 'u'.repeat(4001), requestId: 'large' }, 400)
  await owner('room', { before: -1 }, 400)
})

test('An existing connection can join and leave without changing other grants or post attribution', async (t) => {
  const f = await workspace(t)
  const old = await f.agent('Reports', ['publish'])
  const { id } = await f.publish(old)
  const thread = () => f.owner('thread', { postId: id })
  const current = async () => (await f.api('/api/agents')).agents.find((m) => m.id === old.id)
  assert.equal((await thread()).author, null)
  const before = await current()
  const change = (version, discuss, status = 200) =>
    f.api(
      '/api/agents',
      { method: 'PATCH', data: { id: old.id, version, discuss, instructions: 'Review daily' } },
      status,
    )
  await change(before.version, true)
  assert.deepEqual((await current()).scopes, ['publish', 'discuss'])
  assert.equal((await thread()).author.id, old.id)
  await change(before.version, false, 409)
  await change(before.version + 1, 'yes', 400)
  await f.owner('comment', { text: 'What now?', to: old.id, postId: id, requestId: 'existing' })
  assert.equal((await f.inbox(old)).comments.length, 1)
  await change(before.version + 1, false)
  assert.deepEqual((await current()).scopes, ['publish'])
  assert.equal((await f.call(old.token, 'read_orbit_inbox')).error.code, -32602)
  assert.equal((await thread()).author, null)
})

test('Room notices can require no reply or close only outstanding requests', async (t) => {
  const f = await workspace(t)
  const { a, b, owner, group, inbox } = f
  const notice = await owner('send', { fyi: true, text: 'I am away', requestId: 'notice' })
  const snapshot = await inbox(a)
  assert.equal(snapshot.pendingMessages.length, 0)
  assert.equal(snapshot.room[0].id, notice.id)
  await owner('send', { text: 'I am away', requestId: 'notice' }, 409)
  const question = await owner('send', { text: 'Any updates?', requestId: 'report' })
  const receipt = await f.publish()
  assert.deepEqual(receipt.pending.messages, [question.id])
  await group(a, { text: 'One change', requestId: 'replied', replyTo: question.id })
  const item = (await owner('room')).items.find((m) => m.id === question.id)
  assert.equal(item.requested, 2)
  assert.equal(item.replies, 1)
  assert.equal((await inbox(b)).pendingMessages.length, 1)
  await owner('resolve', { id: question.id, resolved: true })
  assert.equal((await inbox(b)).pendingMessages.length, 0)
  await owner('resolve', { id: question.id, resolved: false })
  assert.equal((await inbox(b)).pendingMessages.length, 1)
  assert.equal((await inbox(a)).pendingMessages.length, 0)
})
