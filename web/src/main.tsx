import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import type { Payload } from './feed.ts'
import './styles.css'

// main.ts inlines the editions as JSON next to this bundle, so the page also works from file://.
const payload: Payload = JSON.parse(document.getElementById('payload')?.textContent ?? '{}')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App payload={payload} />
  </StrictMode>,
)
