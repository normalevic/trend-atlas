// Which topics an edition has and which videos the grid shows for a topic, period and sort order.
// Plain TypeScript without JSX, so the Node tests import it directly.

export const ALL = '*'
export type Period = 'week' | 'month'
export type Sort = 'velocity' | 'likes'
export const periodDays: Record<Period, number> = { week: 7, month: 30 }

export type Video = {
  id: string
  title?: string
  url: string
  cover?: string
  play?: string
  likes?: number | null
  views?: number | null
  comments?: number | null
  shares?: number | null
  saves?: number | null
  published?: number | null
  observedAt?: number
  // Daily like growth from two measurements and the time of the latest one (yt-dlp re-measurement).
  likesGrowth?: number | null
  measuredAt?: number
}
export type Chart = { topic?: string; week?: boolean; at: number; queries?: string[]; videos: Video[] }
export type Issue = {
  day: string
  at: number
  provider?: string
  configured?: boolean
  sections?: { topic: string }[]
  mostLiked?: Chart[]
  ai?: { market: string; monthly: Video[] }[]
}
export type Problem = { job: string; message: string; topic?: string; period?: Period }
export type Payload = {
  live: Issue[]
  demo: Issue[]
  // Base64 cover (jpg) and clip (mp4) per demo file, only on the demo page.
  demoMedia?: Record<string, { cover: string; play: string }>
  preview: boolean
  publicFeed?: boolean
  resolver?: boolean
  status: { day: string; issues?: Problem[] } | null
  apifySpend: { month: string; usd: number } | null
  aiMinLikes: number
  aiTopic: string
  localTopic: string
  retentionDays: number
}
export type Card = Video & { topic: string; at: number; likesPerDay: number | null }
export type Group = { topic: string; queries: string[]; missing: boolean; cards: Card[] }

const dayMs = 86400000

// Likes gained over the last day when the video was measured twice; otherwise likes per day
// since publication, counting at least six hours for a brand-new clip.
export function likesPerDay(video: Video, at: number): number | null {
  if (video.likesGrowth != null) return video.likesGrowth
  if (video.published == null || video.likes == null) return null
  return Math.round(video.likes / (Math.max(6 * 3600000, at - video.published) / dayMs))
}

export function sortCards(cards: Card[], sort: Sort): Card[] {
  const key = sort === 'velocity' ? 'likesPerDay' : 'likes'
  return [...cards].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1) || a.id.localeCompare(b.id))
}

function toCards(videos: Video[], at: number, topic: string): Card[] {
  return videos.map((video) => ({ ...video, topic, at, likesPerDay: likesPerDay(video, at) }))
}

// One group per topic that has a chart in this edition, in the collector's topic order, AI videos last.
// A topic without a chart for the chosen period stays in the list and is marked missing.
export function topicGroups(issue: Issue, period: Period, sort: Sort, aiTopic: string | null, market = 'US'): Group[] {
  const charts = issue.mostLiked ?? []
  const topicOf = (chart: Chart) => chart.topic ?? 'Travel'
  const order = [...new Set([...(issue.sections ?? []).map((s) => s.topic), ...charts.map(topicOf)])]
  const groups: Group[] = []
  for (const topic of order) {
    if (topic === aiTopic) continue
    const own = charts.filter((chart) => topicOf(chart) === topic)
    if (!own.length) continue
    const chart = own.find((c) => Boolean(c.week) === (period === 'week'))
    groups.push({
      topic,
      queries: (chart ?? own[0]).queries ?? [],
      missing: !chart,
      cards: chart ? sortCards(toCards(chart.videos, chart.at, topic), sort) : [],
    })
  }
  // AI videos come from the 30-day sample assembled across editions, cut to the chosen period.
  const ai = issue.ai?.find((g) => g.market === market)
  if (ai && aiTopic) {
    const at = Math.max(issue.at, ...ai.monthly.map((v) => v.observedAt ?? 0))
    const since = at - periodDays[period] * dayMs
    const recent = ai.monthly.filter((v) => v.published != null && v.published >= since)
    groups.push({
      topic: aiTopic,
      queries: charts.find((c) => c.topic === aiTopic)?.queries ?? [],
      missing: false,
      cards: sortCards(toCards(recent, at, aiTopic), sort),
    })
  }
  return groups
}

// "All topics" is one ranking of every topic's videos; a video found under two topics appears once.
export function mergeGroups(groups: Group[], sort: Sort): Card[] {
  const seen = new Set<string>()
  const merged: Card[] = []
  for (const card of sortCards(groups.flatMap((g) => g.cards), sort)) {
    if (seen.has(card.id)) continue
    seen.add(card.id)
    merged.push(card)
  }
  return merged
}

// The charts a partial collection may have shortened, e.g. "Comedy (month)".
export function affectedCharts(problems: Problem[]): string[] {
  return [...new Set(problems.flatMap((p) => (p.topic ? [p.topic + (p.period ? ' (' + p.period + ')' : '')] : [])))]
}
