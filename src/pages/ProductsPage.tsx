import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { api, useData, type ItemStatus, type ItemWithContext } from '../api'
import { ErrorBox, Loading, TopBar } from '../components/ui'
import { useContextMenu } from '../components/ContextMenu'
import {
  ItemCollection,
  SortControl,
  sortItems,
  usePref,
  VIEW_MODES,
  ViewToggle,
  type SortKey,
} from '../components/ItemViews'
import { formatPrice, lineTotal } from '../format'
import { ITEM_STATUS, RoomIcon } from '../icons'
import { byTagOrder, matchesTag, TagFilter, useTagNames } from '../components/Tags'
import { Link } from '../router'

type Filter = 'all' | ItemStatus

const FILTERS: { key: Filter; label: string; empty: string }[] = [
  { key: 'all', label: 'Tümü', empty: 'Henüz hiç aday eklenmemiş.' },
  { key: 'candidate', label: ITEM_STATUS.candidate.label, empty: 'Durumu "Aday" olan bir şey yok.' },
  { key: 'favorite', label: ITEM_STATUS.favorite.label, empty: 'Favori bir aday yok.' },
  { key: 'chosen', label: ITEM_STATUS.chosen.label, empty: 'Henüz seçilmiş bir aday yok.' },
  { key: 'bought', label: ITEM_STATUS.bought.label, empty: 'Henüz alınmış bir aday yok.' },
  { key: 'rejected', label: ITEM_STATUS.rejected.label, empty: 'Elenmiş bir aday yok.' },
]

const PRODUCT_SORTS: SortKey[] = ['newest', 'price_asc', 'price_desc', 'room']

function readFilter(): Filter {
  const v = new URLSearchParams(location.search).get('durum')
  return FILTERS.some((f) => f.key === v) ? (v as Filter) : 'all'
}

/** Lower-cases with Turkish rules so "IŞIK" matches "ışık". */
const norm = (s: string) => s.toLocaleLowerCase('tr-TR')

export function ProductsPage() {
  const { data, error, reload } = useData<{ items: ItemWithContext[] }>('/items')
  const [filter, setFilterState] = useState<Filter>(readFilter)
  const [tag, setTagState] = useState(() => new URLSearchParams(location.search).get('etiket') ?? '')
  const [query, setQuery] = useState('')
  const [view, setView] = usePref('hd_view_products', 'list', VIEW_MODES)
  const [sort, setSort] = usePref<SortKey>('hd_sort_products', 'newest', PRODUCT_SORTS)
  const menu = useContextMenu()
  const tabsRef = useRef<HTMLElement>(null)

  // keep the selected tab visible when the tab strip is scrolled (e.g. opened as ?durum=bought on a phone)
  useEffect(() => {
    const strip = tabsRef.current
    const tab = strip?.querySelector<HTMLElement>('.tab.selected')
    if (!strip || !tab) return
    const left = tab.offsetLeft - strip.offsetLeft
    if (left < strip.scrollLeft || left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: Math.max(0, left - 20), behavior: 'smooth' })
    }
  }, [filter, data])

  /** Keeps ?durum= and ?etiket= in the address so the view can be linked and survives "back". */
  function writeUrl(f: Filter, t: string) {
    const params = new URLSearchParams()
    if (f !== 'all') params.set('durum', f)
    if (t) params.set('etiket', t)
    const qs = params.toString()
    history.replaceState(history.state, '', qs ? `/urunler?${qs}` : '/urunler')
  }

  function setFilter(f: Filter) {
    setFilterState(f)
    writeUrl(f, tag)
  }

  function setTag(t: string) {
    setTagState(t)
    writeUrl(filter, t)
  }

  const everything = data?.items ?? []
  const tagOrder = useTagNames()
  const tagOptions = useMemo(
    () => byTagOrder([...new Set(everything.flatMap((it) => it.tags ?? []))], tagOrder),
    [everything, tagOrder],
  )
  // the tag filter narrows everything below it, including the status tab counts
  const all = useMemo(() => everything.filter((it) => matchesTag(it.tags, tag)), [everything, tag])
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all.length }
    for (const it of all) c[it.status] = (c[it.status] ?? 0) + 1
    return c
  }, [all])

  const visible = useMemo(() => {
    const q = norm(query.trim())
    const filtered = all.filter(
      (it) =>
        (filter === 'all' || it.status === filter) &&
        (!q ||
          [it.title, it.store, it.need_title, it.room_name, ...(it.tags ?? [])].some((f) => norm(f ?? '').includes(q))),
    )
    return sortItems(filtered, sort)
  }, [all, filter, query, sort])

  const total = visible.reduce((s, it) => s + (lineTotal(it) ?? 0), 0)

  // summary for the selected tag, across all statuses (independent of the status tab)
  const tagSummary = useMemo(() => {
    if (!tag) return null
    const sum = (status: string) => all.filter((it) => it.status === status).reduce((s, it) => s + (lineTotal(it) ?? 0), 0)
    return {
      chosen: counts.chosen ?? 0,
      bought: counts.bought ?? 0,
      spent: sum('bought'),
      planned: sum('chosen'),
    }
  }, [tag, all, counts])
  const current = FILTERS.find((f) => f.key === filter)!

  const groups = useMemo(() => {
    if (sort !== 'room') return null
    const out: { id: string; name: string; icon: string; items: ItemWithContext[] }[] = []
    for (const it of visible) {
      if (out[out.length - 1]?.id !== it.room_id)
        out.push({ id: it.room_id, name: it.room_name, icon: it.room_icon, items: [] })
      out[out.length - 1].items.push(it)
    }
    return out
  }, [visible, sort])

  const itemMenu = (it: { id: string; title: string }) =>
    menu.trigger({
      title: it.title,
      href: `/i/${it.id}`,
      deleteLabel: 'Adayı sil',
      onDelete: async () => {
        await api(`/items/${it.id}`, { method: 'DELETE' })
        await reload()
      },
    })

  return (
    <>
      <TopBar crumbs={[{ label: 'Tüm adaylar', to: '/urunler' }]} />
      <main className="page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {data && (
          <>
            <h1 className="title">Tüm adaylar</h1>
            <p className="subtitle tnum">
              {visible.length} aday
              {total > 0 && <> · toplam {formatPrice(total)}</>}
            </p>

            {tagSummary && (
              <dl className="stats tag-stats">
                <div className="stat">
                  <dt>{ITEM_STATUS.chosen.label}</dt>
                  <dd>{tagSummary.chosen}</dd>
                </div>
                <div className="stat">
                  <dt>{ITEM_STATUS.bought.label}</dt>
                  <dd>{tagSummary.bought}</dd>
                </div>
                <div className="stat">
                  <dt>Harcanan</dt>
                  <dd>{formatPrice(tagSummary.spent) || '₺0'}</dd>
                </div>
                <div className="stat">
                  <dt>Alınacak</dt>
                  <dd>{formatPrice(tagSummary.planned) || '₺0'}</dd>
                </div>
              </dl>
            )}

            <nav ref={tabsRef} className="tabs" aria-label="Duruma göre">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={f.key === filter ? 'tab selected' : 'tab'}
                  aria-pressed={f.key === filter}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label}
                  <span className="tab-count">{counts[f.key] ?? 0}</span>
                </button>
              ))}
            </nav>

            <div className="collection-toolbar products-toolbar">
              <label className="search">
                <Search size={16} aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Aday, mağaza ya da oda ara"
                  aria-label="Ara"
                />
                {query && (
                  <button
                    type="button"
                    className="search-clear"
                    onClick={() => setQuery('')}
                    aria-label="Aramayı temizle"
                  >
                    <X size={14} strokeWidth={2.5} />
                  </button>
                )}
              </label>
              <div className="toolbar-right">
                <TagFilter value={tag} options={tagOptions} onChange={setTag} />
                <SortControl value={sort} options={PRODUCT_SORTS} onChange={setSort} />
                <ViewToggle value={view} onChange={setView} />
              </div>
            </div>

            {visible.length === 0 ? (
              <p className="collection-empty">{query ? `"${query}" ile eşleşen aday yok.` : current.empty}</p>
            ) : groups ? (
              groups.map((g) => (
                <section key={g.id} className="product-group">
                  <Link to={`/r/${g.id}`} className="group-head">
                    <span className="room-icon sm">
                      <RoomIcon name={g.icon} size={16} />
                    </span>
                    <h2>{g.name}</h2>
                    <span className="count">{g.items.length}</span>
                  </Link>
                  <ItemCollection items={g.items} view={view} showContext="need" menu={itemMenu} />
                </section>
              ))
            ) : (
              <ItemCollection items={visible} view={view} showContext="full" menu={itemMenu} />
            )}
          </>
        )}
      </main>
      {menu.element}
    </>
  )
}
