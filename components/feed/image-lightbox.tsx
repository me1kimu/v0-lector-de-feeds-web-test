'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export interface LightboxImage {
  src: string
  alt?: string
}

interface ImageLightboxProps {
  images: LightboxImage[]
  initialIndex: number
  onClose: () => void
}

export function ImageLightbox({
  images,
  initialIndex,
  onClose,
}: ImageLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const pointerDownOutsideRef = useRef(false)
  const onCloseRef = useRef(onClose)
  const [currentIndex, setCurrentIndex] = useState(initialIndex)

  onCloseRef.current = onClose

  const hasMultiple = images.length > 1
  const safeIndex = Math.max(0, Math.min(currentIndex, images.length - 1))
  const currentImage = images[safeIndex]

  useEffect(() => {
    setCurrentIndex(initialIndex)
  }, [initialIndex])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) {
      dialog.showModal()
    }

    const handleClose = () => {
      dialog.returnValue = ''
      onCloseRef.current()
    }

    dialog.addEventListener('close', handleClose)
    return () => {
      dialog.removeEventListener('close', handleClose)
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [])

  useEffect(() => {
    if (!hasMultiple) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        setCurrentIndex((prev) => (prev + 1) % images.length)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [hasMultiple, images.length])

  if (!currentImage) return null

  const closeDialog = () => {
    const dialog = dialogRef.current
    if (dialog?.open) {
      dialog.close()
    } else {
      onClose()
    }
  }

  const isBackdropTarget = (target: EventTarget | null) =>
    target === dialogRef.current || target === stageRef.current

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-label={currentImage.alt || 'Imagen en pantalla completa'}
      onPointerDown={(e) => {
        pointerDownOutsideRef.current = isBackdropTarget(e.target)
      }}
      onPointerUp={(e) => {
        if (pointerDownOutsideRef.current && isBackdropTarget(e.target)) {
          closeDialog()
        }
        pointerDownOutsideRef.current = false
      }}
      className="fixed inset-0 m-0 h-dvh w-dvw max-h-none max-w-none border-0 bg-transparent p-0 text-white open:flex open:flex-col open:items-center open:justify-center"
    >
      {/* Top controls */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 p-4 sm:p-6">
        <div className="pointer-events-auto">
          {hasMultiple && (
            <span className="rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
              {safeIndex + 1} / {images.length}
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          autoFocus
          onClick={closeDialog}
          aria-label="Cerrar imagen"
          className="pointer-events-auto h-10 w-10 rounded-full bg-black/60 text-white hover:bg-black/80 hover:text-white backdrop-blur-sm"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      {/* Stage wrapper — clicking blank backdrop area closes */}
      <div
        ref={stageRef}
        className="relative flex h-full w-full items-center justify-center p-4 sm:p-10"
      >
        {hasMultiple && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.stopPropagation()
              setCurrentIndex((prev) => (prev - 1 + images.length) % images.length)
            }}
            aria-label="Imagen anterior"
            className="absolute left-3 sm:left-6 z-20 h-11 w-11 rounded-full bg-black/60 text-white hover:bg-black/80 hover:text-white backdrop-blur-sm"
          >
            <ChevronLeft className="h-6 w-6" />
          </Button>
        )}

        <figure className="flex max-h-full max-w-full flex-col items-center justify-center gap-3">
          <img
            src={currentImage.src}
            alt={currentImage.alt || ''}
            className="block max-h-[calc(100dvh-6rem)] max-w-[calc(100dvw-2rem)] sm:max-w-[calc(100dvw-7rem)] rounded-md object-contain shadow-2xl select-none"
          />
          {currentImage.alt && (
            <figcaption className="max-w-2xl rounded-md bg-black/65 px-3 py-1.5 text-center text-xs sm:text-sm text-white/90 backdrop-blur-sm line-clamp-3">
              {currentImage.alt}
            </figcaption>
          )}
        </figure>

        {hasMultiple && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={(e) => {
              e.stopPropagation()
              setCurrentIndex((prev) => (prev + 1) % images.length)
            }}
            aria-label="Imagen siguiente"
            className="absolute right-3 sm:right-6 z-20 h-11 w-11 rounded-full bg-black/60 text-white hover:bg-black/80 hover:text-white backdrop-blur-sm"
          >
            <ChevronRight className="h-6 w-6" />
          </Button>
        )}
      </div>
    </dialog>
  )
}
