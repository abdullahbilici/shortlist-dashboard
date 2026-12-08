import { useRef, useState, type ReactNode } from 'react'
import { ClipboardPaste, Images } from 'lucide-react'
import { canReadClipboard, imageFromClipboard } from '../image'
import { Popover } from './ui'

/**
 * Wraps a trigger; tapping it offers "pick or take a photo" and, where the browser allows,
 * "paste from clipboard". Without clipboard support it opens the file picker directly.
 */
export function PhotoSource({
  onFile,
  disabled,
  className,
  label,
  children,
}: {
  onFile: (file: File) => void
  disabled?: boolean
  className?: string
  label: string
  children: ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [note, setNote] = useState<string | null>(null)

  function open() {
    if (disabled) return
    if (!canReadClipboard) return input.current?.click()
    setNote(null)
    setAnchor(trigger.current!.getBoundingClientRect())
  }

  async function paste() {
    try {
      const file = await imageFromClipboard()
      if (!file) return setNote('Panoda fotoğraf yok')
      setAnchor(null)
      onFile(file)
    } catch {
      setNote('Panoya erişilemedi')
    }
  }

  return (
    <>
      <button ref={trigger} type="button" className={className} onClick={open} disabled={disabled} aria-label={label} title={label}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label="Fotoğraf ekle">
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              setAnchor(null)
              input.current?.click()
            }}
          >
            <Images size={16} />
            Fotoğraf seç ya da çek
          </button>
          <button type="button" className="menu-item" onClick={paste}>
            <ClipboardPaste size={16} />
            Panodan yapıştır
          </button>
          {note && <p className="menu-note">{note}</p>}
        </Popover>
      )}
    </>
  )
}
