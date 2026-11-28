// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import http, { type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAppServer } from '../../server.mjs'

let root: string
let app: Server
let upstream: Server
let appUrl: string
const seen: { method?: string; url?: string; auth?: string; body?: string; forwardedFor?: string } = {}
const logs: string[] = []

function listen(server: Server): Promise<string> {
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)))
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'hms-dist-'))
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>app</title>')
  writeFileSync(join(root, 'assets', 'index-abc123.js'), 'console.log(1)')

  // Fake backend: records what it received and answers like the API.
  upstream = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      Object.assign(seen, {
        method: req.method,
        url: req.url,
        auth: req.headers.authorization,
        body,
        forwardedFor: req.headers['x-forwarded-for'],
      })
      res.writeHead(201, { 'Content-Type': 'application/json', 'X-Request-Id': 'req-1' })
      res.end('{"success":true,"message":"OK","data":{"ok":true},"meta":{},"errors":null}')
    })
  })
  const upstreamUrl = await listen(upstream)
  app = createAppServer({ root, apiTarget: upstreamUrl, log: (line) => logs.push(line) })
  appUrl = await listen(app)
})

afterAll(() => {
  app.close()
  upstream.close()
  rmSync(root, { recursive: true, force: true })
})

describe('production server', () => {
  it('serves the app with security headers and no caching for index.html', async () => {
    const res = await fetch(`${appUrl}/`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('caches hashed assets for a year', async () => {
    const res = await fetch(`${appUrl}/assets/index-abc123.js`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('javascript')
    expect(res.headers.get('cache-control')).toContain('immutable')
  })

  it('answers app routes with index.html so reloads work', async () => {
    const res = await fetch(`${appUrl}/patients/01jdx2m4k6p8r0t2v4w6y8z0a2`)
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<title>app</title>')
  })

  it('returns 404 for missing files and never escapes dist/', async () => {
    expect((await fetch(`${appUrl}/assets/missing.js`)).status).toBe(404)
    // An encoded escape attempt stays inside dist/: it gets the app page, never the file.
    const sneaky = await fetch(`${appUrl}/..%2f..%2fetc%2fpasswd`)
    const text = await sneaky.text()
    expect(text).toContain('<title>app</title>')
    expect(text).not.toContain('root:')
    expect((await fetch(`${appUrl}/%2e%2e/server.mjs`)).status).toBe(404)
  })

  it('forwards /api with method, query, body and Authorization, and passes the response back', async () => {
    const res = await fetch(`${appUrl}/api/v1/patients?q=demo`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{"first_name":"Demo"}',
    })
    expect(res.status).toBe(201)
    expect(res.headers.get('x-request-id')).toBe('req-1')
    expect(await res.json()).toMatchObject({ data: { ok: true } })
    expect(seen).toMatchObject({ method: 'POST', url: '/api/v1/patients?q=demo', auth: 'Bearer tok', body: '{"first_name":"Demo"}' })
    expect(seen.forwardedFor).toBeTruthy()
  })

  it('never logs query strings (they can hold search terms)', () => {
    expect(logs.some((line) => line.includes('/api/v1/patients'))).toBe(true)
    expect(logs.some((line) => line.includes('q=demo'))).toBe(false)
  })

  it('returns a JSON 502 when the backend is unreachable', async () => {
    const dead = createAppServer({ root, apiTarget: 'http://127.0.0.1:1' })
    const url = await listen(dead)
    const res = await fetch(`${url}/api/v1/status`)
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({ success: false })
    dead.close()
  })
})
