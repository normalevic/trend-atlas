// Plays any archived video on the local page. The collector does not keep video files, and the
// signed TikTok CDN links it sometimes gets expire after about two weeks. When a card is played,
// the local server asks tikwm.com (a free, unofficial TikTok resolver) for a fresh file link
// and redirects the <video> element to it. Nothing is downloaded or stored.

import { mediaUrl, tiktokVideoUrl } from './urls.ts'

type Resolved = { play: string; at: number }
type Fetcher = (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>

const lifetime = 3600000 // fresh links live a few hours; reuse one for an hour
const spacing = 1100 // the free resolver allows about one request per second

export function playResolver(fetcher: Fetcher = fetch, now = Date.now, wait = (ms: number) => new Promise(r => setTimeout(r, ms))) {
  const cache = new Map<string, Resolved>()
  let queue: Promise<unknown> = Promise.resolve()
  let last = 0
  let pending = 0
  return async function resolvePlay(id: string, url: string): Promise<string | null> {
    const videoUrl = tiktokVideoUrl(url, id)
    if (!videoUrl) return null
    const hit = cache.get(id)
    if (hit && now() - hit.at < lifetime) return hit.play
    if (pending >= 8) return null
    pending++
    const turn = queue.then(async () => {
      const cached = cache.get(id)
      if (cached && now() - cached.at < lifetime) return cached.play
      const gap = last + spacing - now()
      if (gap > 0) await wait(gap)
      last = now()
      const res = await fetcher('https://www.tikwm.com/api/?url=' + encodeURIComponent(videoUrl), {
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10000),
      })
      if (!res.ok) throw Error('HTTP ' + res.status)
      const body = await res.json()
      const play = mediaUrl(body?.data?.play, true)
      if (body?.code !== 0 || !play) throw Error('Video file unavailable')
      if (cache.size >= 256) cache.delete(cache.keys().next().value!)
      cache.set(id, { play, at: now() })
      return play
    })
    queue = turn.catch(() => {})
    return turn.catch(() => null).finally(() => { pending-- })
  }
}

// GET /play/<id>?u=<TikTok link>: 302 to a fresh video file, 404 for a bad request, 502 when it fails.
export async function servePlay(resolvePlay: ReturnType<typeof playResolver>, path: string, res: {
  writeHead(status: number, headers?: Record<string, string>): unknown; end(): unknown }) {
  const match = /^\/play\/(\d+)\?u=([^&]+)$/.exec(path)
  if (!match) { res.writeHead(404); res.end(); return }
  let url = ''
  try { url = decodeURIComponent(match[2]) } catch { /* bad encoding */ }
  const play = await resolvePlay(match[1], url).catch(() => null)
  if (!play) { res.writeHead(url ? 502 : 404); res.end(); return }
  res.writeHead(302, { Location: play, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
  res.end()
}
