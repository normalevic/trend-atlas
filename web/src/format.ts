const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export function compact(n: number | null | undefined) {
  return n == null ? '' : compactNumber.format(n)
}

// The TikTok handle from the video link; the data keeps only the numeric author ID.
export function handle(url: string) {
  const match = /tiktok\.com\/@([^/?#]+)/.exec(url)
  if (!match) return ''
  try {
    return '@' + decodeURIComponent(match[1])
  } catch {
    return '@' + match[1]
  }
}

// Caption without hashtags, cut to about two lines of the card.
export function caption(title: string | undefined) {
  const raw = String(title ?? '')
  const plain = raw.replace(/#[\p{L}\p{M}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim() || raw.trim()
  const chars = Array.from(plain)
  return chars.length <= 110 ? plain : chars.slice(0, 109).join('').trimEnd() + '…'
}

// Age at the moment the chart was collected, which is what the likes-per-day figure uses.
export function age(published: number | null | undefined, at: number) {
  if (published == null) return ''
  const hours = Math.floor(Math.max(0, at - published) / 3600000)
  if (hours < 1) return 'just now'
  if (hours < 24) return hours + 'h ago'
  return Math.floor(hours / 24) + 'd ago'
}

export function editionDate(day: string, withYear = true) {
  return new Date(day + 'T12:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
}

// "a", "a and b", "a, b and c".
export function list(items: string[]) {
  if (items.length < 2) return items.join('')
  return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]
}
