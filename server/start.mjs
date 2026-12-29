import http from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { safeHeaders } from './auth.mjs'
import { configuration, loadLocalSettings } from './config.mjs'
import { localEnv } from '../scripts/local.mjs'
import { router } from './router.mjs'
import app from '../dist/server/index.js'

export function serve(cfg, backend) {
  const handle = router(cfg, backend, app)
  let activeUploads = 0
  return http.createServer(
    { requestTimeout: 120000, headersTimeout: 15000, maxHeaderSize: 16384 },
    async (req, res) => {
      const reject = (code, error) => {
        req.resume()
        res.writeHead(code, { ...safeHeaders, 'content-type': 'application/json', connection: 'close' })
        res.end(JSON.stringify({ error }))
      }
      let large = false
      try {
        if (
          !/^\/(?!\/)/.test(req.url) ||
          req.url.includes('\\') ||
          req.url.includes('#') ||
          !req.headers.host
        )
          return reject(400, 'Invalid request target.')
        if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(req.method))
          return reject(405, 'Unsupported method.')
        const url = new URL(cfg.origin + req.url)
        const init = { method: req.method, headers: req.headers }
        if (!['HEAD', 'GET'].includes(req.method)) {
          const cap =
            url.pathname === '/api/media'
              ? 48 * 1024 * 1024
              : /^\/api\/watch\/uploads\/[\w-]+\/\d+$/.test(url.pathname)
                ? 8 * 1024 * 1024
                : 256 * 1024
          const size = Number(req.headers['content-length'] || 0)
          // Large writes require a known length. Keep the number of concurrent buffers bounded.
          if (size > cap || (cap > 256 * 1024 && !size)) return reject(413, 'Check upload length.')
          if (size > 256 * 1024) {
            if (activeUploads >= 3) return reject(429, 'Upload busy. Try again.')
            activeUploads++
            large = true
            // Pull only after the route authenticates the caller. An unused Web
            // stream must never pause the socket for a subsequent request.
            const chunks = req.iterator({ destroyOnReturn: false })
            init.body = new ReadableStream(
              {
                async pull(controller) {
                  const { done, value } = await chunks.next()
                  if (done) controller.close()
                  else controller.enqueue(value)
                },
              },
              { highWaterMark: 0 },
            )
            init.duplex = 'half'
          } else {
            const parts = []
            let count = 0
            for await (const chunk of req.iterator({ destroyOnReturn: false })) {
              count += chunk.length
              if (count > 256 * 1024) return reject(413, 'Request too large.')
              parts.push(chunk)
            }
            init.body = Buffer.concat(parts)
          }
        }
        const result = await handle(new Request(url, init), req.socket.remoteAddress)
        if (large && !req.readableEnded) req.resume()
        const headers = Object.fromEntries(result.headers)
        if (result.headers.has('set-cookie')) headers['set-cookie'] = result.headers.getSetCookie()
        if (cfg.secure) headers['strict-transport-security'] = 'max-age=31536000'
        res.writeHead(result.status, { ...safeHeaders, ...headers })
        if (result.body && req.method !== 'HEAD') await pipeline(Readable.fromWeb(result.body), res)
        else res.end()
      } catch {
        if (!res.headersSent) reject(400, 'Invalid or interrupted request.')
        else res.destroy()
      } finally {
        if (large) activeUploads--
      }
    },
  )
}
export function listen(cfg) {
  const backend = localEnv(cfg.data)
  const server = serve(cfg, backend)
  server.once('close', () => backend.close())
  const stop = () => server.close()
  return new Promise((resolve, reject) => {
    const failed = (error) => {
      backend.close()
      reject(error)
    }
    server.once('error', failed)
    server.listen(cfg.port, cfg.host, () => {
      server.off('error', failed)
      process.once('SIGTERM', stop)
      process.once('SIGINT', stop)
      resolve(server)
    })
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077)
  loadLocalSettings()
  const cfg = configuration()
  await listen(cfg)
  console.log('Orbit is ready at ' + cfg.origin)
}
