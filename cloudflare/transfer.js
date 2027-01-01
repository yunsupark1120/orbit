import { loginPage, session, safeHeaders, json } from '../server/auth.mjs'
import { createHash } from 'node:crypto'
export const tables = [
  'posts',
  'projects',
  'media',
  'orbit_dates',
  'orbit_collections',
  'orbit_messages',
  'orbit_questions',
  'orbit_repositories',
  'orbit_handoffs',
  'orbit_resume',
  'orbit_widgets',
]
const hash = (data) => createHash('sha256').update(new Uint8Array(data)).digest('hex')
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Import · Orbit</title>
<style>body{font:17px/1.55 system-ui;color:#282434;max-width:32rem;margin:10vh auto;padding:1rem}button,input{box-sizing:border-box;display:block;margin:1rem 0;font:inherit;max-width:100%}button{background:#5935c8;color:white;border:none;padding:.7rem 1.2rem;border-radius:12px}a{color:#5935c8}progress{width:100%}</style>
<a href="/">← Orbit</a><h1>Import your Orbit</h1>
<p>Use a trusted .orbit file in an empty dashboard. Keep this tab open. To resume, select the same file again. Agent access and billing are excluded.</p>
<label>Private archive<input type="file" accept=".orbit" id="file"></label><button id="start">Import</button><progress aria-label="Media transfer" id="meter" value="0"></progress><p id="status" role="status"></p>
<script type="module">
const input=document.querySelector('#file'),button=document.querySelector('#start'),status=document.querySelector('#status'),meter=document.querySelector('#meter')
async function send(path,body){
 const r=await fetch('/import/'+path,{method:'POST',body})
 if(!r.ok)throw Error((await r.json().catch(()=>null))?.error||'Import paused. Retry with the same archive.')
 return r.json()
}
button.onclick=async()=>{
 const file=input.files[0]
 if(!file){status.textContent='Choose your archive first.';return}
 button.disabled=true;input.disabled=true;meter.value=0
 try{
 if(file.size<4)throw Error('Choose a complete .orbit file.')
 const n=new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0)
 if(n<1||n>4000000||n+4>file.size)throw Error('Invalid archive header.')
 const header=file.slice(4,n+4),manifest=JSON.parse(await header.text())
 let offset=n+4
 if(manifest.format!==1||offset+manifest.files.reduce((n,f)=>n+f.size,0)!==file.size)throw Error('Check the archive length.')
 status.textContent='Checking your dashboard…'
 const {id,done}=await send('begin',header)
 meter.max=manifest.files.length+1
 for(const [i,f] of manifest.files.entries()){
 status.textContent='Media '+(i+1)+' of '+manifest.files.length
 if(!done.includes(i))await send(id+'/'+i,file.slice(offset,offset+f.size))
 offset+=f.size
 meter.value=i+1
 }
 await send(id+'/finish',header)
 meter.value=meter.max
 status.textContent='Imported '+manifest.rows.posts.length+' posts and '+manifest.files.length+' files. Return to Orbit to review them.'
 }catch(e){
 status.textContent=e instanceof SyntaxError?'This file is not a valid Orbit archive. Choose the original .orbit file.':e instanceof TypeError?'Import interrupted. Check your connection and select the original archive to resume.':e.message
 button.disabled=false;input.disabled=false;button.textContent='Retry import'
 }
}
</script></html>`

export async function transfer(req, data, storage) {
  const { sql, BUCKET } = data
  const url = new URL(req.url)
  if (!session(req, sql, { secure: true }))
    return req.method === 'GET' && url.pathname === '/import'
      ? loginPage(sql, '/import', '', true)
      : json({ error: 'Sign in again, then reopen Import and select the same file.' }, 401)
  if (req.method === 'GET' && url.pathname === '/import')
    return new Response(html, {
      headers: {
        ...safeHeaders,
        'content-type': 'text/html;charset=utf-8',
        'content-security-policy':
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    })
  if (
    req.method !== 'POST' ||
    req.headers.get('origin') !== url.origin ||
    !['same-origin', null].includes(req.headers.get('sec-fetch-site'))
  )
    return json({ error: 'Open the importer in Orbit.' }, 403)
  const op = url.pathname.slice('/import/'.length)
  const bytes = await req.arrayBuffer()
  const empty = () => tables.every((t) => !sql.prepare('SELECT 1 FROM ' + t + ' LIMIT 1').get())
  const conflict = () =>
    json(
      {
        error:
          'Check the archive and its size limits. Resume an interrupted transfer with the same file.',
      },
      409,
    )
  if (!empty())
    return json(
      {
        error:
          'This dashboard already has content. Import into an empty Orbit to avoid overwriting existing records.',
      },
      409,
    )
  sql.exec(
    'CREATE TABLE IF NOT EXISTS orbit_import (id TEXT PRIMARY KEY,files TEXT);CREATE TABLE IF NOT EXISTS orbit_received (pos INTEGER PRIMARY KEY)',
  )
  const active = sql.prepare('SELECT * FROM orbit_import LIMIT 1').get()
  const [id, part] = op.split('/')
  if (op !== 'begin' && (!active || active.id !== id)) return conflict()
  if (op !== 'begin' && part !== 'finish') {
    const file = JSON.parse(active.files)[Number(part)]
    if (!file || bytes.byteLength !== file.size || hash(bytes) !== file.hash)
      return json({ error: 'Media did not match the archive.' }, 400)
    await BUCKET.put(file.id, bytes)
    sql.prepare('INSERT OR IGNORE INTO orbit_received VALUES (?)').run(Number(part))
    return json({ ok: true })
  }
  try {
    const key = hash(bytes)
    const { format, files, rows } = JSON.parse(new TextDecoder().decode(bytes))
    if (
      format !== 1 ||
      bytes.byteLength > 4000000 ||
      (active && active.id !== key) ||
      !Array.isArray(files) ||
      files.length !== rows.media.length ||
      files.reduce((n, f) => n + f.size, 0) > 650000000
    )
      return conflict()
    const ids = new Set()
    for (const [i, f] of files.entries()) {
      if (
        !/^[a-zA-Z0-9_-]{1,110}$/.test(f.id) ||
        ids.has(f.id) ||
        !Number.isSafeInteger(f.size) ||
        f.size < 1 ||
        f.size > 33554432 ||
        !/^[a-f0-9]{64}$/.test(f.hash) ||
        rows.media[i].id !== f.id ||
        rows.media[i].size !== f.size
      )
        return conflict()
      ids.add(f.id)
    }
    const done = sql
      .prepare('SELECT pos FROM orbit_received')
      .all()
      .map((r) => r.pos)
    const queries = tables.map((t) => {
      const columns = sql
        .prepare('PRAGMA table_info(' + t + ')')
        .all()
        .map((r) => r.name)
      if (!Array.isArray(rows[t])) throw Error()
      return {
        stmt: sql.prepare(
          'INSERT INTO ' +
            t +
            ' (' +
            columns.join(',') +
            ') VALUES (' +
            columns.map(() => '?').join(',') +
            ')',
        ),
        values: rows[t].map((row) => columns.map((k) => row[k] ?? null)),
      }
    })
    if (op === 'begin') {
      if (!active) sql.prepare('INSERT INTO orbit_import VALUES (?,?)').run(key, JSON.stringify(files))
      return json({ id: key, done })
    }
    if (key !== id || done.length !== files.length) return conflict()
    storage.transactionSync(() => {
      for (const { stmt, values } of queries) for (const args of values) stmt.run(...args)
      sql.exec('DELETE FROM orbit_import; DELETE FROM orbit_received;')
    })
    return json({ ok: true })
  } catch {
    return json({ error: 'The archive is incomplete or incompatible.' }, 400)
  }
}
