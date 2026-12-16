export const tiktokCdnHosts = ['tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'tiktokv.com', 'ibyteimg.com']
export const resolverCdnHost = 'tikwm.com'

export function mediaUrl(value: unknown, fromResolver = false) {
  if (typeof value !== 'string' || value.length > 8192) return
  let url: URL
  try { url = new URL(value) } catch { return }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  const domains = fromResolver ? [...tiktokCdnHosts, resolverCdnHost] : tiktokCdnHosts
  if (domains.some(domain => url.hostname.endsWith('.' + domain))) return url.href
}

export function tiktokVideoUrl(value: unknown, id: string) {
  if (typeof value !== 'string' || value.length > 4096) return
  let url: URL
  try { url = new URL(value) } catch { return }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !['tiktok.com', 'www.tiktok.com'].includes(url.hostname)) return
  const path = /^\/@(?:[a-z0-9._-]|%[a-f0-9]{2})+\/video\/(\d{1,25})$/i.exec(url.pathname)
  if (path?.[1] === id) return 'https://www.tiktok.com' + url.pathname
}
