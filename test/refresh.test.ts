import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyMeasurements, growthOf, pickVideos, refresh } from '../src/refresh.ts'

const hour = 3600000, day = 24 * hour
const now = Date.UTC(2026, 11, 9, 7)
const video = (id: string, likes: number, ageDays: number) =>
  ({ id, url: 'https://www.tiktok.com/@a/video/' + id, likes, views: likes * 10, published: now - ageDays * day })
const top = Array.from({ length: 12 }, (_, i) => video(String(100 + i), 1000 - i, 20))
const editions = [
  { day: '2026-12-07', at: now - 2 * day, mostLiked: [{ at: now - 2 * day, videos: [video('900', 50, 3), video('901', 70, 9)] }] },
  { day: '2026-12-08', at: now - day, mostLiked: [{ at: now - day, videos: [...top, video('902', 5000, 2)] }] },
]

test('Re-measurement picks the top 10 of each chart, then last week by likes, and skips fresh ones', () => {
  const ids = pickVideos(editions, now, () => undefined).map(v => v.id)
  assert.deepEqual(ids, [...top.slice(0, 10).map(v => v.id), '902', '900'])
  assert.ok(!ids.includes('901') && !ids.includes('110'))
  const skipped = pickVideos(editions, now, id => (id === '100' ? now - hour : now - day))
  assert.ok(!skipped.some(v => v.id === '100') && skipped.some(v => v.id === '101'))
  assert.equal(pickVideos(editions, now, () => undefined, 3).length, 3)
})

test('Re-measurement stores counters, keeps the search counters as a baseline and stops when yt-dlp keeps failing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'refresh-'))
  try {
    const db = new DatabaseSync(join(dir, 'watcher.sqlite'))
    const waits: number[] = []
    const result = await refresh(db, editions, async url => ({ views: 1, likes: Number(url.slice(-3)) + 1000 }), () => now, async ms => { waits.push(ms) })
    assert.deepEqual(result, { planned: 12, measured: 12, failed: 0, stopped: false })
    assert.equal(waits.length, 9) // three at a time, a pause before each next call
    const rows = db.prepare("SELECT source, likes FROM measurements WHERE id='902' ORDER BY at").all().map(r => [r.source, r.likes])
    assert.deepEqual(rows, [['search', 5000], ['yt-dlp', 1902]])
    const again = await refresh(db, editions, async () => { throw Error('blocked') }, () => now + day, async () => {})
    assert.ok(again.stopped && again.measured === 0 && again.failed >= 8 && again.failed <= 10)
    db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Daily like growth compares with the measurement about a day earlier', () => {
  const row = (at: number, likes: number) => ({ id: '1', at, likes, source: 'yt-dlp' })
  assert.equal(growthOf([row(0, 100)]), null)
  assert.equal(growthOf([row(0, 100), row(6 * hour, 150)]), null)
  assert.equal(growthOf([row(0, 100), row(day, 600)]), 500)
  assert.equal(growthOf([row(0, 100), row(day, 600), row(2 * day, 700)]), 100)
  assert.equal(growthOf([row(0, 100), row(2 * day, 700)]), 300)
  const search = (at: number, likes: number) => ({ ...row(at, likes), source: 'search' })
  assert.equal(growthOf([search(0, 354359), row(day, 354000)]), 0)
  assert.equal(growthOf([search(0, 100), row(day, 300), row(2 * day, 250)]), -50)
  assert.equal(growthOf([search(0, 100), row(day / 2, 300), row(2 * day, 400)]), 67)
})

test('The page gets the latest counters and the growth of measured videos only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apply-'))
  try {
    const path = join(dir, 'watcher.sqlite')
    const db = new DatabaseSync(path)
    db.exec('CREATE TABLE measurements(id TEXT, at INTEGER, source TEXT, views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER, PRIMARY KEY(id, at))')
    db.prepare('INSERT INTO measurements VALUES(?,?,?,?,?,?,?,?)').run('100', now - day, 'search', 9000, 1000, null, null, null)
    db.prepare('INSERT INTO measurements VALUES(?,?,?,?,?,?,?,?)').run('100', now, 'yt-dlp', 12000, 1300, 40, 5, null)
    db.prepare('INSERT INTO measurements VALUES(?,?,?,?,?,?,?,?)').run('101', now, 'search', 1, 1, null, null, null)
    db.close()
    const copy = structuredClone(editions)
    applyMeasurements(path, copy)
    const [a, b] = copy[1].mostLiked[0].videos as any[]
    assert.deepEqual([a.likes, a.views, a.comments, a.shares, a.likesGrowth, a.measuredAt], [1300, 12000, 40, 5, 300, now])
    assert.equal(b.likesGrowth, undefined)
    assert.equal(b.likes, 999)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('yt-dlp output is read into counters; empty output is a failure', async () => {
  const { ytdlp } = await import('../src/refresh.ts')
  const { writeFileSync, chmodSync } = await import('node:fs')
  const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'))
  try {
    const fake = join(dir, 'yt-dlp')
    writeFileSync(fake, '#!/bin/sh\ncase "$*" in *broken*) echo "{}";; *) echo \'{"view_count":1200,"like_count":340.0,"comment_count":5,"repost_count":2}\';; esac\n')
    chmodSync(fake, 0o755)
    assert.deepEqual(await ytdlp(fake)('https://www.tiktok.com/@a/video/1'), { views: 1200, likes: 340, comments: 5, shares: 2, saves: null })
    await assert.rejects(ytdlp(fake)('https://www.tiktok.com/@broken/video/1'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
