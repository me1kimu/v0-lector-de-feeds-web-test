import { NextRequest, NextResponse } from 'next/server'
import Parser from 'rss-parser'
import type { FeedItem, FeedSource, MediaAttachment } from '@/lib/types'
import { logger } from '@/lib/logger'

const parser = new Parser({
  timeout: 10000,
  headers: {
    'User-Agent': 'FeedReader/1.0',
    'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
  },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['enclosure', 'enclosure'],
      ['content:encoded', 'contentEncoded'],
      ['dc:creator', 'dcCreator'],
    ]
  }
})

function normalizeGuid(guid: unknown): string | undefined {
  if (typeof guid === 'string') return guid
  if (guid && typeof guid === 'object' && '_' in guid && typeof (guid as { _?: unknown })._ === 'string') {
    return (guid as { _: string })._
  }
  return undefined
}

function parsePublishedAt(isoDate?: string, pubDate?: string): number {
  const raw = isoDate || pubDate
  if (!raw) return Date.now()
  const ts = new Date(raw).getTime()
  return Number.isFinite(ts) ? ts : Date.now()
}

export async function POST(request: NextRequest) {
  let sourceUrl = ''

  try {
    const { source } = await request.json() as { source: FeedSource }
    sourceUrl = source?.url || ''

    if (!sourceUrl) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 })
    }

    const feed = await parser.parseURL(sourceUrl)

    const items: FeedItem[] = feed.items.map((item) => {
      const media: MediaAttachment[] = []

      // Extract media from various RSS formats
      const itemRecord = item as unknown as Record<string, unknown>

      const mediaContents = Array.isArray(itemRecord.mediaContent)
        ? itemRecord.mediaContent
        : itemRecord.mediaContent
          ? [itemRecord.mediaContent]
          : []

      for (const entry of mediaContents) {
        const mc = entry as Record<string, unknown>
        const attrs = (mc.$ || mc) as Record<string, string>
        if (attrs?.url && !media.some((m) => m.url === attrs.url)) {
          const isVideo = attrs.medium === 'video' || attrs.type?.startsWith('video')
          const isAudio = attrs.medium === 'audio' || attrs.type?.startsWith('audio')
          media.push({
            type: isVideo ? 'video' : isAudio ? 'audio' : 'image',
            url: attrs.url,
            width: attrs.width ? parseInt(attrs.width, 10) : undefined,
            height: attrs.height ? parseInt(attrs.height, 10) : undefined,
          })
        }
      }

      const mediaThumbnails = Array.isArray(itemRecord.mediaThumbnail)
        ? itemRecord.mediaThumbnail
        : itemRecord.mediaThumbnail
          ? [itemRecord.mediaThumbnail]
          : []

      for (const entry of mediaThumbnails) {
        const mt = entry as Record<string, unknown>
        const attrs = (mt.$ || mt) as Record<string, string>
        if (attrs?.url && !media.some((m) => m.url === attrs.url)) {
          media.push({
            type: 'image',
            url: attrs.url,
            previewUrl: attrs.url,
          })
        }
      }

      const enclosures = Array.isArray(itemRecord.enclosure)
        ? itemRecord.enclosure
        : itemRecord.enclosure
          ? [itemRecord.enclosure]
          : []

      for (const entry of enclosures) {
        const enc = entry as Record<string, unknown>
        const attrs = (enc.$ || enc) as Record<string, string>
        if (!attrs?.url || media.some((m) => m.url === attrs.url)) continue
        if (attrs.type?.startsWith('image')) {
          media.push({ type: 'image', url: attrs.url })
        } else if (attrs.type?.startsWith('video')) {
          media.push({ type: 'video', url: attrs.url })
        } else if (attrs.type?.startsWith('audio')) {
          media.push({ type: 'audio', url: attrs.url })
        }
      }

      // Get full content - prefer content:encoded over content over description
      const fullContentHtml =
        (itemRecord.contentEncoded as string) ||
        item.content ||
        (itemRecord['content:encoded'] as string) ||
        ''
      // Use summary or contentSnippet for description
      const descriptionHtml = (itemRecord.summary as string) || item.contentSnippet || ''

      // Use full content if available, otherwise use description
      const contentHtml = fullContentHtml || descriptionHtml

      // Extract images from content
      const imgMatches = contentHtml.match(/<img[^>]+src="([^"]+)"[^>]*>/gi)
      if (imgMatches && media.length === 0) {
        for (const imgMatch of imgMatches.slice(0, 4)) {
          const srcMatch = imgMatch.match(/src="([^"]+)"/)
          if (srcMatch && !media.some((m) => m.url === srcMatch[1])) {
            media.push({ type: 'image', url: srcMatch[1] })
          }
        }
      }

      // Create a snippet for preview (first ~300 chars of plain text)
      const plainText = contentHtml
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const snippet = plainText.length > 300
        ? plainText.substring(0, 300).trim() + '...'
        : plainText

      // Determine if this has full content or just a summary
      const hasFullContent =
        fullContentHtml.length > 500 ||
        (descriptionHtml.length > 500 && !fullContentHtml)

      const guid = normalizeGuid(item.guid)
      const authorName =
        (itemRecord.dcCreator as string) ||
        item.creator ||
        (itemRecord.author as string) ||
        feed.title ||
        'Desconocido'

      return {
        id: `${source.id}-${guid || item.link || item.title || Date.now()}`,
        sourceId: source.id,
        sourceType: 'rss',
        sourceName: source.name || feed.title || 'RSS Feed',
        title: item.title,
        content: snippet || item.contentSnippet || '',
        contentHtml: hasFullContent ? undefined : contentHtml,
        fullContent: hasFullContent ? contentHtml : undefined,
        fullContentLoaded: hasFullContent,
        author: {
          name: authorName,
          url: feed.link,
        },
        url: item.link,
        publishedAt: parsePublishedAt(item.isoDate, item.pubDate),
        media: media.length > 0 ? media : undefined,
        raw: item as unknown as Record<string, unknown>,
      }
    })

    return NextResponse.json({ items, feedTitle: feed.title })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error'
    logger.error('RSS', `RSS feed error for URL ${sourceUrl}`, error)
    return NextResponse.json(
      { error: 'Failed to fetch RSS feed', details: msg },
      { status: 500 }
    )
  }
}
