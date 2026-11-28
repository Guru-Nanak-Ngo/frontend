/**
 * Production web server: serves the built app (dist/) and forwards /api to
 * the backend, so the browser only ever talks to this origin (no CORS).
 * Node built-ins only, with no dependencies (closed-network friendly).
 *
 *   PORT        port to listen on (set by the platform)
 *   API_TARGET  backend origin, default https://nanak-api.techlup.co.ke
 *
 * Privacy: logs only method, path (no query string, which may hold search
 * terms) and status. Never request or response bodies.
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_API_TARGET = 'https://nanak-api.techlup.co.ke'
const PROXY_TIMEOUT_MS = 30_000

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
}

// Hop-by-hop headers must not be forwarded by a proxy (RFC 7230 §6.1).
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
])

function jsonError(res, status, message) {
  if (res.headersSent) return res.destroy()
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS })
  // Same envelope as the backend, so the app shows its normal error message.
  res.end(JSON.stringify({ success: false, message, data: null, meta: {}, errors: null }))
}

function proxy(req, res, target) {
  const upstream = new URL(req.url, target)
  const client = upstream.protocol === 'https:' ? https : http
  const headers = {}
  for (const [name, value] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP.has(name.toLowerCase()) && value !== undefined) headers[name] = value
  }
  const forwardedFor = req.headers['x-forwarded-for']
  headers['x-forwarded-for'] = forwardedFor ? `${forwardedFor}, ${req.socket.remoteAddress}` : req.socket.remoteAddress
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] ?? 'https'
  if (req.headers.host) headers['x-forwarded-host'] = req.headers.host

  const outgoing = client.request(upstream, { method: req.method, headers, timeout: PROXY_TIMEOUT_MS }, (incoming) => {
    const responseHeaders = {}
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (!HOP_BY_HOP.has(name.toLowerCase()) && value !== undefined) responseHeaders[name] = value
    }
    res.writeHead(incoming.statusCode ?? 502, responseHeaders)
    incoming.pipe(res)
  })
  outgoing.on('timeout', () => outgoing.destroy(new Error('timeout')))
  outgoing.on('error', () => jsonError(res, 502, 'The hospital server could not be reached.'))
  req.pipe(outgoing)
}

async function serveStatic(req, res, root) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return jsonError(res, 405, 'Method not allowed.')
  const pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname)
  const filePath = resolve(root, `.${sep}${normalize(pathname)}`)
  // Never serve anything outside dist/ (e.g. /../server.mjs).
  if (filePath !== root && !filePath.startsWith(root + sep)) return jsonError(res, 404, 'Not found.')

  let target = filePath
  let isFallback = false
  try {
    const info = await stat(target)
    if (info.isDirectory()) throw new Error('directory')
  } catch {
    // Unknown paths are app routes (/patients/01jd…): answer with the app.
    if (extname(pathname)) return jsonError(res, 404, 'Not found.')
    target = join(root, 'index.html')
    isFallback = true
  }

  const ext = extname(target)
  const cache =
    !isFallback && pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable' // hashed file names
      : 'no-cache'
  res.writeHead(200, {
    'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': cache,
    ...SECURITY_HEADERS,
  })
  if (req.method === 'HEAD') return res.end()
  createReadStream(target)
    .on('error', () => res.destroy())
    .pipe(res)
}

/** Builds the server (exported for tests). */
export function createAppServer({ root, apiTarget = DEFAULT_API_TARGET, log = () => {} }) {
  const distRoot = resolve(root)
  const target = new URL(apiTarget)
  return http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    res.on('finish', () => log(`${req.method} ${path} ${res.statusCode}`))
    if (path === '/api' || path.startsWith('/api/')) return proxy(req, res, target)
    serveStatic(req, res, distRoot).catch(() => jsonError(res, 500, 'Server error.'))
  })
}

// Start only when run directly (`node server.mjs`), not when imported by tests.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8080)
  const apiTarget = process.env.API_TARGET || DEFAULT_API_TARGET
  const root = join(fileURLToPath(new URL('.', import.meta.url)), 'dist')
  createAppServer({ root, apiTarget, log: (line) => console.log(line) }).listen(port, () => {
    console.log(`Serving dist/ on port ${port}, forwarding /api to ${new URL(apiTarget).origin}`)
  })
}
