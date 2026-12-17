#!/usr/bin/env node
// Renders the fictional demo covers in web/demo from the scenes in scripts/demo-scenes.mjs.
// Needs Playwright (project or global install) and Chrome or Chromium. The output is committed,
// so only run it after changing the demo scenes or titles.
//   node scripts/demo-media.mjs [path/to/chrome]
import { mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { demoClips, demoTitles } from '../src/demo.ts'
import { coverHtml } from './demo-scenes.mjs'

const require = createRequire(import.meta.url)
const globalRoot = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' }).stdout.trim()
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), globalRoot] }))
const out = fileURLToPath(new URL('../web/demo/', import.meta.url))
mkdirSync(out, { recursive: true })

const browser = await chromium.launch(process.argv[2] ? { executablePath: process.argv[2] } : {})
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } })
  for (const { file, topic, slot } of demoClips()) {
    await page.setContent(coverHtml(topic, slot, demoTitles[topic][slot]))
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: out + file + '.jpg', type: 'jpeg', quality: 78 })
  }
} finally {
  await browser.close()
}
