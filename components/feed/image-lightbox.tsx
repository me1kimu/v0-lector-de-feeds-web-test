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
      if (dialog.open) return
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
        className="relative flex h-full w-full min-h-0 items-center justify-center px-4 py-14 sm:px-16 sm:py-12"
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

        <figure className="pointer-events-none flex h-full w-full min-h-0 flex-col items-center justify-center gap-3">
          <div className="pointer-events-none flex min-h-0 w-full flex-initial items-center justify-center overflow-hidden">
            <img
              src={currentImage.src}
              alt={currentImage.alt || ''}
              className="pointer-events-auto block max-h-full max-w-full h-auto w-auto rounded-md object-contain shadow-2xl select-none"
            />
          </div>
          {currentImage.alt && (
            <figcaption className="pointer-events-auto shrink-0 max-h-[25dvh] max-w-2xl overflow-y-auto overscroll-contain rounded-lg bg-black/75 px-3.5 py-2 text-center text-xs sm:text-sm leading-relaxed text-white/95 backdrop-blur-sm">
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
