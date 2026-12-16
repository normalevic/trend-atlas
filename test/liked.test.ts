import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collect, plans } from '../src/store.ts'
import { normalize, dayMs, aiTopic, likedPerDay, type Video } from '../src/model.ts'
import { runJob, type Job } from '../src/providers.ts'
import { aiEvidence, selectVideos, localTopic } from '../src/selection.ts'

const day1 = Date.UTC(2026, 11, 8, 7)
// Shape of a real item from the most-liked search actor (probe of 2026-12-07).
function item(id: string, title: string, views: number, likes: number, keyword: string, published = day1 - 3 * 3600000) {
  return { id, awemeId: 'v1c044g50000' + id, title, createTime: published / 1000, region: 'LU',
    webVideoUrl: 'https://www.tiktok.com/@someone/video/' + id,
    stats: { playCount: views, diggCount: likes, commentCount: 1, shareCount: 1, collectCount: 1 },
    author: { id: '65688' + id.slice(-3), uniqueId: 'someone' }, music: { id: '77114' + id.slice(-3), title: 'original sound' },
    isAd: false, images: null, searchKeyword: keyword, searchRegion: 'US' }
}

test('Daily plan: English most-liked searches per topic, Luxembourg and AI included, no paid refresh', () => {
  const week = plans('apify', '2026-12-08', [])
  assert.ok(week.every(j => j.publishDays === 7 && j.market === 'US' && j.key.endsWith('-PAST_WEEK') && !j.videos.length))
  const topics = new Set(week.flatMap(j => j.queries.map(q => q.topic)))
  assert.ok(topics.has(localTopic) && topics.has(aiTopic) && topics.size === 9)
  assert.ok(week.find(j => j.key === 'liked-ai-PAST_WEEK')!.queries.some(q => q.query === 'seedance'))
  assert.ok(week.reduce((sum, j) => sum + j.cost, 0) / 1e6 < 0.15)
  assert.ok(week.every(j => j.key === 'liked-ai-PAST_WEEK' || j.queries.length === (likedPerDay[j.queries[0].topic] ?? 4)))
  assert.ok(week.some(j => j.key === 'liked-topic-expats-immigration-PAST_WEEK' && j.queries.length === 6))
  const sweep = plans('apify', '2026-12-08', [], true)
  assert.equal(sweep.filter(j => j.publishDays === 30).length, 9)
  assert.ok(sweep.reduce((sum, j) => sum + j.cost, 0) / 1e6 < 0.3)
})

test('Most-liked actor contract: sorted by likes, period, region and query provenance', async (t) => {
  let input: any
  t.mock.method(globalThis, 'fetch', async (url: string, opts: any) => {
    if (url.includes('/acts/')) { input = JSON.parse(opts.body); assert.ok(url.includes('kaitoeasyapi~tiktok-search-scraper')); return Response.json({ data: { id: 'run1' } }) }
    if (url.includes('/actor-runs/')) return Response.json({ data: { status: 'SUCCEEDED', defaultDatasetId: 'ds', finishedAt: new Date(day1).toISOString() } })
    return Response.json([item('7711430322453335317', 'Spend a Day with Me in Luxembourg', 122050, 6479, 'living in Luxembourg'),
      item('7711430322453335318', 'expat diaries', 900, 50, 'expat Luxembourg')])
  })
  const job: Job = { key: 'liked-t8-PAST_WEEK', market: 'US', publishDays: 7, depth: 12, videos: [], cost: 8000,
    queries: [{ topic: localTopic, query: 'living in Luxembourg' }, { topic: localTopic, query: 'expat Luxembourg' }] }
  let saved = ''
  const answer = await runJob('apify', 'token', job, '', id => { saved = id })
  assert.equal(saved, 'run1')
  assert.deepEqual(input, { keywords: ['living in Luxembourg', 'expat Luxembourg'], region: 'GB', sortType: '1', publishTime: '7', maxResultsPerKeyword: 12 })
  assert.deepEqual(answer.results.map(r => [r.v.id, r.v.likes, r.v.views, r.query]), [
    ['7711430322453335317', 6479, 122050, 'living in Luxembourg'], ['7711430322453335318', 50, 900, 'expat Luxembourg']])
})

test('Two days: growth from re-found videos, Luxembourg without floors, weekly month sweep and daily cap', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-liked-'))
  const started: string[][] = []
  try {
    let views = 1000, now = day1
    const fetchJob = async (_p: string, _t: string, job: Job) => {
      started.push([job.key])
      const rows = job.queries.flatMap(q => {
        if (q.topic === localTopic) return [item('7000000000000000001', 'Christmas market in Luxembourg', views, 40, q.query)]
        if (q.topic === 'Travel') return [item('7000000000000000002', 'weekend trip itinerary', views, 40, q.query)]
        if (q.topic === aiTopic) return [item('7000000000000000003', 'cat astronaut #seedance', 200000, 9000, q.query)]
        return []
      })
      return { results: rows.map(r => ({ v: normalize(r)!, query: r.searchKeyword })), actual: null, exhausted: false, at: now }
    }
    const first = await collect(dir, 'apify', 'x', () => day1, fetchJob as any)
    assert.equal(started.filter(([k]) => k.endsWith('-PAST_MONTH')).length, 9)
    assert.ok(first.mostLiked.some((c: any) => c.topic === localTopic && !c.week && c.videos.length === 1))
    views = 6000
    now = day1 + dayMs
    started.length = 0
    const second = await collect(dir, 'apify', 'x', () => day1 + dayMs, fetchJob as any)
    assert.equal(started.filter(([k]) => k.endsWith('-PAST_MONTH')).length, 0)
    // The month chart of yesterday's sweep stays visible.
    assert.ok(second.mostLiked.some((c: any) => c.topic === localTopic && !c.week && c.videos.length === 1))
    const lux = selectVideos(second.sections.find((s: any) => s.topic === localTopic)!)
    assert.equal(lux.ranked[0].growth, 5000)
    assert.equal(lux.weekly!.length, 1)
    const travel = selectVideos(second.sections.find((s: any) => s.topic === 'Travel')!)
    assert.equal(travel.weekly!.length, 0)
    assert.equal(travel.ranked.length, 0)
    process.env.APIFY_DAILY_USD = '0.001'
    now = day1 + 2 * dayMs
    started.length = 0
    await assert.rejects(collect(dir, 'apify', 'x', () => day1 + 2 * dayMs, fetchJob as any), /Daily limit/)
    assert.equal(started.length, 0)
  } finally {
    delete process.env.APIFY_DAILY_USD
    rmSync(dir, { recursive: true })
  }
})

test('AI evidence recognises new generators', () => {
  const clip = (title: string) => ({ ...normalize(item('7000000000000000009', title, 1, 1, 'x'))! }) as Video
  assert.ok(aiEvidence(clip('dragon over Paris #seedance')))
  assert.ok(aiEvidence(clip('made with Veo 3 in one afternoon')))
  assert.ok(aiEvidence(clip('this one #kling #aianimation')))
  assert.equal(aiEvidence(clip('Seedance tutorial: how to create clips')), '')
})

test('Covers are kept locally, used by the page and removed with old editions', async () => {
  const { backupCovers, pruneCovers, useLocalCovers } = await import('../src/covers.ts')
  const { existsSync, mkdirSync, writeFileSync } = await import('node:fs')
  const dir = mkdtempSync(join(tmpdir(), 'atlas-covers-'))
  try {
    const video = (id: string, cover?: string) => ({ id, url: 'https://www.tiktok.com/@a/video/' + id, title: 'x', ...(cover ? { cover } : {}) })
    const issue = { sections: [{ weekly: [video('111', 'https://p16.tiktokcdn.com/a.jpeg'), video('222', 'https://p16.tiktokcdn.com/b.jpeg')] }],
      mostLiked: [{ videos: [video('111', 'https://p16.tiktokcdn.com/a.jpeg')] }] }
    const asked: string[] = []
    const fetcher = async (url: string) => {
      asked.push(url)
      return url.endsWith('a.jpeg') ? new Response('jpg', { headers: { 'content-type': 'image/jpeg' } }) : new Response('no', { status: 403 })
    }
    assert.equal(await backupCovers(dir, issue, fetcher as any), 1)
    assert.deepEqual(asked.sort(), ['https://p16.tiktokcdn.com/a.jpeg', 'https://p16.tiktokcdn.com/b.jpeg'])
    assert.ok(existsSync(join(dir, 'covers', '111.jpg')) && !existsSync(join(dir, 'covers', '222.jpg')))
    useLocalCovers(dir, [issue])
    assert.equal(issue.sections[0].weekly[0].cover, 'covers/111.jpg')
    assert.equal(issue.sections[0].weekly[1].cover, 'https://p16.tiktokcdn.com/b.jpeg')
    writeFileSync(join(dir, 'covers', '999.jpg'), 'old')
    assert.equal(pruneCovers(dir, [issue]), 1)
    assert.ok(existsSync(join(dir, 'covers', '111.jpg')) && !existsSync(join(dir, 'covers', '999.jpg')))
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('History is kept for 30 days; job costs stay until their month is over', async () => {
  const { database, purgeOld, retentionCutoff } = await import('../src/store.ts')
  assert.equal(retentionCutoff('2026-12-31'), '2026-12-02')
  const dir = mkdtempSync(join(tmpdir(), 'retention-'))
  try {
    const db = database(dir)
    const job = db.prepare("INSERT INTO jobs(day,provider,key,state,cost,payload) VALUES(?,'apify','k','done',1000,'[1]')")
    const edition = db.prepare('INSERT INTO editions VALUES(?,?)')
    for (const day of ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-31']) { job.run(day); edition.run(day, '{}') }
    purgeOld(db, '2026-12-31')
    assert.deepEqual(db.prepare('SELECT day FROM editions ORDER BY day').all().map(r => r.day), ['2026-12-02', '2026-12-31'])
    const jobs = db.prepare('SELECT day, payload FROM jobs ORDER BY day').all().map(r => [r.day, r.payload])
    assert.deepEqual(jobs, [['2026-12-01', ''], ['2026-12-02', '[1]'], ['2026-12-31', '[1]']])
    db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('News, politics and fundraisers are dropped from every topic', async () => {
  const { relevantVideo, newsPost } = await import('../src/selection.ts')
  const clip = (title: string) => ({ id: '1', url: 'https://www.tiktok.com/@a/video/1', title, views: 1, likes: 1 } as Video)
  for (const title of [
    'Police launch migrant removal operations after Spain’s right-wing election win 🇪🇸 #Spain #hardright #migrant',
    'BREAKING: A record number of illegal immigrants crossed the English Channel on Saturday',
    'Please stay anything helps to bring my dad home ❤️#ICE #BringMyDadHome #GoFundMe #immigrantparents',
    'Journalists reporting on migrant crossings in northern France were forcibly removed from a beach',
  ]) assert.ok(newsPost(title) && !relevantVideo(clip(title)), title)
  for (const title of [
    'You never know his next move 😭 #comedy #immigrantparents',
    'Apartment hunting in Wuhan…again 🔎 #livingabroad #expat',
    'Thanksgiving is one of the few times that I feel homesick since I moved to London',
    'The driest place in North America has a record-breaking lake right now',
    'Free public transport in Luxembourg: since 2020 the government made buses free',
    'Making friends just by asking to join! #police',
  ]) assert.ok(!newsPost(title) && relevantVideo(clip(title)), title)
})
