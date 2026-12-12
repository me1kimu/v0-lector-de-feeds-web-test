'use client'

import { useEffect, useRef, useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { es } from 'date-fns/locale'
import { cn } from '@/lib/utils'
import type { FeedItem } from '@/lib/types'
import { useFeedStore } from '@/lib/store'
import DOMPurify from 'dompurify'
import { ImageLightbox, type LightboxImage } from './image-lightbox'
import { 
  Heart, 
  Repeat2, 
  MessageCircle, 
  ExternalLink,
  Rss,
  AtSign,
  CloudSun,
  MoreHorizontal,
  ImageOff,
  Twitter,
  Play,
  ChevronDown,
  ChevronUp,
  Loader2
} from 'lucide-react'
import { InstagramIcon } from '@/components/icons/instagram-icon'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const sourceIcons = {
  rss: <Rss className="h-3 w-3" />,
  mastodon: <AtSign className="h-3 w-3" />,
  bluesky: <CloudSun className="h-3 w-3" />,
  youtube: <Play className="h-3 w-3" />,
  pixelfed: <Rss className="h-3 w-3" />,
  instagram: <InstagramIcon className="h-3 w-3" />,
  twitter: <Twitter className="h-3 w-3" />,
  inkbunny: <Rss className="h-3 w-3" />,
  finance: <Rss className="h-3 w-3" />
}

const sourceColors = {
  rss: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
  mastodon: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
  bluesky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  youtube: 'bg-red-500/10 text-red-600 dark:text-red-400',
  pixelfed: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
  instagram: 'bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400',
  twitter: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  inkbunny: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  finance: 'bg-green-500/10 text-green-600 dark:text-green-400'
}

interface FeedCardProps {
  item: FeedItem
  compact?: boolean
}

interface MediaVideoProps {
  src: string
  poster?: string
}

function MediaVideo({ src, poster }: MediaVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const videoElement = videoRef.current
    if (!videoElement) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting && entry.intersectionRatio >= 0.6)
      },
      {
        threshold: [0, 0.6, 1],
        rootMargin: '0px',
      }
    )

    observer.observe(videoElement)

    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const videoElement = videoRef.current
    if (!videoElement) return

    if (isVisible) {
      const playPromise = videoElement.play()
      if (playPromise) {
        playPromise.catch(() => {
          // Ignore autoplay rejections caused by browser policy or race conditions.
        })
      }
    } else {
      videoElement.pause()
    }
  }, [isVisible])

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
      muted
      playsInline
      controls
      preload="metadata"
      className="absolute inset-0 w-full h-full object-cover"
    />
  )
}

export function FeedCard({ item, compact = false }: FeedCardProps) {
  const { settings, sources } = useFeedStore()
  const [imageError, setImageError] = useState<Record<string, boolean>>({})
  const [liked, setLiked] = useState(item.interactions?.liked ?? false)
  const [reposted, setReposted] = useState(item.interactions?.reposted ?? false)
  const [expanded, setExpanded] = useState(false)
  const [fullContent, setFullContent] = useState<string | null>(item.fullContent || null)
  const [loadingContent, setLoadingContent] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const [lightbox, setLightbox] = useState<{
    images: LightboxImage[]
    initialIndex: number
  } | null>(null)

  useEffect(() => {
    setIsMounted(true)
  }, [])
  
  const source = sources.find(s => s.id === item.sourceId)
  const showMedia = settings.showExternalMedia && item.media && item.media.length > 0

  const galleryMedia = (item.media || []).filter(
    (media) => media.type !== 'video' && !imageError[media.url]
  )

  const openMediaAt = (clickedMedia: NonNullable<FeedItem['media']>[number]) => {
    const images: LightboxImage[] = galleryMedia
      .map((media) => ({
        src: getMediaSrc(media.url || media.previewUrl),
        alt: media.alt || item.title || undefined,
      }))
      .filter((entry) => Boolean(entry.src))

    const idx = galleryMedia.indexOf(clickedMedia)
    if (images.length > 0) {
      setLightbox({
        images,
        initialIndex: idx >= 0 ? idx : 0,
      })
    }
  }

  const handleContentClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target
    if (!(target instanceof HTMLImageElement)) return
    if (target.closest('a')) return

    const container = event.currentTarget
    const imgs = Array.from(container.querySelectorAll('img')).filter(
      (img) => !img.closest('a')
    )
    const images: LightboxImage[] = imgs
      .map((img) => ({
        src: img.currentSrc || img.getAttribute('src') || img.src,
        alt: img.alt || item.title || undefined,
      }))
      .filter((entry) => Boolean(entry.src))

    const clickedSrc = target.currentSrc || target.getAttribute('src') || target.src
    const clickedIndex = imgs.indexOf(target)
    if (images.length > 0) {
      event.preventDefault()
      setLightbox({
        images,
        initialIndex: clickedIndex >= 0 ? clickedIndex : Math.max(0, images.findIndex((img) => img.src === clickedSrc)),
      })
    }
  }

  const getMediaSrc = (url?: string) => {
    if (!url) return ''

    if (item.sourceType !== 'instagram') {
      return url
    }

    try {
      const parsed = new URL(url)
      const isInstagramCdn =
        parsed.hostname.endsWith('.cdninstagram.com') ||
        parsed.hostname.endsWith('.fbcdn.net')

      if (!isInstagramCdn) {
        return url
      }

      return `/api/media/proxy?url=${encodeURIComponent(url)}`
    } catch {
      return url
    }
  }
  
  // Check if this item has or can load full content
  const hasFullContent = !!item.fullContent || !!fullContent
  const canLoadFullContent = item.sourceType === 'rss' && item.url && !item.fullContentLoaded && !hasFullContent
  
  const handleExpand = async () => {
    if (expanded) {
      setExpanded(false)
      return
    }
    
    // If we already have full content, just expand
    if (hasFullContent) {
      setExpanded(true)
      return
    }
    
    // If we can fetch full content, do it
    if (canLoadFullContent && item.url) {
      setLoadingContent(true)
      try {
        const response = await fetch('/api/article', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.url })
        })
        
        if (response.ok) {
          const data = await response.json()
          if (data.content) {
            setFullContent(data.content)
          }
        }
      } catch (error) {
        console.error('Failed to fetch full article:', error)
      } finally {
        setLoadingContent(false)
      }
      setExpanded(true)
    }
  }
  
  const handleLike = async () => {
    if (!source?.credentials) return
    
    setLiked(!liked)
    
    try {
      await fetch(`/api/feeds/${item.sourceType}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          action: liked ? 'unfavourite' : 'favourite',
          statusId: (item.raw as Record<string, string>)?.id,
          postUri: (item.raw as Record<string, string>)?.uri,
          postCid: (item.raw as Record<string, string>)?.cid
        })
      })
    } catch (error) {
      console.error('Failed to like:', error)
      setLiked(liked) // Revert on error
    }
  }
  
  const handleRepost = async () => {
    if (!source?.credentials) return
    
    setReposted(!reposted)
    
    try {
      await fetch(`/api/feeds/${item.sourceType}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          action: reposted ? 'unreblog' : 'reblog',
          statusId: (item.raw as Record<string, string>)?.id,
          postUri: (item.raw as Record<string, string>)?.uri,
          postCid: (item.raw as Record<string, string>)?.cid
        })
      })
    } catch (error) {
      console.error('Failed to repost:', error)
      setReposted(reposted) // Revert on error
    }
  }
  
  const safePublishedAt =
    typeof item.publishedAt === 'number' && Number.isFinite(item.publishedAt)
      ? item.publishedAt
      : Date.now()

  const timeAgo = formatDistanceToNow(new Date(safePublishedAt), { 
    addSuffix: true,
    locale: es 
  })
  
  return (
    <Card className={cn(
      'transition-colors hover:bg-accent/30',
      compact && 'border-0 rounded-none border-b'
    )}>
      <CardContent className={cn('p-4', compact && 'py-3')}>
        {/* Header */}
        <div className="flex items-start gap-3">
          <Avatar className="h-10 w-10 shrink-0">
            <AvatarImage src={item.author?.avatar} alt={String(item.author?.name || '')} />
            <AvatarFallback>
              {String(item.author?.name || '?').slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <a 
                href={item.author?.url || '#'} 
                target="_blank" 
                rel="noopener noreferrer"
                className="font-semibold text-foreground hover:underline truncate"
              >
                {String(item.author?.name || 'Desconocido')}
              </a>
              {item.author?.handle && (
                <span className="text-muted-foreground text-sm truncate">
                  {String(item.author.handle)}
                </span>
              )}
              <span className="text-muted-foreground text-sm">·</span>
              <span className="text-muted-foreground text-sm shrink-0">{timeAgo}</span>
            </div>
            
            <div className="flex items-center gap-2 mt-0.5">
              <Badge 
                variant="secondary" 
                className={cn('text-xs px-1.5 py-0 h-5', sourceColors[item.sourceType])}
              >
                {sourceIcons[item.sourceType]}
                <span className="ml-1">{item.sourceName}</span>
              </Badge>
            </div>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {item.url && (
                <DropdownMenuItem asChild>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4 mr-2" />
                    Abrir original
                  </a>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        
        {/* Title (for RSS) */}
        {item.title && (
          <h3 className="font-semibold mt-3 text-foreground">
            {item.url ? (
              <a 
                href={item.url} 
                target="_blank" 
                rel="noopener noreferrer"
                className="hover:underline"
              >
                {item.title}
              </a>
            ) : (
              item.title
            )}
          </h3>
        )}
        
        {/* Content */}
        <div 
          onClick={handleContentClick}
          className={cn(
            'mt-2 text-foreground leading-relaxed',
            compact && !expanded && 'line-clamp-3'
          )}
        >
          {expanded && (fullContent || item.fullContent) ? (
            // Show full content when expanded
            <div 
              dangerouslySetInnerHTML={{ __html: isMounted ? DOMPurify.sanitize(fullContent || item.fullContent || '') : '' }}
              className="prose prose-sm dark:prose-invert max-w-none prose-a:text-primary prose-a:no-underline hover:prose-a:underline prose-p:text-foreground prose-p:my-2 prose-span:text-foreground prose-div:text-foreground prose-headings:text-foreground prose-headings:mt-4 prose-headings:mb-2 prose-img:rounded-lg prose-img:my-4 prose-img:max-h-80 prose-img:w-auto prose-img:object-contain [&_img]:cursor-zoom-in prose-blockquote:border-l-primary prose-blockquote:text-muted-foreground prose-li:text-foreground"
            />
          ) : item.contentHtml ? (
            <div 
              dangerouslySetInnerHTML={{ __html: isMounted ? DOMPurify.sanitize(item.contentHtml) : '' }}
              className="prose prose-sm dark:prose-invert max-w-none prose-a:text-primary prose-a:no-underline hover:prose-a:underline prose-p:text-foreground prose-p:m-0 prose-span:text-foreground prose-div:text-foreground [&_*]:text-foreground [&_img]:max-h-80 [&_img]:w-auto [&_img]:object-contain [&_img]:rounded-lg [&_img]:cursor-zoom-in"
            />
          ) : (
            <p className="whitespace-pre-wrap">{item.content}</p>
          )}
        </div>
        
        {/* Expand/Collapse button for RSS articles */}
        {(hasFullContent || canLoadFullContent) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExpand}
            disabled={loadingContent}
            className="mt-2 text-muted-foreground hover:text-foreground"
          >
            {loadingContent ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Cargando articulo...
              </>
            ) : expanded ? (
              <>
                <ChevronUp className="h-4 w-4 mr-2" />
                Mostrar menos
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4 mr-2" />
                Leer articulo completo
              </>
            )}
          </Button>
        )}
        
        {/* Media */}
        {showMedia && (
          <div className={cn(
            'mt-3 grid gap-2',
            item.media!.length === 1 && 'grid-cols-1',
            item.media!.length === 2 && 'grid-cols-2',
            item.media!.length >= 3 && 'grid-cols-2'
          )}>
            {item.media!.slice(0, 4).map((media, idx) => (
              <div 
                key={idx}
                className={cn(
                  'relative rounded-lg overflow-hidden bg-muted',
                  item.media!.length === 1 ? 'aspect-video' : 'aspect-square',
                  item.media!.length === 3 && idx === 0 && 'row-span-2 aspect-auto'
                )}
              >
                {imageError[media.url] ? (
                  <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                    <ImageOff className="h-8 w-8" />
                  </div>
                ) : media.type === 'video' ? (
                  <MediaVideo
                    src={getMediaSrc(media.url)}
                    poster={getMediaSrc(media.previewUrl)}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => openMediaAt(media)}
                    aria-label={
                      media.alt
                        ? `Ver imagen en pantalla completa: ${media.alt}`
                        : 'Ver imagen en pantalla completa'
                    }
                    className="group/img absolute inset-0 block w-full h-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <img
                      src={getMediaSrc(media.previewUrl || media.url)}
                      alt={media.alt || ''}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover/img:scale-[1.01]"
                      loading="lazy"
                      onError={() => setImageError(prev => ({ ...prev, [media.url]: true }))}
                    />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        
        {/* Disabled media indicator */}
        {!settings.showExternalMedia && item.media && item.media.length > 0 && (
          <div className="mt-3 p-3 rounded-lg bg-muted/50 text-muted-foreground text-sm flex items-center gap-2">
            <ImageOff className="h-4 w-4" />
            <span>{item.media.length} archivo(s) multimedia oculto(s)</span>
          </div>
        )}
        
        {/* Interactions */}
        {item.interactions && (
          <div className="flex items-center gap-4 mt-4 -ml-2">
            <Button 
              variant="ghost" 
              size="sm" 
              className={cn(
                'h-8 px-2 text-muted-foreground hover:text-primary',
                liked && 'text-red-500 hover:text-red-600'
              )}
              onClick={handleLike}
            >
              <Heart className={cn('h-4 w-4 mr-1', liked && 'fill-current')} />
              <span className="text-sm">{(item.interactions.likes ?? 0) + (liked && !item.interactions.liked ? 1 : 0)}</span>
            </Button>
            
            <Button 
              variant="ghost" 
              size="sm" 
              className={cn(
                'h-8 px-2 text-muted-foreground hover:text-green-500',
                reposted && 'text-green-500 hover:text-green-600'
              )}
              onClick={handleRepost}
            >
              <Repeat2 className="h-4 w-4 mr-1" />
              <span className="text-sm">{(item.interactions.reposts ?? 0) + (reposted && !item.interactions.reposted ? 1 : 0)}</span>
            </Button>
            
            <Button 
              variant="ghost" 
              size="sm" 
              className="h-8 px-2 text-muted-foreground hover:text-primary"
              asChild
            >
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4 mr-1" />
                <span className="text-sm">{item.interactions.replies ?? 0}</span>
              </a>
            </Button>
          </div>
        )}
      </CardContent>

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.initialIndex}
          onClose={() => setLightbox(null)}
        />
      )}
    </Card>
  )
}
