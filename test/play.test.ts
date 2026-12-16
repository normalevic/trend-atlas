import test from 'node:test'
import assert from 'node:assert/strict'
import { playResolver, servePlay } from '../src/play.ts'

const link = 'https://www.tiktok.com/@someone/video/7715487407071579422'
const file = 'https://v16m.tiktokcdn-us.com/abc/video.mp4'

function fake(body: unknown, ok = true) {
  const calls: string[] = []
  const fetcher = async (url: string) => { calls.push(url); return { ok, status: ok ? 200 : 500, json: async () => body } }
  return { calls, fetcher }
}

test('Play links: resolves a TikTok link once an hour, one request at a time', async () => {
  let clock = 1_000_000
  const waits: number[] = []
  const { calls, fetcher } = fake({ code: 0, data: { play: file } })
  const resolve = playResolver(fetcher, () => clock, async ms => { waits.push(ms); clock += ms })
  assert.equal(await resolve('7715487407071579422', link), file)
  assert.equal(await resolve('7715487407071579422', link), file)
  assert.equal(calls.length, 1)
  assert.ok(calls[0].startsWith('https://www.tikwm.com/api/?url=' + encodeURIComponent(link)))
  assert.equal(await resolve('7715487407071579423', link.replace(/2$/, '3')), file)
  assert.deepEqual(waits, [1100])
  clock += 3600001
  await resolve('7715487407071579422', link)
  assert.equal(calls.length, 3)
})

test('Play links: refuses foreign links and bad answers', async () => {
  const { calls, fetcher } = fake({ code: 0, data: { play: 'https://evil.example/x.mp4' } })
  const resolve = playResolver(fetcher, Date.now, async () => {})
  assert.equal(await resolve('1', 'https://evil.example/@a/video/1'), null)
  assert.equal(await resolve('2', link), null)
  assert.equal(calls.length, 0)
  assert.equal(await resolve('7715487407071579422', link), null)
  assert.equal(await playResolver(fake({ code: -1, msg: 'limit' }).fetcher, Date.now, async () => {})('7715487407071579422', link), null)
  assert.equal(await playResolver(fake({}, false).fetcher, Date.now, async () => {})('7715487407071579422', link), null)
})

test('Play route redirects to the file or fails cleanly', async () => {
  const reply = () => { const r: any = { status: 0, headers: {} as Record<string, string> }
    r.writeHead = (s: number, h = {}) => { r.status = s; r.headers = h }; r.end = () => {}; return r }
  const ok = playResolver(fake({ code: 0, data: { play: file } }).fetcher, Date.now, async () => {})
  let r = reply(); await servePlay(ok, '/play/7715487407071579422?u=' + encodeURIComponent(link), r)
  assert.equal(r.status, 302); assert.equal(r.headers.Location, file)
  r = reply(); await servePlay(ok, '/play/abc', r); assert.equal(r.status, 404)
  const bad = playResolver(fake({ code: -1 }).fetcher, Date.now, async () => {})
  r = reply(); await servePlay(bad, '/play/7715487407071579422?u=' + encodeURIComponent(link), r); assert.equal(r.status, 502)
})
