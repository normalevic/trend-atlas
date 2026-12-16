// Daily re-measurement of videos we already found, with yt-dlp instead of paid Apify runs.
// yt-dlp reads a video's public counters without downloading it. Apify stays for discovery.
import { DatabaseSync } from 'node:sqlite'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { eachVideo } from './covers.ts'
import { dayMs } from './model.ts'

export type Counters = { views?: number | null; likes?: number | null; comments?: number | null; shares?: number | null; saves?: number | null }
export type Measure = (url: string) => Promise<Counters>
type Row = Counters & { id: string; at: number; source: string }
type Edition = { day: string; at?: number; mostLiked?: { at: number; videos: { id: string; url: string; published?: number | null; likes?: number | null }[] }[] }

export const refreshLimit = 400 // about 30–45 minutes a day: 10–20 s per video, three at a time
export const remeasureAfter = 20 * 3600000 // a video is measured at most once a day
const recentDays = 7
const topPerChart = 10
const pause = 1500 // between yt-dlp calls, so TikTok does not block the home IP
const workers = 3
const giveUpAfter = 8 // consecutive failures: yt-dlp is broken or blocked, try again tomorrow
const keepDays = 30

export function measurements(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS measurements(id TEXT, at INTEGER, source TEXT, views INTEGER, likes INTEGER,
    comments INTEGER, shares INTEGER, saves INTEGER, PRIMARY KEY(id, at));
    CREATE INDEX IF NOT EXISTS measurements_id ON measurements(id, at);`)
  return db
}

// Today's list: the top of every chart in the latest edition, then everything published in the
// last 7 days by likes, skipping videos measured in the last 20 hours. At most 400.
export function pickVideos(editions: Edition[], now: number, lastMeasured: (id: string) => number | undefined, limit = refreshLimit) {
  const latest = [...editions].sort((a, b) => b.day.localeCompare(a.day))[0]
  const picked = new Map<string, string>()
  const fresh = (id: string) => now - (lastMeasured(id) ?? 0) < remeasureAfter
  const add = (v: { id: string; url: string }) => { if (picked.size < limit && !picked.has(v.id) && !fresh(v.id)) picked.set(v.id, v.url) }
  for (const chart of latest?.mostLiked ?? []) for (const v of chart.videos.slice(0, topPerChart)) add(v)
  const recent = new Map<string, { id: string; url: string; likes: number }>()
  for (const e of editions) eachVideo(e, (v: any) => {
    if (v.published != null && v.published >= now - recentDays * dayMs) recent.set(v.id, { id: v.id, url: v.url, likes: Math.max(v.likes ?? 0, recent.get(v.id)?.likes ?? 0) })
  })
  for (const v of [...recent.values()].sort((a, b) => b.likes - a.likes)) add(v)
  return [...picked].map(([id, url]) => ({ id, url }))
}

// The counters the search saw at collection time are the first measurement of each video.
function seed(db: DatabaseSync, editions: Edition[], ids: Set<string>) {
  const insert = db.prepare('INSERT OR IGNORE INTO measurements(id, at, source, views, likes) VALUES(?,?,?,?,?)')
  for (const e of editions) {
    for (const chart of e.mostLiked ?? []) for (const v of chart.videos)
      if (ids.has(v.id) && v.likes != null) insert.run(v.id, chart.at, 'search', (v as any).views ?? null, v.likes)
  }
}

const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null

export function ytdlpPath() {
  const candidates = [process.env.YTDLP_PATH, '/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp']
  return candidates.find(p => p && existsSync(p)) ?? 'yt-dlp'
}

export function ytdlp(binary = ytdlpPath()): Measure {
  return url => new Promise((resolve, reject) => {
    execFile(binary, ['--ignore-config', '--no-warnings', '--no-playlist', '--skip-download', '--socket-timeout', '20', '-j', url],
      { timeout: 60000, maxBuffer: 32 * 1024 * 1024 }, (error, stdout) => {
        if (error) return reject(error)
        try {
          const d = JSON.parse(stdout)
          const counters = { views: number(d.view_count), likes: number(d.like_count), comments: number(d.comment_count),
            shares: number(d.repost_count), saves: number(d.save_count) }
          if (counters.likes == null && counters.views == null) return reject(Error('no counters'))
          resolve(counters)
        } catch (e) { reject(e) }
      })
  })
}

export async function refresh(db: DatabaseSync, editions: Edition[], measure: Measure, now = Date.now,
  wait = (ms: number) => new Promise(r => setTimeout(r, ms)), limit = refreshLimit) {
  measurements(db)
  const last = db.prepare("SELECT max(at) AS at FROM measurements WHERE id=? AND source='yt-dlp'")
  const list = pickVideos(editions, now(), id => (last.get(id) as any)?.at ?? undefined, limit)
  seed(db, editions, new Set(list.map(v => v.id)))
  const insert = db.prepare('INSERT OR REPLACE INTO measurements VALUES(?,?,?,?,?,?,?,?)')
  let measured = 0, failed = 0, streak = 0, stopped = false, next = 0
  // A yt-dlp call takes 10–20 seconds, mostly waiting for TikTok, so three run side by side.
  async function worker() {
    let started = false
    while (!stopped && next < list.length) {
      const v = list[next++]
      if (started) await wait(pause)
      started = true
      try {
        const c = await measure(v.url)
        insert.run(v.id, now(), 'yt-dlp', c.views ?? null, c.likes ?? null, c.comments ?? null, c.shares ?? null, c.saves ?? null)
        measured++; streak = 0
      } catch {
        failed++
        if (++streak >= giveUpAfter) stopped = true
      }
    }
  }
  await Promise.all(Array.from({ length: workers }, () => worker()))
  db.prepare('DELETE FROM measurements WHERE at<?').run(now() - keepDays * dayMs)
  return { planned: list.length, measured, failed, stopped }
}

// Daily like growth: the latest measurement against the one about a day earlier (at least 12 hours).
// yt-dlp reads TikTok's rounded counters (19.2K, 3.5M), while the search has exact ones, so a
// yt-dlp measurement is compared with an earlier yt-dlp one when there is one, and the rounding
// against a search baseline can never show up as a loss.
export function growthOf(rows: Row[]) {
  const sorted = [...rows].filter(r => r.likes != null).sort((a, b) => a.at - b.at)
  const latest = sorted.at(-1)
  if (!latest) return null
  const earlier = sorted.filter(r => latest.at - r.at >= 12 * 3600000)
  const pick = (list: Row[]) => list.findLast(r => latest.at - r.at >= 20 * 3600000) ?? list.at(-1)
  const same = pick(earlier.filter(r => r.source === latest.source))
  const base = same ?? pick(earlier)
  if (!base) return null
  const growth = Math.round((latest.likes! - base.likes!) / ((latest.at - base.at) / dayMs))
  return same ? growth : Math.max(0, growth)
}

// Puts the latest counters and the daily like growth on every video of the editions shown on the page.
export function applyMeasurements(dbPath: string, editions: unknown[]) {
  if (!existsSync(dbPath)) return
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='measurements'").get()
    if (!exists) return
    const byId = new Map<string, Row[]>()
    for (const r of db.prepare('SELECT * FROM measurements ORDER BY at').all() as Row[])
      byId.set(r.id, [...(byId.get(r.id) ?? []), r])
    eachVideo(editions, (v: any) => {
      const rows = byId.get(v.id)
      const latest = rows?.filter(r => r.source === 'yt-dlp').at(-1)
      if (!rows || !latest) return
      for (const key of ['views', 'likes', 'comments', 'shares', 'saves'] as const) if (latest[key] != null) v[key] = latest[key]
      v.measuredAt = latest.at
      const growth = growthOf(rows)
      if (growth != null) v.likesGrowth = growth
    })
  } finally {
    db.close()
  }
}
