'use client'

import { useFeedStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Bell,
  Menu,
  Moon,
  Sun,
  Monitor,
  Settings,
  Check,
  RefreshCw,
} from 'lucide-react'

interface HeaderProps {
  onMenuClick?: () => void
  showMenuButton?: boolean
}

export function Header({ onMenuClick, showMenuButton = false }: HeaderProps) {
  const {
    sources,
    items,
    activeFilter,
    activeSourceId,
    isLoading,
    itemsLoading,
    settings,
    notifications,
    updateSettings,
    setSettingsOpen,
    markAllNotificationsRead,
    refreshAllSources,
  } = useFeedStore()

  const unreadCount = notifications.filter(n => !n.read).length

  const activeSource = activeSourceId
    ? sources.find(s => s.id === activeSourceId)
    : null

  const title = activeSource
    ? activeSource.name
    : activeFilter === 'all'
      ? 'Todos los feeds'
      : activeFilter.charAt(0).toUpperCase() + activeFilter.slice(1)

  const cycleTheme = () => {
    const themes: Array<'light' | 'dark' | 'system'> = ['light', 'dark', 'system']
    const currentIndex = themes.indexOf(settings.theme)
    const nextTheme = themes[(currentIndex + 1) % themes.length]
    updateSettings({ theme: nextTheme })
  }

  const themeIcon = {
    light: <Sun className="h-4 w-4" />,
    dark: <Moon className="h-4 w-4" />,
    system: <Monitor className="h-4 w-4" />
  }

  return (
    <header className="h-[65px] shrink-0 flex items-center justify-between gap-3 px-4 lg:px-6 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {showMenuButton && (
          <Button variant="ghost" size="sm" onClick={onMenuClick} className="lg:hidden shrink-0">
            <Menu className="h-5 w-5" />
          </Button>
        )}
        {sources.length > 0 && (
          <div className="min-w-0 flex flex-col justify-center">
            <h2 className="text-base sm:text-lg font-semibold leading-tight text-foreground truncate">
              {title}
            </h2>
            <p className="text-xs text-muted-foreground leading-tight">
              {items.length} elemento{items.length !== 1 ? 's' : ''}
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {sources.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={refreshAllSources}
            disabled={isLoading || itemsLoading}
            title="Actualizar feeds"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading || itemsLoading ? 'animate-spin' : ''} sm:mr-2`} />
            <span className="hidden sm:inline">Actualizar</span>
          </Button>
        )}

        <Button variant="ghost" size="sm" onClick={cycleTheme} aria-label="Cambiar tema">
          {themeIcon[settings.theme]}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)} aria-label="Configuración">
          <Settings className="h-4 w-4" />
        </Button>

        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground">
          <Monitor className="h-4 w-4" />
          <span className="hidden sm:inline">Modo local</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="relative" aria-label="Notificaciones">
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <Badge
                  variant="destructive"
                  className="absolute -top-1 -right-1 h-5 w-5 p-0 flex items-center justify-center text-xs"
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Badge>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="font-semibold text-sm">Notificaciones</span>
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto py-1 px-2 text-xs"
                  onClick={markAllNotificationsRead}
                >
                  <Check className="h-3 w-3 mr-1" />
                  Marcar todo como leído
                </Button>
              )}
            </div>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-3 py-4 text-center text-sm text-muted-foreground">
                No hay notificaciones
              </div>
            ) : (
              notifications.slice(0, 5).map(notification => (
                <DropdownMenuItem key={notification.id} className="flex flex-col items-start p-3">
                  <span className="font-medium text-sm">{notification.title}</span>
                  <span className="text-xs text-muted-foreground">{notification.message}</span>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
