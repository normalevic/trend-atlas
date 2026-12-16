import { mediaUrl, tiktokVideoUrl } from './urls.ts'

export const topics = [
  [
    'Travel',
    'weekend getaway itinerary',
    'itinéraire week-end',
    '#weekendtrip',
    '#voyage',
  ],
  [
    'Sights',
    'places worth visiting',
    'lieux à visiter',
    'hidden gems travel',
    'lieux insolites',
  ],
  [
    'Life in Europe',
    'everyday life in Europe',
    'quotidien en Europe',
    '#lifeineurope',
    '#vieeneurope',
  ],
  [
    'Expats & Immigration',
    'expat life abroad',
    'vie d’expat',
    '#expatlife',
    '#expatriation',
  ],
  [
    'Culture Shock',
    'culture shock abroad',
    'choc culturel',
    '#cultureshock',
    '#chocculturel',
  ],
  [
    'City Life',
    'living in the city',
    'vivre en ville',
    '#citylife',
    '#vieenville',
  ],
  [
    'Luxembourg',
    'living in Luxembourg',
    'vivre au Luxembourg',
    '#luxembourg',
    '#luxembourgcity',
  ],
  [
    'Comedy',
    'relatable skit',
    'sketch humour',
    'comedy dialogue',
    'réplique drôle',
  ],
]
// Rotate one phrase per topic each day while retaining a baseline query.
const weeklyTerms = {
  US: [
    ['weekend getaway','travel itinerary','budget travel','city break','road trip','solo travel','day trip'],
    ['hidden gems','places worth visiting','free museums','underrated destinations','scenic viewpoints','walking tour','historic landmarks'],
    ['life in Europe','European lifestyle','moving to Europe','European supermarkets','living in Europe','European public transport','European daily routine'],
    ['expat life','living abroad','expat problems','making friends abroad','expat diaries','first year abroad','homesick abroad'],
    ['culture shock','reverse culture shock','European culture shock','culture differences','things Europeans do','culture shock moments','culture shock abroad'],
    ['city life','city commute','urban living','life without a car','city apartment','neighborhood guide','city morning routine'],
    ['expat Luxembourg','moving to Luxembourg','Luxembourg city','cost of living Luxembourg','Luxembourg life','things to do in Luxembourg','working in Luxembourg'],
    ['comedy skit','relatable comedy','POV skit','observational comedy','office humor','family skit','awkward moments'],
  ],
  FR: [
    ['voyage','week-end en Europe','voyage pas cher','idée de week-end','road trip','itinéraire voyage','excursion à la journée'],
    ['lieux insolites','endroits à visiter','musées gratuits','villages à visiter','points de vue','balade en ville','monuments historiques'],
    ['vivre en Europe','vie en Europe','quotidien en Europe','supermarchés en Europe','partir vivre en Europe','transports en Europe','habitudes européennes'],
    ['expatriation','vie à l’étranger','galères d’expat','se faire des amis à l’étranger','vie d’expat','première année à l’étranger','mal du pays'],
    ['choc culturel','choc culturel inversé','différences culturelles','habitudes françaises','surprises culturelles','choc culturel en Europe','coutumes étrangères'],
    ['vie urbaine','trajet en ville','vivre en ville','ville sans voiture','appartement en ville','visite de quartier','quotidien en ville'],
    ['expat Luxembourg','vivre au Luxembourg','Luxembourg ville','frontalier Luxembourg','vie au Luxembourg','que faire au Luxembourg','travailler au Luxembourg'],
    ['humour','sketch drôle','POV humour','humour du quotidien','humour au travail','sketch famille','moments gênants'],
  ],
}
export const aiTopic = 'AI videos'
// English most-liked searches, framed as repeatable formats in a European setting.
// Each day uses four phrases per topic, so two days cover the whole list.
export const likedQueries: Record<string, string[]> = {
  // Chosen by results (8 Dec 2026 review): short, broad queries find the most-liked videos.
  'Travel': ['travel', 'Dolomites', 'road trip Europe', 'Christmas markets Europe', 'Europe trip', 'solo travel', 'Switzerland', 'Italy travel'],
  'Sights': ['castles to visit', 'national parks', 'castles in Europe', 'scenic viewpoints', 'Mont Saint Michel', 'most beautiful places', 'fairytale village', 'Hallstatt'],
  // Life in Europe also covers the cost of living.
  'Life in Europe': ['Europe vs America', 'living in Europe', 'grocery prices', 'living in the Netherlands', 'life in Germany', 'American living in Germany',
    'taxes in Europe', 'things Europeans do differently', 'Europeans', 'life in Europe', 'cost of living', 'prices in Europe'],
  // Personal stories only: "immigrant in Europe", "immigrant" and "immigration story" mostly found news and politics.
  'Expats & Immigration': ['immigrant parents', 'living abroad', 'expat life', 'expat problems', 'making friends as an expat', 'expat',
    'moving abroad', 'life abroad', 'first generation', 'immigrant life', 'moved abroad', 'new country'],
  'Culture Shock': ['reverse culture shock', 'culture shock in Europe', 'culture shock', 'things that shocked me in Europe', 'Americans in Europe', 'Europeans react', 'foreigner', 'weird things in Europe'],
  'City Life': ['apartment tour Europe', 'European city commute', 'city life', 'Paris', 'Amsterdam', 'London life', 'Berlin', 'apartment tour'],
  'Luxembourg': ['Luxembourg', 'living in Luxembourg', 'expat Luxembourg', 'moving to Luxembourg', 'Luxembourg city', 'working in Luxembourg', 'Luxembourg public transport', 'things to do in Luxembourg'],
  'Comedy': ['relatable skit', 'office comedy', 'language learning funny', 'skit', 'expat comedy', 'Europeans be like', 'POV abroad', 'couple comedy'],
}
// Topics merged on 8 Dec 2026. Older editions and stored searches are shown under the new names.
export const mergedTopics: Record<string, string> = {
  'Cost of Living': 'Life in Europe',
  'Expat Life': 'Expats & Immigration',
  'Immigration': 'Expats & Immigration',
}
export const canonicalTopic = (topic: string) => mergedTopics[topic] ?? topic
// Merged topics have twice the queries, so they run more of them each day.
export const likedPerDay: Record<string, number> = { 'Life in Europe': 6, 'Expats & Immigration': 6 }
export const aiQueries = ['ai animation', 'AI generated video', 'seedance', 'veo 3', 'ai video', 'ai story']
export const likedPerTopic = 4
export function weeklyQueries(day: string, market: string) {
  const turn = Math.floor((Date.parse(day) - Date.UTC(2026, 11, 2)) / dayMs)
  if (market === 'US') {
    const queries = topics.flatMap(([topic]) => {
      const list = likedQueries[topic]
      const count = likedPerDay[topic] ?? likedPerTopic
      const start = (((turn * count) % list.length) + list.length) % list.length
      return Array.from({ length: count }, (_, i) => ({ topic, query: list[(start + i) % list.length] }))
    })
    queries.push(...aiQueries.map(query => ({ topic: aiTopic, query })))
    return queries
  }
  const terms = market === 'US' ? weeklyTerms.US : weeklyTerms.FR
  const queries = keywords(day, market).flatMap((entry, i) => {
    const phrase = terms[i][((turn % 7) + 7) % 7]
    return [...new Set([phrase, entry.query.replace(/^#/, '')])].map(query => ({ topic: entry.topic, query }))
  })
  if (market === 'US') {
    // Keep broad searches last: the actor attributes duplicates to the first match.
    const formats = [
      ['national park', 'airport hacks', 'backpacking'],
      ['camping trip', 'flight attendant', 'train travel'],
      ['hiking trail', 'layover', 'cruise vlog'],
      ['scenic drive', 'airport story', 'packing tips'],
      ['national parks', 'overnight train', 'island hopping'],
      ['backpacking trip', 'missed flight', 'cruise ship'],
      ['road trip stops', 'airport hacks', 'train journey'],
    ]
    const phrases = [formats[((turn % 7) + 7) % 7][0], 'travel']
    const existing = new Set(queries.map(q => q.query))
    for (const query of phrases) {
      if (!existing.has(query)) queries.push({ topic: 'Travel', query })
      existing.add(query)
    }
  }
  const aiTerms = market === 'US'
    ? aiQueries
    : ['vidéo générée par IA', 'videoia']
  queries.push(...aiTerms.map(query => ({ topic: aiTopic, query })))
  return queries
}
// English-language search results only. FR stays in the word lists for older archives.
export const markets = ['US']
export const dayMs = 86400000
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10)
export type Video = {
  id: string
  title: string
  hashtags?: string[]
  url: string
  author: string
  sound: string
  track: string
  likes?: number | null
  aiGenerated?: boolean
  isAd?: boolean
  // Signed TikTok CDN links: the cover expires within hours, the video file within about two weeks.
  cover?: string
  play?: string
  published: number | null
  views: number | null
}
export type Hit = {
  v: Video
  at: number
  market: string
  topic: string
  query: string
}
export type Metric = Pick<Video, 'id' | 'views' | 'likes' | 'isAd'> & { at: number }
export type Observation = Video & {
  at: number
  prior: number | null
  minutes: number | null
  growth: number | null
  reason: string
}
export function keywords(day: string, market: string) {
  const offset =
    (Math.floor(Date.parse(day) / dayMs) % 2) * 2 + (market === 'US' ? 1 : 2)
  return topics.map((t) => ({ topic: t[0], query: t[offset] }))
}
function counter(value: unknown): number | null {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= 0 ? n : null
}
export function normalize(raw: any): Video | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw.aweme_info ?? raw.item ?? raw
  if (
    r.image_post_info ||
    r.slideshowImageLinks?.length ||
    (Array.isArray(r.images) && r.images.length) ||
    r.isSlideshow ||
    r.webVideoUrl?.includes('/photo/')
  )
    return null
  // Some sources put an opaque string in awemeId and the numeric video ID in id.
  const id = String([r.aweme_id, r.id, r.awemeId, r.video_id, r.videoId].find(x => /^\d{1,25}$/.test(String(x ?? ''))) ?? '')
  if (!id) return null
  const handle = r.author?.unique_id ?? r.author?.uniqueId ?? (typeof r.author === 'string' ? r.author : undefined)
    ?? r.authorMeta?.name ?? r.authorUniqueId ?? r.author_unique_id ?? r.username
  const url = [r.webVideoUrl, r.url, r.videoUrl, r.shareUrl, r.share_url,
    typeof handle === 'string' && 'https://www.tiktok.com/@' + encodeURIComponent(handle) + '/video/' + id]
    .map(candidate => tiktokVideoUrl(candidate, id)).find(Boolean)
  if (!url) return null
  const count = r.statistics?.play_count ?? r.playCount ?? r.stats?.playCount ?? r.play_count
  const stamp = r.create_time ?? r.createTime ?? r.createdAt
  const tagSource = [r.hashtags, r.challenges, r.text_extra, r.textExtra].flatMap((list) => Array.isArray(list) ? list : [])
  const hashtags = [...new Set(tagSource.flatMap((tag: any) => {
    const name = typeof tag === 'string' ? tag : tag?.name ?? tag?.title ?? tag?.hashtag_name ?? tag?.hashtagName
    return typeof name === 'string' ? [name.replace(/^#/, '')] : []
  }).filter(Boolean))]
  const published = stamp
    ? Number.isFinite(Number(stamp)) ? Number(stamp) * (Number(stamp) > 1e12 ? 1 : 1000) : Date.parse(stamp)
    : Date.parse(r.createTimeISO || '')
  const cover = mediaUrl(r.coverUrl) ?? mediaUrl(r.originCoverUrl) ?? mediaUrl(r.videoMeta?.coverUrl) ?? mediaUrl(r.video?.cover)
  const play = mediaUrl(r.videoUrlNoWatermark) ?? mediaUrl(r.videoUrlHdNoWatermark) ?? mediaUrl(r.video?.playAddr)
  return {
    id,
    url,
    ...(cover ? { cover } : {}),
    ...(play ? { play } : {}),
    title: String(r.desc ?? r.text ?? r.description ?? r.title ?? '').trim() || 'Video ' + id,
    ...([r.isAIGenerated, r.isAiGenerated, r.is_ai_generated].some(flag => flag === true || flag === 1 || flag === '1' || flag === 'true') ? { aiGenerated: true } : {}),
    ...(hashtags.length ? { hashtags } : {}),
    author: String(r.author?.uid ?? r.author?.id ?? r.authorMeta?.id ?? r.authorId ?? handle ?? ''),
    sound: String(r.music?.id_str ?? r.music?.id ?? r.musicMeta?.musicId ?? r.musicId ?? ''),
    track: String(
      r.music?.title ?? r.musicMeta?.musicName ?? r.musicTitle ?? 'Original sound',
    ),
    published: Number.isFinite(published) ? published : null,
    views: counter(count),
    likes: counter(r.statistics?.digg_count ?? r.diggCount ?? r.stats?.diggCount ?? r.digg_count),
    isAd: [r.isAd, r.is_ad].some(flag => flag === true || flag === 1 || flag === '1' || flag === 'true'),
  }
}
export function european(title: string) {
  return /\b(europe|european|paris|berlin|luxembourg|brussels|bruxelles|vienna|vienne|madrid|rome|lisbon|lisbonne|amsterdam|france|germany|allemagne|italie|italy)\b|#(?:lifeineurope|vieeneurope)/i.test(
    title,
  )
}
export function section(
  hits: Hit[],
  freshIds: Set<string>,
  now: Map<string, Metric>,
  before: Map<string, Metric>,
  cutoff: number,
) {
  const unique = new Map(hits.map((h) => [h.v.id, h.v]))
  const rows: Observation[] = [],
    sounds = new Map<
      string,
      { id: string; title: string; examples: Video[]; authors: Set<string> }
    >()
  let fresh = 0,
    identified = 0
  for (const [id, v] of unique) {
    const m = now.get(id)
    if (!m && !freshIds.has(id)) continue
    const old = before.get(id)
    const gap = m && old ? m.at - old.at : null
    const delta =
      m?.views != null && old?.views != null ? m.views - old.views : null
    let reason = 'First measurement'
    if (m?.views == null) reason = 'Counter unavailable'
    else if (old && old.views == null) reason = 'Previous counter unavailable'
    else if (gap != null && gap < 60000)
      reason = 'Interval out of range'
    else if (delta != null) reason = delta < 0 ? 'Counter correction' : ''
    rows.push({
      ...v,
      views: m?.views ?? null,
      likes: m?.likes ?? v.likes ?? null,
      isAd: Boolean(m?.isAd || v.isAd),
      at: m?.at ?? cutoff,
      prior: old?.views ?? null,
      minutes: gap == null ? null : Math.round(gap / 60000),
      growth: reason ? null : delta,
      reason,
    } as Observation)
    if (
      v.published == null ||
      v.published <= cutoff - dayMs ||
      v.published > cutoff
    )
      continue
    fresh++
    if (!v.sound) continue
    identified++
    const s = sounds.get(v.sound) ?? {
      id: v.sound,
      title: v.track,
      examples: [],
      authors: new Set<string>(),
    }
    s.examples.push(v)
    if (v.author) s.authors.add(v.author)
    sounds.set(v.sound, s)
  }
  const ranked = rows
    .filter((v) => !v.reason)
    .sort(
      (a, b) => Number(b.growth) - Number(a.growth) || a.id.localeCompare(b.id),
    )
  const rest = rows
    .filter((v) => v.reason)
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1))
  const audio = [...sounds.values()]
    .map((s) => ({
      id: s.id,
      title: s.title,
      count: s.examples.length,
      authors: s.authors.size,
      examples: s.examples.slice(0, 4),
    }))
    .sort(
      (a, b) =>
        b.count - a.count || b.authors - a.authors || a.id.localeCompare(b.id),
    )
  return {
    ranked,
    rest,
    audio,
    coverage: {
      found: freshIds.size,
      measured: ranked.length,
      fresh,
      identified,
    },
  }
}
