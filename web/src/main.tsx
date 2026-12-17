import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { attachDemoMedia } from './demo-media.ts'
import type { Payload } from './feed.ts'
import './styles.css'

// main.ts inlines the editions as JSON next to this bundle, so the page also works from file://.
const payload: Payload = JSON.parse(document.getElementById('payload')?.textContent ?? '{}')

const root = createRoot(document.getElementById('root')!)

async function showDashboard() {
  if (payload.publicFeed) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      const response = await fetch('./feed.json', {
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      })
      if (response.status !== 204) {
        if (!response.ok) throw Error('Public feed unavailable')
        const { live, apifySpend } = await response.json() as Pick<Payload, 'live' | 'apifySpend'>
        if (!Array.isArray(live)) throw Error('Invalid public feed')
        Object.assign(payload, { live, apifySpend, preview: false })
      }
    } catch {
      root.render(<main className="wrap page"><p role="alert">Trend Atlas is temporarily unavailable.</p></main>)
      return
    } finally {
      clearTimeout(timeout)
    }
  }

  if (payload.preview && payload.demoMedia) {
    payload.demo = attachDemoMedia(payload.demo, payload.demoMedia)
    delete payload.demoMedia
  }

  root.render(
    <StrictMode>
      <App payload={payload} />
    </StrictMode>,
  )
}

void showDashboard()
