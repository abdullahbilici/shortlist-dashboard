export function formatPrice(value: number | null | undefined, currency = 'TRY'): string {
  if (value === null || value === undefined) return ''
  try {
    return new Intl.NumberFormat('tr-TR', {
      style: 'currency',
      currency: currency || 'TRY',
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value)
  } catch {
    return `${value.toLocaleString('tr-TR')} ${currency}`
  }
}

const rtf = new Intl.RelativeTimeFormat('tr', { numeric: 'auto' })

export function timeAgo(ts: number): string {
  const diff = (ts - Date.now()) / 1000
  const abs = Math.abs(diff)
  if (abs < 60) return 'şimdi'
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour')
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day')
  return new Date(ts).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** What a candidate costs in total (unit price times quantity), or null without a price. */
export function lineTotal(item: { price: number | null; quantity?: number }): number | null {
  if (item.price == null) return null
  return item.price * Math.max(1, item.quantity ?? 1)
}
