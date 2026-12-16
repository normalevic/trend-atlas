import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  existsSync,
  readdirSync,
  unlinkSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { archivedAiDiscoveries, collect, atomic, database, topicSlug, retentionCutoff, retentionDays } from './store.ts'
import { aiMinLikes, localTopic } from './selection.ts'
import { aiCharts } from './ai.ts'
import { demoEditions } from './demo.ts'
import { configSearchKey, loadConfig, type TrendConfig } from './config.ts'
import { aiTopic, dayMs, isoDay, topics } from './model.ts'
import { json, likedSearchCost } from './providers.ts'
import { backupCovers, pruneCovers, useLocalCovers } from './covers.ts'
import { playResolver, servePlay } from './play.ts'
import { applyMeasurements, refresh, ytdlp } from './refresh.ts'
import { resolverCdnHost, tiktokCdnHosts } from './urls.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const command = process.argv[2]
if (command !== 'serve-demo' && command !== 'preview' && existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'))
const dir = resolve(process.env.TREND_DATA_DIR || join(root, 'data'))
const configPath = resolve(root, process.env.TREND_CONFIG || 'trend-atlas.config.json')
const archive = join(dir, 'archive')
let config: TrendConfig | undefined
function read(name: string) {
  return readFileSync(join(root, name), 'utf8')
}
function status() {
  try {
    return JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8'))
  } catch {
    return null
  }
}
// Name the topic and period behind a failed chart search such as liked-topic-comedy-PAST_MONTH,
// so the page can say which charts may be short.
function describeProblem(problem: { job: string; message: string }) {
  const match = /^(liked-(?:ai|topic-[a-z0-9-]+|config-[a-f0-9]{24}))-PAST_(WEEK|MONTH)$/.exec(problem.job)
  if (!match) return problem
  const active = config
  const topic = active ? active.topics.find(t => configSearchKey(active.region, t) === match[1])?.name
    : match[1] === 'liked-ai' ? aiTopic : topics.find(t => 'liked-' + topicSlug(t[0]) === match[1])?.[0]
  return { ...problem, topic, period: match[2] === 'WEEK' ? 'week' : 'month' }
}
function html(preview = false, resolver = false) {
  const files = !preview && existsSync(archive)
    ? readdirSync(archive)
        .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
        .sort()
        .reverse()
    : []
  const live = files.map((f) =>
    JSON.parse(readFileSync(join(archive, f), 'utf8')),
  )
  if (!preview) useLocalCovers(dir, live)
  // Fresh counters and daily like growth from the yt-dlp re-measurement (`./watch refresh`).
  if (!preview) applyMeasurements(join(dir, 'watcher.sqlite'), live)
  const dbPath = join(dir, 'watcher.sqlite')
  if (!preview && live.some(i => !i.aiDiscoveries) && existsSync(dbPath)) {
    const saved = archivedAiDiscoveries(dbPath)
    for (const i of live) i.aiDiscoveries ??= saved.get(i.day + '/' + i.provider) ?? []
  }
  function prepare(issue: ReturnType<typeof demoEditions>[number], demo = false) {
    const { day, at, provider, cost, mostLiked } = issue
    const configured = 'configured' in issue && issue.configured === true
    return { day, at, provider, cost, mostLiked, configured, ai: demo || configured ? [] : aiCharts(issue, live),
      sections: issue.sections.map(({ topic }) => ({ topic })) }
  }
  const current = preview ? null : status()
  const payload = JSON.stringify({
    aiMinLikes, aiTopic, localTopic, retentionDays,
    live: preview ? [] : live.map(issue => prepare(issue)),
    // The demo editions only feed the preview file, the working page shows real data alone.
    demo: preview ? demoEditions().map(issue => prepare(issue, true)) : [],
    preview,
    resolver,
    status: current && { ...current, issues: (current.issues ?? []).map(describeProblem) },
  }).replaceAll('<', '\\u003c')
  // The React page is built by `npm run build:web` into web/dist (see web/vite.config.ts).
  // Icons are inlined too, so the page keeps them when opened as a file.
  const png = (name: string) => 'data:image/png;base64,' + readFileSync(join(root, name)).toString('base64')
  const parts: Record<string, string> = {
    APP_STYLE: readBundle('app.css'),
    DATA: payload,
    APPLICATION: readBundle('app.js'),
    FAVICON_SVG: 'data:image/svg+xml,' + encodeURIComponent(read('web/favicon.svg').trim()),
    FAVICON_PNG: png('web/favicon-32.png'),
    TOUCH_ICON: png('web/apple-touch-icon.png'),
  }
  const hash = (value: string) => "'sha256-" + createHash('sha256').update(value).digest('base64') + "'"
  const cdns = [...tiktokCdnHosts, ...(resolver ? [resolverCdnHost] : [])].map(host => 'https://*.' + host).join(' ')
  const policy = `default-src 'none'; script-src ${hash(parts.APPLICATION)}; style-src ${hash(parts.APP_STYLE)}; img-src 'self' data: ${cdns}; media-src 'self' ${cdns}; base-uri 'none'; form-action 'none'; object-src 'none'`
  parts.CONTENT_POLICY = policy
  // One pass, so a placeholder that happens to occur inside the data is never replaced.
  const body = read('web/index.html').replace(/\/\*([A-Z_]+)\*\//g, (slot, key: string) => parts[key] ?? slot)
  return { body, policy: policy + "; frame-ancestors 'none'" }
}
function readBundle(name: string) {
  if (!existsSync(join(root, 'web/dist', name))) throw Error('Run npm ci and npm run build:web first')
  return read('web/dist/' + name).replace(/\r\n?/g, '\n')
}
function publishPage() {
  const temp = join(dir, 'index.' + process.pid + '.tmp')
  writeFileSync(temp, html().body)
  renameSync(temp, join(dir, 'index.html'))
}
async function gather() {
  const scheduled = process.argv[2] === 'due'
  const started = Date.now()
  if (scheduled && new Date(started).getUTCHours() < 6) return
  const provider = process.env.TREND_PROVIDER || 'apify'
  if (!['apify', 'tikhub'].includes(provider))
    throw Error('TREND_PROVIDER: expected apify or tikhub')
  const keyName = provider === 'apify' ? 'APIFY_TOKEN' : 'TIKHUB_API_KEY'
  const token = process.env[keyName]
  if (!token)
    throw Error(
      'Add ' + keyName + ' to the local .env. Template: .env.example.',
    )
  const now = Date.now(),
    day = isoDay(now)
  if (process.argv[2] === 'due') {
    if (new Date(now).getUTCHours() < 6) return
    const last = status()
    if (
      last?.day === day &&
      ((!last.issues.length && existsSync(join(archive, day + '.json'))) ||
        (last.issues.length && now - last.checkedAt < 3600000))
    )
      return
  }
  mkdirSync(archive, { recursive: true })
  const liked = process.argv[2] === 'most-liked' && (process.argv[3] ?? 'travel')
  const result = await collect(dir, provider, token, Date.now, undefined, process.argv[2] === 'expand', liked, config).catch((error) => {
    if (status()?.day === day) publishPage()
    throw error
  })
  atomic(join(archive, result.day + '.json'), result)
  const cutoff = retentionCutoff(result.day)
  for (const name of readdirSync(archive))
    if (/^\d{4}-\d{2}-\d{2}\.json$/.test(name) && name.slice(0, 10) < cutoff)
      unlinkSync(join(archive, name))
  const saved = await backupCovers(dir, result).catch(() => 0)
  const kept = readdirSync(archive).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map(f => JSON.parse(readFileSync(join(archive, f), 'utf8')))
  const removed = pruneCovers(dir, kept)
  if (saved || removed) console.log('Covers: saved ' + saved + ', removed ' + removed)
  publishPage()
  console.log(
    'Edition ' +
      result.day +
      ' · ' +
      provider +
      ' · ' +
      result.errors.length +
      ' failed requests.',
  )
  if (result.errors.length) process.exitCode = 2
}
// Re-measures known videos with yt-dlp once a day, after 06:00 UTC like the collection.
async function remeasure(scheduled: boolean) {
  const now = Date.now(), day = isoDay(now)
  const statusFile = join(dir, 'refresh.json')
  let last: any = null
  try { last = JSON.parse(readFileSync(statusFile, 'utf8')) } catch {}
  if (scheduled && (new Date(now).getUTCHours() < 6 || last?.day === day)) return
  if (!existsSync(archive)) return
  const editions = readdirSync(archive).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map(f => JSON.parse(readFileSync(join(archive, f), 'utf8')))
  atomic(statusFile, { day, startedAt: now })
  const db = database(dir)
  try {
    const result = await refresh(db, editions, ytdlp())
    atomic(statusFile, { day, startedAt: now, finishedAt: Date.now(), ...result })
    console.log('Re-measured ' + result.measured + ' of ' + result.planned + ' videos with yt-dlp' +
      (result.failed ? ', ' + result.failed + ' failed' : '') + (result.stopped ? '. Stopped early: yt-dlp is failing (try `brew upgrade yt-dlp`).' : '.'))
  } finally {
    db.close()
  }
  publishPage()
}
async function probe() {
  // One tiny paid run (about 10 results) to inspect the raw format of the search actor.
  const token = process.env.APIFY_TOKEN
  if (!token) throw Error('Add APIFY_TOKEN to the local .env.')
  const base = 'https://api.apify.com/v2'
  const input = { keywords: ['living in Luxembourg', 'expat life'], region: 'US', sortType: '1', publishTime: '30', maxResultsPerKeyword: 5 }
  const started = await json(base + '/acts/kaitoeasyapi~tiktok-search-scraper/runs?timeout=300&maxTotalChargeUsd=0.05&maxItems=10', token, input)
  const id = started.data?.id
  if (!id) throw Error('Apify returned no run ID')
  let run
  for (let i = 0; i < 20; i++) {
    run = (await json(base + '/actor-runs/' + encodeURIComponent(id) + '?waitForFinish=30', token)).data
    if (!['READY', 'RUNNING'].includes(run.status)) break
  }
  const items = await json(base + '/datasets/' + encodeURIComponent(run.defaultDatasetId) + '/items?clean=true', token)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'probe-kaito.json'), JSON.stringify({ status: run.status, usageTotalUsd: run.usageTotalUsd, items }, null, 2))
  console.log('Probe: ' + run.status + ' · ' + (Array.isArray(items) ? items.length : 0) + ' videos · $' + run.usageTotalUsd + ' · data/probe-kaito.json')
}
try {
  const usesConfig = ['collect', 'due', 'serve', 'dashboard', 'config-check', 'expand', 'most-liked'].includes(command)
  if (usesConfig && (process.env.TREND_CONFIG || existsSync(configPath))) {
    config = loadConfig(configPath, process.env.TREND_SEARCH_REGION)
  }
  switch (process.argv[2]) {
    case 'most-liked':
    case 'expand':
    case 'collect':
    case 'due': {
      // Collection and re-measurement are independent: an empty Apify budget does not stop yt-dlp.
      const failure = await gather().then(() => null, (error) => error)
      if (process.argv[2] === 'due') await remeasure(true)
      if (failure) throw failure
      break
    }
    case 'refresh':
      await remeasure(false)
      break
    case 'probe':
      await probe()
      break
    case 'config-check': {
      if (!config) throw Error('Copy trend-atlas.config.example.json to trend-atlas.config.json first')
      const daily = config.topics.reduce((total, topic) => total + likedSearchCost(topic.queriesPerDay, 10), 0) / 1e6
      console.log(config.topics.length + ' topics · region ' + config.region)
      console.log(`Estimated reserve: $${daily.toFixed(4)} per day, $${(daily * 2).toFixed(4)} on sweep days, up to $${(daily * 36).toFixed(4)} in a 31-day month before budget limits`)
      break
    }
    case 'dashboard':
      mkdirSync(dir, { recursive: true })
      publishPage()
      console.log(join(dir, 'index.html'))
      break
    case 'preview':
      writeFileSync(join(root, 'Trend-Atlas-Demo.html'), html(true).body)
      console.log('Trend-Atlas-Demo.html is ready')
      break
    case 'serve-demo':
    case 'serve': {
      const preview = command === 'serve-demo'
      const port = Number(process.env.PORT ?? 4173)
      const host = process.env.TREND_HOST || '127.0.0.1'
      const extraHosts = (process.env.TREND_ALLOWED_HOSTS ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
      const allowedHosts = new Set(['localhost', '127.0.0.1', ...extraHosts])
      const resolver = !preview && host === '127.0.0.1' && allowedHosts.size === 2
      const demo = preview ? html(true) : null
      if (!demo) { readBundle('app.js'); readBundle('app.css') }
      const resolvePlay = playResolver()
      const server = createServer((req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
        const requestHost = /^(?<name>[a-z0-9.-]+)(?::\d{1,5})?$/i.exec(req.headers.host ?? '')?.groups?.name.toLowerCase()
        if (!requestHost || !allowedHosts.has(requestHost)) { res.writeHead(421).end(); return }
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return }
        if (resolver && req.method === 'GET' && req.headers['sec-fetch-site'] !== 'cross-site' && req.url?.startsWith('/play/')) {
          servePlay(resolvePlay, req.url, res)
          return
        }
        const cover = !preview && /^\/covers\/(\d+)\.jpg$/.exec(req.url ?? '')?.[1]
        if (cover) {
          try {
            const image = readFileSync(join(dir, 'covers', cover + '.jpg'))
            res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=86400' }).end(image)
          } catch {
            res.writeHead(404).end()
          }
          return
        }
        if (req.url !== '/' && req.url !== '/index.html') {
          res.writeHead(404)
          res.end()
          return
        }
        try {
          const { body, policy } = demo ?? html(false, resolver)
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy': policy,
          })
          res.end(body)
        } catch {
          res.writeHead(500)
          res.end('Archive read error')
        }
      })
      server.on('error', (e) => {
        console.error(e.message)
        process.exitCode = 1
      })
      server.listen(port, host, () =>
        console.log('Trend Atlas: http://' + host + ':' + (server.address() as { port: number }).port),
      )
      break
    }
    default:
      throw Error('Commands: serve, serve-demo, collect, due, refresh, config-check, dashboard, preview')
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
}
