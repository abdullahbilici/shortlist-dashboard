import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Plus, Tag as TagIcon, X } from 'lucide-react'
import { api, type Tag } from '../api'
import { Popover } from './ui'

const norm = (s: string) => s.toLocaleLowerCase('tr-TR')

/** Existing tag names, for suggestions. Refetched when `version` changes. */
export function useTagNames(version = 0): string[] {
  const [names, setNames] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    api<{ tags: Tag[] }>('/tags')
      .then(({ tags }) => alive && setNames(tags.map((t) => t.name)))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [version])
  return names
}

export function TagChips({ tags, className = '' }: { tags: string[]; className?: string }) {
  if (!tags.length) return null
  return (
    <span className={`tag-chips ${className}`}>
      {tags.map((t) => (
        <span key={t} className="tag-chip">
          {t}
        </span>
      ))}
    </span>
  )
}

/**
 * Editable tag list for a need: chips with a remove button, plus an inline input that
 * suggests existing tags. Changes are saved through `onChange` right away.
 */
export function TagEditor({ tags, onChange }: { tags: string[]; onChange: (names: string[]) => Promise<void> }) {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const [active, setActive] = useState(0)
  const all = useTagNames(version)
  const input = useRef<HTMLInputElement>(null)

  const suggestions = useMemo(() => {
    const q = norm(text.trim())
    const taken = new Set(tags.map(norm))
    return all.filter((n) => !taken.has(norm(n)) && (!q || norm(n).includes(q))).slice(0, 6)
  }, [all, tags, text])

  useEffect(() => setActive(0), [text])

  async function save(next: string[]) {
    setBusy(true)
    try {
      await onChange(next)
      setVersion((v) => v + 1)
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function add(name: string) {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40)
    setText('')
    if (!clean || tags.some((t) => norm(t) === norm(clean))) return
    await save([...tags, clean])
    input.current?.focus()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      const pick =
        text.trim() && suggestions[active] && norm(suggestions[active]).startsWith(norm(text.trim()))
          ? suggestions[active]
          : text.trim() || suggestions[active]
      if (pick) add(pick)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, Math.max(0, suggestions.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      setText('')
      setAdding(false)
    } else if (e.key === 'Backspace' && !text && tags.length) {
      save(tags.slice(0, -1))
    }
  }

  return (
    <div className="tag-editor">
      {tags.map((t) => (
        <span key={t} className="tag-chip editable">
          {t}
          <button
            type="button"
            aria-label={`${t} etiketini kaldır`}
            disabled={busy}
            onClick={() => save(tags.filter((x) => x !== t))}
          >
            <X size={12} strokeWidth={2.5} />
          </button>
        </span>
      ))}
      {adding ? (
        <span className="tag-input-wrap">
          <input
            ref={input}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => !text && setAdding(false), 150)}
            placeholder="Etiket yaz"
            maxLength={40}
            aria-label="Yeni etiket"
          />
          {(suggestions.length > 0 || text.trim()) && (
            <span className="tag-suggestions" role="listbox">
              {suggestions.map((s, i) => (
                <button
                  key={s}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'active' : ''}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => add(s)}
                >
                  <TagIcon size={13} />
                  {s}
                </button>
              ))}
              {text.trim() && !all.some((n) => norm(n) === norm(text.trim())) && (
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(text)}>
                  <Plus size={13} />"{text.trim()}" oluştur
                </button>
              )}
            </span>
          )}
        </span>
      ) : (
        <button type="button" className="tag-add" onClick={() => setAdding(true)}>
          <Plus size={13} strokeWidth={2.5} />
          Etiket
        </button>
      )}
    </div>
  )
}

/** Sorts tag names by the user's custom tag order (`order`, as returned by the API); unknown ones last. */
export function byTagOrder(names: string[], order: string[]): string[] {
  const rank = new Map(order.map((n, i) => [norm(n), i]))
  return [...names].sort((a, b) => (rank.get(norm(a)) ?? 1e9) - (rank.get(norm(b)) ?? 1e9) || a.localeCompare(b, 'tr'))
}

export const UNTAGGED = '__untagged__'

/** Does an entity with `tags` pass the tag filter? '' = all, UNTAGGED = no tags. */
export function matchesTag(tags: string[] | undefined, filter: string): boolean {
  if (!filter) return true
  if (filter === UNTAGGED) return !tags?.length
  return !!tags?.some((t) => norm(t) === norm(filter))
}

/** A small menu button to pick one tag (or all / untagged), styled like the sort control. */
export function TagFilter({
  value,
  options,
  onChange,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const ref = useRef<HTMLButtonElement>(null)
  if (!options.length) return null
  const label = !value ? 'Tüm etiketler' : value === UNTAGGED ? 'Etiketsiz' : value
  const choices: { v: string; label: string }[] = [
    { v: '', label: 'Tüm etiketler' },
    ...options.map((o) => ({ v: o, label: o })),
    { v: UNTAGGED, label: 'Etiketsiz' },
  ]
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`sort-control tag-filter ${value ? 'filtered' : ''} ${anchor ? 'open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={() => setAnchor(anchor ? null : ref.current!.getBoundingClientRect())}
      >
        <TagIcon size={15} />
        <span>{label}</span>
        <ChevronDown size={14} className="sort-chevron" />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label="Etiket">
          {choices.map((c) => (
            <button
              key={c.v}
              type="button"
              role="menuitemradio"
              aria-checked={c.v === value}
              className={`menu-item ${c.v === value ? 'checked' : ''}`}
              onClick={() => {
                onChange(c.v)
                setAnchor(null)
              }}
            >
              <span className="menu-check">{c.v === value && <Check size={16} strokeWidth={2.5} />}</span>
              {c.label}
            </button>
          ))}
        </Popover>
      )}
    </>
  )
}
