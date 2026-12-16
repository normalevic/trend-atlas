import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { collect } from './store.ts'

type CollectedEdition = Awaited<ReturnType<typeof collect>>
type CollectedChart = CollectedEdition['mostLiked'][number]
type ArchivedChart = Pick<CollectedChart, 'at' | 'videos'> & Partial<Pick<CollectedChart, 'topic' | 'week' | 'queries'>>
export type ArchivedEdition = Pick<CollectedEdition, 'day' | 'at' | 'provider' | 'cost' | 'sections'>
  & Partial<Pick<CollectedEdition, 'configured' | 'aiSections' | 'aiDiscoveries'>>
  & { mostLiked?: ArchivedChart[] }

type CollectionStatus = {
  day: string
  provider: string
  checkedAt: number
  issues: { job: string; message: string }[]
}

export function editionFiles(archiveDir: string) {
  return existsSync(archiveDir)
    ? readdirSync(archiveDir).filter(name => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
    : []
}

export function readEditions(archiveDir: string, files = editionFiles(archiveDir)): ArchivedEdition[] {
  return files.map(name => JSON.parse(readFileSync(join(archiveDir, name), 'utf8')))
}

export function readCollectionStatus(dataDir: string): CollectionStatus | null {
  try {
    return JSON.parse(readFileSync(join(dataDir, 'status.json'), 'utf8'))
  } catch {
    return null
  }
}
