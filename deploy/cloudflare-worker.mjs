const origin = 'https://cdn.rinetix.net'
const staticFiles = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/manifest.json', 'manifest.json'],
  ['/apple-touch-icon.png', 'apple-touch-icon.png'],
  ['/icon-192.png', 'icon-192.png'],
  ['/icon-512.png', 'icon-512.png'],
])

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
    }
    const path = new URL(request.url).pathname
    const file = staticFiles.get(path)
    const livePath = path === '/feed.json' || /^\/covers\/\d{1,32}\.jpg$/.test(path)
    if (!file && !livePath) return new Response('Not found', { status: 404 })
    if (!/^[a-f0-9]{64}$/.test(env.ORIGIN_TOKEN ?? '')) {
      return new Response('Trend Atlas is temporarily unavailable.', { status: 503 })
    }

    const target = file ? '/_trend-atlas/static/' + file : '/_trend-atlas' + path
    try {
      const response = await fetch(origin + target, {
        method: request.method,
        headers: { 'X-Trend-Atlas-Origin-Token': env.ORIGIN_TOKEN },
        redirect: 'manual',
        cache: 'no-store',
      })
      if (response.ok || (livePath && response.status === 404)) return response
    } catch {
      // Report upstream failures without exposing the origin or its headers.
    }
    return new Response('Trend Atlas is temporarily unavailable.', { status: 502 })
  },
}
