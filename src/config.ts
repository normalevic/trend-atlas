import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export type TopicConfig = {
  name: string
  keywords: string[]
  queriesPerDay: number
  minLikes: number
  requiredTerms: string[]
  excludedTerms: string[]
}
export type TrendConfig = { region: string; topics: TopicConfig[] }

function fields(value: unknown, path: string, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(path + ' must be an object')
  const record = value as Record<string, unknown>
  if (Object.keys(record).some(key => !allowed.includes(key))) throw Error(path + ' has an unknown field')
  return record
}

function label(value: unknown, path: string, max: number) {
  if (typeof value !== 'string' || value.length > max || !value.trim() || /\p{Cc}/u.test(value)) {
    throw Error(path + ' must contain 1–' + max + ' characters without control characters')
  }
  return value.trim()
}

function strings(value: unknown, path: string, min: number) {
  if (!Array.isArray(value) || value.length < min || value.length > 40) {
    throw Error(path + ' must contain ' + min + '–40 strings')
  }
  const entries = value.map((entry, i) => label(entry, path + '[' + i + ']', 100))
  if (new Set(entries.map(entry => entry.toLowerCase())).size !== entries.length) throw Error(path + ' contains duplicates')
  return entries
}

function integer(value: unknown, path: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw Error(path + ' must be an integer from ' + min + ' to ' + max)
  }
  return value
}

export function parseConfig(value: unknown, defaultRegion = 'GB'): TrendConfig {
  const config = fields(value, 'Config', ['region', 'topics'])
  const region = config.region ?? defaultRegion
  if (typeof region !== 'string' || !/^[A-Z]{2}$/.test(region)) throw Error('region must be a two-letter uppercase country code')
  if (!Array.isArray(config.topics) || !config.topics.length || config.topics.length > 20) {
    throw Error('topics must contain 1–20 entries')
  }
  const names = new Set<string>()
  const topics = config.topics.map((value, i) => {
    const path = 'topics[' + i + ']'
    const topic = fields(value, path, ['name', 'keywords', 'queriesPerDay', 'minLikes', 'requiredTerms', 'excludedTerms'])
    const name = label(topic.name, path + '.name', 60)
    const nameKey = name.normalize('NFKC').toLowerCase()
    if (nameKey === '*' || names.has(nameKey)) throw Error(path + '.name is reserved or duplicated')
    names.add(nameKey)
    const keywords = strings(topic.keywords, path + '.keywords', 1)
    const queriesPerDay = integer(topic.queriesPerDay ?? keywords.length, path + '.queriesPerDay', 1, keywords.length)
    const minLikes = integer(topic.minLikes ?? 1000, path + '.minLikes', 0, Number.MAX_SAFE_INTEGER)
    const requiredTerms = strings(topic.requiredTerms ?? [], path + '.requiredTerms', 0)
    const excludedTerms = strings(topic.excludedTerms ?? [], path + '.excludedTerms', 0)
    if ([...requiredTerms, ...excludedTerms].some(term => !searchText(term))) throw Error(path + ' has a filter without letters or numbers')
    return { name, keywords, queriesPerDay, minLikes, requiredTerms, excludedTerms }
  })
  return { region, topics }
}

export function loadConfig(path: string, defaultRegion?: string): TrendConfig {
  let contents: string
  try { contents = readFileSync(path, 'utf8') } catch { throw Error('Could not read the Trend Atlas config file') }
  let value: unknown
  try { value = JSON.parse(contents) } catch { throw Error('The Trend Atlas config must be valid JSON') }
  return parseConfig(value, defaultRegion)
}

export const configJobPrefix = 'liked-config-'

// Only fields sent to the actor affect request identity. Filter edits can reuse saved results.
export function configSearchKey(region: string, topic: TopicConfig) {
  const inputs = [region, topic.name, topic.keywords, topic.queriesPerDay]
  return configJobPrefix + createHash('sha256').update(JSON.stringify(inputs)).digest('hex').slice(0, 24)
}

function searchText(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function matchesTerms(topic: TopicConfig, title: string, hashtags: string[] = []) {
  const text = [title, ...hashtags].map(searchText).map(value => ' ' + value + ' ')
  const has = (term: string) => text.some(value => value.includes(' ' + searchText(term) + ' '))
  return (!topic.requiredTerms.length || topic.requiredTerms.some(has)) && !topic.excludedTerms.some(has)
}
