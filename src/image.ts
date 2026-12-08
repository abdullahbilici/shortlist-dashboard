import { useEffect } from 'react'
import { getName } from './api'

const MAX_EDGE = 1280
const WEBP_QUALITY = 0.72
const JPEG_QUALITY = 0.75

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  if ('createImageBitmap' in window) {
    try {
      // honours the EXIF rotation that phone cameras write
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height }
    } catch {
      /* fall back to <img> below (e.g. HEIC on some browsers) */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Shrinks a photo to at most 1280px on its long edge and re-encodes it (WebP, JPEG fallback). */
export async function compressImage(file: File): Promise<Blob> {
  const { source, width, height } = await decode(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Fotoğraf işlenemedi')
  ctx.fillStyle = '#fff' // transparent PNGs would turn black in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  if ('close' in source && typeof source.close === 'function') source.close()

  const webp = await toBlob(canvas, 'image/webp', WEBP_QUALITY)
  if (webp && webp.type === 'image/webp') return webp
  const jpeg = await toBlob(canvas, 'image/jpeg', JPEG_QUALITY)
  if (!jpeg) throw new Error('Fotoğraf işlenemedi')
  return jpeg
}

/** Compresses and uploads a photo; returns the app-relative URL to use as an image source. */
export async function uploadPhoto(file: File): Promise<string> {
  const blob = await compressImage(file)
  const res = await fetch('/api/images', {
    method: 'POST',
    headers: { 'content-type': blob.type, 'x-author': encodeURIComponent(getName()) },
    body: blob,
    credentials: 'same-origin',
  })
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
  if (!res.ok || !data.url) throw new Error(data.error || 'Fotoğraf yüklenemedi')
  return data.url
}

/** The first image in a paste event, if any (screenshots, copied photos). */
export function imageFromPaste(e: ClipboardEvent): File | null {
  const items = e.clipboardData?.items
  if (!items) return null
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  return null
}

export const canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.read === 'function'

/** Reads an image from the clipboard on demand (phones ask the user to confirm "Paste"). */
export async function imageFromClipboard(): Promise<File | null> {
  const entries = await navigator.clipboard.read()
  for (const entry of entries) {
    const type = entry.types.find((t) => t.startsWith('image/'))
    if (type) {
      const blob = await entry.getType(type)
      return new File([blob], 'pasted', { type })
    }
  }
  return null
}

/**
 * Calls `onImage` for images pasted anywhere on the page (Cmd/Ctrl+V), while `enabled`.
 * Text pastes are left alone.
 */
export function usePasteImage(onImage: (file: File) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const onPaste = (e: ClipboardEvent) => {
      const file = imageFromPaste(e)
      if (!file) return
      e.preventDefault()
      onImage(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [onImage, enabled])
}
