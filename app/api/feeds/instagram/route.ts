import { NextRequest, NextResponse } from 'next/server'
import Parser from 'rss-parser'
import { createHash } from 'node:crypto'
import { decodeHTMLAttribute } from 'entities'
import type { FeedSource, FeedItem, MediaAttachment } from '@/lib/types'
import { logger } from '@/lib/logger'

const parser = new Parser({
  timeout: 10000,
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
      ['enclosure', 'enclosures', { keepArray: true }],
      ['content:encoded', 'contentEncoded'],
      ['dc:creator', 'dcCreator'],
    ],
  },
})

const ALLOWED_BRIDGE_HOSTS: Record<string, string> = {
  'wtf.roflcopter.fr': 'wtf.roflcopter.fr',
  'rss-bridge.org': 'rss-bridge.org',
  'rss.app': 'rss.app',
}

function buildSafeBridgeUrl(rawUrl: string): { url: string; host: string; handleFromUrl?: string } | null {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
    if (parsed.port && parsed.port !== '443') return null

    const canonicalHost = ALLOWED_BRIDGE_HOSTS[parsed.hostname.toLowerCase()]
    if (!canonicalHost) return null

    if (parsed.pathname.includes('..')) return null

    const safeUrl = new URL(`https://${canonicalHost}`)
    safeUrl.pathname = parsed.pathname
    safeUrl.search = parsed.search

    const handleFromUrl = parsed.searchParams.get('u')?.trim().replace(/^@/, '') || undefined
    return { url: safeUrl.toString(), host: canonicalHost, handleFromUrl }
  } catch {
    return null
  }
}

function extractInstagramUsername(source: FeedSource): string | undefined {
  const fromCreds = source?.credentials?.handle?.trim().replace(/^@/, '')
  if (fromCreds) return fromCreds

  if (!source?.url) return undefined
  try {
    const urlObj = new URL(source.url)
    const bridgeUser = urlObj.searchParams.get('u')?.trim().replace(/^@/, '')
    if (bridgeUser) return bridgeUser

    const host = urlObj.hostname.toLowerCase()
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      const parts = urlObj.pathname.split('/').filter(Boolean)
      if (parts.length > 0) return parts[0].replace(/^@/, '')
    }
    return undefined
  } catch {
    const cleaned = source.url.trim().replace(/^@/, '')
    return cleaned || undefined
  }
}

function buildRssBridgeUrl(username: string): string {
  return `https://wtf.roflcopter.fr/rss-bridge/?action=display&bridge=InstagramBridge&context=Username&u=${encodeURIComponent(username)}&media_type=all&direct_links=on&format=Mrss`
}

async function fetchFeedXml(url: string, timeout = 10000): Promise<string> {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'FeedReader/1.0',
      'Accept': 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(timeout),
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch Instagram feed: ${response.status}`)
  }

  return response.text()
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { source } = body as { source: FeedSource }

    const bridgeTarget = source?.url ? buildSafeBridgeUrl(source.url) : null
    const username = bridgeTarget?.handleFromUrl || extractInstagramUsername(source)

    if (!bridgeTarget && !username) {
      return NextResponse.json(
        { error: 'Instagram username or feed URL is required' },
        { status: 400 }
      )
    }

    let items: FeedItem[]
    if (bridgeTarget) {
      const canFallback = bridgeTarget.host === 'rss-bridge.org' && username
      try {
        // Reserve time for the fallback within the store's 15-second request budget.
        const xml = await fetchFeedXml(bridgeTarget.url, canFallback ? 4000 : undefined)
        items = await parseInstagramXml(xml, source, username)
      } catch (primaryErr) {
        if (!canFallback) throw primaryErr
        items = await parseInstagramXml(await fetchFeedXml(buildRssBridgeUrl(canFallback)), source, username)
      }
    } else {
      items = await parseInstagramXml(await fetchFeedXml(buildRssBridgeUrl(username!)), source, username)
    }

    return NextResponse.json({ items })
  } catch (error) {
    logger.error('Instagram', 'Instagram fetch error', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch Instagram feed' },
      { status: 500 }
    )
  }
}

function normalizeGuid(guid: unknown): string | undefined {
  if (typeof guid === 'string') return guid
  if (guid && typeof guid === 'object' && '_' in guid && typeof (guid as { _?: unknown })._ === 'string') {
    return (guid as { _: string })._
  }
  return undefined
}

function determineMediaType(medium?: string, mimeType?: string, url?: string): 'image' | 'video' | 'audio' | 'gif' {
  if (medium === 'video' || mimeType?.includes('video') || url?.includes('.mp4') || url?.includes('.webm')) {
    return 'video'
  }
  if (medium === 'audio' || mimeType?.includes('audio')) {
    return 'audio'
  }
  if (url?.includes('.gif') || mimeType?.includes('gif')) {
    return 'gif'
  }
  return 'image'
}

async function parseInstagramXml(xml: string, source: FeedSource, fallbackHandle?: string): Promise<FeedItem[]> {
  const feed = await parser.parseString(xml)
  const channelTitle = feed.title || fallbackHandle || 'Instagram'
  const items: FeedItem[] = []

  for (const item of feed.items || []) {
    const itemRecord = item as unknown as Record<string, unknown>
    const media: MediaAttachment[] = []

    const mediaContents = Array.isArray(itemRecord.mediaContent)
      ? itemRecord.mediaContent
      : itemRecord.mediaContent
        ? [itemRecord.mediaContent]
        : []

    for (const entry of mediaContents) {
      const mc = entry as Record<string, unknown>
      const attrs = (mc.$ || mc) as Record<string, string>
      if (attrs?.url && !media.some((m) => m.url === attrs.url)) {
        media.push({
          type: determineMediaType(attrs.medium, attrs.type, attrs.url),
          url: attrs.url,
          previewUrl: attrs.url,
          width: attrs.width ? parseInt(attrs.width, 10) : undefined,
          height: attrs.height ? parseInt(attrs.height, 10) : undefined,
        })
      }
    }

    const enclosures = Array.isArray(itemRecord.enclosures) ? itemRecord.enclosures : []

    for (const entry of enclosures) {
      const enc = entry as Record<string, unknown>
      const attrs = (enc.$ || enc) as Record<string, string>
      if (attrs?.url && !media.some((m) => m.url === attrs.url)) {
        media.push({
          type: determineMediaType(undefined, attrs.type, attrs.url),
          url: attrs.url,
          previewUrl: attrs.url,
        })
      }
    }

    const rawDescription =
      [itemRecord.contentEncoded, item.content, itemRecord.summary]
        .find((value): value is string => typeof value === 'string' && value.trim().length > 0) || ''

    const imgMatches = rawDescription.matchAll(/<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)
    for (const imgMatch of imgMatches) {
      const url = decodeHTMLAttribute(imgMatch[1] ?? imgMatch[2] ?? imgMatch[3])
      if (url && !media.some((m) => m.url === url)) {
        media.push({
          type: 'image',
          url,
          previewUrl: url,
        })
      }
    }

    const descriptionWithoutImages = rawDescription
      .replace(/<img[^>]*\/?>/gi, '')
      .replace(/<a[^>]*><\/a>/gi, '')

    const cleanContent = descriptionWithoutImages
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

    const cleanHtml = descriptionWithoutImages
      .replace(/<br\s*\/?>/gi, '<br />')
      .trim()

    const guid = normalizeGuid(item.guid)
    const rawDate = item.isoDate || item.pubDate
    const parsedTs = rawDate ? new Date(rawDate).getTime() : Date.now()
    const publishedAt = Number.isFinite(parsedTs) ? parsedTs : Date.now()

    const authorName =
      (itemRecord.dcCreator as string) ||
      item.creator ||
      (itemRecord.author as string) ||
      channelTitle.replace(' - Instagram', '') ||
      fallbackHandle ||
      'Instagram User'

    const itemKey = guid || item.link || createHash('sha256')
      .update(JSON.stringify([item.title, item.pubDate || item.isoDate, rawDescription, media.map((entry) => entry.url)]))
      .digest('hex')

    items.push({
      id: `instagram-${source.id}-${itemKey}`,
      sourceId: source.id,
      sourceType: 'instagram',
      sourceName: source.name || channelTitle,
      title: item.title,
      content: cleanContent || item.contentSnippet || item.title || '',
      contentHtml: cleanHtml || undefined,
      author: {
        name: authorName,
        handle: fallbackHandle ? `@${fallbackHandle}` : undefined,
        avatar: undefined,
      },
      url: item.link,
      publishedAt,
      media: media.length > 0 ? media : undefined,
      raw: item as unknown as Record<string, unknown>,
    })
  }

  return items
}
