import { edition } from './store.ts'
import { topics, markets, dayMs, isoDay } from './model.ts'

export const demoTitles = [
  [
    'A night train instead of a morning flight',
    'One day off in a small town',
    'A route through three stations',
  ],
  [
    'The city from the last stop',
    'Just off the tourist trail',
    'A viewpoint at sunset',
  ],
  [
    'What a European morning sounds like',
    'A Saturday market in five minutes',
    'A walk through the next neighbourhood',
  ],
  [
    'First day after the move',
    'How I meet my neighbours',
    'What I brought with me',
  ],
  [
    'When you prepared Bonjour and heard Moien',
    'One habit that surprised me',
    'Three ways to say hello',
  ],
  ['The city before the first tram', 'My way home', 'Last stop'],
  ['My first Schueberfouer', 'Free transport across the country', 'Kirchberg at lunchtime'],
  [
    'When the call could have been an email',
    'Me an hour after “just popping out”',
    'Who ordered rain for Saturday',
  ],
]
// One fictional clip per demo video: web/demo/<topic>-<slot>.mp4 and .jpg (scripts/demo-media.mjs).
// Cards carry a `demo:` reference that the page swaps for the embedded file.
export function demoClips() {
  return topics.flatMap((_, topic) => [0, 1, 2].map(slot => ({ file: topic + '-' + slot, topic, slot })))
}

export function demoEditions() {
  const start = Date.UTC(2026, 11, 1, 6)
  function sample(at: number, day: number) {
    return markets.flatMap((market, m) =>
      topics.map(([topic], i) => {
        const ids = [0, 1, 2].map((n) => String(1000 + m * 100 + i * 3 + n))
        const hits = ids.map((id, n) => ({
          v: {
            id,
            title: demoTitles[i][n],
            url: '',
            cover: 'demo:' + i + '-' + n,
            play: 'demo:' + i + '-' + n,
            author: 'demo-' + n,
            track: n === 2 ? 'Morning rhythm' : 'Wait a minute · line',
            sound: n === 2 ? '2' : '1',
            likes: 1000 + (i * 3317 + n * 1417) % 14000,
            views:
              50000 +
              (i + 1) * 4300 +
              n * 1200 +
              day * (33000 - n * 7500 + i * 670 + m * 1250),
            published: at - 3600000 * (n + 1),
          },
          market,
          topic,
          query: 'Demo query',
          at,
        }))
        return {
          key: 'demo-' + m + '-' + i,
          market,
          queries: [{ topic, query: 'Demo query' }],
          hits,
          metrics: hits.map((h) => ({ id: h.v.id, views: h.v.views, at })),
          at,
          missing: [],
        }
      }),
    )
  }
  // Old posts provide comparable snapshots. Current-day posts demonstrate new sounds.
  return [0, 1]
    .map((offset) => {
      const at = start + offset * dayMs,
        before = sample(at - dayMs, offset),
        old = sample(at, offset + 1)
      for (const p of old) {
        for (const h of p.hits) h.v.published -= dayMs
        p.hits[1].v.sound = '2'
        p.hits[1].v.track = 'Morning rhythm'
      }
      const fresh = sample(at, offset + 1)
      const freshIds = new Set<string>()
      for (const p of fresh) {
        for (const h of p.hits) {
          h.v.id += '99'
          freshIds.add(h.v.id)
          h.v.views = Math.round(h.v.views / 3)
        }
        p.metrics = p.hits.map((h) => ({ id: h.v.id, views: h.v.views, at }))
      }
      const issue = edition(isoDay(at), 'demo', before, [...old, ...fresh], [], 0)
      // Charts show a minimal set: the three clips of each topic, without the same-title repeats.
      const mostLiked = issue.sections.flatMap(section => [true, false].map(week => ({
        topic: section.topic, at, week, queries: [], videos: (section.weekly ?? []).filter(v => !freshIds.has(v.id)),
      })))
      return { ...issue, mostLiked }
    })
    .reverse()
}
