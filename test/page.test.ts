import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hostedPreview, renderDashboard } from '../src/dashboard.ts'
import { hasApifyToken, publicFeed } from '../src/public-feed.ts'
import { database } from '../src/store.ts'
import { affectedCharts, likesPerDay, mergeGroups, topicGroups, type Issue, type Payload } from '../web/src/feed.ts'
import { age, caption, editionDate, handle, list } from '../web/src/format.ts'
import { attachDemoMedia } from '../web/src/demo-media.ts'

const day = 86400000
const at = Date.UTC(2026, 11, 7, 6)
const clip = (id: string, likes: number, daysOld: number) => ({
  id, likes, views: likes * 10, published: at - daysOld * day,
  url: 'https://www.tiktok.com/@maker_' + id + '/video/' + id, title: 'Clip ' + id + ' #travel',
})
const issue: Issue = {
  day: '2026-12-07',
  at,
  sections: [{ topic: 'Travel' }, { topic: 'Sights' }, { topic: 'Comedy' }],
  mostLiked: [
    // Shared is found under Travel and Sights and must appear once in "All topics".
    { topic: 'Travel', week: true, at, queries: ['road trip Europe'], videos: [clip('slow', 9000, 6), clip('fast', 5000, 1), clip('shared', 100, 2)] },
    { topic: 'Sights', week: true, at, queries: ['castles in Europe'], videos: [clip('shared', 100, 2), clip('castle', 2000, 2)] },
    { topic: 'Sights', week: false, at, queries: ['castles in Europe'], videos: [clip('old', 50000, 20)] },
    { topic: 'Comedy', week: false, at, videos: [clip('joke', 300, 10)] },
    { topic: 'AI videos', week: true, at, queries: ['sora ai'], videos: [] },
  ],
  ai: [{ market: 'US', monthly: [clip('robot', 80000, 3), clip('older-robot', 90000, 12)] }],
}

test('Topics follow the collector order, AI videos last, and keep a topic without a chart for the period', () => {
  const groups = topicGroups(issue, 'week', 'likes', 'AI videos')
  assert.deepEqual(groups.map((g) => g.topic), ['Travel', 'Sights', 'Comedy', 'AI videos'])
  const comedy = groups.find((g) => g.topic === 'Comedy')!
  assert.equal(comedy.missing, true)
  assert.equal(comedy.cards.length, 0)
  const ai = groups.find((g) => g.topic === 'AI videos')!
  assert.deepEqual(ai.cards.map((c) => c.id), ['robot'], 'the week drops AI videos older than 7 days')
  assert.deepEqual(ai.queries, ['sora ai'])
  const month = topicGroups(issue, 'month', 'likes', 'AI videos')
  assert.deepEqual(month.find((g) => g.topic === 'AI videos')!.cards.map((c) => c.id), ['older-robot', 'robot'])
  assert.equal(month.find((g) => g.topic === 'Travel')!.missing, true)
})

test('Growth sorts by likes per day since publication, total likes by likes', () => {
  const travel = (sort: 'likes' | 'velocity') => topicGroups(issue, 'week', sort, 'AI videos')[0].cards.map((c) => c.id)
  assert.deepEqual(travel('likes'), ['slow', 'fast', 'shared'])
  assert.deepEqual(travel('velocity'), ['fast', 'slow', 'shared'])
  assert.equal(likesPerDay(clip('x', 1200, 0), at), 4800, 'a brand-new clip counts at least six hours')
  assert.equal(likesPerDay({ ...clip('x', 1200, 1), published: null }, at), null)
})

test('All topics is one ranking with every video once', () => {
  const groups = topicGroups(issue, 'week', 'likes', 'AI videos')
  const all = mergeGroups(groups, 'likes')
  assert.deepEqual(all.map((c) => c.id), ['robot', 'slow', 'fast', 'castle', 'shared'])
  assert.equal(all.find((c) => c.id === 'shared')!.topic, 'Travel')
})

test('A partial collection names the charts it may have shortened', () => {
  assert.deepEqual(affectedCharts([
    { job: 'liked-t9-PAST_MONTH', message: 'Daily limit', topic: 'Comedy', period: 'month' },
    { job: 'liked-ai-PAST_MONTH', message: 'Daily limit', topic: 'AI videos', period: 'month' },
    { job: 'week-US', message: 'Daily limit' },
  ]), ['Comedy (month)', 'AI videos (month)'])
  assert.equal(list(['Comedy (month)', 'AI videos (month)']), 'Comedy (month) and AI videos (month)')
})

test('Apify spend uses this UTC month even when the displayed edition is older', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'atlas-spend-'))
  const source = { mode: 'live', dataDir } as const
  const payload = (body: string): Payload => JSON.parse(body.match(/<script type="application\/json" id="payload">(.*?)<\/script>/s)![1])
  const month = new Date().toISOString().slice(0, 7)
  const start = month + '-01'
  const previous = new Date(Date.parse(start) - day).toISOString().slice(0, 10)
  try {
    assert.deepEqual(payload(renderDashboard(source).body).apifySpend, { month, usd: 0 })
    mkdirSync(join(dataDir, 'archive'))
    writeFileSync(join(dataDir, 'archive', previous + '.json'), JSON.stringify({ ...issue, day: previous, cost: 9, aiDiscoveries: [] }))

    const db = database(dataDir)
    try {
      const job = db.prepare('INSERT INTO jobs(day, provider, key, state, cost) VALUES(?,?,?,?,?)')
      job.run(previous, 'apify', 'old', 'done', 9_000_000)
      job.run(start, 'apify', 'finished', 'done', 42_000)
      job.run(start, 'apify', 'reserved', 'pending', 8_000)
      job.run(start, 'tikhub', 'other', 'done', 100_000)
    } finally {
      db.close()
    }

    const live = payload(renderDashboard(source).body)
    assert.equal(live.live[0].day, previous)
    assert.deepEqual(live.apifySpend, { month, usd: 0.05 })
    const demo = payload(renderDashboard({ mode: 'demo' }).body)
    assert.deepEqual(demo.apifySpend, { month: demo.demo[0].day.slice(0, 7), usd: 0.42 })

    const envFile = join(dataDir, '.env')
    assert.equal(hasApifyToken(envFile), false)
    writeFileSync(envFile, 'APIFY_TOKEN="  "\n')
    assert.equal(hasApifyToken(envFile), false)
    writeFileSync(envFile, 'APIFY_TOKEN="example-private-token"\n')
    assert.equal(hasApifyToken(envFile), true)
    writeFileSync(join(dataDir, 'status.json'), JSON.stringify({ issues: [{ message: 'example-private-token' }] }))
    const feed = publicFeed(dataDir)
    assert.deepEqual(feed.apifySpend, { month, usd: 0.05 })
    assert.equal(feed.live[0].day, previous)
    assert.doesNotMatch(JSON.stringify(feed), /example-private-token/)
  } finally {
    rmSync(dataDir, { recursive: true })
  }
})

test('Hosted preview carries the standalone app assets and only opts into the public feed when requested', () => {
  const html = hostedPreview(true)
  assert.match(html, /<link rel="manifest" href="\.\/manifest\.json">/)
  assert.match(html, /"publicFeed":true/)
  assert.match(hostedPreview(false), /"publicFeed":false/)
  assert.doesNotMatch(renderDashboard({ mode: 'demo' }).body, /rel="manifest"/)
  const pwa = new Map(Array.from(html.matchAll(/^<!-- pwa ([^ ]+) ([^ ]+) -->$/gm), ([, name, data]) => [name, Buffer.from(data, 'base64')]))
  const manifest = JSON.parse(pwa.get('manifest.json')!.toString())
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.start_url, './')
  for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512]] as const) {
    const png = pwa.get(file)!
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
  }
})

test('Card text: handle from the link, caption without hashtags, age and edition date', () => {
  assert.equal(handle('https://www.tiktok.com/@lux_expat/video/1'), '@lux_expat')
  assert.equal(handle('https://www.tiktok.com/video/1'), '')
  assert.equal(caption('Moving to Luxembourg #expat #lux'), 'Moving to Luxembourg')
  assert.equal(caption('#onlytags'), '#onlytags')
  assert.equal(Array.from(caption('a'.repeat(200))).length, 110)
  assert.equal(age(at - 3 * 3600000, at), '3h ago')
  assert.equal(age(at - 3 * day, at), '3d ago')
  assert.equal(editionDate('2026-12-07'), 'Dec 7, 2026')
  assert.equal(editionDate('2026-12-07', false), 'Dec 7')
})

test('The built React bundle can be inlined into the page', () => {
  const app = readFileSync('web/dist/app.js', 'utf8')
  const template = readFileSync('web/index.html', 'utf8')
  assert.ok(app.length > 1000, 'run npm run build:web')
  assert.ok(!/<\/script|<!--/i.test(app), 'the bundle would end the inline script early')
  for (const slot of ['/*APP_STYLE*/', '/*DATA*/', '/*APPLICATION*/', '/*FAVICON_SVG*/', '/*FAVICON_PNG*/', '/*TOUCH_ICON*/'])
    assert.equal(template.split(slot).length, 2, slot)
  assert.ok(readFileSync('web/favicon.svg', 'utf8').startsWith('<svg'))
  for (const icon of ['web/favicon-32.png', 'web/apple-touch-icon.png'])
    assert.ok(readFileSync(icon).subarray(1, 4).toString() === 'PNG', icon)
  assert.ok(readFileSync('web/dist/app.css', 'utf8').includes('--primary-container'))
})

test('Demo page embeds a playable clip and cover for every demo video, and only the demo allows blob media', () => {
  const html = hostedPreview(false)
  assert.ok(Buffer.byteLength(html) < 4 * 1024 * 1024, 'the deploy script accepts at most 4 MiB')
  const data: Payload = JSON.parse(html.match(/<script type="application\/json" id="payload">(.*?)<\/script>/s)![1])
  const videos = data.demo.flatMap((issue) => issue.mostLiked!.flatMap((chart) => chart.videos))
  assert.equal(new Set(videos.map((v) => v.id)).size, 24, 'three videos per topic')
  for (const video of videos) {
    const file = video.play!.slice('demo:'.length)
    const media = data.demoMedia![file]
    assert.equal(Buffer.from(media.play, 'base64').subarray(4, 8).toString(), 'ftyp', file)
    assert.equal(Buffer.from(media.cover, 'base64').readUInt16BE(0), 0xffd8, file)
  }
  const [issue] = attachDemoMedia(data.demo, data.demoMedia!, (base64) => 'blob:' + base64.length)
  const first = issue.mostLiked![0].videos[0]
  assert.match(first.cover!, /^data:image\/jpeg;base64,/)
  assert.match(first.play!, /^blob:\d+$/)
  assert.match(html, /media-src 'self' blob: /)
  const dataDir = mkdtempSync(join(tmpdir(), 'atlas-live-'))
  try {
    assert.doesNotMatch(renderDashboard({ mode: 'live', dataDir }).body, /blob:/)
  } finally {
    rmSync(dataDir, { recursive: true })
  }
})
