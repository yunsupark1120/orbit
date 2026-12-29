import assert from 'node:assert/strict'
import { once } from 'node:events'
import { localEnv } from '../scripts/local.mjs'
import { configuration } from '../server/config.mjs'
import { serve } from '../server/start.mjs'
import { approveRequest } from '../server/pairing.mjs'

// Separate, throwaway workspace. Never output, screenshot or log the key.
export async function checkOwnerSetup(browser, inspect = async () => {}) {
  const backend = localEnv(),
    cfg = configuration({})
  const { sql } = backend
  const server = serve(cfg, backend)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cfg.origin = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } })
  const other = await browser.newPage({ viewport: { width: 320, height: 680 } })
  const button = (tab, name) => tab.getByRole('button', { name, exact: true })
  const fit = async (tab) =>
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  for (const tab of [page, other]) tab.setDefaultTimeout(5000)
  try {
    const res = await page.goto(cfg.origin)
    assert.equal(res.status(), 200)
    await page.getByRole('link', { name: 'Check again' }).waitFor()
    sql.prepare("INSERT INTO orbit_meta VALUES('setup:v1','1')").run()
    await page.getByRole('link', { name: 'Check again' }).click()
    await page.getByRole('link', { name: 'Continue to sign-in' }).waitFor()
    assert.equal(await button(page, 'Get setup code').count(), 0)
    await fit(page)
    await inspect(page, 'terminal')
    sql.prepare("INSERT INTO orbit_meta VALUES('setup:browser','1')").run()
    await page.reload()
    await other.goto(cfg.origin)
    await inspect(page, 'start')
    await page.keyboard.press('Tab')
    assert.ok(await button(page, 'Get setup code').evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Enter')
    await button(other, 'Get setup code').click()
    await button(page, 'Finish setup').waitFor()
    const code = await page.locator('code.code').textContent()
    await fit(page)
    await inspect(page, 'request')
    await button(page, 'Finish setup').click()
    await page.getByRole('status').waitFor()
    sql.exec('BEGIN IMMEDIATE')
    approveRequest(sql, cfg, code)
    sql.exec('COMMIT')
    await button(other, 'Finish setup').click()
    await other.getByRole('status').waitFor()
    assert.equal(await other.locator('#owner-key').count(), 0)
    await fit(other)
    await button(page, 'Finish setup').click()
    const field = page.getByLabel('Private owner key')
    await field.waitFor()
    assert.ok((await field.inputValue()).startsWith('orb_owner_'))
    await fit(page)
    await page.getByRole('link', { name: 'Open Orbit' }).click()
    await button(page, 'Connect an agent').waitFor()
    await other.goto(cfg.origin)
    await other.getByLabel('Owner key', { exact: true }).waitFor()
    assert.equal(await other.locator('#main').count(), 0)
    console.log('Mobile browser handoff, keyboard navigation and second-browser isolation passed.')
  } finally {
    await page.close()
    await other.close()
    server.close()
    server.closeAllConnections()
    backend.close()
  }
}
