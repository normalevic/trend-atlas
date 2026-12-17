import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { aiCharts } from './ai.ts'
import { editionFiles, readCollectionStatus, readEditions, type ArchivedEdition } from './archive.ts'
import { configSearchKey, type TrendConfig } from './config.ts'
import { useLocalCovers } from './covers.ts'
import { demoClips, demoEditions } from './demo.ts'
import { aiTopic, topics } from './model.ts'
import { playResolver, servePlay } from './play.ts'
import { applyMeasurements } from './refresh.ts'
import { aiMinLikes, localTopic } from './selection.ts'
import { archivedAiDiscoveries, currentApifySpend, retentionDays, topicSlug } from './store.ts'
import { resolverCdnHost, tiktokCdnHosts } from './urls.ts'

type LiveDashboard = { mode: 'live'; dataDir: string; config?: TrendConfig }
type DashboardSource = LiveDashboard | { mode: 'demo' }
type RenderOptions = { enableResolver?: boolean; served?: boolean; publicFeed?: boolean }

const asset = (name: string) => new URL('../web/' + name, import.meta.url)
const installAssets: Record<string, string> = {
  'manifest.json': 'application/manifest+json',
  'apple-touch-icon.png': 'image/png',
  'icon-192.png': 'image/png',
  'icon-512.png': 'image/png',
}

function describeProblem(problem: { job: string; message: string }, config?: TrendConfig) {
  const match = /^(liked-(?:ai|topic-[a-z0-9-]+|config-[a-f0-9]{24}))-PAST_(WEEK|MONTH)$/.exec(problem.job)
  if (!match) return problem
  const [, key, period] = match
  const topic = config ? config.topics.find(t => configSearchKey(config.region, t) === key)?.name
    : key === 'liked-ai' ? aiTopic : topics.find(([name]) => 'liked-' + topicSlug(name) === key)?.[0]
  return { ...problem, topic, period: period === 'WEEK' ? 'week' : 'month' }
}

function displayEdition(issue: ArchivedEdition, ai: ReturnType<typeof aiCharts> = []) {
  const { day, at, provider, mostLiked, sections } = issue
  return { day, at, provider, mostLiked, configured: issue.configured === true, ai,
    sections: sections.map(({ topic }) => ({ topic })) }
}

export function liveDashboard({ dataDir, config }: LiveDashboard) {
  const archive = join(dataDir, 'archive')
  const editions = readEditions(archive, editionFiles(archive).sort().reverse())
  const dbPath = join(dataDir, 'watcher.sqlite')
  useLocalCovers(dataDir, editions)
  applyMeasurements(dbPath, editions)
  if (editions.some(issue => !issue.aiDiscoveries) && existsSync(dbPath)) {
    const saved = archivedAiDiscoveries(dbPath)
    for (const issue of editions) issue.aiDiscoveries ??= saved.get(issue.day + '/' + issue.provider) ?? []
  }
  const current = readCollectionStatus(dataDir)
  const status = current && { ...current, issues: (current.issues ?? []).map(problem => describeProblem(problem, config)) }
  const live = editions.map(issue => displayEdition(issue, issue.configured ? [] : aiCharts(issue, editions)))
  return { live, demo: [], status, apifySpend: currentApifySpend(dbPath) }
}

// Fictional clips and covers are embedded so the demo stays one self-contained HTML file.
function demoMedia() {
  const base64 = (name: string) => readFileSync(asset('demo/' + name)).toString('base64')
  return Object.fromEntries(demoClips().map(({ file }) => [file, { cover: base64(file + '.jpg'), play: base64(file + '.mp4') }]))
}

function demoDashboard() {
  const demo = demoEditions().map(issue => displayEdition(issue))
  return { live: [], demo, demoMedia: demoMedia(), status: null, apifySpend: { month: demo[0].day.slice(0, 7), usd: 0.42 } }
}

function checkBuild() {
  if (!existsSync(asset('dist/app.js')) || !existsSync(asset('dist/app.css'))) {
    throw Error('Run npm ci and npm run build:web first')
  }
}

export function renderDashboard(source: DashboardSource, { enableResolver = false, served = false, publicFeed = false }: RenderOptions = {}) {
  checkBuild()
  const preview = source.mode === 'demo'
  const resolver = !preview && enableResolver
  const { live, demo, demoMedia, status, apifySpend } = preview ? demoDashboard() : { ...liveDashboard(source), demoMedia: undefined }
  const payload = JSON.stringify({ aiMinLikes, aiTopic, localTopic, retentionDays, live, demo, demoMedia, preview, resolver, status, apifySpend, publicFeed })
    .replaceAll('<', '\\u003c')
  const bundle = (name: string) => readFileSync(asset('dist/' + name), 'utf8').replace(/\r\n?/g, '\n')
  const png = (name: string) => 'data:image/png;base64,' + readFileSync(asset(name)).toString('base64')
  const style = bundle('app.css')
  const script = bundle('app.js')
  const hash = (value: string) => "'sha256-" + createHash('sha256').update(value).digest('base64') + "'"
  const cdns = [...tiktokCdnHosts, ...(resolver ? [resolverCdnHost] : [])].map(host => 'https://*.' + host).join(' ')
  const policy = `default-src 'none'; script-src ${hash(script)}; style-src ${hash(style)}; img-src 'self' data: ${cdns}; media-src 'self' ${preview ? 'blob: ' : ''}${cdns}; base-uri 'none'; form-action 'none'; object-src 'none'`
    + (served ? "; manifest-src 'self'" : '')
    + (publicFeed ? "; connect-src 'self'" : '')
  const parts: Record<string, string> = {
    APP_STYLE: style,
    DATA: payload,
    APPLICATION: script,
    CONTENT_POLICY: policy,
    FAVICON_SVG: 'data:image/svg+xml,' + encodeURIComponent(readFileSync(asset('favicon.svg'), 'utf8').trim()),
    FAVICON_PNG: png('favicon-32.png'),
    TOUCH_ICON: served ? './apple-touch-icon.png' : png('apple-touch-icon.png'),
    APP_MANIFEST: served ? '<link rel="manifest" href="./manifest.json">' : '',
  }
  const template = readFileSync(asset('index.html'), 'utf8')
  // Substitute once so placeholder text inside a caption is preserved.
  const body = template.replace(/\/\*([A-Z_]+)\*\//g, (slot, key: string) => parts[key] ?? slot)
  return { body, policy: policy + "; frame-ancestors 'none'" }
}

export function publishDashboard(dataDir: string, config?: TrendConfig) {
  const temp = join(dataDir, 'index.' + process.pid + '.tmp')
  writeFileSync(temp, renderDashboard({ mode: 'live', dataDir, config }).body)
  renameSync(temp, join(dataDir, 'index.html'))
}

export function hostedPreview(publicFeed: boolean) {
  const { body } = renderDashboard({ mode: 'demo' }, { served: true, publicFeed })
  const assets = Object.keys(installAssets).map(name =>
    '<!-- pwa ' + name + ' ' + readFileSync(asset(name)).toString('base64') + ' -->'
  )
  return body + '\n' + assets.join('\n') + '\n'
}

export function serveDashboard(source: DashboardSource, port: number, host: string, extraHosts: string[]) {
  const allowedHosts = new Set(['localhost', '127.0.0.1', ...extraHosts])
  const resolvePlay = source.mode === 'live' && host === '127.0.0.1' && allowedHosts.size === 2 ? playResolver() : null
  if (source.mode === 'live') checkBuild()
  const demo = source.mode === 'demo' ? renderDashboard(source, { served: true }) : null
  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')

    const requestHost = /^([a-z0-9.-]+)(?::\d{1,5})?$/i.exec(req.headers.host ?? '')?.[1].toLowerCase()
    if (!requestHost || !allowedHosts.has(requestHost)) {
      res.writeHead(421).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const path = req.url ?? ''
    const file = path.slice(1)
    if (Object.hasOwn(installAssets, file)) {
      try {
        const content = readFileSync(asset(file))
        res.writeHead(200, { 'Content-Type': installAssets[file] }).end(content)
      } catch {
        res.writeHead(404).end()
      }
      return
    }
    if (resolvePlay && req.method === 'GET' && req.headers['sec-fetch-site'] !== 'cross-site' && path.startsWith('/play/')) {
      void servePlay(resolvePlay, path, res)
      return
    }
    if (source.mode === 'live') {
      const cover = /^\/covers\/(\d+)\.jpg$/.exec(path)?.[1]
      if (cover) {
        try {
          const image = readFileSync(join(source.dataDir, 'covers', cover + '.jpg'))
          res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=86400' }).end(image)
        } catch {
          res.writeHead(404).end()
        }
        return
      }
    }
    if (path !== '/' && path !== '/index.html') {
      res.writeHead(404).end()
      return
    }
    try {
      const { body, policy } = demo ?? renderDashboard(source, { enableResolver: Boolean(resolvePlay), served: true })
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': policy,
      }).end(body)
    } catch {
      res.writeHead(500).end('Archive read error')
    }
  })
  server.on('error', (error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  server.listen(port, host, () => {
    const address = server.address()
    if (address && typeof address !== 'string') console.log('Trend Atlas: http://' + host + ':' + address.port)
  })
}
