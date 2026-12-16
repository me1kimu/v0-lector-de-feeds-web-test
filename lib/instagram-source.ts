export function normalizeInstagramHandle(handle?: string): string | undefined {
  return handle?.trim().replace(/^@/, '') || undefined
}

export function extractInstagramHandle(xmlUrl: string, htmlUrl?: string): string | undefined {
  for (const candidate of [xmlUrl, htmlUrl]) {
    if (!candidate) continue
    try {
      const parsed = new URL(candidate)
      const bridgeUser = normalizeInstagramHandle(parsed.searchParams.get('u') ?? undefined)
      if (bridgeUser) return bridgeUser

      const host = parsed.hostname.toLowerCase()
      if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
        const firstPart = parsed.pathname.split('/').filter(Boolean)[0]
        if (firstPart && !['p', 'reel', 'stories', 'explore'].includes(firstPart)) {
          return firstPart.replace(/^@/, '')
        }
      }
    } catch {
      // Ignore malformed URLs
    }
  }
  return undefined
}

