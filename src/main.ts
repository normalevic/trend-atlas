import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { editionFiles, readCollectionStatus, readEditions } from './archive.ts'
import { loadConfig, type TrendConfig } from './config.ts'
import { backupCovers, pruneCovers } from './covers.ts'
import { hostedPreview, publishDashboard, renderDashboard, serveDashboard } from './dashboard.ts'
import { isoDay } from './model.ts'
import { json, likedSearchCost } from './providers.ts'
import { servePublicFeed } from './public-feed.ts'
import { refresh, ytdlp } from './refresh.ts'
import { atomic, collect, database, likedDepth, retentionCutoff } from './store.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const [, , command, argument] = process.argv
const envFile = resolve(root, process.env.TREND_ENV_FILE || '.env')
if (!['serve-demo', 'preview', 'serve-feed'].includes(command) && existsSync(envFile)) process.loadEnvFile(envFile)
const dir = resolve(process.env.TREND_DATA_DIR || join(root, 'data'))
const configPath = resolve(root, process.env.TREND_CONFIG || 'trend-atlas.config.json')
const archive = join(dir, 'archive')

async function gather(config?: TrendConfig) {
  const scheduled = command === 'due'
  const now = Date.now()
  if (scheduled && new Date(now).getUTCHours() < 6) return
  const provider = process.env.TREND_PROVIDER || 'apify'
  if (!['apify', 'tikhub'].includes(provider))
    throw Error('TREND_PROVIDER: expected apify or tikhub')
  const keyName = provider === 'apify' ? 'APIFY_TOKEN' : 'TIKHUB_API_KEY'
  const token = process.env[keyName]
  if (!token)
    throw Error(
      'Add ' + keyName + ' to the local .env. Template: .env.example.',
    )
  const day = isoDay(now)
  if (scheduled) {
    const last = readCollectionStatus(dir)
    if (
      last?.day === day &&
      ((!last.issues.length && existsSync(join(archive, day + '.json'))) ||
        (last.issues.length && now - last.checkedAt < 3600000))
    )
      return
  }
  mkdirSync(archive, { recursive: true })
  const liked = command === 'most-liked' && (argument ?? 'travel')
  const result = await collect(dir, provider, token, Date.now, undefined, command === 'expand', liked, config).catch((error) => {
    if (readCollectionStatus(dir)?.day === day) publishDashboard(dir, config)
    throw error
  })
  atomic(join(archive, result.day + '.json'), result)
  const cutoff = retentionCutoff(result.day)
  for (const name of editionFiles(archive)) {
    if (name.slice(0, 10) < cutoff) unlinkSync(join(archive, name))
  }
  const saved = await backupCovers(dir, result).catch(() => 0)
  const removed = pruneCovers(dir, readEditions(archive))
  if (saved || removed) console.log('Covers: saved ' + saved + ', removed ' + removed)
  publishDashboard(dir, config)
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
async function remeasure(scheduled: boolean, config?: TrendConfig) {
  const now = Date.now(), day = isoDay(now)
  const statusFile = join(dir, 'refresh.json')
  let last: { day: string } | null = null
  try { last = JSON.parse(readFileSync(statusFile, 'utf8')) } catch {}
  if (scheduled && (new Date(now).getUTCHours() < 6 || last?.day === day)) return
  if (!existsSync(archive)) return
  const editions = readEditions(archive)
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
  publishDashboard(dir, config)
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
  const usesConfig = ['collect', 'due', 'serve', 'serve-feed', 'dashboard', 'config-check', 'expand', 'most-liked'].includes(command)
  const config = usesConfig && (process.env.TREND_CONFIG || existsSync(configPath))
    ? loadConfig(configPath, process.env.TREND_SEARCH_REGION)
    : undefined
  switch (command) {
    case 'most-liked':
    case 'expand':
    case 'collect':
    case 'due': {
      // Collection and re-measurement are independent: an empty Apify budget does not stop yt-dlp.
      const failure = await gather(config).then(() => null, (error) => error)
      if (command === 'due') await remeasure(true, config)
      if (failure) throw failure
      break
    }
    case 'refresh':
      await remeasure(false, config)
      break
    case 'probe':
      await probe()
      break
    case 'config-check': {
      if (!config) throw Error('Copy trend-atlas.config.example.json to trend-atlas.config.json first')
      const daily = config.topics.reduce((total, topic) => total + likedSearchCost(topic.queriesPerDay, likedDepth.week), 0) / 1e6
      console.log(config.topics.length + ' topics · region ' + config.region)
      console.log(`Estimated reserve: $${daily.toFixed(4)} per day, $${(daily * 2).toFixed(4)} on sweep days, up to $${(daily * 36).toFixed(4)} in a 31-day month before budget limits`)
      break
    }
    case 'dashboard':
      mkdirSync(dir, { recursive: true })
      publishDashboard(dir, config)
      console.log(join(dir, 'index.html'))
      break
    case 'preview': {
      const html = argument === '--hosted'
        ? hostedPreview(process.env.TREND_PUBLIC_FEED === '1')
        : renderDashboard({ mode: 'demo' }).body
      writeFileSync(join(root, 'Trend-Atlas-Demo.html'), html)
      console.log('Trend-Atlas-Demo.html is ready')
      break
    }
    case 'serve-feed':
      servePublicFeed(envFile, dir, config, Number(process.env.PORT ?? 4174))
      break
    case 'serve-demo':
    case 'serve': {
      const port = Number(process.env.PORT ?? 4173)
      const host = process.env.TREND_HOST || '127.0.0.1'
      const extraHosts = (process.env.TREND_ALLOWED_HOSTS ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
      const source = command === 'serve-demo' ? { mode: 'demo' } as const : { mode: 'live', dataDir: dir, config } as const
      serveDashboard(source, port, host, extraHosts)
      break
    }
    default:
      throw Error('Commands: serve, serve-demo, serve-feed, collect, due, refresh, config-check, dashboard, preview')
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
}
