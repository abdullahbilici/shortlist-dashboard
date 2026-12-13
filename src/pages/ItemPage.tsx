import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ItemPlans } from '../components/Plans'
import { entryState } from '../router'
import { CoveredNeeds, type CoveredNeed } from '../components/CoveredNeeds'
import { ArrowUp, ArrowUpRight, ImagePlus, LoaderCircle, MessageCircle, X } from 'lucide-react'
import { uploadPhoto, usePasteImage } from '../image'
import { PhotoSource } from '../components/PhotoSource'
import { SiblingButtons, useSiblingNav, type BrowseList, type Sibling } from '../components/SiblingNav'
import { api, getName, useData, type Item, type ItemStatus, type Need, type Post, type Room } from '../api'
import { ConfirmButton, ErrorBox, Linkify, Loading, Sheet, Thumb, TopBar } from '../components/ui'
import { draftFrom, draftToBody, ItemForm } from '../components/ItemForm'
import { formatPrice, hostOf, lineTotal, timeAgo } from '../format'
import { ITEM_STATUS, ITEM_STATUS_ORDER } from '../icons'
import { navigate } from '../router'

type Data = {
  item: Item
  need: Pick<Need, 'id' | 'title' | 'room_id'>
  room: Pick<Room, 'id' | 'name' | 'icon'>
  posts: Post[]
  siblings: Sibling[]
  /** Plans this candidate is in. */
  plan_ids?: string[]
  /** Every need it is in, the one it is listed under first. */
  needs?: CoveredNeed[]
}

function Composer({ itemId, onPosted }: { itemId: string; onPosted: () => Promise<void> }) {
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState('')
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  const attach = useCallback(async (file: File) => {
    // the edit sheet has its own photo slot; pasted images go there while it is open
    if (document.querySelector('.sheet')) return
    setUploading(true)
    try {
      setPhoto(await uploadPhoto(file))
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setUploading(false)
    }
  }, [])

  usePasteImage(attach, !uploading)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden'
  }, [text])

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    if ((!text.trim() && !photo) || busy || uploading) return
    setBusy(true)
    try {
      await api(`/items/${itemId}/posts`, { method: 'POST', body: { body: text, image_url: photo, author: getName() } })
      setText('')
      setPhoto('')
      await onPosted()
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="composer-wrap">
      {(photo || uploading) && (
        <div className="composer-attachment">
          {uploading ? (
            <span className="composer-attachment-loading">
              <LoaderCircle size={18} className="spin" />
            </span>
          ) : (
            <img src={photo} alt="" />
          )}
          {photo && (
            <button
              type="button"
              className="composer-attachment-remove"
              onClick={() => setPhoto('')}
              aria-label="Fotoğrafı kaldır"
            >
              <X size={14} strokeWidth={2.5} />
            </button>
          )}
        </div>
      )}
      <form className="composer" onSubmit={submit}>
        <PhotoSource className="composer-photo" label="Fotoğraf ekle" onFile={attach} disabled={uploading}>
          <ImagePlus size={20} />
        </PhotoSource>
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
          }}
          placeholder="Yorum yaz ya da link yapıştır"
          aria-label="Yorum"
        />
        <button className="send-btn" disabled={(!text.trim() && !photo) || busy || uploading} aria-label="Gönder">
          <ArrowUp size={18} strokeWidth={2.25} />
        </button>
      </form>
    </div>
  )
}

/** The cover large, the other photos as thumbnails underneath to switch to. */
function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const [index, setIndex] = useState(0)
  const current = photos[Math.min(index, photos.length - 1)] ?? ''
  return (
    <div className="item-gallery">
      <div className="item-hero-image">
        <Thumb src={current} alt={title} />
      </div>
      {photos.length > 1 && (
        <div className="gallery-thumbs" role="tablist" aria-label="Fotoğraflar">
          {photos.map((url, i) => (
            <button
              key={url}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Fotoğraf ${i + 1}`}
              className={`gallery-thumb ${i === index ? 'on' : ''}`}
              onClick={() => setIndex(i)}
            >
              <Thumb src={url} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ItemPage({ id }: { id: string }) {
  const { data, error, reload } = useData<Data>(`/items/${id}`)
  const [editing, setEditing] = useState(false)
  const me = getName()
  const swipeRef = useRef<HTMLDivElement>(null)
  const nav = useSiblingNav(id, data?.siblings, swipeRef)

  // show the need it was opened from (it can be in several), else the one it is listed under
  const fromNeed = (entryState().browse as BrowseList | undefined)?.needId
  const crumbNeed = data
    ? (data.needs ?? []).find((n) => n.id === fromNeed) ?? { ...data.need, room_name: data.room.name }
    : null

  async function setStatus(status: ItemStatus) {
    await api(`/items/${id}`, { method: 'PATCH', body: { status } })
    reload()
  }

  async function deletePost(postId: string) {
    await api(`/posts/${postId}`, { method: 'DELETE' })
    reload()
  }

  return (
    <>
      <TopBar
        crumbs={
          data
            ? [
                { label: crumbNeed!.room_name, to: `/r/${crumbNeed!.room_id}` },
                { label: crumbNeed!.title, to: `/n/${crumbNeed!.id}` },
                { label: data.item.title, to: `/i/${data.item.id}`, wideOnly: true },
              ]
            : []
        }
        onEdit={data ? () => setEditing(true) : undefined}
      />
      <main className="page item-page">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {data && (
          <>
            <div ref={swipeRef} className="swipe-area">
              <section className="item-hero">
                <Gallery
                  photos={data.item.photos?.length ? data.item.photos : data.item.image_url ? [data.item.image_url] : []}
                  title={data.item.title}
                />
                <div className="item-hero-info">
                  {(data.item.store || nav.total > 1) && (
                    <p className="eyebrow tnum item-eyebrow">
                      {data.item.store && <span>{data.item.store}</span>}
                      {nav.total > 1 && nav.index >= 0 && (
                        <span className="sibling-count">
                          {nav.label && <>{nav.label} · </>}
                          {nav.index + 1} / {nav.total}
                        </span>
                      )}
                    </p>
                  )}
                  <h1 className="title">{data.item.title}</h1>
                  <p className="item-hero-price">
                    {formatPrice(lineTotal(data.item), data.item.currency) || 'Fiyat yok'}
                  </p>
                  {data.item.quantity > 1 && (
                    <p className="item-hero-qty tnum">
                      {data.item.quantity} adet
                      {data.item.price != null && <> × {formatPrice(data.item.price, data.item.currency)}</>}
                    </p>
                  )}
                  {data.item.url && (
                    <a
                      className="btn primary store-button"
                      href={data.item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {data.item.store ? `${data.item.store} sayfasını aç` : 'Mağaza sayfasını aç'}
                      <ArrowUpRight size={17} strokeWidth={2.25} />
                    </a>
                  )}
                  {data.item.notes && <p className="notes">{data.item.notes}</p>}
                  <dl className="item-facts">
                    <div className="fact">
                      <dt>Durum</dt>
                      <dd className="fact-pills" role="radiogroup" aria-label="Durum">
                        {ITEM_STATUS_ORDER.filter((st) => st !== 'chosen').map((st) => {
                          const Icon = ITEM_STATUS[st].icon
                          // "chosen" comes from plans; these show the status set by hand
                          const on = (data.item.base_status ?? data.item.status) === st
                          return (
                            <button
                              key={st}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              className={`pill pill-${st} ${on ? 'on' : ''}`}
                              onClick={() => setStatus(st)}
                            >
                              <Icon size={13} strokeWidth={2.25} />
                              {ITEM_STATUS[st].label}
                            </button>
                          )
                        })}
                      </dd>
                    </div>
                    <ItemPlans itemId={id} planIds={data.plan_ids ?? []} onChange={reload} />
                    <CoveredNeeds itemId={id} needs={data.needs ?? [{ ...data.need, room_name: data.room.name }]} onChange={reload} />
                    {data.item.created_by && (
                      <div className="fact">
                        <dt>Ekleyen</dt>
                        <dd className="fact-text">
                          {data.item.created_by}, {timeAgo(data.item.created_at)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              </section>

              <section className="feed">
                <div className="section-head">
                  <h2>
                    Yorumlar <span className="count">{data.posts.length}</span>
                  </h2>
                </div>
                {data.posts.length === 0 ? (
                  <div className="feed-empty">
                    <MessageCircle size={20} strokeWidth={1.5} />
                    <span>Bu aday hakkında ne düşünüyorsun? Benzer ürünlerin linklerini de buraya atabilirsin.</span>
                  </div>
                ) : (
                  <ul className="posts">
                    {data.posts.map((p) => (
                      <li key={p.id} className={`post ${p.author && p.author === me ? 'mine' : ''}`}>
                        <div className="post-head">
                          <span className="avatar" aria-hidden>
                            {(p.author || '?').slice(0, 1).toLocaleUpperCase('tr-TR')}
                          </span>
                          <strong>{p.author || 'Biri'}</strong>
                          <span className="post-time">{timeAgo(p.created_at)}</span>
                          <span className="post-delete">
                            <ConfirmButton compact confirmLabel="Sil" onConfirm={() => deletePost(p.id)} />
                          </span>
                        </div>
                        {p.body && (
                          <p className="post-body">
                            <Linkify text={p.body} />
                          </p>
                        )}
                        {p.image_url && (
                          <a className="post-photo" href={p.image_url} target="_blank" rel="noopener noreferrer">
                            <img src={p.image_url} alt="" loading="lazy" />
                          </a>
                        )}
                        {p.link_url && (p.link_title || p.link_image) && (
                          <a className="link-card" href={p.link_url} target="_blank" rel="noopener noreferrer">
                            {p.link_image && <Thumb src={p.link_image} alt="" className="thumb-sm" />}
                            <span className="link-card-text">
                              <strong>{p.link_title || hostOf(p.link_url)}</strong>
                              <span>{hostOf(p.link_url)}</span>
                            </span>
                            <ArrowUpRight size={16} className="link-card-arrow" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
            <SiblingButtons prev={nav.prev} next={nav.next} go={nav.go} />
            <Composer itemId={id} onPosted={reload} />
          </>
        )}
      </main>

      {editing && data && (
        <Sheet title="Adayı düzenle" onClose={() => setEditing(false)}>
          <ItemForm
            initial={draftFrom(data.item)}
            submitLabel="Kaydet"
            onSubmit={async (d) => {
              await api(`/items/${id}`, { method: 'PATCH', body: draftToBody(d) })
              setEditing(false)
              reload()
            }}
            onDelete={async () => {
              await api(`/items/${id}`, { method: 'DELETE' })
              navigate(`/n/${data.need.id}`, true)
            }}
          />
        </Sheet>
      )}
    </>
  )
}
