import { NextRequest, NextResponse } from 'next/server'
import { lookup } from 'node:dns/promises'
import { domainToASCII } from 'node:url'

const ALLOWED_MEDIA_DOMAINS = ['cdninstagram.com', 'fbcdn.net']

function isAllowedMediaHostname(hostname: string): boolean {
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(hostname)) {
    return false
  }

  return ALLOWED_MEDIA_DOMAINS.some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
  )
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number.parseInt(part, 10))
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return true
  }
  const [a, b] = parts
  return (
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a === 0
  )
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.trim().toLowerCase()
  return (
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80:')
  )
}

async function assertPublicHost(hostname: string): Promise<boolean> {
  try {
    const results = await lookup(hostname, { all: true })
    if (!results.length) return false
    return !results.some(
      (result) =>
        (result.family === 4 && isPrivateIpv4(result.address)) ||
        (result.family === 6 && isPrivateIpv6(result.address))
    )
  } catch {
    return false
  }
}

function parseAllowedMediaUrl(rawUrl: string): { url: URL; hostname: string } | null {
  try {
    const parsed = new URL(rawUrl)

    if (parsed.protocol !== 'https:') {
      return null
    }

    if (parsed.username || parsed.password) {
      return null
    }

    if (parsed.port && parsed.port !== '443') {
      return null
    }

    const hostname = domainToASCII(parsed.hostname).toLowerCase()
    if (!isAllowedMediaHostname(hostname)) {
      return null
    }

    const decodedSegments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => {
        try {
          return decodeURIComponent(segment)
        } catch {
          return segment
        }
      })

    if (decodedSegments.some((segment) => segment === '.' || segment === '..')) {
      return null
    }

    const safeUrl = new URL(`https://${hostname}`)
    safeUrl.pathname = parsed.pathname
    safeUrl.search = parsed.search

    return { url: safeUrl, hostname }
  } catch {
    return null
  }
}

export async function GET(request: NextRequest) {
  const target = request.nextUrl.searchParams.get('url')

  if (!target) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 })
  }

  const parsedTarget = parseAllowedMediaUrl(target)
  if (!parsedTarget) {
    return NextResponse.json({ error: 'URL is not allowed' }, { status: 403 })
  }

  const isPublic = await assertPublicHost(parsedTarget.hostname)
  if (!isPublic) {
    return NextResponse.json({ error: 'URL host is not allowed' }, { status: 403 })
  }

  const upstreamHeaders = new Headers()
  upstreamHeaders.set('User-Agent', 'FeedReader/1.0 (+https://localhost)')
  upstreamHeaders.set('Accept', '*/*')
  upstreamHeaders.set('Referer', 'https://www.instagram.com/')
  upstreamHeaders.set('Origin', 'https://www.instagram.com')

  const range = request.headers.get('range')
  if (range) {
    upstreamHeaders.set('Range', range)
  }

  const controller = new AbortController()
  const headerTimeout = setTimeout(() => controller.abort(), 10000)
  let upstreamResponse: Response
  try {
    upstreamResponse = await fetch(parsedTarget.url.toString(), {
      headers: upstreamHeaders,
      redirect: 'error',
      signal: AbortSignal.any([controller.signal, request.signal]),
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Upstream media request failed' },
      { status: 502 }
    )
  } finally {
    clearTimeout(headerTimeout)
  }

  if (!upstreamResponse.ok && upstreamResponse.status !== 206) {
    return NextResponse.json(
      { error: `Upstream media request failed with status ${upstreamResponse.status}` },
      { status: upstreamResponse.status }
    )
  }

  const responseHeaders = new Headers()
  const passthroughHeaders = [
    'content-type',
    'content-length',
    'accept-ranges',
    'content-range',
    'etag',
    'last-modified',
  ]

  for (const headerName of passthroughHeaders) {
    const value = upstreamResponse.headers.get(headerName)
    if (value) {
      responseHeaders.set(headerName, value)
    }
  }

  responseHeaders.set('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600')
  responseHeaders.set('X-Content-Type-Options', 'nosniff')

  return new NextResponse(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: responseHeaders,
  })
}
