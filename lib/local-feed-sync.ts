import type { FeedItem, FeedSource, SourceType } from './types'
import { deleteItem, getAllItems, putItems } from './local-db'

export interface LocalSyncResult {
  success: boolean
  itemsFetched: number
  itemsAdded: number
  itemsUpdated: number
  itemsSkipped: number
  errors: Array<{ message: string; code: string }>
}

function stableHash(input: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16)
}

export function computeItemHash(item: FeedItem): string {
  return stableHash(JSON.stringify({
    title: item.title,
    content: item.content,
    contentHtml: item.contentHtml,
    fullContent: item.fullContent,
  }))
}

export function generateExternalId(item: FeedItem): string {
  if (item.id) return item.id
  if (item.url) return item.url
  return stableHash(`${item.sourceId}:${item.title || ''}:${item.publishedAt || 0}`)
}

export async function syncItemsLocally(
  items: FeedItem[],
  source: FeedSource,
  options?: { updateExisting?: boolean },
): Promise<LocalSyncResult> {
  const existingItems = (await getAllItems()).filter((item) => item.sourceId === source.id)
  const existingMap = new Map(existingItems.map((item) => [item.id, item]))
  const legacyByUri = new Map<string, FeedItem[]>()
  if (source.type === 'bluesky') {
    for (const item of existingItems) {
      const uri = item.raw?.uri
      if (typeof uri !== 'string' || item.id === `${source.id}-${uri}`) continue
      const matches = legacyByUri.get(uri) || []
      matches.push(item)
      legacyByUri.set(uri, matches)
    }
  }

  const nextItems: FeedItem[] = []
  const replacedIds = new Set<string>()
  let itemsAdded = 0
  let itemsUpdated = 0
  let itemsSkipped = 0

  for (const item of items) {
    const id = generateExternalId(item)
    const syncHash = computeItemHash(item)
    const uri = source.type === 'bluesky' ? item.raw?.uri : undefined
    const cid = source.type === 'bluesky' ? item.raw?.cid : undefined
    const legacy = typeof uri === 'string' ? legacyByUri.get(uri) || [] : []
    const cidMatch = typeof cid === 'string' ? existingMap.get(`${source.id}-${cid}`) : undefined
    const legacyMatches = cidMatch && !cidMatch.raw?.uri && !replacedIds.has(cidMatch.id)
      ? [...legacy, cidMatch]
      : legacy
    const existing = existingMap.get(id) || legacyMatches[0]

    if (existing) {
      if (legacyMatches.length === 0 && existing.raw?.syncHash === syncHash && !options?.updateExisting) {
        itemsSkipped += 1
        continue
      }

      for (const match of legacyMatches) replacedIds.add(match.id)
      itemsUpdated += 1
      nextItems.push({
        ...existing,
        ...item,
        id,
        sourceId: source.id,
        sourceType: (item.sourceType || source.type) as SourceType,
        sourceName: item.sourceName || source.name,
        raw: {
          ...(source.type === 'bluesky' ? existing.raw : undefined),
          ...item.raw,
          syncHash,
        },
      })
      continue
    }

    itemsAdded += 1
    nextItems.push({
      ...item,
      id,
      sourceId: source.id,
      sourceType: (item.sourceType || source.type) as SourceType,
      sourceName: item.sourceName || source.name,
      raw: {
        ...(item.raw || {}),
        syncHash,
      },
    })
  }

  if (nextItems.length > 0) {
    await putItems(nextItems, replacedIds)
  }

  return {
    success: true,
    itemsFetched: items.length,
    itemsAdded,
    itemsUpdated,
    itemsSkipped,
    errors: [],
  }
}

export async function cleanupLocalItems(olderThanDays = 30): Promise<void> {
  const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000
  const allItems = await getAllItems()
  const staleItems = allItems.filter((item) => item.publishedAt < cutoff)

  if (staleItems.length === 0) return

  for (const item of staleItems) {
    await deleteItem(item.id)
  }
}
