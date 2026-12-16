import { NextRequest, NextResponse } from 'next/server'
import { BskyAgent } from '@atproto/api'
import Parser from 'rss-parser'
import type { FeedItem, FeedSource, MediaAttachment } from '@/lib/types'
import { logger } from '@/lib/logger'

const rssParser = new Parser({ timeout: 10000 })

function extractBlueskyActor(source: FeedSource): string | undefined {
  const handle = source.credentials?.handle?.trim().replace(/^@/, '')
  if (handle) return handle

  if (!source.url) return undefined
  try {
    const parsed = new URL(source.url)
    const host = parsed.hostname.toLowerCase()
    if (host === 'bsky.app' || host.endsWith('.bsky.app')) {
      const match = parsed.pathname.match(/^\/profile\/([^/]+)/)
      if (match?.[1]) {
        return decodeURIComponent(match[1]).replace(/^@/, '')
      }
    }
  } catch {
    // Ignore invalid URL
  }
  return undefined
}

function extractMediaFromEmbed(embed: Record<string, unknown> | undefined, media: MediaAttachment[]) {
  if (!embed) return

  if (embed.$type === 'app.bsky.embed.images#view') {
    const images = embed.images as Array<{
      fullsize: string
      thumb: string
      alt?: string
      aspectRatio?: { width: number; height: number }
    }>
    images?.forEach((img) => {
      media.push({
        type: 'image',
        url: img.fullsize,
        previewUrl: img.thumb,
        alt: img.alt,
        width: img.aspectRatio?.width,
        height: img.aspectRatio?.height,
      })
    })
  } else if (embed.$type === 'app.bsky.embed.video#view') {
    const video = embed as { playlist?: string; thumbnail?: string; alt?: string }
    if (video.playlist) {
      media.push({
        type: 'video',
        url: video.playlist,
        previewUrl: video.thumbnail,
        alt: video.alt,
      })
    }
  } else if (embed.$type === 'app.bsky.embed.recordWithMedia#view') {
    extractMediaFromEmbed(embed.media as Record<string, unknown> | undefined, media)
  }
}

async function fetchBlueskyRssFallback(actor: string, source: FeedSource): Promise<FeedItem[]> {
  const rssUrl = `https://bsky.app/profile/${encodeURIComponent(actor)}/rss`
  const feed = await rssParser.parseURL(rssUrl)

  return (feed.items || []).map((item) => {
    const rawDate = item.isoDate || item.pubDate
    const parsedTs = rawDate ? new Date(rawDate).getTime() : Date.now()
    const publishedAt = Number.isFinite(parsedTs) ? parsedTs : Date.now()

    // Bluesky publishes the post's AT URI in its RSS GUID.
    const uri = item.guid?.startsWith('at://') ? item.guid : undefined

    return {
      id: `${source.id}-${uri || item.guid || item.link || publishedAt}`,
      sourceId: source.id,
      sourceType: 'bluesky',
      sourceName: source.name || feed.title || 'Bluesky',
      content: item.contentSnippet || item.content || item.title || '',
      author: {
        name: feed.title || source.name || actor,
        handle: actor.startsWith('did:') ? undefined : `@${actor}`,
        url: feed.link || `https://bsky.app/profile/${encodeURIComponent(actor)}`,
      },
      url: item.link,
      publishedAt,
      raw: { ...item, uri },
    }
  })
}

export async function POST(request: NextRequest) {
  try {
    const { source, action, postUri, postCid } = await request.json() as {
      source: FeedSource
      action?: 'like' | 'unlike' | 'repost' | 'unrepost'
      postUri?: string
      postCid?: string
    }

    const handle = source.credentials?.handle
    const appPassword = source.credentials?.appPassword
    const actor = extractBlueskyActor(source)

    // Login if credentials provided
    if (handle && appPassword) {
      const agent = new BskyAgent({ service: 'https://bsky.social' })
      await agent.login({
        identifier: handle,
        password: appPassword,
      })

      if (action && postUri && postCid && agent.session) {
        if (action === 'like') {
          await agent.like(postUri, postCid)
        } else if (action === 'repost') {
          await agent.repost(postUri, postCid)
        }

        return NextResponse.json({ success: true })
      }

      const response = await agent.getTimeline({ limit: 50 })
      const items = mapBlueskyFeed(response.data.feed, source)
      return NextResponse.json({ items })
    }

    const publicAgent = new BskyAgent({ service: 'https://public.api.bsky.app' })

    if (actor) {
      try {
        const response = await publicAgent.getAuthorFeed({ actor, limit: 40 })
        const items = mapBlueskyFeed(response.data.feed, source)
        return NextResponse.json({ items })
      } catch (apiError) {
        logger.warn('Bluesky', `Public API getAuthorFeed failed for ${actor}, trying RSS fallback`, undefined, apiError instanceof Error ? apiError : new Error(String(apiError)))
        const items = await fetchBlueskyRssFallback(actor, source)
        return NextResponse.json({ items })
      }
    }

    // Public discover feed fallback when no actor or URL is configured
    const response = await publicAgent.app.bsky.feed.getFeed({
      feed: 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot',
      limit: 50,
    })

    const items = mapBlueskyFeed(response.data.feed, source)
    return NextResponse.json({ items })
  } catch (error) {
    logger.error('Bluesky', 'Bluesky fetch error', error)
    return NextResponse.json(
      { error: 'Failed to fetch Bluesky feed', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

function mapBlueskyFeed(
  feed: Array<{ post: { uri: string; cid: string; record: unknown; author: { handle: string; displayName?: string; avatar?: string }; embed?: unknown; likeCount?: number; repostCount?: number; replyCount?: number; viewer?: { like?: string; repost?: string } } }>,
  source: FeedSource
): FeedItem[] {
  return feed.map((item) => {
    const post = item.post
    const record = post.record as { text?: string; createdAt?: string }
    const author = post.author

    const media: MediaAttachment[] = []
    extractMediaFromEmbed(post.embed as Record<string, unknown> | undefined, media)

    const metrics = post.likeCount !== undefined ? {
      likes: post.likeCount,
      reposts: post.repostCount,
      replies: post.replyCount,
      liked: post.viewer?.like !== undefined,
      reposted: post.viewer?.repost !== undefined,
    } : undefined

    const parsedTs = record.createdAt ? new Date(record.createdAt).getTime() : Date.now()
    const publishedAt = Number.isFinite(parsedTs) ? parsedTs : Date.now()

    return {
      id: `${source.id}-${post.uri}`,
      sourceId: source.id,
      sourceType: 'bluesky',
      sourceName: source.name,
      content: record.text || '',
      author: {
        name: author.displayName || author.handle,
        handle: `@${author.handle}`,
        avatar: author.avatar,
        url: `https://bsky.app/profile/${author.handle}`,
      },
      url: `https://bsky.app/profile/${author.handle}/post/${post.uri.split('/').pop()}`,
      publishedAt,
      media: media.length > 0 ? media : undefined,
      interactions: metrics,
      raw: { uri: post.uri, cid: post.cid, ...item },
    }
  })
}
