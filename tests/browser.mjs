// End-to-end tests only ever point at an ephemeral in-memory local workspace.
import { checkOwnerSetup } from './first-run.mjs'
import { checkDiscussions } from './discussion-browser.mjs'
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { serve } from '../server/start.mjs'
import { configuration } from '../server/config.mjs'
import { localEnv } from '../scripts/local.mjs'
import { rotateOwner, issueAgent, random, digest } from '../server/auth.mjs'

const cfg = configuration({})
const backend = localEnv()
const secret = rotateOwner(backend.sql)
const server = serve(cfg, backend)
const path = process.env.CHROMIUM_PATH || '/usr/bin/chromium'
const screenshots = process.argv.includes('--screenshots')
const browser = await chromium.launch({ executablePath: path })
try {
  await checkOwnerSetup(browser)
  await checkDiscussions(browser)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cfg.origin = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({
    viewport: { width: 390, height: 840 },
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 110))
  })
  page.setDefaultTimeout(6000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const text = (value) => page.getByText(value, { exact: true }).first()
  const input = (label) => page.getByLabel(label, { exact: true })
  const go = async (hash) => {
    await page.goto(cfg.origin + '/#' + hash)
    await page.reload()
    await page.locator('#main').waitFor()
  }
  const fit = async () => {
    await page.evaluate(() => document.fonts.ready)
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Horizontal overflow on ' + new URL(page.url()).hash,
    )
  }
  const shot = async (name) => {
    if (!screenshots) return
    await mkdir('docs/images', { recursive: true })
    await page.mouse.move(1, 1)
    await page.screenshot({ path: 'docs/images/' + name + '.png', animations: 'disabled' })
  }
  await page.goto(cfg.origin)
  await input('Owner key').fill(secret)
  await button('Open Orbit').click()
  await button('Connect an agent').waitFor()
  await fit()
  assert.match(await page.locator('.welcome p').innerText(), /private inbox/)
  assert.equal(await page.locator('.welcome-actions button').first().innerText(), 'Connect an agent')
  console.log('Mobile sign-in and first run passed.')
  await button('Personalize').click()
  await input('App name').fill('Field notes')
  await input('Writing language').fill('English')
  await input('Briefing title').fill('Morning update')
  await input('Video instructions (optional)').fill('Introduce the characters first.')
  await button('ocean accent').click()
  await button('Save workspace').click()
  await text('Welcome to Field notes').waitFor()
  await page.reload()
  await text('Welcome to Field notes').waitFor()
  assert.equal(
    await page.evaluate(() => document.documentElement.style.getPropertyValue('--purple')),
    '#056aab',
  )
  await button('Connect an agent').click()
  await button('Create agent token').click()
  await input('Author name').fill('Librarian')
  await button('Briefing writer').click()
  await button('Create token').click()
  await input('Token').waitFor()
  const token = await input('Token').inputValue()
  assert.ok(token.startsWith('orb_agent_'))
  await button('Done').click()
  await button('Add instructions').click()
  await input('Instructions for Librarian').fill('Choose a book for the group.')
  await button('Save instructions').click()
  await button('Edit instructions').waitFor()
  const tool = async (token, name, args = {}) => {
    const response = await fetch(cfg.origin + '/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    })
    assert.equal(response.status, 200)
    const res = await response.json()
    assert.equal(res.result?.isError, false, name + ' ' + res.result?.content[0].text.slice(0, 140))
    return res.result.structuredContent
  }
  const writingGuide = await tool(token, 'orbit_posting_guide')
  assert.match(writingGuide.connectionInstructions, /Choose a book/)
  assert.match(writingGuide.shorts, /Introduce the characters first/)
  await button('Revoke Librarian').click()
  await button('Revoke access').click()
  await text('Once an agent connects, you’ll see its permissions and last activity here.').waitFor()
  await fit()
  console.log('Workspace settings, token issuance, private instructions and revocation passed.')
  await go('dashboard')
  await button('Personalize').click()
  await input('App name').fill('Orbit')
  await button('violet accent').click()
  await button('Save workspace').click()
  await text('Welcome to Orbit').waitFor()
  await button('Write a note').click()
  await page.getByPlaceholder('Give it a headline').fill('A reading list for spring')
  await page
    .getByPlaceholder('What’s worth remembering?')
    .fill('Start with a short essay. Take turns leading the discussion.')
  await page.locator('dialog button[type=submit]').click()
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await go('feed')
  await text('A reading list for spring').waitFor()
  await fit()
  console.log('Mobile composition and feed passed.')
  const writer = issueAgent(backend.sql, {
    name: 'Book club',
    scopes: ['publish', 'read', 'projects', 'panels', 'usage', 'questions'],
  }).token
  const send = (name, args) => tool(writer, name, args)
  const clock = screenshots ? Date.parse('2025-04-14T09:00:00Z') : Date.now()
  if (screenshots) await page.clock.setFixedTime(new Date(clock))
  const today = new Date(clock).toISOString().slice(0, 10)
  const days = (n) => new Date(clock + n * 86400000).toISOString().slice(0, 10)
  const project = (
    await send('create_orbit_project', {
      title: 'Community library',
      requestId: 'library',
      icon: 'book',
      color: 'blue',
      tasks: [
        { title: 'Choose the spring collection', done: true },
        { title: 'Review two new submissions' },
        { title: 'Prepare the reading list' },
      ],
    })
  ).project
  await send('record_orbit_handoff', {
    requestId: 'editors',
    projectId: project.id,
    summary: 'Two new submissions are ready.',
    next: 'Which essay should open the collection?',
    needsOwner: true,
  })
  await send('add_orbit_dday', {
    title: 'Book club meeting',
    day: days(3),
    clock: '17:30',
    requestId: 'meeting',
  })
  await send('add_orbit_dday', {
    title: 'Publish reading list',
    day: days(8),
    requestId: 'list',
    projectId: project.id,
  })
  await send('report_orbit_panel', {
    key: 'queue',
    title: 'Reading queue',
    summary: 'The group picked two short essays for the next discussion.',
    observedAt: new Date(clock).toISOString(),
    rows: [
      { label: 'On the list', value: '8 titles' },
      { label: 'Pages left this week', value: '24' },
    ],
  })
  const briefing = await send('post_to_orbit', {
    kind: 'briefing',
    date: today,
    title: 'Two essays for your next meeting',
    summary: 'The reading list is ready. Choose which essay to discuss first.',
    body: 'Start by comparing the introductions. Ask which point of view changes the story.',
    cover: 'dawn',
    cards: [
      { title: 'Before you meet', text: 'Bring one passage to share.' },
      { title: 'During the discussion', text: 'Invite a different reader to open each round.' },
    ],
  })
  await go('dashboard')
  await text('Reading queue').waitFor()
  await fit()
  console.log('Mobile dashboard with agent data passed.')
  for (const [w, h] of [
    [1440, 940],
    [1024, 768],
    [768, 900],
    [360, 780],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    for (const screen of [
      'dashboard',
      'feed',
      'feed/unread',
      'agents',
      'usage',
      'library',
      'projects',
      'shorts',
      'watch',
      'dates',
      'notifications/settings',
      'storage',
      'briefings',
      'saved',
      'project/' + project.id,
    ]) {
      await go(screen)
      await fit()
      assert.ok((await page.locator('#main').innerText()).trim().length > 0, screen)
      assert.deepEqual(errors, [])
    }
    if (w === 1440) {
      await go('dashboard')
      await text('Reading queue').waitFor()
      await shot('dashboard')
    }
    console.log('Checked routes at ' + w + 'px.')
  }
  await go('dashboard')
  await button('Customize').click()
  const select = page.getByRole('combobox', { name: 'Starter layout' })
  await select.selectOption('reports')
  await fit()
  await button('Undo changes').click()
  assert.equal(await select.inputValue(), 'default')
  await select.selectOption('focus')
  await button('Save layout').click()
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await go('dashboard')
  await button('Customize').click()
  assert.equal(await select.inputValue(), 'focus')
  await select.selectOption('default')
  await button('Save layout').click()
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await text('Reading queue').waitFor()
  console.log('Starter layouts, undo, persistence and reset passed.')
  await go('ask/' + briefing.id)
  await input('Question about this post').fill('What should I bring?')
  await button('Send question').click()
  await text('From your material').waitFor()
  await fit()
  await page.keyboard.press('Escape')
  await go('agents')
  await button('Hide Reading queue').click()
  await button('Show Reading queue').waitFor()
  await go('dashboard')
  assert.equal(await text('Reading queue').count(), 0)
  await go('feed')
  await button('Unread').focus()
  await page.keyboard.press('Enter')
  await page.locator('.inbox-open').first().waitFor()
  assert.ok(await button('Unread').evaluate((el) => el === document.activeElement))
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 780 })
    await fit()
    assert.ok(await page.locator('.feed-head .tabs').evaluate((el) => el.scrollWidth <= el.clientWidth))
    assert.ok(
      await page
        .locator('.inbox-actions button')
        .evaluateAll((buttons) => buttons.every((b) => b.getBoundingClientRect().height >= 44)),
    )
  }
  const rows = page.locator('.inbox-open')
  assert.equal(await rows.count(), 2)
  const latest = await rows.first().getAttribute('aria-label')
  await button('Newest first').click()
  assert.notEqual(await rows.first().getAttribute('aria-label'), latest)
  await button('Oldest first').click()
  await rows.first().focus()
  await page.keyboard.press('ArrowDown')
  assert.ok(await rows.nth(1).evaluate((el) => document.activeElement === el))
  await input('Filter by author').selectOption({ label: 'Book club' })
  assert.equal(await rows.count(), 1)
  await button('Filter feed').click()
  await page.locator('.filter-menu').getByRole('button', { name: 'Notes' }).click()
  await text('No unread posts match').waitFor()
  await button('Clear filters').click()
  assert.equal(await rows.count(), 2)
  await input('Filter by author').selectOption({ label: 'Book club' })
  await page.locator('.inbox-actions').getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('.inbox-actions button[aria-pressed=true]').waitFor()
  await button('Mark read').focus()
  await page.keyboard.press('Enter')
  await button('Undo').waitFor()
  assert.equal(await page.locator('.save-feedback').count(), 0)
  await text('No unread posts match').waitFor()
  await page.waitForFunction(() => document.activeElement?.matches('.inbox-undo button'))
  await button('Undo').click()
  await rows.first().waitFor()
  await button('Add task').click()
  const task = page.locator('dialog input').first()
  assert.equal(await task.inputValue(), 'Two essays for your next meeting')
  await task.fill('Decide which essay to discuss first')
  await page.locator('dialog [type=submit]').click()
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await button('Add task').click()
  await task.fill('Decide which essay to discuss first')
  assert.ok(await page.locator('dialog [type=submit]').isDisabled())
  await page.keyboard.press('Escape')
  await page.reload()
  await page.locator('.inbox-actions button[aria-pressed=true]').waitFor()
  assert.equal(await rows.count(), 2)
  await rows.first().click()
  await page.locator('dialog.reader').waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.inbox-open').length === 1)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.activeElement?.matches('.inbox-open'))
  await go('project/' + project.id)
  await text('Decide which essay to discuss first').waitFor()
  await text('Two essays for your next meeting').waitFor()
  await go('feed')
  await page.locator('article .post-menu > button').first().click()
  await page.locator('.post-menu').getByRole('button', { name: 'Add task' }).click()
  await page.locator('dialog select').selectOption('@new')
  await page.locator('dialog input').last().fill('Reading notes')
  await page.locator('dialog [type=submit]').click()
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await go('projects')
  await text('Reading notes').waitFor()
  console.log(
    'Unread queue, filtering, keyboard navigation, undo, save and linked project tasks passed.',
  )
  await go('notifications/settings')
  const shortAlerts = page.getByRole('switch', { name: 'Shorts', exact: true })
  await shortAlerts.waitFor()
  const beforeSave = await shortAlerts.getAttribute('aria-checked')
  const saveStarted = Promise.withResolvers()
  const resumeSave = Promise.withResolvers()
  const delaySave = async (route) => {
    if (route.request().postDataJSON()?.action === 'save') {
      saveStarted.resolve()
      await resumeSave.promise
    }
    await route.continue()
  }
  await page.route('**/api/alerts', delaySave)
  try {
    const saving = page.waitForRequest(
      (r) => r.url().endsWith('/api/alerts') && r.postDataJSON()?.action === 'save',
    )
    await shortAlerts.click()
    await saving
    await saveStarted.promise
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  } finally {
    resumeSave.resolve()
  }
  await page.waitForFunction(
    () => !document.querySelector('[role=switch][aria-label="Shorts"]').disabled,
  )
  await page.unroute('**/api/alerts', delaySave)
  assert.notEqual(await shortAlerts.getAttribute('aria-checked'), beforeSave)
  await page.reload()
  assert.notEqual(await shortAlerts.getAttribute('aria-checked'), beforeSave)
  console.log('Notification refresh during a preference save passed.')
  await go('dashboard')
  await button('Settings').click()
  assert.match(
    await page.locator('.build-version').innerText(),
    /^(Development build|Stable release) · v[0-9]/,
  )
  await page.getByRole('button', { name: /Sign out/ }).click()
  await input('Owner key').waitFor()
  assert.deepEqual(errors, [])
  console.log('Question, panel visibility and logout passed.')

  // Exercise a fresh login, a cross-origin callback and PKCE without a hosted provider.
  const callback = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('Connected')
  })
  try {
    callback.listen(0, '127.0.0.1')
    await once(callback, 'listening')
    const redirect_uri = 'http://localhost:' + callback.address().port + '/callback'
    const registered = await fetch(cfg.origin + '/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Guest writer',
        redirect_uris: [redirect_uri],
        token_endpoint_auth_method: 'none',
      }),
    })
    assert.equal(registered.status, 201)
    const { client_id } = await registered.json()
    const verifier = random(),
      state = random(),
      resource = cfg.origin + '/mcp'
    const url =
      cfg.origin +
      '/oauth/authorize?' +
      new URLSearchParams({
        client_id,
        redirect_uri,
        response_type: 'code',
        state,
        resource,
        code_challenge_method: 'S256',
        code_challenge: digest(verifier),
        scope: 'orbit offline_access',
      })
    await page.goto(url)
    await input('Owner key').fill(secret)
    await button('Open Orbit').click()
    await page.getByRole('checkbox', { name: /Read posts/ }).uncheck()
    await button('Allow selected access').click()
    await page.waitForURL(redirect_uri + '?**')
    const result = new URL(page.url()).searchParams
    assert.equal(result.get('state'), state)
    assert.equal(result.get('iss'), cfg.origin)
    const exchange = await fetch(cfg.origin + '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id,
        redirect_uri,
        code: result.get('code'),
        grant_type: 'authorization_code',
        code_verifier: verifier,
        resource,
      }),
    })
    assert.equal(exchange.status, 200)
    const { access_token } = await exchange.json()
    const list = await fetch(resource, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + access_token },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    const tools = (await list.json()).result.tools.map((t) => t.name).sort()
    assert.deepEqual(tools, ['orbit_posting_guide', 'post_to_orbit'])
    await go('agents')
    await button('Revoke Guest writer').click()
    await button('Revoke access').click()
    await button('Revoke Guest writer').waitFor({ state: 'hidden' })
    const revoked = await fetch(resource, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + access_token },
    })
    assert.equal(revoked.status, 401)
    assert.deepEqual(errors, [])
    console.log('OAuth login, consent, callback, limited tools and revocation passed.')
  } finally {
    callback.close()
  }
} finally {
  await browser.close()
  server.close()
  backend.close()
}
