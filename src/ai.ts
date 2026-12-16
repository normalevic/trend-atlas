import { aiTopic, dayMs, markets, type Hit, type Observation, type Video } from './model.ts'
import { aiEvidence, aiMinLikes, aiMinObservedGrowth, relevantVideo } from './selection.ts'

type Seen = Video & Partial<Pick<Observation, 'at' | 'prior' | 'minutes' | 'growth'>> & { observedAt?: number }
type Issue = {
  day: string
  at: number
  sections: { market: string; ranked: Seen[]; rest: Seen[]; weekly?: Seen[] }[]
  aiSections?: { market: string; checked: boolean; videos: Seen[] }[]
  aiDiscoveries?: Hit[]
  mostLiked?: { topic?: string; at: number; videos: Seen[] }[]
}

// Build the monthly sample as it was known on the selected edition date.
export function aiCharts(issue: Issue, archive: Issue[]) {
  const cutoff = Math.max(issue.at, ...(issue.mostLiked ?? []).map(c => c.at))
  const since = cutoff - 30 * dayMs
  const history = archive.filter(i => i.day <= issue.day && Date.parse(i.day) + dayMs >= since)
  return markets.map(market => {
    const latest = new Map<string, { video: Seen; at: number; day: string }>()
    const rates = new Map<string, { at: number; perHour: number; growth: number; minutes: number }>()
    function record(video: Seen, at: number, day: string) {
      if (video.published == null || video.published < since || video.published > cutoff || at > cutoff) return
      if (!relevantVideo(video, aiTopic)) return
      const previous = latest.get(video.id)
      if (!previous || at >= previous.at) latest.set(video.id, { video, at, day })
      if (at >= cutoff - dayMs && video.minutes && video.minutes > 0 && video.minutes <= 2 * 24 * 60 &&
          video.growth != null && video.growth >= aiMinObservedGrowth && video.prior != null &&
          video.views != null && video.views - video.prior === video.growth && at >= (rates.get(video.id)?.at ?? 0)) {
        rates.set(video.id, { at, growth: video.growth, minutes: video.minutes, perHour: video.growth * 60 / video.minutes })
      }
    }
    const firstSeen = new Map<string, string>()
    for (const edition of [...history].sort((a,b) => a.day.localeCompare(b.day))) {
      for (const hit of edition.aiDiscoveries ?? []) {
        if (hit.topic !== aiTopic || hit.market !== market) continue
        if (!firstSeen.has(hit.v.id)) firstSeen.set(hit.v.id, edition.day)
        record(hit.v, hit.at, edition.day)
      }
      if (market === 'US') for (const chart of edition.mostLiked ?? []) {
        if (chart.topic !== aiTopic) continue
        for (const v of chart.videos) {
          if (!firstSeen.has(v.id)) firstSeen.set(v.id, edition.day)
          record(v, chart.at, edition.day)
        }
      }
      for (const section of edition.aiSections ?? []) {
        if (section.market !== market) continue
        for (const v of section.videos) {
          if (firstSeen.has(v.id)) record(v, v.at ?? edition.at, edition.day)
        }
      }
    }
    const monthly = [...latest.values()].filter(({video}) => (video.likes ?? 0) >= aiMinLikes)
      .map(({video, at, day}) => ({ ...video, evidence: aiEvidence(video), observedAt: at, observedDay: day, firstSeenDay: firstSeen.get(video.id) }))
      .sort((a,b) => b.likes! - a.likes! || a.id.localeCompare(b.id))
    const rising = monthly.flatMap(v => {
      const rate = rates.get(v.id)
      return rate ? [{ ...v, ...rate }] : []
    }).sort((a,b) => b.perHour - a.perHour || a.id.localeCompare(b.id))
    const searched = issue.aiSections?.some(s => s.market === market && s.checked) ||
      (market === 'US' && issue.mostLiked?.some(c => c.topic === aiTopic))
    return { market, searched: Boolean(searched), monthly, rising }
  })
}
