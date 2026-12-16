import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { mediaUrl } from './urls.ts'

// Cover links from TikTok expire within hours, so each edition keeps a small local copy.
type Visit = (video: { id: string; cover?: string }) => void
export function eachVideo(value: unknown, visit: Visit, seen = new Set<object>()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) { for (const item of value) eachVideo(item, visit, seen); return }
  const row = value as Record<string, unknown>
  if (typeof row.id === 'string' && /^\d+$/.test(row.id) && typeof row.url === 'string') visit(row as any)
  for (const child of Object.values(row)) if (child && typeof child === 'object') eachVideo(child, visit, seen)
}
export const coverFile = (dir: string, id: string) => join(dir, 'covers', id + '.jpg')

export async function backupCovers(dir: string, issue: unknown, fetcher = fetch) {
  mkdirSync(join(dir, 'covers'), { recursive: true })
  const wanted = new Map<string, string>()
  eachVideo(issue, v => {
    const url = mediaUrl(v.cover)
    if (url && !wanted.has(v.id) && !existsSync(coverFile(dir, v.id))) wanted.set(v.id, url)
  })
  const queue = [...wanted]
  let saved = 0
  async function worker() {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, url] = next
      try {
        const response = await fetcher(url, { signal: AbortSignal.timeout(15000), redirect: 'error' })
        const type = response.headers.get('content-type')?.split(';')[0]
        if (!response.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type ?? '') || !response.body) {
          await response.body?.cancel()
          continue
        }
        const limit = 2 * 1024 * 1024
        const reader = response.body.getReader(), chunks: Uint8Array[] = []
        let size = 0
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > limit) { await reader.cancel(); break }
          chunks.push(value)
        }
        if (!size || size > limit) continue
        const path = coverFile(dir, id)
        const tmp = path + '.tmp'
        writeFileSync(tmp, Buffer.concat(chunks))
        // On macOS shrink to 320 px tall: about 15 KB per cover instead of 60 KB.
        if (process.platform === 'darwin' && existsSync('/usr/bin/sips')) {
          try { execFileSync('/usr/bin/sips', ['-Z', '320', tmp], { stdio: 'ignore' }) } catch { /* keep the original */ }
        }
        renameSync(tmp, path)
        saved++
      } catch { /* A missing cover falls back to a video frame or a placeholder. */ }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return saved
}

// Delete covers that no remaining archive edition refers to.
export function pruneCovers(dir: string, issues: unknown[]) {
  const folder = join(dir, 'covers')
  if (!existsSync(folder)) return 0
  const keep = new Set<string>()
  eachVideo(issues, v => keep.add(v.id))
  let removed = 0
  for (const name of readdirSync(folder)) {
    const id = /^(\d+)\.jpg$/.exec(name)?.[1]
    if (id && !keep.has(id)) { unlinkSync(join(folder, name)); removed++ }
  }
  return removed
}

// Point the page at the local copy wherever one exists.
export function useLocalCovers(dir: string, issues: unknown[]) {
  const folder = join(dir, 'covers')
  if (!existsSync(folder)) return
  const local = new Set(readdirSync(folder).filter(n => /^\d+\.jpg$/.test(n)).map(n => n.slice(0, -4)))
  eachVideo(issues, v => { if (local.has(v.id)) v.cover = 'covers/' + v.id + '.jpg' })
}
