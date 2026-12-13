import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera, LoaderCircle, Minus, Plus, X } from 'lucide-react'
import { api, type Item, type Preview } from '../api'
import { uploadPhoto, usePasteImage } from '../image'
import { PhotoSource } from './PhotoSource'
import { NeedPicker, needsByIds, type CoveredNeed } from './CoveredNeeds'
import { ConfirmButton, Thumb } from './ui'

/**
 * A candidate's photos as a row of thumbnails: the first is the cover. Add several at once (pick,
 * take or paste; Cmd/Ctrl+V anywhere while the form is open), remove any, or make one the cover.
 */
export function PhotoStrip({ value, onChange }: { value: string[]; onChange: (urls: string[]) => void }) {
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(value)
  latest.current = value

  const upload = useCallback(
    async (file: File) => {
      setUploading((n) => n + 1)
      setError(null)
      try {
        const url = await uploadPhoto(file)
        onChange([...latest.current, url])
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setUploading((n) => n - 1)
      }
    },
    [onChange],
  )

  usePasteImage(upload)

  return (
    <div className="field">
      <span>Fotoğraflar</span>
      <div className="photo-strip">
        {value.map((url, i) => (
          <div key={url} className={`photo-strip-item ${i === 0 ? 'cover' : ''}`}>
            <Thumb src={url} alt="" />
            {i === 0 ? (
              <span className="photo-strip-badge">Kapak</span>
            ) : (
              <button
                type="button"
                className="photo-strip-badge as-button"
                onClick={() => onChange([url, ...value.filter((u) => u !== url)])}
              >
                Kapak yap
              </button>
            )}
            <button
              type="button"
              className="photo-strip-x"
              aria-label="Fotoğrafı kaldır"
              onClick={() => onChange(value.filter((u) => u !== url))}
            >
              <X size={13} strokeWidth={2.5} />
            </button>
          </div>
        ))}
        <PhotoSource className="photo-strip-add" label="Fotoğraf ekle" onFile={upload} multiple>
          {uploading ? <LoaderCircle size={20} className="spin" /> : <Camera size={20} />}
          <span>{uploading ? 'Yükleniyor' : 'Ekle'}</span>
        </PhotoSource>
      </div>
      {error && <small className="form-error">{error}</small>}
    </div>
  )
}

/** − [n] + control for a whole number between 1 and 999. */
function QuantityStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = (n: number) => onChange(Math.min(999, Math.max(1, Math.round(n) || 1)))
  return (
    <span className="stepper">
      <button type="button" onClick={() => commit(value - 1)} disabled={value <= 1} aria-label="Azalt">
        <Minus size={16} />
      </button>
      <input
        inputMode="numeric"
        value={text}
        aria-label="Adet"
        onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={() => commit(Number(text))}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit(Number(text)))}
      />
      <button type="button" onClick={() => commit(value + 1)} disabled={value >= 999} aria-label="Artır">
        <Plus size={16} />
      </button>
    </span>
  )
}

export type ItemDraft = {
  url: string
  title: string
  price: string
  quantity: number
  /** Cover first. */
  photos: string[]
  store: string
  notes: string
}

export function draftFrom(item?: Item): ItemDraft {
  return {
    url: item?.url ?? '',
    title: item?.title ?? '',
    price: item?.price != null ? String(item.price) : '',
    quantity: item?.quantity ?? 1,
    photos: item?.photos ?? (item?.image_url ? [item.image_url] : []),
    store: item?.store ?? '',
    notes: item?.notes ?? '',
  }
}

export function ItemForm({
  initial,
  submitLabel,
  onSubmit,
  onDelete,
  needs,
}: {
  initial: ItemDraft
  submitLabel: string
  onSubmit: (draft: ItemDraft) => Promise<void>
  onDelete?: () => Promise<void>
  /** When adding: which needs the candidate goes into (at least one). */
  needs?: { value: CoveredNeed[]; onChange: (v: CoveredNeed[]) => void }
}) {
  const [pickingNeeds, setPickingNeeds] = useState(false)
  const [d, setD] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastFetched = useRef(initial.url)

  const set = (k: keyof ItemDraft) => (v: string) => setD((prev) => ({ ...prev, [k]: v }))
  const setPhotos = useCallback((photos: string[]) => setD((prev) => ({ ...prev, photos })), [])

  async function loadPreview(url: string) {
    const trimmed = url.trim()
    if (!/^https?:\/\//i.test(trimmed) || trimmed === lastFetched.current) return
    lastFetched.current = trimmed
    setFetching(true)
    try {
      const { preview } = await api<{ preview: Preview }>('/preview', { method: 'POST', body: { url: trimmed } })
      setD((prev) => ({
        ...prev,
        title: prev.title || preview.title,
        photos: prev.photos.length || !preview.image ? prev.photos : [preview.image],
        price: prev.price || (preview.price != null ? String(preview.price) : ''),
        store: prev.store || preview.store,
      }))
    } catch {
      /* preview is best effort */
    } finally {
      setFetching(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!d.title.trim()) {
      setError('Bir isim yaz')
      return
    }
    if (needs && !needs.value.length) {
      setError('En az bir ihtiyaç seç')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit(d)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>Link</span>
        <input
          type="url"
          inputMode="url"
          placeholder="Mağaza linkini yapıştır"
          value={d.url}
          onChange={(e) => set('url')(e.target.value)}
          onBlur={(e) => loadPreview(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text')
            setTimeout(() => loadPreview(text), 0)
          }}
        />
        {fetching && <small className="hint">Linkten bilgiler çekiliyor</small>}
      </label>

      <PhotoStrip value={d.photos} onChange={setPhotos} />

      <div className="form-preview">
        <div className="form-preview-fields">
          <label className="field">
            <span>İsim</span>
            <input value={d.title} onChange={(e) => set('title')(e.target.value)} placeholder="ör. 3'lü kanepe" required />
          </label>
          <div className="row">
            <label className="field">
              <span>{d.quantity > 1 ? 'Birim fiyat (₺)' : 'Fiyat (₺)'}</span>
              <input inputMode="decimal" value={d.price} onChange={(e) => set('price')(e.target.value)} placeholder="0" />
            </label>
            <div className="field">
              <span>Adet</span>
              <QuantityStepper value={d.quantity} onChange={(quantity) => setD((prev) => ({ ...prev, quantity }))} />
            </div>
          </div>
          <label className="field">
            <span>Mağaza</span>
            <input value={d.store} onChange={(e) => set('store')(e.target.value)} placeholder="ör. IKEA" />
          </label>
        </div>
      </div>

      {needs && (
        <div className="field">
          <span>İhtiyaçlar</span>
          <div className="need-chips">
            {needs.value.map((n) => (
              <span key={n.id} className="pill on need-chip">
                <span className="need-chip-room">{n.room_name} · </span>
                {n.title}
                <button
                  type="button"
                  className="fact-x visible"
                  aria-label={`${n.title} çıkar`}
                  onClick={() => needs.onChange(needs.value.filter((x) => x.id !== n.id))}
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </span>
            ))}
            <button type="button" className="pill" onClick={() => setPickingNeeds(true)}>
              <Plus size={13} strokeWidth={2.25} />
              {needs.value.length ? 'Ekle' : 'İhtiyaç seç'}
            </button>
          </div>
          {pickingNeeds && (
            <NeedPicker
              selected={needs.value.map((n) => n.id)}
              onClose={() => setPickingNeeds(false)}
              onSave={async (ids) => {
                needs.onChange(needsByIds(ids))
                setError(null)
              }}
            />
          )}
        </div>
      )}

      <label className="field">
        <span>Not</span>
        <textarea rows={3} value={d.notes} onChange={(e) => set('notes')(e.target.value)} placeholder="Ölçüler, renk, vs." />
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        {onDelete && (
          <ConfirmButton
            disabled={busy}
            confirmLabel="Aday ve yorumları silinsin mi? Tekrar dokun"
            onConfirm={async () => {
              setBusy(true)
              await onDelete().catch((err) => {
                setError((err as Error).message)
                setBusy(false)
              })
            }}
          />
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? 'Kaydediliyor' : submitLabel}
        </button>
      </div>
    </form>
  )
}

export function draftToBody(d: ItemDraft) {
  return {
    url: d.url.trim(),
    title: d.title.trim(),
    price: d.price.trim() === '' ? null : d.price.trim(),
    quantity: d.quantity,
    photos: d.photos,
    store: d.store.trim(),
    notes: d.notes,
  }
}
