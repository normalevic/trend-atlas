import { aiMinLikes, minLikes } from './selection.ts'
import { aiTopic, normalize, type Video } from './model.ts'

export type Job = {
  key: string
  market: string
  queries: { topic: string; query: string }[]
  videos: Video[]
  cost: number
  offset?: number
  region?: string
  weekly?: boolean
  monthlyDiscovery?: boolean
  depth?: number
  likedPeriod?: 'PAST_WEEK' | 'PAST_MONTH'
  // Most-liked keyword search over the last N days (kaitoeasyapi actor, pay per result).
  publishDays?: 7 | 30
}
export const likedSearchActor = 'kaitoeasyapi~tiktok-search-scraper'
// $0.25 per 1 000 results on the Free plan plus a small reserve for the start, in micro-USD.
export const likedSearchCost = (queries: number, depth: number) => 2000 + 250 * queries * depth
export type Result = { v: Video; query: string }
export async function json(url: string, token: string, body?: unknown) {
  const response = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    method: body === undefined ? 'GET' : 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
  })
  if (!response.ok) {
    const type = response.status === 400 ? (await response.json().catch(() => null))?.error?.type : null
    throw Error('HTTP ' + response.status + (typeof type === 'string' && /^[a-z0-9-]+$/.test(type) ? ' ' + type : ''))
  }
  // Node 24 exposes the original token for numeric IDs larger than 2^53.
  return JSON.parse(await response.text(), (_k, v, ctx) =>
    typeof v === 'number' && Number.isInteger(v) && !Number.isSafeInteger(v)
      ? ctx.source
      : v,
  )
}
export async function runJob(
  provider: string,
  token: string,
  job: Job,
  runId: string,
  saveRun: (id: string) => void,
) {
  const lookup = job.videos.length > 0
  let exhausted = false
  let rows: any[],
    at = Date.now(),
    actual: number | null = null
  if (provider === 'apify') {
    const base = 'https://api.apify.com/v2'
    if (!runId && job.publishDays) {
      // The region sets where TikTok "sees" the search from. GB leans to European English-language creators.
      const input = { keywords: job.queries.map(q => q.query), region: job.region ?? (process.env.TREND_SEARCH_REGION || 'GB'), sortType: '1',
        publishTime: String(job.publishDays), maxResultsPerKeyword: job.depth ?? 10 }
      const run = await json(base + '/acts/' + likedSearchActor + '/runs?timeout=900&maxTotalChargeUsd=' + job.cost / 1e6 +
        '&maxItems=' + job.queries.length * (job.depth ?? 10), token, input)
      runId = run.data?.id
      if (!runId) throw Error('Apify returned no run ID')
      saveRun(runId)
    }
    if (!runId) {
      const input = job.weekly ? {
        keywords: job.queries.map(q => q.query), resultsPerKeyword: job.depth,
        sortBy: 'relevance', publishedWithin: job.monthlyDiscovery ? 'month' : 'week', region: job.market,
        minLikes: job.queries.every(q => q.topic === aiTopic) ? aiMinLikes : minLikes,
        ...(job.key === 'travel-US' || job.monthlyDiscovery ? { keepUnmatched: true } : {}),
      } : lookup
        ? { postURLs: job.videos.map((v) => v.url), scrapeRelatedVideos: false }
        : {
            searchQueries: job.queries.map((q) => q.query),
            resultsPerPage: job.depth ?? 1,
            ...(job.depth ? {videoSearchSorting: 'MOST_LIKED'} : {}),
            proxyCountryCode: job.market,
            videoSearchDateFilter: job.likedPeriod ?? 'PAST_24_HOURS',
            searchSection: '/video',
          }
      const run = await json(
        base +
          (job.weekly ? '/acts/dami_studio~tiktok-search-scraper/runs?memory=512&timeout=1200&maxTotalChargeUsd=' + job.cost / 1e6 + '&maxItems=' : '/acts/clockworks~tiktok-scraper/runs?timeout=240&maxItems=') +
          (lookup ? job.videos.length : job.queries.length * (job.depth ?? 1)),
        token,
        input,
      )
      runId = run.data?.id
      if (!runId) throw Error('Apify returned no run ID')
      saveRun(runId)
    }
    let run
    for (let i = 0; i < (job.weekly || job.publishDays ? 54 : 12); i++) {
      run = (
        await json(
          base +
            '/actor-runs/' +
            encodeURIComponent(runId) +
            '?waitForFinish=25',
          token,
        )
      ).data
      if (['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING'].includes(run.status))
        continue
      break
    }
    if (run?.status !== 'SUCCEEDED')
      throw Error('Apify: ' + (run?.status ?? 'unknown status'))
    rows = await json(
      base +
        '/datasets/' +
        encodeURIComponent(run.defaultDatasetId) +
        '/items?clean=true',
      token,
    )
    at = Date.parse(run.finishedAt)
    actual = typeof run.usageTotalUsd === 'number' ? run.usageTotalUsd : null
  } else {
    const base = 'https://api.tikhub.io/api/v1/tiktok/app/v3/'
    const params = new URLSearchParams({
      keyword: job.queries[0]?.query ?? '',
      count: '20',
      offset: String(job.offset ?? 0),
      sort_type: '1',
      publish_time: '7',
      region: job.market,
    })
    const response = lookup
      ? await json(
          base + 'fetch_multi_video',
          token,
          job.videos.map((v) => v.id),
        )
      : await json(base + 'fetch_video_search_result?' + params, token)
    if (response.code != null && response.code !== 200)
      throw Error('TikHub: ' + response.code)
    const d = response.data
    rows = Array.isArray(d)
      ? d
      : (d?.aweme_details ?? d?.aweme_list ?? d?.data ?? d?.search_item_list)
    exhausted = d?.has_more === 0 || d?.has_more === false || (Array.isArray(rows) && rows.length === 0)
    at = Date.now()
  }
  if (!Array.isArray(rows)) throw Error('Unknown provider response format')
  const results: Result[] = []
  for (const raw of rows) {
    if (raw?.error) {
      if (!lookup) throw Error('The source reported a search error')
      continue
    }
    if ((job.weekly || job.publishDays) && !raw.id) continue
    const v = normalize(raw)
    if (!v) continue
    const query = lookup
      ? ''
      : job.queries.length === 1
        ? job.queries[0].query
        : (raw.searchKeyword ?? raw.searchQuery)
    if (!lookup && !job.queries.some((q) => q.query === query))
      throw Error('The source omitted the search query of a result')
    results.push({ v, query })
  }
  return { results, at, actual, exhausted }
}
