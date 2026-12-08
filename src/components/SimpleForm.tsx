import { useState, type FormEvent, type ReactNode } from 'react'
import { ConfirmButton } from './ui'

/** Small form used by the room and need editors: renders fields, a save button and an optional delete button. */
export function SimpleForm({
  children,
  submitLabel,
  canSubmit,
  onSubmit,
  onDelete,
  deleteConfirm,
}: {
  children: ReactNode
  submitLabel: string
  canSubmit: boolean
  onSubmit: () => Promise<void>
  onDelete?: () => Promise<void>
  deleteConfirm?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form
      className="form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (canSubmit) run(onSubmit)
      }}
    >
      {children}
      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        {onDelete && (
          <ConfirmButton
            disabled={busy}
            confirmLabel={deleteConfirm ?? 'Emin misin? Tekrar dokun'}
            onConfirm={() => run(onDelete)}
          />
        )}
        <button type="submit" className="btn primary" disabled={busy || !canSubmit}>
          {busy ? 'Kaydediliyor' : submitLabel}
        </button>
      </div>
    </form>
  )
}
