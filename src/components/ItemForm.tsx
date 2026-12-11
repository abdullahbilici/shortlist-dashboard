import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera, LoaderCircle, Minus, Plus } from 'lucide-react'
import { api, type Item, type Preview } from '../api'
import { uploadPhoto, usePasteImage } from '../image'
import { PhotoSource } from './PhotoSource'
import { ConfirmButton, Thumb } from './ui'

/**
 * Square photo slot: shows the current image; tap to pick/take a photo or paste one.
 * While mounted, Cmd/Ctrl+V with an image anywhere on the page also sets the photo.
 */
export function PhotoPicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const upload = useCallback(
    async (file: File) => {
      setUploading(true)
      setError(null)
      try {
        onChange(await uploadPhoto(file))
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setUploading(false)
      }
    },
    [onChange],
  )

  usePasteImage(upload, !uploading)

  return (
    <PhotoSource
      className={`photo-picker ${uploading ? 'busy' : ''}`}
      label="Fotoğraf ekle"
      onFile={upload}
      disabled={uploading}
    >
      <Thumb src={value} alt="" />
      <span className="photo-picker-overlay">
        {uploading ? <LoaderCircle size={20} className="spin" /> : <Camera size={18} />}
        <span>{error ?? (value ? 'Değiştir' : 'Fotoğraf')}</span>
      </span>
    </PhotoSource>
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
  image_url: string
  store: string
  notes: string
}

export function draftFrom(item?: Item): ItemDraft {
  return {
    url: item?.url ?? '',
    title: item?.title ?? '',
    price: item?.price != null ? String(item.price) : '',
    quantity: item?.quantity ?? 1,
    image_url: item?.image_url ?? '',
    store: item?.store ?? '',
    notes: item?.notes ?? '',
  }
}

export function ItemForm({
  initial,
  submitLabel,
  onSubmit,
  onDelete,
}: {
  initial: ItemDraft
  submitLabel: string
  onSubmit: (draft: ItemDraft) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const [d, setD] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastFetched = useRef(initial.url)

  const set = (k: keyof ItemDraft) => (v: string) => setD((prev) => ({ ...prev, [k]: v }))
  const setImage = useCallback((url: string) => setD((prev) => ({ ...prev, image_url: url })), [])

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
        image_url: prev.image_url || preview.image,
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

      <div className="form-preview">
        <PhotoPicker value={d.image_url} onChange={setImage} />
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
    image_url: d.image_url.trim(),
    store: d.store.trim(),
    notes: d.notes,
  }
}
