import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import {
  aiTopic,
  dayMs,
  isoDay,
  markets,
  topics,
  keywords,
  weeklyQueries,
  section,
  european,
  mergedTopics,
  canonicalTopic,
  type Hit,
  type Video,
  type Metric,
} from './model.ts'
import { relevantVideo, likeFloor, localTopic, organicVideo } from './selection.ts'
import { runJob, likedSearchCost, type Job } from './providers.ts'
import { configJobPrefix, configSearchKey, matchesTerms, type TrendConfig } from './config.ts'

export function database(dir: string) {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'watcher.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS jobs(day TEXT, provider TEXT, key TEXT, state TEXT, cost INTEGER, run TEXT DEFAULT '', message TEXT DEFAULT '', payload TEXT DEFAULT '', PRIMARY KEY(day,provider,key));
    CREATE TABLE IF NOT EXISTS editions(day TEXT PRIMARY KEY, payload TEXT);
  `)
  return db
}

function monthlyJobCost(db: DatabaseSync, month: string, provider: string) {
  return Number(db.prepare('SELECT coalesce(sum(cost),0) AS total FROM jobs WHERE day LIKE ? AND provider=?')
    .get(month + '%', provider)?.total)
}

export function currentApifySpend(dbPath: string) {
  const month = isoDay(Date.now()).slice(0, 7)
  if (!existsSync(dbPath)) return { month, usd: 0 }
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const hasJobs = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='jobs'").get()
    return { month, usd: hasJobs ? monthlyJobCost(db, month, 'apify') / 1e6 : 0 }
  } finally {
    db.close()
  }
}

// Everything we store about a video (links, previews, counters, captions) is kept for 30 days.
export const retentionDays = 30
export const retentionCutoff = (day: string) => isoDay(Date.parse(day) - (retentionDays - 1) * dayMs)
// Drops editions and video payloads older than the retention window. The cost of a job stays
// until its calendar month is over, because the monthly Apify budget is summed per month.
export function purgeOld(db: DatabaseSync, day: string) {
  const cutoff = retentionCutoff(day)
  db.prepare('DELETE FROM editions WHERE day<?').run(cutoff)
  db.prepare("UPDATE jobs SET payload='' WHERE day<? AND payload!=''").run(cutoff)
  db.prepare('DELETE FROM jobs WHERE day<? AND substr(day,1,7)<?').run(cutoff, day.slice(0, 7))
}
type Packet = {
  key: string
  market: string
  queries: Job['queries']
  at: number
  hits: Hit[]
  metrics: Metric[]
  missing: string[]
  exhausted?: boolean
}
// Most-liked searches are the daily discovery now, so by default every finished job counts.
function packets(db: DatabaseSync, day: string, provider: string, likedOnly: boolean, searchKeys: Set<string> | null): Packet[] {
  return db
    .prepare(
      "SELECT key, payload FROM jobs WHERE day=? AND provider=? AND state='done' AND payload!='' AND (? = 0 OR key LIKE 'liked-%') ORDER BY key",
    )
    .all(day, provider, Number(likedOnly))
    .filter(r => searchKeys ? searchKeys.has(String(r.key)) : !String(r.key).startsWith(configJobPrefix))
    .map(r => searchKeys ? JSON.parse(String(r.payload)) : canonicalPacket(JSON.parse(String(r.payload))))
}
// Searches stored before the 8 Dec 2026 topic merge count toward the merged topics.
function canonicalPacket(p: Packet): Packet {
  if (!p.hits?.some(h => mergedTopics[h.topic]) && !p.queries?.some(q => mergedTopics[q.topic])) return p
  return { ...p, hits: p.hits.map(h => ({ ...h, topic: canonicalTopic(h.topic) })),
    queries: p.queries.map(q => ({ ...q, topic: canonicalTopic(q.topic) })) }
}
// Job keys name the topic, so renaming or reordering topics never mixes up stored searches.
export const topicSlug = (topic: string) => 'topic-' + topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
function aiDiscoveries(packets: Packet[]) {
  return packets.flatMap(p => p.hits.filter(h => h.topic === aiTopic))
}
export function archivedAiDiscoveries(path: string) {
  const db = new DatabaseSync(path, { readOnly: true })
  const hits = new Map<string, Hit[]>()
  try {
    const rows = db.prepare(`SELECT day, provider, payload FROM jobs WHERE state='done' AND payload!=''
      AND (key LIKE 'liked-ai-%' OR key LIKE 'ai-%' OR key LIKE 'week-%')`).iterate()
    for (const row of rows) {
      const key = row.day + '/' + row.provider
      const found = aiDiscoveries([JSON.parse(String(row.payload))])
      if (found.length) hits.set(key, [...(hits.get(key) ?? []), ...found])
    }
    return hits
  } finally { db.close() }
}
function measurements(p: Packet[]) {
  // Refreshes are authoritative when discovery also returned the same video.
  const map = new Map<string, Metric>()
  for (const x of [...p].sort(
    (a, b) =>
      Number(a.key.startsWith('refresh')) - Number(b.key.startsWith('refresh')),
  )) {
    for (const m of x.metrics)
      if (!map.has(m.id) || (m.views != null && (map.get(m.id)!.views == null || m.at >= map.get(m.id)!.at)))
        map.set(m.id, m)
  }
  return map
}
export function queue(hits: Hit[], day: string, limit: number) {
  const n = Math.floor(Date.parse(day) / dayMs)
  const groups: Video[][] = []
  for (let turn = 0; turn < 2; turn++)
    for (let i = 0; i < topics.length; i++) {
      const market = markets[(i + turn + n) % 2],
        topic = topics[(i + n) % topics.length][0]
      const g = hits
        .filter(
          (h) => h.topic === topic && h.market === market && h.v.views != null && relevantVideo(h.v, topic),
        )
        .map((h) => h.v)
      g.sort(
        (a, b) => (b.views ?? 0) - (a.views ?? 0) || a.id.localeCompare(b.id),
      )
      if (g.length && (i + n) % 2) {
        const velocity = (v: Video) => (v.views ?? 0) / Math.max(3600000, Date.parse(day) - (v.published ?? 0))
        g.sort((a,b) => velocity(b) - velocity(a))
      }
      groups.push(g)
    }
  // Put one AI candidate per market into the same bounded refresh queue.
  for (const market of markets) {
    const candidates = hits.filter(h => h.market === market && h.topic === aiTopic && h.v.views != null && relevantVideo(h.v, aiTopic))
      .map(h => h.v).sort((a,b) => (b.views ?? 0) - (a.views ?? 0))
    if (candidates.length) groups.unshift(candidates)
  }
  const picked = new Map<string, Video>()
  for (
    let round = 0;
    groups.some((g) => g.length > round) && picked.size < limit;
    round++
  )
    for (const group of groups) {
      const v = group[round]
      if (v) picked.set(v.id, v)
      if (picked.size === limit) break
    }
  return [...picked.values()]
}
export const likedDepth = { week: 10, month: 10 }
function configuredPlans(config: TrendConfig, day: string, monthDue: (key: string) => boolean): Job[] {
  const turn = Math.floor(Date.parse(day) / dayMs)
  const weekly: Job[] = [], monthly: Job[] = []
  for (const topic of config.topics) {
    const start = turn * topic.queriesPerDay % topic.keywords.length
    const queries = Array.from({ length: topic.queriesPerDay }, (_, i) => ({
      topic: topic.name,
      query: topic.keywords[(start + i) % topic.keywords.length],
    }))
    const base = { market: markets[0], region: config.region, queries, videos: [] }
    const key = configSearchKey(config.region, topic)
    weekly.push({ ...base, key: key + '-PAST_WEEK', publishDays: 7, depth: likedDepth.week,
      cost: likedSearchCost(queries.length, likedDepth.week) })
    if (monthDue(key + '-PAST_MONTH')) monthly.push({ ...base, key: key + '-PAST_MONTH', publishDays: 30,
      depth: likedDepth.month, cost: likedSearchCost(queries.length, likedDepth.month) })
  }
  return [...weekly, ...monthly]
}

export function plans(provider: string, day: string, prev: Hit[], monthly = false): Job[] {
  // Apify measures growth when a video is found again by the next day's search, with no paid refresh.
  const selected = provider === 'apify' ? [] : queue(prev, day, 50)
  const jobs: Job[] = []
  for (let i = 0; i < selected.length; i += 10) {
    const videos = selected.slice(i, i + 10)
    jobs.push({
      key: 'refresh-' + i,
      market: '',
      queries: [],
      videos,
      cost: 10000,
    })
  }
  for (const market of markets) {
    if (provider === 'apify') {
      const all = weeklyQueries(day, market)
      const names = [...new Set(all.map(q => q.topic))]
      const periods = monthly ? [[7, 'PAST_WEEK'], [30, 'PAST_MONTH']] as const : [[7, 'PAST_WEEK']] as const
      for (const [publishDays, period] of periods) {
        const depth = publishDays === 7 ? likedDepth.week : likedDepth.month
        for (const topic of names) {
          const queries = all.filter(q => q.topic === topic)
          const slug = topic === aiTopic ? 'ai' : topicSlug(topic)
          jobs.push({ key: 'liked-' + slug + '-' + period, market, queries, videos: [], depth, publishDays,
            cost: likedSearchCost(queries.length, depth) })
        }
      }
      continue
    }
    for (const [i, query] of keywords(day, market).entries()) {
      jobs.push({
        key: 'search-' + market + '-' + i,
        market,
        queries: [query],
        videos: [],
        cost: 10000,
      })
    }
  }
  return jobs
}
export function edition(
  day: string,
  provider: string,
  previous: Packet[],
  today: Packet[],
  errors: any[],
  cost: number,
  history: Packet[] = [],
  config?: TrendConfig,
) {
  const current = measurements(today),
    before = measurements(previous)
  const cutoff = Math.max(...today.map((p) => p.at))
  const hits = today.flatMap((p) => p.hits)
  const past = previous.flatMap((p) => p.hits)
  const snapshots = measurements([...history, ...previous])
  const sections = []
  const topicNames = config?.topics.map(topic => topic.name) ?? topics.map(([topic]) => topic)
  for (const market of markets)
    for (const topic of topicNames) {
      const belongs = (h: Hit) =>
        h.market === market &&
        (h.topic === topic ||
          (!config && topic === 'Life in Europe' && european(h.v.title)))
      const fresh = hits.filter(belongs)
      const refreshIds = new Set(today.flatMap((p) => p.missing))
      const relevant = [
        ...past.filter((h) => current.has(h.v.id) && belongs(h)),
        ...fresh,
      ]
      const data = section(
        relevant,
        new Set(fresh.map((h) => h.v.id)),
        current,
        before,
        cutoff,
      )
      const weeklyVideos = new Map<string, Video & { observedAt: number }>()
      for (const packet of [...history, ...previous, ...today]) {
        for (const h of packet.hits) {
          if (!belongs(h) || !h.v.published || h.v.published < cutoff-7*dayMs || h.v.published > cutoff) continue
          const metric = current.get(h.v.id) ?? snapshots.get(h.v.id)
          weeklyVideos.set(h.v.id, {...h.v, views: metric?.views ?? h.v.views, likes: metric?.likes ?? h.v.likes ?? null,
            isAd: Boolean(metric?.isAd || h.v.isAd), observedAt: metric?.at ?? h.at})
        }
      }
      const weekly = [...weeklyVideos.values()].sort((a,b) => (b.views ?? -1)-(a.views ?? -1))
      const checked = today.some(
        (p) => p.market === market && p.queries.some((q) => q.topic === topic),
      )
      const missing = new Set(
        past
          .filter(
            (h) => belongs(h) && refreshIds.has(h.v.id) && !current.has(h.v.id),
          )
          .map((h) => h.v.id),
      ).size
      sections.push({ market, topic, checked, missing, weekly, ...data })
    }
  const aiSections = config ? [] : markets.map(market => {
    const inMarket = (h: Hit) => h.market === market && h.topic === aiTopic && relevantVideo(h.v, aiTopic)
    const fresh = hits.filter(inMarket)
    const tracked = [...past.filter(h => current.has(h.v.id) && inMarket(h)), ...fresh]
    const rows = section(tracked, new Set(fresh.map(h => h.v.id)), current, before, cutoff)
    return { market, checked: today.some(p => p.market === market && p.queries.some(q => q.topic === aiTopic)),
      videos: [...rows.ranked, ...rows.rest] }
  })
  return { day, provider, at: cutoff, cost, errors, sections, aiSections }
}
const likedSearches = {
  travel: { topic: 'Travel', prefix: 'liked-', terms: ['travel'], depth: 20 },
  sights: { topic: 'Sights', prefix: 'liked-sights-expanded-',
    terms: ['national parks', 'museum tour', 'castles to visit', 'scenic viewpoints', 'Mont Saint Michel', 'Dolomites'], depth: 10 },
  cost: { topic: 'Life in Europe', prefix: 'liked-cost-', terms: ['what I spend in a week', 'grocery prices'], depth: 10 },
  culture: { topic: 'Culture Shock', prefix: 'liked-culture-broad-', terms: ['culture shock', 'reverse culture shock', 'culture shock in Europe'], depth: 10 },
  immigration: { topic: 'Expats & Immigration', prefix: 'liked-immigration-stories-', terms: ['immigration story', 'immigrant parents'], depth: 6 },
}
const remainingQueries = [
  {topic:'Life in Europe', terms:['living in Europe', 'life in Germany']},
  {topic:'Expats & Immigration', terms:['expat life', 'living abroad', 'citizenship ceremony', 'green card interview']},
  {topic:'City Life', terms:['NYC subway', 'living in New York City']},
  {topic:'Comedy', terms:['relatable skit', 'office comedy']},
].flatMap(({topic, terms}) => terms.map(query => ({topic,query})))
const likedPeriods = ['PAST_WEEK', 'PAST_MONTH'] as const

export async function collect(
  dir: string,
  provider: string,
  token: string,
  clock = Date.now,
  fetchJob = runJob,
  expand = false,
  mostLiked: boolean | string = false,
  config?: TrendConfig,
) {
  if (config && (provider !== 'apify' || expand || mostLiked)) {
    throw Error('A custom config supports collect with the Apify provider')
  }
  const lock = database(join(dir, 'lock'))
  try {
    lock.exec('BEGIN IMMEDIATE')
    const db = database(dir)
    try {
      const day = isoDay(clock()),
        prev = isoDay(Date.parse(day) - dayMs)
      // Month-wide most-liked search: about once a week, or resume one that started today.
      const sweepKey = "(key GLOB 'liked-t[0-9]*-PAST_MONTH' OR key GLOB 'liked-topic-*-PAST_MONTH')"
      const lastSweep = db.prepare(`SELECT 1 FROM jobs WHERE provider=? AND day>? AND day<? AND state='done' AND ${sweepKey} LIMIT 1`)
        .get(provider, isoDay(Date.parse(day) - 7 * dayMs), day)
      const sweepToday = db.prepare(`SELECT 1 FROM jobs WHERE provider=? AND day=? AND ${sweepKey} LIMIT 1`).get(provider, day)
      const activeTopics = new Map(config?.topics.map(topic => [topic.name, topic]))
      const searchKeys = config ? new Set(config.topics.flatMap(topic =>
        likedPeriods.map(period => configSearchKey(config.region, topic) + '-' + period))) : null
      const savedPackets = (date: string, likedOnly = false) => packets(db, date, provider, likedOnly, searchKeys)
      const recentSweep = db.prepare("SELECT 1 FROM jobs WHERE provider=? AND key=? AND day>? AND day<? AND state='done' LIMIT 1")
      const olderThan = isoDay(Date.parse(day) - 7 * dayMs)
      const yesterday = savedPackets(prev), jobs = config
        ? configuredPlans(config, day, key => !recentSweep.get(provider, key, olderThan, day))
        : plans(provider, day, yesterday.flatMap((p) => p.hits), !lastSweep || Boolean(sweepToday))
      if (provider === 'tikhub') {
        const base = jobs.filter(j => j.queries.length)
        const unit = Number(process.env.TIKHUB_SEARCH_USD || 0.01)
        if (!Number.isFinite(unit) || unit < 0.001) throw Error('Check TIKHUB_SEARCH_USD')
        for (const job of base) job.cost = Math.ceil(unit * 1e6)
        for (let page = 0; page < 5; page++) {
          for (const job of base) {
            const alt = keywords(isoDay(Date.parse(day) + dayMs), job.market)
              .find(q => q.topic === job.queries[0].topic)!
            if (page) jobs.push({ ...job, key: job.key + '-p' + page, offset: page * 20 })
            jobs.push({ ...job, queries: [alt], key: job.key + '-alt-p' + page, offset: page * 20 })
          }
        }
      }
      const configured = Number(process.env.TIKHUB_MONTHLY_USD ?? 0)
      const usd = (name: string, fallback: number) => {
        const value = Number(process.env[name] || fallback)
        if (!Number.isFinite(value) || value < 0) throw Error('Check ' + name + ' in .env')
        return Math.round(value * 1e6)
      }
      // Every Apify start, manual ones included, counts toward both ceilings.
      const daily = usd('APIFY_DAILY_USD', 0.35)
      const limit =
        provider === 'apify'
          ? usd('APIFY_MONTHLY_USD', 5)
          : Math.round(
              Math.max(
                0,
                Math.min(7.13, Number.isFinite(configured) ? configured : 0),
              ) * 1e6,
            )
      const month = day.slice(0, 7)
      // Apify rejected these starts before it created a run. Older versions kept the reservation.
      if (provider === 'apify') db.prepare(`UPDATE jobs SET cost=0 WHERE day LIKE ? AND provider='apify'
        AND state='failed' AND run='' AND message='HTTP 402' AND cost>0`).run(month + '%')
      if (mostLiked === 'ai') {
        if (provider !== 'apify') throw Error('The monthly AI search needs Apify.')
        for (const market of markets) {
          const terms = market === 'US' ? ['AI generated video', 'AI video', '#aigenerated']
            : ['vidéo générée par IA', 'vidéo IA', '#aivideo']
          const queries = terms.map(query => ({ topic:aiTopic, query }))
          const depth = 8
          jobs.push({ key:'ai-month-' + market, weekly:true, monthlyDiscovery:true, depth,
            market, queries, videos:[], cost:1000 + 158 * depth * queries.length })
        }
      } else if (mostLiked) {
        if (provider !== 'apify') throw Error('The most-liked search needs Apify.')
        const name = mostLiked === true ? 'travel' : mostLiked
        if (name !== 'remaining' && !Object.hasOwn(likedSearches, name)) {
          throw Error('Most-liked topic: ' + [...Object.keys(likedSearches), 'remaining', 'ai'].join(', '))
        }
        const search = likedSearches[name as keyof typeof likedSearches]
        const queries = search ? search.terms.map(query => ({topic:search.topic,query})) : remainingQueries
        const depth = search?.depth ?? 5
        for (const likedPeriod of likedPeriods) {
          jobs.push({ key:(search?.prefix ?? 'liked-remaining-') + likedPeriod, market:'US', queries,
            videos:[], depth, cost:1000 + 7600 * depth * queries.length, likedPeriod })
        }
      }
      if (mostLiked === 'remaining') {
        const queries = [
          {topic:'Life in Europe',query:'moving to Europe'},
          {topic:'Life in Europe',query:'American living in Germany'},
          {topic:'Expats & Immigration',query:'I became a US citizen'},
          {topic:'Expats & Immigration',query:'oath ceremony'},
        ]
        for (const likedPeriod of likedPeriods) {
          jobs.push({key:'liked-first-person-'+likedPeriod, market:'US', queries, videos:[],
            depth:5, cost:1000 + 7600 * 5 * queries.length, likedPeriod})
        }
      }
      if (expand) {
        if (provider !== 'apify') throw Error('The expanded search is available with Apify only.')
        const existing = db.prepare("SELECT min(day) AS day FROM jobs WHERE day LIKE ? AND provider=? AND key LIKE 'expand-%' AND (state!='retryable' OR run!='')").get(month + '%', provider)
        if (existing?.day && existing.day !== day) throw Error('The expanded search already ran this month on '+existing.day)
        const alternateDay = isoDay(Date.parse(day)+dayMs)
        for (const market of markets) {
          const queries = keywords(alternateDay,market)
          const depth = 2
          jobs.push({ key:'expand-'+market, market,queries,videos:[],depth,cost:1000+7600*depth*queries.length })
        }
      }
      const spent = () => monthlyJobCost(db, month, provider)
      if (provider === 'apify' && !expand && !mostLiked && jobs.reduce((sum, job) => sum + job.cost, 0) > limit - spent()) {
        const dailyAi = (job: Job) => job.weekly && job.queries[0]?.topic === aiTopic
        jobs.sort((a, b) => Number(dailyAi(b)) - Number(dailyAi(a)))
      }
      const spentToday = () => Number(db.prepare(
        'SELECT coalesce(sum(cost),0) AS total FROM jobs WHERE day=? AND provider=?').get(day, provider)?.total)
      const errors: { job: string; message: string }[] = []
      const exhausted = new Set(savedPackets(day).filter(p => p.exhausted)
        .map(p => p.market + '/' + p.queries[0]?.query))
      for (const job of jobs) {
        const stream = job.market + '/' + job.queries[0]?.query
        if (job.offset && exhausted.has(stream)) continue
        const id = [day, provider, job.key]
        const old = db
          .prepare('SELECT * FROM jobs WHERE day=? AND provider=? AND key=?')
          .get(...id)
        if (old?.state === 'done') continue
        // A resumed dataset can include topics that now have their own job.
        const submittedQueries = job.queries
        if (old?.run && job.key === 'week-' + job.market) job.queries = weeklyQueries(day, job.market)
        if (old && !old.run && old.state !== 'retryable') {
          errors.push({
            job: job.key,
            message: String(
              old.message || 'Request sent, result unknown',
            ),
          })
          continue
        }
        if ((!old || old.state === 'retryable') && spent() + job.cost > limit) {
          errors.push({ job: job.key, message: 'Monthly limit' })
          continue
        }
        if (provider === 'apify' && (!old || old.state === 'retryable') && spentToday() + job.cost > daily) {
          errors.push({ job: job.key, message: 'Daily limit' })
          continue
        }
        if (old?.state === 'retryable')
          db.prepare(
            "UPDATE jobs SET state='pending',cost=?,message='' WHERE day=? AND provider=? AND key=?",
          ).run(job.cost, ...id)
        if (!old)
          db.prepare(
            "INSERT INTO jobs(day,provider,key,state,cost) VALUES(?,?,?,'pending',?)",
          ).run(...id, job.cost)
        try {
          const answer = await fetchJob(
            provider,
            token,
            job,
            String(old?.run ?? ''),
            (run) => {
              db.prepare(
                'UPDATE jobs SET run=? WHERE day=? AND provider=? AND key=?',
              ).run(run, ...id)
            },
          )
          const at = answer.at
          const hits: Hit[] = [],
            metrics: Metric[] = []
          for (const { v, query } of answer.results) {
            if (job.videos.length && !job.videos.some((x) => x.id === v.id))
              continue
            metrics.push({ id: v.id, views: v.views, likes: v.likes, isAd: v.isAd, at })
            const q = job.queries.find((q) => q.query === query)
            if (q) hits.push({ v, at, market: job.market, ...q })
          }
          const missing = job.videos
            .filter((v) => !metrics.some((m) => m.id === v.id))
            .map((v) => v.id)
          if (answer.exhausted) exhausted.add(stream)
          const packet: Packet = {
            exhausted: answer.exhausted,
            key: job.key,
            market: job.market,
            queries: job.queries.filter(q => submittedQueries.some(s => s.query === q.query) || hits.some(h => h.query === q.query)),
            at,
            hits,
            metrics,
            missing,
          }
          // Keep the conservative reserve if the platform reports compute usage only.
          const charge = Math.max(
            job.cost,
            Math.ceil((answer.actual ?? 0) * 1e6),
          )
          db.prepare(
            "UPDATE jobs SET payload=?,state='done',cost=?,message='' WHERE day=? AND provider=? AND key=?",
          ).run(JSON.stringify(packet), charge, ...id)
        } catch (e) {
          const cause = e instanceof Error ? e.cause : null
          const dnsFailure = cause instanceof Error && 'code' in cause &&
            (cause.code === 'ENOTFOUND' || cause.code === 'EAI_AGAIN')
          const message = dnsFailure ? 'DNS: API address unreachable' :
            e instanceof Error ? e.message : 'Source error'
          const retryable =
            (dnsFailure || /^HTTP (401|403|429)$/.test(message)) &&
            !db
              .prepare(
                'SELECT run FROM jobs WHERE day=? AND provider=? AND key=?',
              )
              .get(...id)?.run
          if (retryable)
            db.prepare(
              "UPDATE jobs SET state='retryable',cost=0,message=? WHERE day=? AND provider=? AND key=?",
            ).run(message, ...id)
          else
            db.prepare(
              `UPDATE jobs SET state='failed',message=?,
                cost=CASE WHEN provider='apify' AND run='' AND ?='HTTP 402' THEN 0 ELSE cost END
                WHERE day=? AND provider=? AND key=?`,
            ).run(message, message, ...id)
          errors.push({ job: job.key, message })
        }
      }
      const today = savedPackets(day)
      const status = { day, provider, issues: errors, checkedAt: clock() }
      atomic(join(dir, 'status.json'), status)
      if (!today.length)
        throw Error(errors[0]?.message ?? 'No successful requests')
      const baseIssue = edition(
        day,
        provider,
        yesterday,
        today,
        errors,
        spent() / 1e6,
        Array.from({length:6}, (_, i) => savedPackets(isoDay(Date.parse(day)-(7-i)*dayMs))).flat(),
        config,
      )
      const likedPackets = savedPackets(day, true).filter(p => likedPeriods.some(period => p.key.endsWith('-' + period)))
      // The monthly sweep runs about once a week. Show the latest one on the days in between.
      const monthTopics = new Set(likedPackets.filter(p => p.key.endsWith('-PAST_MONTH')).flatMap(p => p.queries.map(q => q.topic)))
      for (let back = 1; back < 7; back++) {
        const older = savedPackets(isoDay(Date.parse(day) - back * dayMs), true)
          .filter(p => p.key.endsWith('-PAST_MONTH') && p.queries.length && !p.queries.some(q => monthTopics.has(q.topic)))
        likedPackets.push(...older)
        for (const p of older) for (const q of p.queries) monthTopics.add(q.topic)
      }
      const chartTopics = new Set(likedPackets.flatMap(p => p.queries.map(q => q.topic)))
      const charts = [...chartTopics].flatMap(topic => {
        const byPeriod = likedPeriods.map(period => likedPackets.filter(p =>
          p.key.endsWith('-' + period) && p.queries.some(q => q.topic === topic)
        ))
        return byPeriod.flatMap((packets, index) => {
          if (!packets.length) return []
          const week = index === 0
          const poolPeriods = !config && remainingQueries.some(q => q.topic === topic)
          const sources = poolPeriods ? byPeriod.flat() : week ? packets : [...byPeriod[0], ...packets]
          const at = Math.max(...(poolPeriods ? sources : packets).map(p => p.at))
          const hits = sources.flatMap(p => p.hits.filter(h => h.topic === topic)).sort((a,b) => a.at-b.at)
          const unique = new Map(hits.map(h => [h.v.id, h.v]))
          const custom = activeTopics.get(topic)
          const relevant = (v: Video) => custom ? organicVideo(v) && matchesTerms(custom, v.title, v.hashtags)
            // The search phrase already defines the topic. Keep only the ad and AI-evidence checks.
            // Luxembourg still needs a mention of the country, as its searches pull in unrelated hits.
            : relevantVideo(v, topic === aiTopic || topic === localTopic ? topic : undefined)
          const videos = [...unique.values()].filter(v => (v.likes ?? 0) >= (custom?.minLikes ?? likeFloor(topic))
            && relevant(v)
            && v.published != null && v.published >= at - (week ? 7 : 30)*dayMs && v.published <= at)
          return [{ topic, queries:[...new Set(sources.flatMap(p => p.queries.filter(q => q.topic === topic).map(q => q.query)))], period:week ? 'Past week' : 'Past month',
            week, count:unique.size, at, videos: week
              // A fresh clip is "hotter" than an older one with more likes: rank the week by likes per day,
              // counting at least six hours so that a clip from the last hour does not jump to the top.
              ? videos.map(v => ({ ...v, likesPerDay: Math.round(v.likes! / (Math.max(6 * 3600000, at - v.published!) / dayMs)) }))
                  .sort((a,b) => b.likesPerDay - a.likesPerDay || a.id.localeCompare(b.id))
              : videos.sort((a,b) => b.likes! - a.likes! || a.id.localeCompare(b.id)) }]
        })
      })
      const issue = { ...baseIssue, configured: Boolean(config), mostLiked: charts,
        aiDiscoveries: config ? [] : aiDiscoveries([...today, ...likedPackets]) }
      db.prepare('INSERT OR REPLACE INTO editions VALUES(?,?)').run(
        day,
        JSON.stringify(issue),
      )
      purgeOld(db, day)
      return issue
    } finally {
      db.close()
    }
  } finally {
    lock.close()
  }
}
export function atomic(path: string, value: unknown) {
  const tmp = path + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(value))
  renameSync(tmp, path)
}
