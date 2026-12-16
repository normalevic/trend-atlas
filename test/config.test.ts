import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { parseConfig } from '../src/config.ts'
import { dayMs } from '../src/model.ts'
import { collect } from '../src/store.ts'
import type { runJob } from '../src/providers.ts'

test('Configured collection attributes results, filters captions, and resumes within the shared budget', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'trend-config-'))
  const now = Date.parse('2026-12-16T08:00:00Z')
  const topic = { name: 'AI videos', keywords: ['pottery', 'kiln', 'glaze'], queriesPerDay: 2,
    minLikes: 10, requiredTerms: ['ceramics'], excludedTerms: ['giveaway'] }
  const calls: Parameters<typeof runJob>[2][] = []
  const fetchJob: typeof runJob = async (_provider, _token, job) => {
    calls.push(job)
    const results = [
      { title: 'Loading the kiln', hashtags: ['céramics'], likes: 20 },
      { title: 'A new pottery wheel', hashtags: ['ceramics'], likes: 2 },
      { title: 'Free ceramics giveaway', likes: 200 },
      { title: 'A coffee cup', likes: 200 },
      { title: 'Ceramics for beginners', likes: 200, isAd: true },
    ].map((details, i) => ({
      query: job.queries[0].query, v: { id: String(i + 1), url: 'https://www.tiktok.com/@example/video/' + (i + 1),
        published: now - dayMs, author: '', sound: '', track: '', views: 100, ...details },
    }))
    return { at: now, exhausted: false, actual: null, results }
  }
  const run = (region: string, entry = topic) => collect(dir, 'apify', 'mock', () => now, fetchJob,
    false, false, parseConfig({ region, topics: [entry] }))
  try {
    const issue = await run('CA')
    assert.deepEqual(calls.map(job => [job.region, job.publishDays, job.queries.length]), [['CA', 7, 2], ['CA', 30, 2]])
    assert.equal(issue.configured, true)
    assert.deepEqual(issue.sections.map(section => section.topic), ['AI videos'])
    assert.deepEqual(issue.aiDiscoveries, [])
    assert.deepEqual(issue.mostLiked.map(chart => chart.videos.map(video => video.id)), [['1'], ['1']])
    const edited = await run('CA', { ...topic, minLikes: 0 })
    assert.equal(calls.length, 2)
    assert.deepEqual(edited.mostLiked[0].videos.map(video => video.id), ['1', '2'])
    const elsewhere = await run('US')
    assert.equal(calls.length, 4)
    assert.equal(elsewhere.cost, 0.028)
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('Rejects unknown fields, duplicate topics and invalid rotation before collection', () => {
  assert.throws(() => parseConfig({ token: 'ignored', topics: [] }), /unknown field/)
  assert.throws(() => parseConfig({ topics: [{ name: 'A', keywords: ['foo'], queriesPerDay: 2 }] }), /queriesPerDay/)
  assert.throws(() => parseConfig({ topics: [{ name: 'A', keywords: ['foo'] }, { name: 'a', keywords: ['bar'] }] }), /duplicated/)
})
