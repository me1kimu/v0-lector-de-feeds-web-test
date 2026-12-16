'use client'

import { useEffect } from 'react'
import { useFeedStore } from '@/lib/store'
import { FeedCard } from './feed-card'
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle, EmptyHeader } from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Rss, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'


export function FeedList() {
  const { 
    items, 
    sources,
    isLoading, 
    itemsLoading,
    settings,
    refreshAllSources,
    setSettingsOpen
  } = useFeedStore()
  
  // Set up auto-refresh based on source intervals
  useEffect(() => {
    const intervals: NodeJS.Timeout[] = []
    
    sources.forEach(source => {
      if (source.enabled && source.refreshInterval > 0) {
        const interval = setInterval(() => {
          useFeedStore.getState().refreshSource(source.id)
        }, source.refreshInterval * 60 * 1000)
        intervals.push(interval)
      }
    })
    
    return () => {
      intervals.forEach(clearInterval)
    }
  }, [sources])
  
  if (sources.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Rss className="h-6 w-6" />
            </EmptyMedia>
            <EmptyTitle>Bienvenido a FeedReader</EmptyTitle>
            <EmptyDescription>
              Comienza agregando fuentes RSS, Mastodon o Bluesky para ver tu feed unificado.
            </EmptyDescription>
          </EmptyHeader>
          <Button onClick={() => setSettingsOpen(true)}>
            Agregar primera fuente
          </Button>
        </Empty>
      </div>
    )
  }
  
  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Feed */}
      <ScrollArea className="flex-1 min-h-0 w-full">
        {(isLoading || itemsLoading) && items.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="h-8 w-8 text-primary" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Rss className="h-6 w-6" />
                </EmptyMedia>
                <EmptyTitle>No hay contenido</EmptyTitle>
                <EmptyDescription>
                  No hay publicaciones para mostrar. Intenta actualizar tus fuentes.
                </EmptyDescription>
              </EmptyHeader>
              <Button variant="outline" onClick={refreshAllSources}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Actualizar ahora
              </Button>
            </Empty>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {items.map(item => (
              <FeedCard 
                key={item.id} 
                item={item} 
                compact={settings.compactMode}
              />
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}
