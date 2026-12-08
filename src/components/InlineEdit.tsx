import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Pencil } from 'lucide-react'

/**
 * Text that turns into an input in place when its pencil (or the text itself) is clicked.
 * Saves on Enter / blur, cancels on Escape. Multiline saves on Cmd/Ctrl+Enter or blur.
 */
export function InlineText({
  value,
  onSave,
  placeholder,
  multiline = false,
  required = false,
  className = '',
  maxLength,
  as: Tag = 'div',
}: {
  value: string
  onSave: (next: string) => Promise<void>
  placeholder: string
  multiline?: boolean
  required?: boolean
  className?: string
  maxLength?: number
  as?: 'div' | 'h1'
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  useEffect(() => {
    if (!editing || !ref.current) return
    const el = ref.current
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [editing])

  useEffect(() => {
    if (!multiline || !ref.current) return
    const el = ref.current
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [draft, editing, multiline])

  async function commit() {
    const next = multiline ? draft.replace(/\s+$/, '') : draft.trim()
    if ((required && !next) || next === value) {
      setDraft(value)
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      await onSave(next)
      setEditing(false)
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      setDraft(value)
      setEditing(false)
    } else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      commit()
    }
  }

  if (editing) {
    const common = {
      ref,
      value: draft,
      disabled: saving,
      maxLength,
      placeholder,
      onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
      onBlur: commit,
      onKeyDown,
      className: `inline-input ${className}`,
    }
    return multiline ? <textarea rows={1} {...common} /> : <input {...common} />
  }

  const empty = !value
  return (
    <Tag className={`inline-text ${empty ? 'is-empty' : ''} ${className}`} onClick={() => setEditing(true)}>
      <span className="inline-value">{empty ? placeholder : value}</span>
      <button
        type="button"
        className="inline-pencil"
        aria-label={`${placeholder} düzenle`}
        onClick={(e) => {
          e.stopPropagation()
          setEditing(true)
        }}
      >
        <Pencil size={multiline ? 14 : 16} />
      </button>
    </Tag>
  )
}
