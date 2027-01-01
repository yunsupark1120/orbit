import { safeHeaders, json } from '../server/auth.mjs'

// This page runs before the database is opened. There is deliberately no
// public first-visitor claim endpoint. Only a Worker administrator can set a key.
export function setupResponse(req, env) {
  const key = typeof env.ORBIT_OWNER_KEY === 'string' ? env.ORBIT_OWNER_KEY.trim() : ''
  const missing = !key || key.length < 32 || key.length > 150
  const storage = !env.HOME?.idFromName || !env.HOME?.get
  if (!missing && !storage) return null
  const title = storage ? 'Connect Orbit storage' : 'Finish setting up Orbit'
  const hint = storage
    ? 'Restore the HOME binding in your Worker deployment.'
    : 'Set ORBIT_OWNER_KEY as a Worker secret with 32–150 characters.'
  const path = new URL(req.url).pathname
  if (req.method !== 'GET' || !['/', '/import'].includes(path)) return json({ error: hint }, 503)
  const steps = storage
    ? `
 <p>The dashboard needs its SQLite Durable Object. Your data stays private while setup is incomplete.</p>
 <ol><li>Open your Worker in Cloudflare and check <b>Bindings</b> for <code>HOME</code> and the <code>OrbitHome</code> class.</li>
 <li>Deploy the original <code>wrangler.jsonc</code> from your repository root. Keep your existing Worker name and migrations.</li></ol>
 <p>Do not delete your Worker or create a replacement database.</p>`
    : `
 <p>Orbit is deployed. Only the Cloudflare account owner can finish setup.</p>
 <ol><li>Open your Worker under <b>Workers &amp; Pages</b>. Choose <b>Settings → Variables and Secrets</b>.</li>
 <li>Choose <b>Add → Secret</b> or edit the existing secret. Use this exact name:
 <code class="key">ORBIT_OWNER_KEY</code></li>
 <li>Generate a random 48-character password in your password manager. Save it there, paste it into the secret value and select <b>Deploy</b>.</li></ol>
 <p>Return here and sign in with the same password. Keep it out of GitHub and agent chats.</p>`
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
 <style>*{box-sizing:border-box}body{margin:0;padding:clamp(12px,5vw,58px) 12px;background:#f6f5fc;color:#202032;font:16px/1.55 system-ui}main{max-width:32rem;margin:auto;background:white;border:1px solid #e4e2ec;border-radius:22px;padding:clamp(18px,5vw,34px);overflow-wrap:anywhere}strong,a{color:#5633bf}h1{font-size:1.55rem;line-height:1.2}ol{padding-left:1.45rem}li{margin:.85rem 0}li::marker{color:#5633bf;font-weight:700}code{font-size:.93em}.key{display:block;padding:.6rem;background:#f2efff;border-radius:8px;margin-top:.6rem;user-select:all}a{display:block;text-align:center;padding:.75rem;font-weight:600}.primary{background:#5935c8;color:#fff;border-radius:12px;text-decoration:none}a:focus-visible{outline:3px solid #00817b;outline-offset:2px}</style>
 <main><strong>Orbit · Cloudflare</strong><h1>${title}</h1>${steps}
 <a class="primary" href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Open Cloudflare ↗</a>
 <a href="${path}">Check setup again</a></main></html>`,
    { status: 503, headers: { ...safeHeaders, 'content-type': 'text/html; charset=utf-8' } },
  )
}
