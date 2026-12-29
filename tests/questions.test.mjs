import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'

const topic = {
  title: 'Launch a handbook',
  body: 'The next step is to invite two reviewers.',
  sources: ['https://example.com/read?token=sensitive&topic=start#private'],
  kind: 'note',
}
test('A question handoff excludes owner reflections, unrelated posts, other questions and query secrets', async (t) => {
  const f = fixture(t)
  await f.login()
  const { token } = await f.agent('Review', ['questions'])
  const { id } = await f.api('/api/posts', { data: topic }, 201)
  await f.api('/api/posts', { data: { title: 'Other', body: 'Unrelated material' } }, 201)
  await f.api('/api/posts/' + id, { method: 'PATCH', data: { memo: 'Owner observation' } })
  const path = '/api/posts/' + id + '/questions'
  await f.api(path, { data: { prompt: 'Unshared turn' } }, 201)
  const question = await f.api(path, { data: { prompt: 'What is the next step?' } }, 201)
  assert.equal(question.message.engine, 'source')
  const questionId = question.message.id
  const read = () => f.call(token, 'read_orbit_question', { questionId })
  assert.equal((await read()).result.isError, true)
  const share = (shared) => f.api('/api/questions/' + questionId + '/share', { data: { shared } })
  await share(true)
  const result = await f.tool(token, 'read_orbit_question', { questionId })
  assert.doesNotMatch(
    JSON.stringify(result),
    /Owner observation|sensitive|Unrelated material|Unshared turn|#private/,
  )
  assert.equal(result.post.title, topic.title)
  assert.equal(result.history.length, 0)
  const reply = {
    questionId,
    answer: 'Invite two reviewers.',
    sources: ['https://example.org/handbook'],
  }
  assert.equal((await f.tool(token, 'reply_to_orbit', reply)).created, true)
  assert.equal((await f.tool(token, 'reply_to_orbit', reply)).created, false)
  assert.equal(
    (await f.call(token, 'reply_to_orbit', { ...reply, answer: 'Changed' })).result.isError,
    true,
  )
  await share(false)
  assert.equal((await read()).result.isError, true)
  assert.equal((await f.api(path)).messages.at(-1).answer, reply.answer)
  await f.api(path, { method: 'DELETE', data: { lastId: questionId } })
  assert.deepEqual((await f.api(path)).messages, [])
})
test('No outgoing model calls by default, even if an agent asks', async (t) => {
  const f = fixture(t)
  await f.login()
  const { id } = await f.api('/api/posts', { data: topic }, 201)
  const path = '/api/posts/' + id + '/questions'
  await f.api(path, { data: { prompt: 'What?', mode: 'ai', model: 'disabled', confirm: true } }, 503)
  const { token } = await f.agent('Reporter', ['questions'])
  assert.equal((await f.raw(path, { token, data: { prompt: 'Question' } })).status, 403)
})
test('Configured models require explicit approval and a strict request count, including concurrent calls', async (t) => {
  const endpoint = 'https://example.org/v1/chat/completions'
  const f = fixture(t, {
    ORBIT_AI_URL: endpoint,
    ORBIT_AI_MODELS: 'example,small',
    ORBIT_AI_DAILY_REQUESTS: '1',
    ORBIT_AI_TOKEN: 'test-value',
  })
  await f.login()
  const state = await f.api('/api/start', { data: {} })
  assert.deepEqual(state.assistant.models, ['example', 'small'])
  assert.ok(!JSON.stringify(state).includes('test-value'))
  const { id } = await f.api('/api/posts', { data: topic }, 201)
  const path = '/api/posts/' + id + '/questions'
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    sent.push({ url, o })
    return Response.json({
      choices: [{ message: { content: 'A model reply' } }],
      usage: { total_tokens: 20 },
    })
  })
  const input = { prompt: 'Summarize this', mode: 'ai', model: 'small', requestId: 'a', confirm: true }
  await f.api(path, { data: { ...input, confirm: false } }, 400)
  await f.api(path, { data: { ...input, model: 'unknown' } }, 400)
  assert.equal(sent.length, 0)
  await Promise.all(
    ['a', 'a', 'b'].map((requestId) => f.api(path, { data: { ...input, requestId } }, 201)),
  )
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, endpoint)
  assert.equal(sent[0].o.redirect, 'error')
  assert.equal(sent[0].o.headers.authorization, 'Bearer test-value')
  assert.doesNotMatch(sent[0].o.body, /sensitive|#private|test-value/)
  const messages = (await f.api(path)).messages
  assert.equal(messages.length, 2)
  assert.equal(messages.filter((m) => m.answer === 'A model reply').length, 1)
  assert.equal(messages.filter((m) => m.error.includes('limit reached')).length, 1)
})
