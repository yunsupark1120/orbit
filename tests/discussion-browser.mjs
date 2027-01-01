import { checkInteractions } from './interaction-browser.mjs'
import { checkJobs } from './jobs-browser.mjs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server/start.mjs'
import { configuration } from '../server/config.mjs'
import { localEnv } from '../scripts/local.mjs'
import { rotateOwner, issueAgent } from '../server/auth.mjs'
import metadata from '../package.json' with { type: 'json' }

// Exercise the installed browser bundle and actual MCP surface against
// isolated records. No production credentials or model calls are needed.
export async function checkDiscussions(browser, inspect = async () => {}) {
  const backend = localEnv()
  const cfg = configuration({})
  const key = rotateOwner(backend.sql)
  const server = serve(cfg, backend)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cfg.origin = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    timezoneId: 'UTC',
  })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const input = (name) => page.getByLabel(name, { exact: true })
  const link = (name) => page.locator('.msg-tabs').getByRole('link', { name, exact: true })
  const agent = (name) => issueAgent(backend.sql, { name, scopes: ['discuss', 'publish'] })
  const editor = agent('Editor'),
    reviewer = agent('Reviewer')
  const call = async (who, name, args = {}) => {
    const res = await fetch(cfg.origin + '/mcp', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + who.token, 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'tools/call',
        id: 1,
        params: { name, arguments: args },
      }),
    })
    const response = await res.json()
    assert.equal(
      response.result?.isError,
      false,
      JSON.stringify(response.result?.content).slice(0, 160),
    )
    return response.result.structuredContent
  }
  const fit = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 390, 768, 1240]) {
      await page.setViewportSize({ width, height: 844 })
      const sizes = await page.evaluate(() => {
        const send = document.querySelector('.msg-type .primary')?.getBoundingClientRect()
        const mobile = document.querySelector('.mobile-nav')?.getBoundingClientRect()
        const header = document.querySelector('.mobile-head')
        return {
          scroll: document.documentElement.scrollWidth,
          visible:
            !send ||
            send.bottom <=
              (document.querySelector('.sheet-comments[open]')
                ? innerHeight
                : mobile?.top || innerHeight),
          header: header.scrollWidth <= header.clientWidth + 1,
        }
      })
      assert.ok(
        sizes.scroll <= width + 1 && sizes.visible && sizes.header,
        name + ' at ' + width + ' ' + JSON.stringify(sizes),
      )
      await inspect(page, name + '-' + width)
    }
    await page.setViewportSize({ width: 390, height: 844 })
  }
  try {
    const post = await call(editor, 'post_to_orbit', {
      kind: 'note',
      title: 'A shorter first-run guide',
      summary: 'Testers had trouble finding the first step.',
      body: 'Three people started the guide. Two skipped the example.',
    })
    await page.goto(cfg.origin)
    await input('Owner key').fill(key)
    await btn('Open Orbit').click()
    await page.locator('.release-strip button').first().click()
    assert.ok((await page.locator('.version-meta').first().innerText()).includes(metadata.version))
    await fit('updates')
    await btn('Set up replies').click()
    await page.locator('.agent-setup').waitFor()
    await fit('agent-setup')
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.testCopy = text
          },
        },
      })
    })
    await btn('Copy setup for Editor').focus()
    await page.keyboard.press('Enter')
    await page.locator('.msg-member [role="status"]').waitFor()
    const setupText = await page.evaluate(() => window.testCopy)
    assert.ok(
      setupText.includes(editor.id) &&
        !setupText.includes(editor.token) &&
        !setupText.includes(reviewer.id),
    )
    assert.match(setupText, /pendingOnly true/)
    assert.match(setupText, /reply_to_orbit_comment/)
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw Error('No permission')
      }
      document.execCommand = undefined
    })
    await btn('Copy setup for Reviewer').click()
    assert.equal(await page.locator('body > textarea').count(), 0)
    const manual = input('Setup message for Reviewer')
    await manual.waitFor()
    assert.ok((await manual.inputValue()).includes(reviewer.id))
    assert.ok(
      await manual.evaluate(
        (el) =>
          document.activeElement === el &&
          el.selectionStart === 0 &&
          el.selectionEnd === el.value.length,
      ),
    )
    assert.equal(backend.sql.prepare('select count(*) n from orbit_messages').get().n, 0)
    await fit('manual-setup')
    await page.goto(cfg.origin + '/#messages')
    await input('Group message').waitFor()
    await fit('empty')
    await input('Who should reply').selectOption(editor.id)
    await input('Group message').fill('What should we fix before publishing?')
    await input('Group message').press('Control+Enter')
    await page.getByText('What should we fix before publishing?', { exact: true }).waitFor()
    const request = (await call(editor, 'read_orbit_inbox')).pendingMessages[0]
    const handoff = await call(editor, 'send_orbit_message', {
      requestId: 'first',
      replyTo: request.id,
      to: reviewer.id,
      text: 'I moved the example above setup. Can you test the new order?',
    })
    await call(reviewer, 'send_orbit_message', {
      requestId: 'last',
      replyTo: handoff.id,
      text: 'I tried it on a phone. The example fits, but the install link still needs a clearer label.',
    })
    await btn('Refresh messages').click()
    await page.getByText(/I tried it on a phone/).waitFor()
    assert.equal(await page.locator('.msg-body').count(), 3)
    await fit('room')
    await page.locator('.msg-actions button').last().click()
    assert.equal(await input('Who should reply').inputValue(), reviewer.id)
    await input('Group message').fill('Please show me the label.')
    await link('Agents').click()
    await page.locator('.msg-member-status').first().waitFor()
    assert.match(await page.locator('.msg-members').innerText(), /Last checked/)
    await fit('members')
    await link('Group chat').click()
    assert.equal(await input('Group message').inputValue(), 'Please show me the label.')
    await page.goto(cfg.origin + '/#feed')
    await checkInteractions(page, fit, post.id)
    await page.goto(cfg.origin + '/#feed')
    await btn('Comments').click()
    await input('Comment').fill('Keep this draft')
    await page.goBack()
    await page.locator('.sheet-comments').waitFor({ state: 'detached' })
    assert.equal(new URL(page.url()).hash, '#feed')
    await page.locator('.post .comment-preview').click()
    assert.equal(await input('Comment').inputValue(), 'Keep this draft')
    await input('Comment').fill('Which step did people miss?')
    await btn('Send').click()
    await btn('Resolve').waitFor()
    const comment = (await call(editor, 'read_orbit_inbox')).comments[0]
    assert.equal(comment.postId, post.id)
    await call(editor, 'reply_to_orbit_comment', {
      requestId: 'one',
      commentId: comment.id,
      text: 'Two readers went straight to setup. They missed the example showing what an update looks like.',
    })
    await btn('Refresh messages').click()
    await page.locator('.msg-nested').waitFor()
    await btn('Hide replies').click()
    assert.equal(await page.locator('.msg-nested').count(), 0)
    await btn('View 1 reply').click()
    await page.locator('.msg-nested').waitFor()
    await page.locator('.msg-nested .msg-actions button').click()
    await input('Comment').fill('Where should we put the example?')
    await btn('Send').click()
    await btn('Resolve').waitFor()
    await fit('thread')
    await btn('Inbox').click()
    await btn('Waiting for reply').click()
    await page.locator('.msg-summary').waitFor()
    await fit('comments')
    await page.locator('.msg-summary').click()
    await btn('Resolve').click()
    await btn('Reopen').waitFor()
    await page.reload()
    await btn('Reopen').waitFor()
    assert.equal((await call(editor, 'read_orbit_inbox')).comments.length, 0)
    await page.goto(cfg.origin + '/#dashboard')
    await page.locator('.dash-heading').waitFor()
    assert.equal(await page.locator('.release-strip').count(), 0)
    await page.locator('.mobile-head [aria-label="Settings"]').click()
    await btn('What’s new').click()
    await page.locator('.version-log').waitFor()
    await checkJobs({ page, call, editor, fit, btn, input, cfg })
    // A sync can show what was published without creating a reply.
    await call(editor, 'post_to_orbit', {
      kind: 'note',
      title: 'Launch checklist',
      summary: 'ORCHARD is ready for a final test on a phone.',
    })
    await call(reviewer, 'post_to_orbit', {
      kind: 'note',
      title: 'Mobile review',
      summary: 'I checked the ORCHARD sign-in page on two screens.',
    })
    await page.goto(cfg.origin + '/#messages')
    await input('Who should reply').selectOption('')
    const cancel = btn('Cancel reply')
    if (await cancel.isVisible()) await cancel.click()
    await input('Group message').fill(
      'Could you synchronize what you are working on and share anything important with each other?',
    )
    await btn('Send').click()
    await page.locator('.work-topic').waitFor()
    assert.match(await page.locator('.work-topic').innerText(), /ORCHARD/)
    assert.equal(await page.locator('.work-source').count(), 2)
    await fit('sync')
    await page.locator('.delivery-toggle').click()
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.testCopy = text
          },
        },
      })
    })
    await btn('Copy check-in for Reviewer').click()
    const prompt = await page.evaluate(() => window.testCopy)
    const pendingId = await page.locator('.msg-row:has(.msg-delivery)').getAttribute('data-message')
    assert.ok(prompt.includes(JSON.stringify({ focusId: pendingId })))
    assert.ok(prompt.includes(JSON.stringify({ replyTo: pendingId })))
    assert.doesNotMatch(prompt, /synchronize|ORCHARD|agentId/)
    await btn('Copy check-in for Editor').click()
    assert.equal(await page.locator('.delivery-manual').count(), 1)
    assert.match(await page.locator('.delivery-manual').innerText(), /Editor/)
    await fit('delivery')
    assert.equal(
      (await call(reviewer, 'read_orbit_inbox', { focusId: pendingId })).pendingMessages[0].id,
      pendingId,
    )
    await btn('Refresh messages').click()
    await page
      .locator('.delivery-member')
      .getByText(/Fetched/)
      .waitFor()
    await page.locator('.work-toggle').click()
    await page
      .getByText(/ready for a final test/)
      .first()
      .waitFor()
    await fit('reports')
    await page.locator('.work-source button').first().click()
    await page.locator('dialog').waitFor()
    await page.keyboard.press('Escape')
    await btn('Resolve').click()
    await btn('Reopen').waitFor()
    assert.equal(await page.locator('.msg-delivery').count(), 0)
    assert.deepEqual(errors, [])
    console.log('Version history, group chat, nested replies, drafts, inbox and narrow screens passed.')
  } finally {
    await page.close()
    server.close()
    backend.close()
  }
}
