import { useState } from 'react'
import { Check, ClipboardList, Copy, Pencil, Plus } from 'lucide-react'
import { api, useData, type Plan } from '../api'
import { formatPrice } from '../format'
import { Link, navigate } from '../router'
import { Progress, Sheet } from './ui'
import { SimpleForm } from './SimpleForm'
import { useContextMenu } from './ContextMenu'

export function usePlans() {
  const { data, reload } = useData<{ plans: Plan[] }>('/plans')
  return { plans: data?.plans ?? [], reload, loaded: !!data }
}

/** Create or rename a plan; a new one can start as a copy of another (`copyFrom`). */
export function PlanEditor({
  plan,
  copyFrom,
  onClose,
  onSaved,
}: {
  plan?: Plan
  copyFrom?: Plan
  onClose: () => void
  onSaved?: () => void
}) {
  const [name, setName] = useState(plan?.name ?? (copyFrom ? `${copyFrom.name} kopyası` : ''))
  return (
    <Sheet title={plan ? 'Planı düzenle' : copyFrom ? 'Planı kopyala' : 'Yeni plan'} onClose={onClose}>
      <SimpleForm
        submitLabel={plan ? 'Kaydet' : copyFrom ? 'Kopyala' : 'Plan ekle'}
        canSubmit={name.trim().length > 0}
        onSubmit={async () => {
          if (plan) {
            await api(`/plans/${plan.id}`, { method: 'PATCH', body: { name } })
            onSaved?.()
            onClose()
          } else {
            const { plan: created } = await api<{ plan: Plan }>('/plans', {
              method: 'POST',
              body: { name, copy_from: copyFrom?.id },
            })
            navigate(`/p/${created.id}`)
          }
        }}
        onDelete={
          plan
            ? async () => {
                await api(`/plans/${plan.id}`, { method: 'DELETE' })
                navigate('/', true)
              }
            : undefined
        }
        deleteConfirm="Plan silinsin mi? Adaylar kalır. Tekrar dokun"
      >
        <label className="field">
          <span>Plan adı</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Bütçe dostu" maxLength={80} />
        </label>
        {copyFrom && (
          <p className="fineprint">"{copyFrom.name}" planındaki tüm adaylar yeni plana da eklenir.</p>
        )}
      </SimpleForm>
    </Sheet>
  )
}

/** Plans as cards, like the rooms grid: name, what it costs, how many candidates. */
export function PlanGrid() {
  const { plans, reload } = usePlans()
  const [editing, setEditing] = useState<{ plan?: Plan; copyFrom?: Plan } | null>(null)
  const menu = useContextMenu()
  return (
    <>
      <div className="section-head">
        <h2>Planlar</h2>
      </div>
      <div className="room-grid plan-grid">
        {plans.map((p) => (
          <Link
            key={p.id}
            to={`/p/${p.id}`}
            className="room-card plan-card"
            {...menu.trigger({
              title: p.name,
              href: `/p/${p.id}`,
              actions: [
                { label: 'Kopyala', icon: Copy, onSelect: () => setEditing({ copyFrom: p }) },
                { label: 'Yeniden adlandır', icon: Pencil, onSelect: () => setEditing({ plan: p }) },
              ],
              deleteLabel: plans.length > 1 ? 'Planı sil' : undefined,
              onDelete:
                plans.length > 1
                  ? async () => {
                      await api(`/plans/${p.id}`, { method: 'DELETE' })
                      await reload()
                    }
                  : undefined,
            })}
          >
            <span className="room-icon">
              <ClipboardList size={22} />
            </span>
            <span className="room-name">{p.name}</span>
            <span className="plan-total tnum">{formatPrice(p.total ?? 0) || '₺0'}</span>
            <span className="plan-remaining tnum">
              Kalan {formatPrice((p.total ?? 0) - (p.spent_total ?? 0)) || '₺0'}
            </span>
            <span className="room-meta tnum">
              <span>
                {p.bought_count ?? 0}/{p.item_count ?? 0} alındı
              </span>
              {!!p.missing_count && <span>{p.missing_count} ihtiyaç eksik</span>}
            </span>
            <Progress value={p.bought_count ?? 0} total={p.item_count ?? 0} />
          </Link>
        ))}
        <button className="room-card add-card" onClick={() => setEditing({})}>
          <span className="room-icon">
            <Plus size={22} strokeWidth={1.75} />
          </span>
          <span className="room-name">Plan ekle</span>
        </button>
      </div>
      {menu.element}
      {editing && (
        <PlanEditor plan={editing.plan} copyFrom={editing.copyFrom} onClose={() => setEditing(null)} onSaved={reload} />
      )}
    </>
  )
}

/** Which plans a candidate is in, as toggles. Being in a plan is what makes it "chosen". */
export function ItemPlans({ itemId, planIds, onChange }: { itemId: string; planIds: string[]; onChange: () => void }) {
  const { plans } = usePlans()
  const [busy, setBusy] = useState(false)
  if (!plans.length) return null
  async function toggle(id: string) {
    if (busy) return
    setBusy(true)
    const next = planIds.includes(id) ? planIds.filter((p) => p !== id) : [...planIds, id]
    try {
      await api(`/items/${itemId}/plans`, { method: 'PUT', body: { plan_ids: next } })
      onChange()
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="fact">
      <dt>Planlar</dt>
      <dd className="fact-pills" role="group" aria-label="Planlar">
        {plans.map((p) => {
          const on = planIds.includes(p.id)
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              className={`pill ${on ? 'on' : ''}`}
              onClick={() => toggle(p.id)}
            >
              {on ? <Check size={13} strokeWidth={2.75} /> : <Plus size={13} strokeWidth={2.25} />}
              {p.name}
            </button>
          )
        })}
      </dd>
    </div>
  )
}
