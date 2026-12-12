import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { assertNonProductionDatabase } from '../server/db/database-safety.js'
import { hashPassword } from '../server/auth/password-hash.js'

assertNonProductionDatabase()
process.env.SINGLE_USER_ID = `e2e-${randomUUID()}`
process.env.SINGLE_USER_PASSWORD_HASH = await hashPassword('e2e-only-password1')
process.env.SINGLE_USER_SESSION_SECRET = randomUUID() + randomUUID()
process.env.APP_ORIGINS = 'http://127.0.0.1:4173'
const routes = {
  '/api/auth/session': await import('../api/auth/session.js'),
  '/api/data/state': await import('../api/data/state.js'),
  '/api/data/entity': await import('../api/data/entity.js'),
  '/api/data/tag': await import('../api/data/tag.js'),
  '/api/data/restore': await import('../api/data/restore.js')
}
const { getSql } = await import('../server/db/client.js')
const sql = getSql()
const server = createServer((incoming, outgoing) => {
  void (async () => {
    try {
      const url = new URL(incoming.url ?? '/', 'http://127.0.0.1:4173')
      const route = routes[url.pathname as keyof typeof routes]
      if (route) {
        const chunks: Buffer[] = []
        for await (const chunk of incoming)
          chunks.push(Buffer.from(chunk as Uint8Array))
        const method = incoming.method ?? 'GET'
        const handler = (
          route as Record<string, (r: Request) => Promise<Response>>
        )[method]
        if (!handler) {
          outgoing.writeHead(405).end()
          return
        }
        const response = await handler(
          new Request(url, {
            method,
            headers: incoming.headers as Record<string, string>,
            body:
              method === 'GET' || method === 'HEAD'
                ? undefined
                : Buffer.concat(chunks)
          })
        )
        outgoing.writeHead(
          response.status,
          Object.fromEntries(response.headers)
        )
        outgoing.end(Buffer.from(await response.arrayBuffer()))
        return
      }
      const filename = url.pathname.includes('.') ? url.pathname : '/index.html'
      const root = resolve('dist')
      const path = resolve(root, '.' + filename)
      if (!path.startsWith(root + '/')) {
        outgoing.writeHead(403).end()
        return
      }
      const mime: Record<string, string> = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml',
        '.webmanifest': 'application/manifest+json'
      }
      outgoing.setHeader(
        'content-type',
        mime[extname(path)] ?? 'application/octet-stream'
      )
      outgoing.end(await readFile(path))
    } catch {
      outgoing
        .writeHead(503, { 'content-type': 'application/json' })
        .end(JSON.stringify({ error: { code: 'E2E_SERVER_UNAVAILABLE' } }))
    }
  })()
})
server.listen(4173, '127.0.0.1')
async function cleanup() {
  server.close()
  for (const table of [
    'cloud_tasks',
    'cloud_projects',
    'cloud_tags',
    'cloud_settings'
  ]) {
    await sql.query(`DELETE FROM ${table} WHERE user_id = $1`, [
      process.env.SINGLE_USER_ID
    ])
  }
  await sql.query('DELETE FROM single_user_passwords WHERE owner_id = $1', [
    process.env.SINGLE_USER_ID
  ])
  process.exit(0)
}
process.on('SIGTERM', () => void cleanup())
process.on('SIGINT', () => void cleanup())
