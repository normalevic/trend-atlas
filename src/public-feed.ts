import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import type { TrendConfig } from './config.ts'
import { liveDashboard } from './dashboard.ts'

export function hasApifyToken(envFile: string) {
  try {
    return Boolean(parseEnv(readFileSync(envFile, 'utf8')).APIFY_TOKEN?.trim())
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

export function publicFeed(dataDir: string, config?: TrendConfig) {
  const { live, apifySpend } = liveDashboard({ mode: 'live', dataDir, config })
  return { live, apifySpend }
}

export function servePublicFeed(envFile: string, dataDir: string, config: TrendConfig | undefined, port: number) {
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const feed = req.url === '/feed.json'
    const cover = /^\/covers\/(\d{1,32})\.jpg$/.exec(req.url ?? '')?.[1]
    if (!feed && !cover) {
      res.writeHead(404).end()
      return
    }
    try {
      if (!hasApifyToken(envFile)) {
        res.writeHead(feed ? 204 : 404).end()
        return
      }
      if (feed) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
          .end(JSON.stringify(publicFeed(dataDir, config)))
        return
      }
      const image = readFileSync(join(dataDir, 'covers', cover + '.jpg'))
      res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(image)
    } catch (error) {
      res.writeHead(cover && (error as NodeJS.ErrnoException).code === 'ENOENT' ? 404 : 500).end()
    }
  })
  server.on('error', () => {
    console.error('Unable to start the Trend Atlas public feed.')
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    console.log('Trend Atlas public feed: http://127.0.0.1:' + port)
  })
}
