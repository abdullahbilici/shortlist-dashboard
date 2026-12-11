import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Bell } from 'lucide-react'
import { api, DATA_CHANGED, getName, type Activity, type ItemStatus, type NeedStatus } from '../api'
import { timeAgo } from '../format'
import { ITEM_STATUS, NEED_STATUS } from '../icons'
import { navigate } from '../router'
import { Sheet } from './ui'

const SEEN_KEY = 'hd_activity_seen_at'
const REFRESH_MS = 60_000

function readSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0
  } catch {
    return 0
  }
}

function writeSeen(ts: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(ts))
  } catch {
    /* storage unavailable: everything just stays unread */
  }
}

const KIND_LABEL: Record<string, string> = { room: 'oda', need: 'ihtiyaç', item: 'aday' }

function excerpt(text: string, max = 90) {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? flat.slice(0, max - 3) + '...' : flat
}

/** One sentence describing an activity entry, with the important parts emphasized. */
function describe(a: Activity): { text: ReactNode; quote?: string } {
  const S = <strong>{a.subject}</strong>
  switch (a.action) {
    case 'room_created':
      return { text: <>yeni oda ekledi: {S}</> }
    case 'need_created':
      return { text: <>{a.context} odasına ihtiyaç ekledi: {S}</> }
    case 'item_created':
      return { text: <>{a.context ? `${a.context} için ` : ''}aday ekledi: {S}</> }
    case 'post_created':
      return { text: <>{S} adayına yorum yazdı</>, quote: excerpt(a.detail) }
    case 'need_status':
      return { text: <>{S} ihtiyacını {NEED_STATUS[a.detail as NeedStatus]?.label ?? a.detail} olarak işaretledi</> }
    case 'item_status':
      return { text: <>{S} adayını {ITEM_STATUS[a.detail as ItemStatus]?.label ?? a.detail} olarak işaretledi</> }
    case 'note_updated':
      return { text: <>{S} notunu güncelledi</>, quote: excerpt(a.detail) }
    case 'renamed':
      return { text: <>{KIND_LABEL[a.context] ?? ''} adını değiştirdi: {a.detail} → {S}</> }
    case 'deleted':
      return { text: <>{KIND_LABEL[a.context] ?? 'kayıt'} sildi: {S}</> }
    default:
      return { text: S }
  }
}

function dayLabel(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(d, today)) return 'Bugün'
  if (same(d, yesterday)) return 'Dün'
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' })
}

/** Bell button with an unread badge; opens the "recent updates" sheet. */
export function ActivityBell() {
  const [items, setItems] = useState<Activity[]>([])
  const [seen, setSeen] = useState(readSeen)
  const [open, setOpen] = useState(false)
  // what counted as unread when the panel was opened, so highlights survive marking as read
  const [highlightAfter, setHighlightAfter] = useState(0)
  const me = getName()

  const load = useCallback(async () => {
    try {
      const { activity } = await api<{ activity: Activity[] }>('/activity?limit=100')
      setItems(activity)
    } catch {
      /* the bell is optional; ignore network errors */
    }
  }, [])

  useEffect(() => {
    load()
    const onVisible = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(DATA_CHANGED, load)
    const timer = window.setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(DATA_CHANGED, load)
      clearInterval(timer)
    }
  }, [load])

  const unread = useMemo(() => items.filter((a) => a.created_at > seen && a.actor !== me).length, [items, seen, me])

  function openPanel() {
    setHighlightAfter(seen)
    setOpen(true)
    const latest = items[0]?.created_at ?? Date.now()
    writeSeen(latest)
    setSeen(latest)
  }

  const groups = useMemo(() => {
    const out: { label: string; entries: Activity[] }[] = []
    for (const a of items) {
      const label = dayLabel(a.created_at)
      if (out[out.length - 1]?.label !== label) out.push({ label, entries: [] })
      out[out.length - 1].entries.push(a)
    }
    return out
  }, [items])

  return (
    <>
      <button className="icon-btn bell" onClick={openPanel} aria-label={unread ? `${unread} yeni güncelleme` : 'Son güncellemeler'}>
        <Bell size={20} />
        {unread > 0 && <span className="bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <Sheet title="Son güncellemeler" onClose={() => setOpen(false)}>
          {items.length === 0 ? (
            <p className="activity-empty">Henüz bir hareket yok.</p>
          ) : (
            <div className="activity">
              {groups.map((g) => (
                <section key={g.label}>
                  <h3 className="activity-day">{g.label}</h3>
                  <ul>
                    {g.entries.map((a) => {
                      const { text, quote } = describe(a)
                      const isNew = a.created_at > highlightAfter && a.actor !== me
                      const body = (
                        <>
                          <span className={`avatar ${a.actor && a.actor === me ? 'me' : ''}`} aria-hidden>
                            {(a.actor || '?').slice(0, 1).toLocaleUpperCase('tr-TR')}
                          </span>
                          <span className="activity-main">
                            <span className="activity-head">
                              <span className="activity-actor">{a.actor || 'Biri'}</span>
                              <span className="activity-time">{timeAgo(a.created_at)}</span>
                            </span>
                            <span className="activity-text">{text}</span>
                            {quote && <span className="activity-quote">{quote}</span>}
                          </span>
                          {isNew && <span className="unread-dot" aria-label="Yeni" />}
                        </>
                      )
                      return (
                        <li key={a.id}>
                          {a.link ? (
                            <button
                              className="activity-row"
                              onClick={() => {
                                setOpen(false)
                                navigate(a.link)
                              }}
                            >
                              {body}
                            </button>
                          ) : (
                            <div className="activity-row static">{body}</div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
