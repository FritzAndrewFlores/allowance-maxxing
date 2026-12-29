export const MANILA_TZ = 'Asia/Manila'

const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const pesoCompactFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const manilaYmdFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MANILA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const displayDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TZ,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TZ,
  month: 'short',
  day: 'numeric',
})

export const monthYearFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TZ,
  month: 'long',
  year: 'numeric',
})

export const shortMonthYearFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: MANILA_TZ,
  month: 'short',
  year: 'numeric',
})

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function diffDaysYMD(fromYMD: string, toYMD: string): number {
  const [fy, fm, fd] = fromYMD.split('-').map(Number)
  const [ty, tm, td] = toYMD.split('-').map(Number)
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) /
      (1000 * 60 * 60 * 24),
  )
}

export function addDaysToYMD(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0))
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

export function formatPeso(amount: number, compact = false): string {
  const safe = Number.isFinite(amount) ? amount : 0
  return (compact ? pesoCompactFormatter : pesoFormatter).format(safe)
}

/**
 * Returns today's date string in YYYY-MM-DD format in Asia/Manila timezone.
 */
export function getManilaToday(): string {
  return formatDateToManilaYMD(new Date())
}

export function formatDateToManilaYMD(date: Date): string {
  const parts = manilaYmdFormatter.formatToParts(date)
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

/**
 * Formats YYYY-MM-DD into a human-readable date like "Nov 23, 2026".
 */
export function formatDisplayDate(ymd: string): string {
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  return displayDateFormatter.format(dt)
}

export function formatShortDate(ymd: string): string {
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  return shortDateFormatter.format(dt)
}

export function getManilaNowISO(): string {
  return new Date().toISOString()
}
