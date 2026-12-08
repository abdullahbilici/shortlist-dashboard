export type Preview = {
  url: string
  title: string
  image: string
  price: number | null
  currency: string
  store: string
}

const URL_RE = /https?:\/\/[^\s<>"']+/i

export function firstUrl(text: string): string | null {
  const m = text.match(URL_RE)
  if (!m) return null
  return m[0].replace(/[),.;!?]+$/, '')
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function meta(html: string, keys: string[]): string {
  for (const key of keys) {
    const tagRe = new RegExp(`<meta[^>]+(?:property|name|itemprop)\\s*=\\s*["']${escapeRe(key)}["'][^>]*>`, 'i')
    const tag = html.match(tagRe)?.[0]
    const content = tag?.match(/content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i)
    const value = content?.[1] ?? content?.[2]
    if (value && value.trim()) return decodeEntities(value.trim())
  }
  return ''
}

/** Parses prices written as "12.499,90", "12,499.90", "12499" or "1.299 TL". */
export function parsePrice(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  let s = raw.replace(/[^\d.,]/g, '')
  if (!s) return null
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? '.' : ','
    const thou = dec === '.' ? ',' : '.'
    s = s.split(thou).join('').replace(dec, '.')
  } else {
    const sep = lastDot >= 0 ? '.' : lastComma >= 0 ? ',' : ''
    if (sep) {
      const parts = s.split(sep)
      const tail = parts[parts.length - 1]
      // a single separator followed by 1-2 digits is a decimal point, otherwise a thousands separator
      s = parts.length === 2 && tail.length <= 2 ? parts.join('.') : parts.join('')
    }
  }
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Some stores serve huge og:images; swap in a lighter size when the CDN offers one. */
function smallerImage(url: string): string {
  if (url.includes('image-ikea.mncdn.com/')) return url.replace('/2000_2000/', '/500_500/')
  return url
}

const BROWSER_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml',
  'accept-language': 'tr-TR,tr;q=0.9,en;q=0.8',
}

/**
 * Follows redirects by hand and carries cookies between hops. Some stores answer the first
 * request with "set this cookie and come back to the same URL"; fetch's built-in redirect
 * handling drops those cookies and loops forever.
 */
async function fetchWithCookies(url: string, signal: AbortSignal): Promise<{ res: Response; finalUrl: string }> {
  const jar = new Map<string, string>()
  let current = url
  for (let hop = 0; hop < 8; hop++) {
    const headers: Record<string, string> = { ...BROWSER_HEADERS }
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(current, { redirect: 'manual', signal, headers })
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';')[0]
      const eq = pair.indexOf('=')
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).toString()
      continue
    }
    return { res, finalUrl: current }
  }
  throw new Error('Too many redirects')
}

export async function fetchPreview(url: string): Promise<Preview> {
  const { res, finalUrl } = await fetchWithCookies(url, AbortSignal.timeout(8000))
  const store = new URL(finalUrl).hostname.replace(/^www\./, '')
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok || !type.includes('html')) {
    console.warn('preview fetch rejected', { store, status: res.status, type })
    return { url, title: '', image: '', price: null, currency: '', store }
  }

  const html = (await res.text()).slice(0, 800_000)
  if (!/og:title/i.test(html)) {
    console.warn('preview page has no metadata', { store, status: res.status, length: html.length, head: html.slice(0, 300) })
  }

  const title =
    meta(html, ['og:title', 'twitter:title']) ||
    decodeEntities(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? '')

  let image = meta(html, ['og:image', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'])
  if (image) {
    try {
      image = smallerImage(new URL(image, finalUrl).toString())
    } catch {
      image = ''
    }
  }

  let priceRaw: string | null =
    meta(html, ['product:price:amount', 'og:price:amount', 'price']) || null
  if (!priceRaw) priceRaw = html.match(/"price"\s*:\s*"?(\d[\d.,]*)/i)?.[1] ?? null
  const currency =
    meta(html, ['product:price:currency', 'og:price:currency', 'priceCurrency']) ||
    html.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/)?.[1] ||
    ''

  return { url, title: title.slice(0, 200), image, price: parsePrice(priceRaw), currency: currency.toUpperCase(), store }
}
