import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collect, plans } from '../src/store.ts'
import { normalize, dayMs, section } from '../src/model.ts'
import { runJob } from '../src/providers.ts'
const ts = Date.UTC(2026, 11, 1, 6)
const v = normalize({
  aweme_id: '7654321987654321987',
  desc: 'Paris',
  author: { unique_id: 'xx', uid: '104' },
  music: { id_str: '55', title: 'A' },
  statistics: { play_count: 40, digg_count: 5200 },
  create_time: (ts - 3600000) / 1000,
})!
const hit = { at: ts, v, query: 'q', market: 'US', topic: 'Travel' }
test('Sound ID, publication window, deduplication, correction and interval', () => {
  const changed = { ...v, id: '200', author: '105', views: 30 }
  const out = section(
    [
      hit,
      hit,
      { ...hit, v: changed },
      { ...hit, v: { ...v, id: '301', published: ts - dayMs } },
    ],
    new Set([v.id, '200', '301']),
    new Map([
      [v.id, { id: v.id, views: 39, at: ts }],
      ['200', { id: '200', views: 30, at: ts }],
    ]),
    new Map([
      [v.id, { id: v.id, views: 40, at: ts - dayMs }],
      ['200', { id: '200', views: 10, at: ts + 60000 }],
    ]),
    ts,
  )
  assert.equal(out.audio[0].count, 2)
  assert.equal(out.audio[0].authors, 2)
  assert.equal(out.ranked.length, 0)
  assert.deepEqual(
    new Set(out.rest.map((r) => r.reason)),
    new Set([
      'Counter correction',
      'Interval out of range',
      'Counter unavailable',
    ]),
  )
  assert.equal(
    normalize({ id: '55', webVideoUrl: 'javascript:alert(1)' }),
    null,
  )
  assert.equal(
    normalize({ id: '1', webVideoUrl: 'https://www.tiktok.com/@a/photo/1' }),
    null,
  )
})
test('TikHub search & batch contracts, lossless numeric IDs', async (t) => {
  let url = '',
    body = ''
  t.mock.method(globalThis, 'fetch', async (u, opts) => {
    url = String(u)
    body = opts.body
    const raw =
      '{"aweme_id":7654321987654321987,"author":{"unique_id":"handle"},"statistics":{"play_count":32},"music":{"id":7454321987654321987}}'
    return new Response(
      url.includes('multi_video')
        ? '{"code":200,"data":{"aweme_details":[' + raw + ']}}'
        : '{"code":200,"data":{"data":[{"aweme_info":' + raw + '}]}}',
    )
  })
  const j = plans('tikhub', '2026-12-01', [])[0]
  const a = await runJob('tikhub', 'test', j, '', () => {})
  assert.equal(a.results[0].v.id, '7654321987654321987')
  assert.equal(a.results[0].v.sound, '7454321987654321987')
  assert.ok(url.includes('region=US'))
  await runJob('tikhub', 'test', { ...j, videos: [v] }, '', () => {})
  assert.deepEqual(JSON.parse(body), [v.id])
})
test('A zero TikHub budget cannot start any job', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-cap-'))
  const prev = process.env.TIKHUB_MONTHLY_USD
  process.env.TIKHUB_MONTHLY_USD = '0'
  let calls = 0
  try {
    await assert.rejects(
      collect(
        dir,
        'tikhub',
        'key',
        () => ts,
        async () => {
          calls++
          throw Error('unexpected')
        },
      ),
      /limit/,
    )
    assert.equal(calls, 0)
  } finally {
    if (prev === undefined) delete process.env.TIKHUB_MONTHLY_USD
    else process.env.TIKHUB_MONTHLY_USD = prev
    rmSync(dir, { recursive: true })
  }
})
test('Demo editions cover all topics with rankings and sounds', async () => {
  const { demoEditions } = await import('../src/demo.ts')
  const issues = demoEditions()
  assert.equal(issues.length, 2)
  for (const i of issues) {
    assert.equal(i.sections.length, 8)
    assert.equal(i.mostLiked.length, 16)
    assert.ok(
      i.sections.every((s) => s.ranked.length >= 3 && s.audio[0].count >= 2),
    )
  }
})
test('CLI publishes an offline HTML and a dated JSON without embedding credentials', async () => {
  const { spawnSync } = await import('node:child_process')
  const { readFileSync, writeFileSync } = await import('node:fs')
  const dir = mkdtempSync(join(tmpdir(), 'atlas-cli-'))
  try {
    const preload = join(dir, 'responses.mjs')
    writeFileSync(
      preload,
      `let query;
    const created = Math.floor(Date.now() / 1000) - 3600;
    globalThis.fetch=async (url, opts) => {
      if(url.includes('/acts/')){query=JSON.parse(opts.body).keywords[0];return Response.json({data:{id:'r'+query}})}
      if(url.includes('/actor-runs/'))return Response.json({data:{status:'SUCCEEDED',defaultDatasetId:'ds',finishedAt:new Date().toISOString()}})
      return Response.json([{id:'7654321987654321987',title:'</script><em>demo</em>',createTime:created,diggCount:2000,stats:{playCount:0},author:{uniqueId:'example'},searchKeyword:query}])
    }`,
    )
    const run = spawnSync(
      process.execPath,
      ['--import', preload, 'src/main.ts', 'collect'],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          TREND_PROVIDER: 'apify',
          APIFY_TOKEN: 'mock-secret-token',
          TREND_DATA_DIR: dir,
        },
      },
    )
    assert.equal(run.status, 0, run.stderr)
    const page = readFileSync(join(dir, 'index.html'), 'utf8')
    assert.ok(!page.includes('mock-secret-token'))
    assert.ok(!page.includes('</script><em>demo</em>'))
    const payload = JSON.parse(page.match(/<script type="application\/json" id="payload">(.*?)<\/script>/s)![1])
    const chart = payload.live[0].mostLiked.find((chart: { topic: string; week: boolean }) => chart.topic === 'Travel' && chart.week)
    assert.equal(chart.videos[0].title, '</script><em>demo</em>')
    const day = new Date().toISOString().slice(0, 10)
    const report = JSON.parse(
      readFileSync(join(dir, 'archive', day + '.json'), 'utf8'),
    )
    assert.equal(report.sections.length, 8)
    assert.equal(report.sections[0].rest[0].views, 0)
    assert.equal(report.sections[0].ranked.length, 0)
  } finally {
    rmSync(dir, { recursive: true })
  }
})
test('Weekly chart retains earlier discoveries, expires old posts and uses the latest measurement', async () => {
  const { edition } = await import('../src/store.ts')
  const old = { ...v, id:'999', published:ts - 8*dayMs }
  const packet = { key:'week-US', market:'US', queries:[{topic:'Travel',query:'q'}],
    at:ts-dayMs, hits:[hit,{...hit,v:old}], metrics:[{id:v.id,at:ts-dayMs,views:80}], missing:[] }
  const today = { ...packet, at:ts, hits:[], metrics:[] }
  const result = edition(iso(),'apify',[],[today],[],0,[packet])
  const group = result.sections.find(s => s.market==='US' && s.topic==='Travel')!
  assert.deepEqual(group.weekly.map(v=>[v.id,v.views]),[[v.id,80]])
  assert.equal(group.ranked.length,0)
  function iso() { return new Date(ts).toISOString().slice(0,10) }
})

test('Headlines require reach or measured growth and skip rental offers across both rankings', async () => {
  const { selectVideos, rentalListing } = await import('../src/selection.ts')
  const listing = {...v, title:'À LOUER – SPACIEUX APPARTEMENT T4 À LYON. Loyer : 700 € / mois', views:150000}
  const personal = {...v,id:'100',title:'How much I pay in rent in Chicago',views:100000}
  const report = {...v,title:'ls payent leur loyer très cher pour un logement très sale',views:3262}
  const obs = (x: typeof v,growth:number) => ({...x,growth,prior:0,minutes:1440,reason:'',at:ts})
  const out = selectVideos({weekly:[listing,report,personal],rest:[obs(listing,0)],ranked:[obs(listing,19000),obs(report,0),obs(personal,10000)]})
  assert.deepEqual(out.weekly,[personal])
  assert.deepEqual(out.ranked.map(s=>s.id),[personal.id])
  assert.equal(out.rest.length,0)
  assert.equal(rentalListing('NEW RENTAL LISTING IN MESA, AZ! Monthly Rent: $1,200'),true)
  assert.equal(rentalListing(report.title),false)
})

test('Archived off-schedule growth ranks by hourly rate and topic evidence', async () => {
  const { selectVideos } = await import('../src/selection.ts')
  const dating = {...v, title:'Dating in Germany', prior:42427,views:85200,minutes:477,at:ts,growth:null,reason:'Interval out of range'}
  const slow = {...dating,id:'other',views:95000,minutes:1440}
  const picked = selectVideos({topic:'Expat Life',ranked:[],rest:[slow,dating]})
  assert.deepEqual(picked.ranked.map(r => [r.id, Math.round(r.perHour)]),[[v.id,5380],['other',2191]])
  const game = {...dating,title:'City life in Roblox',views:665720}
  const city = selectVideos({topic:'City Life',weekly:[game],ranked:[game],rest:[]})
  assert.equal(city.ranked.length + city.weekly!.length,0)
})

test('Low engagement, unmeasured archives and hotel sales cannot enter either ranking', async () => {
  const { selectVideos } = await import('../src/selection.ts')
  const row = { ...v, views: 180000, prior: 100000, minutes: 1440, at: ts, growth: 80000, reason: '' }
  const trip = { ...row, title: 'Weekend trip: what I spent on my hotel in Paris' }
  const cases = [
    trip,
    { ...trip, id: 'weak', likes: 800 },
    { ...trip, id: 'archive', likes: undefined },
    { ...trip, id: 'offer', title: 'Week-end à Paris, 2 nuits dès 120 € par personne. Tous les bons plans dans notre bio' },
    { ...trip, id: 'promo', title: '#ad A mountain weekend with Vrbo' },
    { ...trip, id: 'deal', title: 'New travel deals just released in time for Travel Tuesday' },
    { ...trip, id: 'ad', isAd: true },
  ]
  const result = selectVideos({ topic:'Travel', weekly: cases, ranked: cases, rest: [] })
  assert.deepEqual(result.ranked.map(r => r.id), [trip.id])
  assert.deepEqual(result.weekly?.map(r => r.id), [trip.id])
  assert.deepEqual(result.unverified.map(r => r.id), ['archive'])
  assert.equal(result.sampleIds.length, cases.length)
  assert.equal(normalize({id: '8', authorUniqueId:'x', diggCount: 0})?.likes, 0)
  assert.equal(normalize({id: '8', authorUniqueId:'x', diggCount: null})?.likes, null)
  assert.equal(normalize({id: '8', authorUniqueId:'x', isAd: true})?.isAd, true)
})

test('Daily life and immigration distinguish places and personal accounts from incidental mentions',async()=>{
  const { relevantVideo } = await import('../src/selection.ts')
  const matches = (topic: string, title: string) => relevantVideo({...v,title},topic)
  assert.ok(matches('Life in Europe','I miss the US #moving #usatoeurope'))
  assert.ok(!matches('Life in Europe','Morning routine in my apartment #parish'))
  assert.ok(!matches('Life in Europe','Living in California'))
  assert.ok(matches('Expats & Immigration','My oath ceremony today'))
  assert.ok(!matches('Expats & Immigration','Immigration bill could pass next week'))
  assert.ok(matches('City Life','My first apartment #nyc #livingalone'))
  assert.ok(!matches('City Life','Police said a man was arrested and charged after an attack in the subway'))
})
