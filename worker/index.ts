import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { fetchPreview, firstUrl, parsePrice } from './preview'

type Env = {
  DB: D1Database
  APP_PASSWORD: string
}
type Ctx = { Bindings: Env }

const SESSION_COOKIE = 'hd_session'
const NEED_STATUSES = ['open', 'decided', 'done']
/** Statuses set on a candidate by hand; "chosen" is worked out from plans. */
const MANUAL_ITEM_STATUSES = ['candidate', 'favorite', 'rejected', 'bought']

const app = new Hono<Ctx>().basePath('/api')

// ---------- auth ----------

async function sessionToken(password: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('shortlist-session-v1'))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  let diff = ea.length ^ eb.length
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0)
  return diff === 0
}

app.post('/login', async (c) => {
  if (!c.env.APP_PASSWORD) return c.json({ error: 'Server password is not configured' }, 500)
  const body = await c.req.json<{ password?: unknown }>().catch(() => ({} as { password?: unknown }))
  if (typeof body.password !== 'string' || !safeEqual(body.password, c.env.APP_PASSWORD)) {
    await new Promise((r) => setTimeout(r, 800))
    return c.json({ error: 'Şifre yanlış' }, 401)
  }
  setCookie(c, SESSION_COOKIE, await sessionToken(c.env.APP_PASSWORD), {
    httpOnly: true,
    // Safari refuses Secure cookies on http://localhost, so only mark them Secure over HTTPS.
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
  })
  return c.json({ ok: true })
})

app.use('*', async (c, next) => {
  if (c.req.path === '/api/login') return next()
  const token = getCookie(c, SESSION_COOKIE)
  if (!c.env.APP_PASSWORD || !token || !safeEqual(token, await sessionToken(c.env.APP_PASSWORD))) {
    return c.json({ error: 'unauthorized' }, 401)
  }
  await next()
})

app.get('/me', (c) => c.json({ ok: true }))

// ---------- sync ----------

/** Writes that do not change what any screen shows (uploads, link previews) don't bump the version. */
const NO_VERSION_BUMP = ['/api/login', '/api/preview', '/api/images']

/** Bumps the data version after every successful write, so clients know to refresh. */
app.use('*', async (c, next) => {
  await next()
  if (c.req.method === 'GET' || c.res.status >= 400) return
  if (NO_VERSION_BUMP.some((p) => c.req.path.startsWith(p))) return
  await c.env.DB.prepare("UPDATE meta SET value = value + 1 WHERE key = 'version'")
    .run()
    .catch((err) => console.error('version bump failed', err))
})

async function currentVersion(c: Context<Ctx>): Promise<number> {
  const row = await c.env.DB.prepare("SELECT value FROM meta WHERE key = 'version'").first<{ value: number }>()
  return row?.value ?? 0
}

/** A few bytes the client polls to learn whether anything changed. */
app.get('/version', async (c) => c.json({ version: await currentVersion(c) }))

/**
 * Everything in one go (a few small tables): the client builds every screen from it, keeps it on
 * the device and shows it instantly, then refreshes when /version changes.
 */
app.get('/snapshot', async (c) => {
  const db = c.env.DB
  const [version, rooms, needs, items, posts, activity, plans, planItemRows, itemNeeds] = await db.batch([
    db.prepare("SELECT value FROM meta WHERE key = 'version'"),
    db.prepare('SELECT * FROM rooms'),
    db.prepare('SELECT * FROM needs'),
    db.prepare('SELECT * FROM items'),
    db.prepare('SELECT * FROM posts'),
    db.prepare('SELECT * FROM activity ORDER BY created_at DESC LIMIT 100'),
    db.prepare('SELECT * FROM plans ORDER BY sort, created_at'),
    db.prepare('SELECT * FROM plan_items'),
    db.prepare('SELECT * FROM item_needs'),
  ])
  return c.json({
    version: (version.results[0] as { value: number } | undefined)?.value ?? 0,
    rooms: rooms.results,
    needs: needs.results,
    items: items.results,
    posts: posts.results,
    activity: activity.results,
    plans: plans.results,
    plan_items: planItemRows.results,
    item_needs: itemNeeds.results,
  })
})

// ---------- helpers ----------

const now = () => Date.now()
const newId = () => crypto.randomUUID()

function str(v: unknown, max = 2000): string | undefined {
  if (typeof v !== 'string') return undefined
  return v.trim().slice(0, max)
}

function price(v: unknown): number | null | undefined {
  if (v === null || v === '') return null
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') return parsePrice(v) ?? undefined
  return undefined
}

/** Whole number of items, 1..999. */
function quantity(v: unknown): number | undefined {
  const n = typeof v === 'string' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n)) return undefined
  return Math.min(999, Math.max(1, Math.round(n)))
}

function httpUrl(v: unknown): string | undefined {
  const s = str(v, 2000)
  if (s === undefined || s === '') return s
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}

const IMAGE_PATH = /^\/api\/images\/[0-9a-f-]{36}$/

/** An http(s) URL, or the path of a photo uploaded to this app. */
function imageUrl(v: unknown): string | undefined {
  const s = str(v, 2000)
  if (s && IMAGE_PATH.test(s)) return s
  return httpUrl(s)
}

async function body(c: { req: { json: <T>() => Promise<T> } }): Promise<Record<string, unknown>> {
  return c.req.json<Record<string, unknown>>().catch(() => ({}))
}

/** Runs an UPDATE with only the provided, whitelisted fields. */
async function patch(db: D1Database, table: string, id: string, fields: Record<string, unknown>) {
  const entries = Object.entries(fields).filter(([, v]) => v !== undefined)
  if (entries.length === 0) return
  const set = entries.map(([k]) => `${k} = ?`).join(', ')
  await db
    .prepare(`UPDATE ${table} SET ${set} WHERE id = ?`)
    .bind(...entries.map(([, v]) => v), id)
    .run()
}

// ---------- activity ----------

type Action =
  | 'room_created'
  | 'need_created'
  | 'item_created'
  | 'post_created'
  | 'need_status'
  | 'item_status'
  | 'note_updated'
  | 'renamed'
  | 'deleted'

/** Display name of whoever made the request (sent by the client, URI-encoded). */
function actor(c: Context<Ctx>, b?: Record<string, unknown>): string {
  const raw = c.req.header('x-author')
  if (raw) {
    try {
      return decodeURIComponent(raw).trim().slice(0, 60)
    } catch {
      /* fall through */
    }
  }
  return str(b?.author, 60) ?? ''
}

async function log(
  c: Context<Ctx>,
  entry: { action: Action; subject: string; context?: string; detail?: string; link?: string; actor?: string },
) {
  try {
    await c.env.DB.prepare(
      'INSERT INTO activity (id, actor, action, subject, context, detail, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(
        newId(),
        entry.actor ?? actor(c),
        entry.action,
        entry.subject.slice(0, 200),
        (entry.context ?? '').slice(0, 200),
        (entry.detail ?? '').slice(0, 160),
        entry.link ?? '',
        now(),
      )
      .run()
  } catch (err) {
    // the feed is a side channel; never fail the actual change because of it
    console.error('activity log failed', err)
  }
}

/** Removes links to a page that no longer exists, so the feed does not point at 404s. */
async function unlink(c: Context<Ctx>, links: string[]) {
  if (!links.length) return
  await c.env.DB.prepare(`UPDATE activity SET link = '' WHERE link IN (${links.map(() => '?').join(', ')})`)
    .bind(...links)
    .run()
}

/**
 * Uploaded photos used by a set of items and their comments, collected before those rows are deleted.
 * `itemIds` is a SQL subquery returning item ids with a single `?` parameter.
 */
async function photosOf(c: Context<Ctx>, itemIds: string, param: string): Promise<string[]> {
  const { results } = await c.env.DB.prepare(
    `SELECT image_url AS url FROM items WHERE id IN (${itemIds}) AND image_url LIKE '/api/images/%'
     UNION
     SELECT p.value AS url FROM items, json_each(items.photos) p
       WHERE items.id IN (${itemIds}) AND p.value LIKE '/api/images/%'
     UNION
     SELECT image_url AS url FROM posts WHERE item_id IN (${itemIds}) AND image_url LIKE '/api/images/%'`,
  )
    .bind(param, param, param)
    .all<{ url: string }>()
  return results.map((r) => r.url)
}

/** Deletes uploaded photos that nothing points to any more. */
async function prunePhotos(c: Context<Ctx>, urls: string[]) {
  const ids = urls.filter((u) => IMAGE_PATH.test(u)).map((u) => u.slice('/api/images/'.length))
  if (!ids.length) return
  try {
    await c.env.DB.batch(
      ids.map((id) =>
        c.env.DB.prepare(
          `DELETE FROM images WHERE id = ?1
             AND NOT EXISTS (SELECT 1 FROM items WHERE image_url = '/api/images/' || ?1)
             AND NOT EXISTS (SELECT 1 FROM items, json_each(items.photos) p WHERE p.value = '/api/images/' || ?1)
             AND NOT EXISTS (SELECT 1 FROM posts WHERE image_url = '/api/images/' || ?1)`,
        ).bind(id),
      ),
    )
  } catch (err) {
    console.error('photo cleanup failed', err)
  }
}

/**
 * Keeps a need's stored status in line with its candidates: any bought → done; a done need with
 * nothing bought any more goes back to open.
 */
const OTHER_ROOM = 'room-other'
const OTHER_NEED = 'need-other'

/** The "Diğer" need, created on first use, where candidates without any need end up. */
async function otherNeed(c: Context<Ctx>): Promise<string> {
  const t = now()
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO rooms (id, name, icon, sort, created_at, notes)
       VALUES (?, 'Diğer', 'package', (SELECT COALESCE(MAX(sort), -1) + 1 FROM rooms), ?, '')`,
    ).bind(OTHER_ROOM, t),
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO needs (id, room_id, title, notes, status, sort, created_at, updated_at)
       VALUES (?, ?, 'Diğer adaylar', '', 'open', 0, ?, ?)`,
    ).bind(OTHER_NEED, OTHER_ROOM, t, t),
  ])
  return OTHER_NEED
}

/**
 * Before needs are deleted, their candidates leave them instead of going with them: a candidate stays
 * in its other needs, or moves to "Diğer". Deleting "Diğer" itself still deletes what is only there.
 */
async function releaseItems(c: Context<Ctx>, needIds: string[]) {
  if (!needIds.length) return
  const db = c.env.DB
  const list = needIds.map(() => '?').join(', ')
  await db.batch([
    db.prepare(`DELETE FROM item_needs WHERE need_id IN (${list})`).bind(...needIds),
    // listed under a deleted need but in others too: listed under the first of those now
    db.prepare(
      `UPDATE items SET (need_id, sort) =
         (SELECT x.need_id, x.sort FROM item_needs x WHERE x.item_id = items.id ORDER BY x.rowid LIMIT 1)
       WHERE need_id IN (${list}) AND EXISTS (SELECT 1 FROM item_needs x WHERE x.item_id = items.id)`,
    ).bind(...needIds),
    db.prepare(
      'DELETE FROM item_needs WHERE EXISTS (SELECT 1 FROM items i WHERE i.id = item_needs.item_id AND i.need_id = item_needs.need_id)',
    ),
  ])
  if (needIds.includes(OTHER_NEED)) return
  const left = await db.prepare(`SELECT COUNT(*) AS n FROM items WHERE need_id IN (${list})`)
    .bind(...needIds)
    .first<{ n: number }>()
  if (!left?.n) return
  await otherNeed(c)
  await db.prepare(`UPDATE items SET need_id = ? WHERE need_id IN (${list})`).bind(OTHER_NEED, ...needIds).run()
  await syncNeedStatus(c, OTHER_NEED)
}

/** syncNeedStatus for every need a candidate covers (its own and the extra ones). */
async function syncCoveredNeeds(c: Context<Ctx>, itemId: string, ownNeed: string, extra?: string[]) {
  const { results } = await c.env.DB.prepare('SELECT need_id FROM item_needs WHERE item_id = ?')
    .bind(itemId)
    .all<{ need_id: string }>()
  for (const n of new Set([ownNeed, ...(extra ?? []), ...results.map((r) => r.need_id)])) await syncNeedStatus(c, n)
}

async function syncNeedStatus(c: Context<Ctx>, needId: string) {
  const row = await c.env.DB.prepare(
    `SELECT n.title, n.status,
       EXISTS (SELECT 1 FROM items i WHERE ${covers('i', 'n.id')} AND i.status = 'bought') AS has_bought
     FROM needs n WHERE n.id = ?`,
  )
    .bind(needId)
    .first<{ title: string; status: string; has_bought: number }>()
  if (!row) return
  // "decided" depends on the plan and is worked out when reading; only done/open is stored here
  const next = row.has_bought ? 'done' : row.status === 'done' ? 'open' : row.status
  if (next === row.status) return
  await c.env.DB.prepare('UPDATE needs SET status = ?, updated_at = ? WHERE id = ?').bind(next, now(), needId).run()
  await log(c, { action: 'need_status', subject: row.title, detail: next, link: `/n/${needId}` })
}

// ---------- plans ----------

const ITEM_COLUMNS =
  'id, need_id, title, url, image_url, price, quantity, currency, store, notes, created_by, created_at, updated_at, sort'

/**
 * `items` with "chosen" worked out: a candidate is chosen when it is in any plan (unless bought or
 * rejected). Nobody sets "chosen" by hand any more; `base_status` is what was set on the candidate.
 */
const PLAN_ITEMS = `(SELECT ${ITEM_COLUMNS}, status AS base_status,
    CASE WHEN status IN ('bought', 'rejected') THEN status
         WHEN EXISTS (SELECT 1 FROM plan_items pi WHERE pi.item_id = items.id) THEN 'chosen'
         ELSE status END AS status
  FROM items)`

/**
 * SQL condition: candidate `i` covers need `need` — it is listed under it, or it also covers it
 * (a set covering the sofa, the table, the chairs).
 */
const covers = (i: string, need: string) =>
  `(${i}.need_id = ${need} OR EXISTS (SELECT 1 FROM item_needs x WHERE x.item_id = ${i}.id AND x.need_id = ${need}))`

/**
 * Which needs each candidate is in: the one it is listed under (`items.need_id`, used to place it in
 * lists and plans) and the others it was added to. In a need's own list they are all equals, each
 * with its own order.
 */
const MEMBERSHIP = `(SELECT id AS item_id, need_id, sort FROM items
  UNION ALL SELECT item_id, need_id, sort FROM item_needs)`

/** SQL: a sort value that puts a new candidate at the front of need `?n` (n = the parameter number). */
const frontOf = (n: number) =>
  `(SELECT COALESCE(MIN(s), 1) - 1 FROM (SELECT sort AS s FROM items WHERE need_id = ?${n}
    UNION ALL SELECT sort FROM item_needs WHERE need_id = ?${n}))`

/** `needs` with "decided" worked out: some plan has a candidate covering it (or someone set it by hand). */
const PLAN_NEEDS = `(SELECT id, room_id, title, notes, sort, created_at, updated_at, required,
    CASE WHEN status = 'done' THEN 'done'
         WHEN EXISTS (SELECT 1 FROM items i JOIN plan_items pi ON pi.item_id = i.id
                      WHERE ${covers('i', 'needs.id')} AND i.status != 'rejected') THEN 'decided'
         ELSE status END AS status
  FROM needs)`

/** Candidate columns shown in lists (all candidates, a plan's candidates), with their need and room. */
const LIST_ITEM_SELECT = `SELECT i.id, i.need_id, i.title, i.url, i.image_url, i.price, i.quantity, i.currency, i.store, i.status,
            i.base_status, i.created_by, i.created_at, i.updated_at, i.sort,
            n.title AS need_title, n.sort AS need_sort, r.id AS room_id, r.name AS room_name, r.icon AS room_icon,
            r.sort AS room_sort,
            (SELECT COUNT(*) FROM posts p WHERE p.item_id = i.id) AS post_count,
            (SELECT json_group_array(c.title) FROM item_needs x JOIN needs c ON c.id = x.need_id
               WHERE x.item_id = i.id) AS covers
     FROM ${PLAN_ITEMS} i
     JOIN needs n ON n.id = i.need_id
     JOIN rooms r ON r.id = n.room_id`

/** `covers` comes back from SQL as a JSON array string. */
function withCovers<T extends { covers?: unknown }>(row: T): T & { covers: string[] } {
  let covers: string[] = []
  try {
    covers = typeof row.covers === 'string' ? (JSON.parse(row.covers) as string[]) : []
  } catch {
    /* leave empty */
  }
  return { ...row, covers }
}

/** Needs a plan leaves open: not done, and no candidate for them in the plan (`p` is the plan). */
const MISSING_NEEDS = `needs n WHERE n.required = 1 AND n.status != 'done' AND NOT EXISTS (
    SELECT 1 FROM plan_items pi JOIN items i ON i.id = pi.item_id
    WHERE pi.plan_id = p.id AND ${covers('i', 'n.id')} AND i.status != 'rejected')`

/** Plans with what each costs: everything in it, and the part already bought. */
const PLAN_TOTALS = `
       (SELECT COUNT(*) FROM ${MISSING_NEEDS}) AS missing_count,
       (SELECT COUNT(*) FROM plan_items pi JOIN items i ON i.id = pi.item_id
          WHERE pi.plan_id = p.id AND i.status != 'rejected') AS item_count,
       (SELECT COUNT(*) FROM plan_items pi JOIN items i ON i.id = pi.item_id
          WHERE pi.plan_id = p.id AND i.status = 'bought') AS bought_count,
       (SELECT COALESCE(SUM(i.price * i.quantity), 0) FROM plan_items pi JOIN items i ON i.id = pi.item_id
          WHERE pi.plan_id = p.id AND i.status != 'rejected') AS total,
       (SELECT COALESCE(SUM(i.price * i.quantity), 0) FROM plan_items pi JOIN items i ON i.id = pi.item_id
          WHERE pi.plan_id = p.id AND i.status = 'bought') AS spent_total`

app.get('/plans', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT p.*, ${PLAN_TOTALS} FROM plans p ORDER BY p.sort, p.created_at`).all()
  return c.json({ plans: results })
})

/** One plan with its candidates (and their need and room), like the all-candidates list. */
app.get('/plans/:id', async (c) => {
  const id = c.req.param('id')
  const plan = await c.env.DB.prepare(`SELECT p.*, ${PLAN_TOTALS} FROM plans p WHERE p.id = ?`).bind(id).first()
  if (!plan) return c.json({ error: 'Plan bulunamadı' }, 404)
  const { results } = await c.env.DB.prepare(
    `${LIST_ITEM_SELECT}
     WHERE i.id IN (SELECT item_id FROM plan_items WHERE plan_id = ?) AND i.status != 'rejected'
     ORDER BY r.sort, r.created_at, n.sort, n.created_at, i.sort`,
  )
    .bind(id)
    .all<{ need_id: string; covers?: unknown }>()
  const missing = await c.env.DB.prepare(
    `SELECT n.id, n.title, n.room_id, r.name AS room_name, r.icon AS room_icon,
       (SELECT COUNT(*) FROM ${MEMBERSHIP} m JOIN items x ON x.id = m.item_id
          WHERE m.need_id = n.id AND x.status != 'rejected') AS item_count
     FROM (SELECT id FROM plans WHERE id = ?) p, ${MISSING_NEEDS.replace('needs n', 'needs n JOIN rooms r ON r.id = n.room_id')}
     ORDER BY r.sort, r.created_at, n.sort, n.created_at`,
  )
    .bind(id)
    .all<{ id: string }>()
  return c.json({ plan, items: results.map(withCovers), missing: missing.results })
})

/** A new plan, empty or as a copy of another one (`copy_from`). */
app.post('/plans', async (c) => {
  const b = await body(c)
  const name = str(b.name, 80)
  if (!name) return c.json({ error: 'İsim gerekli' }, 400)
  const from = str(b.copy_from, 80)
  const last = await c.env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS s FROM plans').first<{ s: number }>()
  const t = now()
  const plan = { id: newId(), name, sort: (last?.s ?? -1) + 1, created_at: t, updated_at: t }
  const db = c.env.DB
  await db.batch([
    db.prepare('INSERT INTO plans (id, name, sort, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(plan.id, plan.name, plan.sort, plan.created_at, plan.updated_at),
    ...(from
      ? [db.prepare('INSERT INTO plan_items (plan_id, item_id) SELECT ?, item_id FROM plan_items WHERE plan_id = ?').bind(plan.id, from)]
      : []),
  ])
  return c.json({ plan })
})

app.patch('/plans/:id', async (c) => {
  const b = await body(c)
  const name = str(b.name, 80)
  if (!name) return c.json({ error: 'İsim gerekli' }, 400)
  await patch(c.env.DB, 'plans', c.req.param('id'), { name, updated_at: now() })
  return c.json({ ok: true })
})

app.delete('/plans/:id', async (c) => {
  const id = c.req.param('id')
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM plans').first<{ n: number }>()
  if ((count?.n ?? 0) <= 1) return c.json({ error: 'Son plan silinemez' }, 400)
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM plan_items WHERE plan_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM plans WHERE id = ?').bind(id),
  ])
  return c.json({ ok: true })
})

/** Puts a candidate in exactly the given plans. */
app.put('/items/:id/plans', async (c) => {
  const id = c.req.param('id')
  const b = await body(c)
  if (!Array.isArray(b.plan_ids)) return c.json({ error: 'Geçersiz planlar' }, 400)
  const ids = b.plan_ids.filter((v): v is string => typeof v === 'string').slice(0, 100)
  const item = await c.env.DB.prepare('SELECT need_id, status FROM items WHERE id = ?')
    .bind(id)
    .first<{ need_id: string; status: string }>()
  if (!item) return c.json({ error: 'Aday bulunamadı' }, 404)
  const db = c.env.DB
  await db.batch([
    db.prepare('DELETE FROM plan_items WHERE item_id = ?').bind(id),
    ...ids.map((p) => db.prepare('INSERT OR IGNORE INTO plan_items (plan_id, item_id) SELECT id, ? FROM plans WHERE id = ?').bind(id, p)),
    // a rejected candidate that goes into a plan is back in the running
    ...(ids.length && item.status === 'rejected'
      ? [db.prepare("UPDATE items SET status = 'candidate', updated_at = ? WHERE id = ?").bind(now(), id)]
      : []),
  ])
  return c.json({ ok: true })
})

/** Adds a candidate to a plan (a rejected one is back in the running). */
app.put('/plans/:id/items/:itemId', async (c) => {
  const planId = c.req.param('id')
  const itemId = c.req.param('itemId')
  const db = c.env.DB
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO plan_items (plan_id, item_id)
       SELECT p.id, i.id FROM plans p, items i WHERE p.id = ? AND i.id = ?`,
    ).bind(planId, itemId),
    db.prepare("UPDATE items SET status = 'candidate', updated_at = ? WHERE id = ? AND status = 'rejected'").bind(now(), itemId),
  ])
  return c.json({ ok: true })
})

app.delete('/plans/:id/items/:itemId', async (c) => {
  await c.env.DB.prepare('DELETE FROM plan_items WHERE plan_id = ? AND item_id = ?')
    .bind(c.req.param('id'), c.req.param('itemId'))
    .run()
  return c.json({ ok: true })
})

app.get('/activity', async (c) => {
  const limit = Math.min(Number(c.req.query('limit')) || 80, 200)
  const { results } = await c.env.DB.prepare('SELECT * FROM activity ORDER BY created_at DESC LIMIT ?').bind(limit).all()
  return c.json({ activity: results })
})

// ---------- rooms ----------

app.get('/rooms', async (c) => {
  const items = PLAN_ITEMS
  const needs = PLAN_NEEDS
  const { results } = await c.env.DB.prepare(
    `SELECT r.*,
       (SELECT COUNT(*) FROM needs n WHERE n.room_id = r.id) AS need_count,
       (SELECT COUNT(*) FROM ${needs} n WHERE n.room_id = r.id AND n.status = 'done') AS done_count,
       (SELECT COUNT(*) FROM ${needs} n WHERE n.room_id = r.id AND n.status = 'decided') AS decided_count,
       (SELECT COUNT(DISTINCT m.item_id) FROM ${MEMBERSHIP} m JOIN needs n ON n.id = m.need_id
          WHERE n.room_id = r.id) AS item_count,
       (SELECT COALESCE(SUM(i.price * i.quantity), 0) FROM ${items} i JOIN needs n ON n.id = i.need_id
          WHERE n.room_id = r.id AND i.status IN ('chosen', 'bought')) AS chosen_total,
       (SELECT COUNT(*) FROM ${items} i JOIN needs n ON n.id = i.need_id
          WHERE n.room_id = r.id AND i.status = 'chosen') AS chosen_items,
       (SELECT COUNT(*) FROM ${items} i JOIN needs n ON n.id = i.need_id
          WHERE n.room_id = r.id AND i.status = 'bought') AS bought_items,
       (SELECT COALESCE(SUM(i.price * i.quantity), 0) FROM ${items} i JOIN needs n ON n.id = i.need_id
          WHERE n.room_id = r.id AND i.status = 'chosen') AS planned_total,
       (SELECT COALESCE(SUM(i.price * i.quantity), 0) FROM ${items} i JOIN needs n ON n.id = i.need_id
          WHERE n.room_id = r.id AND i.status = 'bought') AS spent_total
     FROM rooms r ORDER BY r.sort, r.created_at`,
  ).all()
  return c.json({ rooms: results })
})

app.post('/rooms', async (c) => {
  const b = await body(c)
  const name = str(b.name, 80)
  if (!name) return c.json({ error: 'İsim gerekli' }, 400)
  const last = await c.env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS s FROM rooms').first<{ s: number }>()
  const room = { id: newId(), name, icon: str(b.icon, 32) || 'package', sort: (last?.s ?? -1) + 1, created_at: now() }
  await c.env.DB.prepare('INSERT INTO rooms (id, name, icon, sort, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(room.id, room.name, room.icon, room.sort, room.created_at)
    .run()
  await log(c, { action: 'room_created', subject: room.name, link: `/r/${room.id}` })
  return c.json({ room })
})

app.get('/rooms/:id', async (c) => {
  const id = c.req.param('id')
  const room = await c.env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first()
  if (!room) return c.json({ error: 'Oda bulunamadı' }, 404)
  const [needs, items] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT n.*,
         (SELECT COUNT(*) FROM ${MEMBERSHIP} m JOIN items i ON i.id = m.item_id
            WHERE m.need_id = n.id AND i.status != 'rejected') AS item_count
       FROM ${PLAN_NEEDS} n WHERE n.room_id = ?
       ORDER BY n.sort, n.created_at`,
    ).bind(id),
    c.env.DB.prepare(
      `SELECT i.id, m.need_id, i.title, i.image_url, i.status, i.price, i.quantity
       FROM ${MEMBERSHIP} m JOIN ${PLAN_ITEMS} i ON i.id = m.item_id
       JOIN needs n ON n.id = m.need_id
       WHERE n.room_id = ? AND i.status != 'rejected'
       ORDER BY CASE i.status WHEN 'bought' THEN 0 WHEN 'chosen' THEN 1 WHEN 'favorite' THEN 2 ELSE 3 END, i.created_at`,
    ).bind(id),
  ])
  return c.json({ room, needs: needs.results, items: items.results })
})

/** Reads `{ ids: string[] }` from the body; returns null when it is not a list of ids. */
async function orderedIds(c: { req: { json: <T>() => Promise<T> } }): Promise<string[] | null> {
  const b = await body(c)
  if (!Array.isArray(b.ids) || b.ids.length > 500 || !b.ids.every((x) => typeof x === 'string')) return null
  return b.ids as string[]
}

app.put('/rooms/order', async (c) => {
  const ids = await orderedIds(c)
  if (!ids) return c.json({ error: 'Geçersiz sıra' }, 400)
  if (ids.length) {
    await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare('UPDATE rooms SET sort = ? WHERE id = ?').bind(i, id)))
  }
  return c.json({ ok: true })
})

app.put('/rooms/:id/needs/order', async (c) => {
  const ids = await orderedIds(c)
  if (!ids) return c.json({ error: 'Geçersiz sıra' }, 400)
  const roomId = c.req.param('id')
  if (ids.length) {
    await c.env.DB.batch(
      ids.map((id, i) => c.env.DB.prepare('UPDATE needs SET sort = ? WHERE id = ? AND room_id = ?').bind(i, id, roomId)),
    )
  }
  return c.json({ ok: true })
})

app.put('/needs/:id/items/order', async (c) => {
  const ids = await orderedIds(c)
  if (!ids) return c.json({ error: 'Geçersiz sıra' }, 400)
  const needId = c.req.param('id')
  if (ids.length) {
    await c.env.DB.batch(
      ids.flatMap((id, i) => [
        c.env.DB.prepare('UPDATE items SET sort = ? WHERE id = ? AND need_id = ?').bind(i, id, needId),
        c.env.DB.prepare('UPDATE item_needs SET sort = ? WHERE item_id = ? AND need_id = ?').bind(i, id, needId),
      ]),
    )
  }
  return c.json({ ok: true })
})

app.patch('/rooms/:id', async (c) => {
  const id = c.req.param('id')
  const b = await body(c)
  const name = str(b.name, 80)
  const notes = str(b.notes, 5000)
  const old = await c.env.DB.prepare('SELECT name, notes FROM rooms WHERE id = ?').bind(id).first<{ name: string; notes: string }>()
  if (!old) return c.json({ error: 'Oda bulunamadı' }, 404)
  await patch(c.env.DB, 'rooms', id, { name: name || undefined, icon: str(b.icon, 32) || undefined, notes })
  const link = `/r/${id}`
  if (name && name !== old.name) await log(c, { action: 'renamed', subject: name, detail: old.name, context: 'room', link })
  if (notes && notes !== old.notes) {
    await log(c, { action: 'note_updated', subject: name || old.name, context: 'room', detail: notes, link })
  }
  return c.json({ ok: true })
})

app.delete('/rooms/:id', async (c) => {
  const id = c.req.param('id')
  const db = c.env.DB
  const room = await db.prepare('SELECT name FROM rooms WHERE id = ?').bind(id).first<{ name: string }>()
  if (!room) return c.json({ ok: true })
  const { results: roomNeeds } = await db.prepare('SELECT id FROM needs WHERE room_id = ?').bind(id).all<{ id: string }>()
  await releaseItems(
    c,
    roomNeeds.map((n) => n.id),
  )
  const photos = await photosOf(
    c,
    'SELECT i.id FROM items i JOIN needs n ON n.id = i.need_id WHERE n.room_id = ?',
    id,
  )
  await db.batch([
    db.prepare(
      'DELETE FROM posts WHERE item_id IN (SELECT i.id FROM items i JOIN needs n ON n.id = i.need_id WHERE n.room_id = ?)',
    ).bind(id),
    db.prepare(
      'DELETE FROM plan_items WHERE item_id IN (SELECT i.id FROM items i JOIN needs n ON n.id = i.need_id WHERE n.room_id = ?)',
    ).bind(id),
    db.prepare(
      `DELETE FROM item_needs WHERE need_id IN (SELECT id FROM needs WHERE room_id = ?1)
         OR item_id IN (SELECT i.id FROM items i JOIN needs n ON n.id = i.need_id WHERE n.room_id = ?1)`,
    ).bind(id),
    db.prepare('DELETE FROM items WHERE need_id IN (SELECT id FROM needs WHERE room_id = ?)').bind(id),
    db.prepare('DELETE FROM needs WHERE room_id = ?').bind(id),
    db.prepare('DELETE FROM rooms WHERE id = ?').bind(id),
  ])
  await prunePhotos(c, photos)
  await unlink(c, [`/r/${id}`])
  await log(c, { action: 'deleted', subject: room.name, context: 'room' })
  return c.json({ ok: true })
})

// ---------- needs ----------

app.post('/rooms/:id/needs', async (c) => {
  const roomId = c.req.param('id')
  const b = await body(c)
  const title = str(b.title, 120)
  if (!title) return c.json({ error: 'Başlık gerekli' }, 400)
  const room = await c.env.DB.prepare('SELECT id, name FROM rooms WHERE id = ?').bind(roomId).first<{ name: string }>()
  if (!room) return c.json({ error: 'Oda bulunamadı' }, 404)
  const t = now()
  const last = await c.env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS s FROM needs WHERE room_id = ?')
    .bind(roomId)
    .first<{ s: number }>()
  const need = {
    id: newId(),
    room_id: roomId,
    title,
    notes: str(b.notes, 5000) ?? '',
    status: 'open',
    sort: (last?.s ?? -1) + 1,
    created_at: t,
    updated_at: t,
    required: b.required === false || b.required === 0 ? 0 : 1,
  }
  await c.env.DB.prepare(
    'INSERT INTO needs (id, room_id, title, notes, status, sort, created_at, updated_at, required) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(need.id, need.room_id, need.title, need.notes, need.status, need.sort, need.created_at, need.updated_at, need.required)
    .run()
  await log(c, { action: 'need_created', subject: need.title, context: room.name, link: `/n/${need.id}` })
  return c.json({ need })
})

app.get('/needs/:id', async (c) => {
  const id = c.req.param('id')
  const need = await c.env.DB.prepare(`SELECT * FROM ${PLAN_NEEDS} n WHERE id = ?`).bind(id).first<{ room_id: string }>()
  if (!need) return c.json({ error: 'İhtiyaç bulunamadı' }, 404)
  const [room, items] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT id, name, icon FROM rooms WHERE id = ?').bind(need.room_id),
    // every candidate in this need, in this need's order; `covers` names the other needs it is in
    c.env.DB.prepare(
      `SELECT i.id, i.need_id, i.title, i.url, i.image_url, i.price, i.quantity, i.currency, i.store, i.notes,
         i.created_by, i.created_at, i.updated_at, i.status, i.base_status, m.sort AS sort,
         (SELECT COUNT(*) FROM posts p WHERE p.item_id = i.id) AS post_count,
         (SELECT json_group_array(o.title) FROM ${MEMBERSHIP} om JOIN needs o ON o.id = om.need_id
            WHERE om.item_id = i.id AND om.need_id != ?1) AS covers
       FROM ${MEMBERSHIP} m JOIN ${PLAN_ITEMS} i ON i.id = m.item_id
       WHERE m.need_id = ?1
       ORDER BY m.sort, i.created_at DESC`,
    ).bind(id),
  ])
  return c.json({
    need,
    room: room.results[0],
    items: (items.results as { covers?: unknown }[]).map(withCovers),
  })
})

/** Every need with how many candidates it has, for the needs list (grouped by room on the client). */
app.get('/needs', async (c) => {
  const [rooms, needs] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT id, name, icon, sort, created_at FROM rooms ORDER BY sort, created_at'),
    c.env.DB.prepare(
      `SELECT n.*,
         (SELECT COUNT(*) FROM ${MEMBERSHIP} m JOIN items i ON i.id = m.item_id
            WHERE m.need_id = n.id AND i.status != 'rejected') AS item_count
       FROM ${PLAN_NEEDS} n ORDER BY n.sort, n.created_at`,
    ),
  ])
  return c.json({ rooms: rooms.results, needs: needs.results })
})

app.patch('/needs/:id', async (c) => {
  const id = c.req.param('id')
  const b = await body(c)
  const old = await c.env.DB.prepare('SELECT title, notes, status FROM needs WHERE id = ?')
    .bind(id)
    .first<{ title: string; notes: string; status: string }>()
  if (!old) return c.json({ error: 'İhtiyaç bulunamadı' }, 404)
  const rawStatus = str(b.status, 20)
  const status = rawStatus && NEED_STATUSES.includes(rawStatus) ? rawStatus : undefined
  const title = str(b.title, 120) || undefined
  const notes = str(b.notes, 5000)
  const required = typeof b.required === 'boolean' || typeof b.required === 'number' ? (b.required ? 1 : 0) : undefined
  await patch(c.env.DB, 'needs', id, { title, notes, status, required, updated_at: now() })
  const subject = title ?? old.title
  const link = `/n/${id}`
  if (title && title !== old.title) await log(c, { action: 'renamed', subject, detail: old.title, context: 'need', link })
  if (status && status !== old.status) await log(c, { action: 'need_status', subject, detail: status, link })
  if (notes && notes !== old.notes) await log(c, { action: 'note_updated', subject, context: 'need', detail: notes, link })
  return c.json({ ok: true })
})

app.delete('/needs/:id', async (c) => {
  const id = c.req.param('id')
  const db = c.env.DB
  const need = await db.prepare('SELECT title FROM needs WHERE id = ?').bind(id).first<{ title: string }>()
  if (!need) return c.json({ ok: true })
  // candidates are not deleted with a need: they stay in their other needs, or move to "Diğer"
  await releaseItems(c, [id])
  const photos = await photosOf(c, 'SELECT id FROM items WHERE need_id = ?', id)
  await db.batch([
    db.prepare('DELETE FROM posts WHERE item_id IN (SELECT id FROM items WHERE need_id = ?)').bind(id),
    db.prepare('DELETE FROM plan_items WHERE item_id IN (SELECT id FROM items WHERE need_id = ?)').bind(id),
    db.prepare('DELETE FROM item_needs WHERE need_id = ?1 OR item_id IN (SELECT id FROM items WHERE need_id = ?1)').bind(id),
    db.prepare('DELETE FROM items WHERE need_id = ?').bind(id),
    db.prepare('DELETE FROM needs WHERE id = ?').bind(id),
  ])
  await prunePhotos(c, photos)
  await unlink(c, [`/n/${id}`])
  await log(c, { action: 'deleted', subject: need.title, context: 'need' })
  return c.json({ ok: true })
})

// ---------- items ----------

/** The stored photo list (JSON), falling back to the cover for rows from before photo lists. */
function parsePhotos(raw: string | null | undefined, cover: string): string[] {
  try {
    const list = JSON.parse(raw ?? '[]')
    if (Array.isArray(list) && list.length) return list.filter((u): u is string => typeof u === 'string')
  } catch {
    /* fall through */
  }
  return cover ? [cover] : []
}

/** Photo URLs from the body: uploaded photos or web images, cover first, at most 12. */
function photoList(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  return [...new Set(v.map(imageUrl).filter((u): u is string => !!u))].slice(0, 12)
}

/**
 * Adds a candidate to the given needs (it is listed under the first one), at the front of each list.
 * Returns null when a need does not exist.
 */
async function createItem(c: Context<Ctx>, needIds: string[], b: Record<string, unknown>) {
  const title = str(b.title, 200)
  if (!title) return { error: 'Başlık gerekli' as const }
  const ids = [...new Set(needIds)].slice(0, 100)
  if (!ids.length) return { error: 'En az bir ihtiyaç seç' as const }
  const known = (
    await c.env.DB.prepare(`SELECT id, title FROM needs WHERE id IN (${ids.map(() => '?').join(', ')})`)
      .bind(...ids)
      .all<{ id: string; title: string }>()
  ).results
  if (known.length !== ids.length) return { error: 'İhtiyaç bulunamadı' as const }
  const url = httpUrl(b.url) ?? ''
  const photos = photoList(b.photos) ?? (imageUrl(b.image_url) ? [imageUrl(b.image_url)!] : [])
  const t = now()
  const first = await c.env.DB.prepare(`SELECT ${frontOf(1)} AS s`).bind(ids[0]).first<{ s: number }>()
  const item = {
    id: newId(),
    need_id: ids[0],
    title,
    url,
    image_url: photos[0] ?? '',
    price: price(b.price) ?? null,
    quantity: quantity(b.quantity) ?? 1,
    currency: str(b.currency, 8) || 'TRY',
    store: str(b.store, 80) || (url ? new URL(url).hostname.replace(/^www\./, '') : ''),
    notes: str(b.notes, 5000) ?? '',
    status: 'candidate',
    created_by: actor(c, b),
    created_at: t,
    updated_at: t,
    sort: first?.s ?? 0,
    photos: JSON.stringify(photos),
  }
  const db = c.env.DB
  await db.batch([
    db.prepare(
      `INSERT INTO items (id, need_id, title, url, image_url, price, quantity, currency, store, notes, status, created_by, created_at, updated_at, sort, photos)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(...Object.values(item)),
    ...ids
      .slice(1)
      .map((n) =>
        db.prepare(`INSERT OR IGNORE INTO item_needs (item_id, need_id, sort) VALUES (?1, ?2, ${frontOf(2)})`).bind(item.id, n),
      ),
  ])
  const context = known.find((n) => n.id === ids[0])?.title ?? ''
  await log(c, { action: 'item_created', subject: item.title, context, link: `/i/${item.id}` })
  return { item: { ...item, photos } }
}

app.post('/needs/:id/items', async (c) => {
  const b = await body(c)
  const res = await createItem(c, [c.req.param('id')], b)
  if ('error' in res) return c.json({ error: res.error }, 400)
  return c.json({ item: res.item })
})

/** A new candidate in one or more needs (`need_ids`), e.g. added from the dashboard. */
app.post('/items', async (c) => {
  const b = await body(c)
  const ids = Array.isArray(b.need_ids) ? b.need_ids.filter((v): v is string => typeof v === 'string') : []
  const res = await createItem(c, ids, b)
  if ('error' in res) return c.json({ error: res.error }, 400)
  return c.json({ item: res.item })
})

app.get('/items', async (c) => {
  const { results } = await c.env.DB.prepare(
    `${LIST_ITEM_SELECT}
     ORDER BY i.created_at DESC`,
  ).all<{ covers?: unknown }>()
  return c.json({ items: results.map(withCovers) })
})

app.get('/items/:id', async (c) => {
  const id = c.req.param('id')
  const row = await c.env.DB.prepare(
    `SELECT i.*, (SELECT photos FROM items WHERE id = i.id) AS photos FROM ${PLAN_ITEMS} i WHERE id = ?`,
  )
    .bind(id)
    .first<{ need_id: string; photos: string; image_url: string }>()
  if (!row) return c.json({ error: 'Aday bulunamadı' }, 404)
  const item = { ...row, photos: parsePhotos(row.photos, row.image_url) }
  const need = await c.env.DB.prepare('SELECT id, title, room_id FROM needs WHERE id = ?')
    .bind(item.need_id)
    .first<{ room_id: string }>()
  const [room, posts, siblings, plans, needsIn] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT id, name, icon FROM rooms WHERE id = ?').bind(need?.room_id ?? ''),
    c.env.DB.prepare('SELECT * FROM posts WHERE item_id = ? ORDER BY created_at').bind(id),
    // the need's candidates (in its manual order) for previous/next navigation; the client re-sorts if needed
    c.env.DB.prepare(
      `SELECT i.id, i.title, i.image_url, i.price, i.quantity, i.status, m.sort AS sort, i.created_at
       FROM ${MEMBERSHIP} m JOIN ${PLAN_ITEMS} i ON i.id = m.item_id
       WHERE m.need_id = ? ORDER BY m.sort, i.created_at DESC`,
    ).bind(item.need_id),
    c.env.DB.prepare('SELECT plan_id FROM plan_items WHERE item_id = ?').bind(id),
    // every need it is in, the one it is listed under first
    c.env.DB.prepare(
      `SELECT n.id, n.title, r.id AS room_id, r.name AS room_name FROM ${MEMBERSHIP} m
       JOIN needs n ON n.id = m.need_id JOIN rooms r ON r.id = n.room_id
       WHERE m.item_id = ?1 ORDER BY n.id = ?2 DESC, r.sort, r.created_at, n.sort, n.created_at`,
    ).bind(id, item.need_id),
  ])
  return c.json({
    item,
    need,
    room: room.results[0],
    posts: posts.results,
    siblings: siblings.results,
    plan_ids: (plans.results as { plan_id: string }[]).map((p) => p.plan_id),
    needs: needsIn.results,
  })
})

/**
 * Puts a candidate in exactly the given needs (all equals). Leaving the need it is listed under moves
 * it to another one of them; leaving every need moves it to "Diğer" instead of deleting it.
 */
app.put('/items/:id/needs', async (c) => {
  const id = c.req.param('id')
  const b = await body(c)
  if (!Array.isArray(b.need_ids)) return c.json({ error: 'Geçersiz ihtiyaçlar' }, 400)
  const item = await c.env.DB.prepare('SELECT need_id FROM items WHERE id = ?').bind(id).first<{ need_id: string }>()
  if (!item) return c.json({ error: 'Aday bulunamadı' }, 404)
  const asked = [...new Set(b.need_ids.filter((v): v is string => typeof v === 'string'))].slice(0, 100)
  const known = asked.length
    ? (
        await c.env.DB.prepare(`SELECT id FROM needs WHERE id IN (${asked.map(() => '?').join(', ')})`)
          .bind(...asked)
          .all<{ id: string }>()
      ).results.map((r) => r.id)
    : []
  const ids = asked.filter((n) => known.includes(n))
  if (!ids.length) ids.push(await otherNeed(c))
  const primary = ids.includes(item.need_id) ? item.need_id : ids[0]
  const extras = ids.filter((n) => n !== primary)
  const { results: before } = await c.env.DB.prepare(`SELECT need_id FROM ${MEMBERSHIP} m WHERE item_id = ?`)
    .bind(id)
    .all<{ need_id: string }>()
  const db = c.env.DB
  await db.batch([
    // listed under another need now: keep its place there if it was already in it
    ...(primary !== item.need_id
      ? [
          db.prepare(
            `UPDATE items SET need_id = ?2,
               sort = COALESCE((SELECT sort FROM item_needs WHERE item_id = ?1 AND need_id = ?2), ${frontOf(2)})
             WHERE id = ?1`,
          ).bind(id, primary),
        ]
      : []),
    db.prepare(
      `DELETE FROM item_needs WHERE item_id = ? ${extras.length ? `AND need_id NOT IN (${extras.map(() => '?').join(', ')})` : ''}`,
    ).bind(id, ...extras),
    ...extras.map((n) =>
      db.prepare(`INSERT OR IGNORE INTO item_needs (item_id, need_id, sort) VALUES (?1, ?2, ${frontOf(2)})`).bind(id, n),
    ),
  ])
  // a bought candidate completes the needs it is now in, and no longer the ones it left
  for (const n of new Set([...before.map((r) => r.need_id), ...ids])) await syncNeedStatus(c, n)
  return c.json({ ok: true })
})

app.patch('/items/:id', async (c) => {
  const id = c.req.param('id')
  const b = await body(c)
  const old = await c.env.DB.prepare(
    `SELECT i.title, i.status, i.image_url, i.need_id, n.title AS need_title,
       (SELECT status FROM items WHERE id = i.id) AS stored_status,
       (SELECT photos FROM items WHERE id = i.id) AS photos
     FROM ${PLAN_ITEMS} i LEFT JOIN needs n ON n.id = i.need_id WHERE i.id = ?`,
  )
    .bind(id)
    .first<{
      title: string
      status: string
      image_url: string
      need_id: string
      need_title: string | null
      stored_status: string
      photos: string
    }>()
  if (!old) return c.json({ error: 'Aday bulunamadı' }, 404)
  const rawStatus = str(b.status, 20)
  // "chosen" comes from being in a plan and cannot be set by hand
  const status = rawStatus && MANUAL_ITEM_STATUSES.includes(rawStatus) ? rawStatus : undefined
  // a rejected candidate leaves every plan
  if (status === 'rejected') await c.env.DB.prepare('DELETE FROM plan_items WHERE item_id = ?').bind(id).run()
  // photos: the whole list (cover first); an image_url alone (older clients) replaces the cover
  const oldPhotos = parsePhotos(old.photos, old.image_url)
  const single = imageUrl(b.image_url)
  const photos =
    photoList(b.photos) ??
    (single !== undefined ? [...(single ? [single] : []), ...oldPhotos.filter((u) => u !== old.image_url)] : undefined)
  await patch(c.env.DB, 'items', id, {
    title: str(b.title, 200) || undefined,
    url: httpUrl(b.url),
    image_url: photos ? (photos[0] ?? '') : undefined,
    photos: photos ? JSON.stringify(photos) : undefined,
    price: price(b.price),
    quantity: quantity(b.quantity),
    store: str(b.store, 80),
    notes: str(b.notes, 5000),
    status,
    updated_at: now(),
  })
  // replaced or removed uploaded photos are no longer needed
  if (photos) await prunePhotos(c, oldPhotos.filter((u) => !photos.includes(u)))
  if (status && status !== old.stored_status) {
    const subject = str(b.title, 200) || old.title
    await log(c, { action: 'item_status', subject, context: old.need_title ?? '', detail: status, link: `/i/${id}` })
    await syncCoveredNeeds(c, id, old.need_id)
  }
  return c.json({ ok: true })
})

app.delete('/items/:id', async (c) => {
  const id = c.req.param('id')
  const item = await c.env.DB.prepare('SELECT title, need_id FROM items WHERE id = ?')
    .bind(id)
    .first<{ title: string; need_id: string }>()
  if (!item) return c.json({ ok: true })
  const photos = await photosOf(c, 'SELECT ?', id)
  const { results: coveredRows } = await c.env.DB.prepare('SELECT need_id FROM item_needs WHERE item_id = ?')
    .bind(id)
    .all<{ need_id: string }>()
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM posts WHERE item_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM plan_items WHERE item_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM item_needs WHERE item_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM items WHERE id = ?').bind(id),
  ])
  await prunePhotos(c, photos)
  await unlink(c, [`/i/${id}`])
  await log(c, { action: 'deleted', subject: item.title, context: 'item' })
  for (const n of new Set([item.need_id, ...coveredRows.map((r) => r.need_id)])) await syncNeedStatus(c, n)
  return c.json({ ok: true })
})

// ---------- feed posts ----------

app.post('/items/:id/posts', async (c) => {
  const itemId = c.req.param('id')
  const b = await body(c)
  const text = str(b.body, 5000) ?? ''
  const photo = imageUrl(b.image_url) ?? ''
  if (!text && !photo) return c.json({ error: 'Boş yorum' }, 400)
  const item = await c.env.DB.prepare('SELECT id, title FROM items WHERE id = ?').bind(itemId).first<{ title: string }>()
  if (!item) return c.json({ error: 'Aday bulunamadı' }, 404)

  const link = firstUrl(text)
  const preview = link ? await fetchPreview(link).catch(() => null) : null
  const post = {
    id: newId(),
    item_id: itemId,
    author: actor(c, b),
    body: text,
    link_url: link ?? '',
    link_title: preview?.title ?? '',
    link_image: preview?.image ?? '',
    created_at: now(),
    image_url: photo,
  }
  await c.env.DB.prepare(
    `INSERT INTO posts (id, item_id, author, body, link_url, link_title, link_image, created_at, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(...Object.values(post))
    .run()
  await log(c, {
    action: 'post_created',
    subject: item.title,
    detail: text || 'Fotoğraf paylaştı',
    link: `/i/${itemId}`,
    actor: post.author,
  })
  return c.json({ post })
})

app.delete('/posts/:id', async (c) => {
  const id = c.req.param('id')
  const post = await c.env.DB.prepare('SELECT image_url FROM posts WHERE id = ?').bind(id).first<{ image_url: string }>()
  await c.env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(id).run()
  if (post?.image_url) await prunePhotos(c, [post.image_url])
  return c.json({ ok: true })
})

// ---------- photos ----------

const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png']
const MAX_IMAGE_BYTES = 1_500_000

app.post('/images', async (c) => {
  const mime = (c.req.header('content-type') ?? '').split(';')[0].trim()
  if (!IMAGE_TYPES.includes(mime)) return c.json({ error: 'Desteklenmeyen dosya türü' }, 415)
  const data = await c.req.arrayBuffer()
  if (data.byteLength === 0) return c.json({ error: 'Boş dosya' }, 400)
  if (data.byteLength > MAX_IMAGE_BYTES) return c.json({ error: 'Fotoğraf çok büyük' }, 413)
  const id = newId()
  await c.env.DB.prepare('INSERT INTO images (id, mime, size, data, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, mime, data.byteLength, data, actor(c), now())
    .run()
  // cleanup: drop day-old uploads that never got attached (e.g. a photo removed before posting)
  await c.env.DB.prepare(
    `DELETE FROM images WHERE created_at < ?
       AND NOT EXISTS (SELECT 1 FROM items WHERE image_url = '/api/images/' || images.id)
       AND NOT EXISTS (SELECT 1 FROM posts WHERE image_url = '/api/images/' || images.id)`,
  )
    .bind(now() - 86_400_000)
    .run()
    .catch((err) => console.error('stale photo cleanup failed', err))
  return c.json({ url: `/api/images/${id}` })
})

app.get('/images/:id', async (c) => {
  const row = await c.env.DB.prepare('SELECT mime, data FROM images WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ mime: string; data: ArrayBuffer | number[] }>()
  if (!row) return c.json({ error: 'Fotoğraf bulunamadı' }, 404)
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data)
  return new Response(bytes, {
    headers: {
      'content-type': row.mime,
      // ids are never reused, so the browser can keep the file forever
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })
})

// ---------- link preview ----------

app.post('/preview', async (c) => {
  const b = await body(c)
  const url = httpUrl(b.url)
  if (!url) return c.json({ error: 'Geçersiz link' }, 400)
  try {
    return c.json({ preview: await fetchPreview(url) })
  } catch (err) {
    console.warn('preview failed', { url, error: String(err) })
    return c.json({ preview: { url, title: '', image: '', price: null, currency: '', store: new URL(url).hostname.replace(/^www\./, '') } })
  }
})

app.notFound((c) => c.json({ error: 'Not found' }, 404))
app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'Sunucu hatası' }, 500)
})

export default app
