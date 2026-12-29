const FX_CACHE_KEY = 'am_fx_rates_php_v1'
const FX_CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours

/**
 * Fallback approximate PHP per 1 unit of foreign currency, used only if
 * live FX APIs are unreachable and no cached rates exist.
 */
export const FALLBACK_PHP_PER_UNIT: Record<string, number> = {
  PHP: 1,
  USD: 58.0,
  EUR: 62.5,
  GBP: 73.5,
  JPY: 0.38,
  KRW: 0.041,
  SGD: 43.2,
  HKD: 7.45,
  AUD: 37.5,
  CAD: 41.2,
  CNY: 8.0,
  TWD: 1.78,
  THB: 1.68,
  MYR: 13.0,
  VND: 0.0023,
  IDR: 0.0036,
  AED: 15.8,
  SAR: 15.45,
  INR: 0.69,
  CHF: 65.5,
  NZD: 34.0,
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  PHP: '₱',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: '¥',
  KRW: '₩',
  SGD: 'S$',
  HKD: 'HK$',
  AUD: 'A$',
  CAD: 'C$',
  TWD: 'NT$',
  THB: '฿',
  MYR: 'RM',
  VND: '₫',
  IDR: 'Rp',
  INR: '₹',
}

const SYMBOL_OR_NAME_TO_CODE: Record<string, string> = {
  '₱': 'PHP',
  PESO: 'PHP',
  PESOS: 'PHP',
  PHP: 'PHP',
  '$': 'USD',
  US$: 'USD',
  USD: 'USD',
  DOLLAR: 'USD',
  DOLLARS: 'USD',
  '€': 'EUR',
  EUR: 'EUR',
  EURO: 'EUR',
  '£': 'GBP',
  GBP: 'GBP',
  POUND: 'GBP',
  '¥': 'JPY',
  'JP¥': 'JPY',
  JPY: 'JPY',
  YEN: 'JPY',
  'CN¥': 'CNY',
  RMB: 'CNY',
  CNY: 'CNY',
  YUAN: 'CNY',
  '₩': 'KRW',
  KRW: 'KRW',
  WON: 'KRW',
  S$: 'SGD',
  SGD: 'SGD',
  HK$: 'HKD',
  HKD: 'HKD',
  A$: 'AUD',
  AU$: 'AUD',
  AUD: 'AUD',
  C$: 'CAD',
  CA$: 'CAD',
  CAD: 'CAD',
  NT$: 'TWD',
  TWD: 'TWD',
  '฿': 'THB',
  THB: 'THB',
  BAHT: 'THB',
  RM: 'MYR',
  MYR: 'MYR',
  '₫': 'VND',
  VND: 'VND',
  RP: 'IDR',
  IDR: 'IDR',
  AED: 'AED',
  SAR: 'SAR',
  '₹': 'INR',
  INR: 'INR',
  CHF: 'CHF',
  NZ$: 'NZD',
  NZD: 'NZD',
}

export type FxRateSource = 'live' | 'cached' | 'fallback'

export interface CurrencyConversionResult {
  originalAmount: number
  currency: string
  phpAmount: number
  rateToPhp: number
  source: FxRateSource
}

interface CachedFxPayload {
  fetchedAt: number
  /** Units of foreign currency per 1 PHP (same convention as open.er-api.com/v6/latest/PHP) */
  ratesPerPhp: Record<string, number>
}

export function normalizeCurrencyCode(raw: unknown): string {
  if (typeof raw !== 'string') return 'PHP'
  const cleaned = raw.trim().toUpperCase()
  if (!cleaned) return 'PHP'
  if (SYMBOL_OR_NAME_TO_CODE[cleaned]) {
    return SYMBOL_OR_NAME_TO_CODE[cleaned]
  }
  if (/^[A-Z]{3}$/.test(cleaned)) {
    return cleaned
  }
  return 'PHP'
}

export function formatForeignAmount(amount: number, currency: string): string {
  const code = normalizeCurrencyCode(currency)
  const symbol = CURRENCY_SYMBOLS[code]
  const isZeroDecimal = code === 'JPY' || code === 'KRW' || code === 'VND' || code === 'IDR'
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: isZeroDecimal ? 0 : 2,
    maximumFractionDigits: isZeroDecimal ? 0 : 2,
  })
  if (symbol) {
    return `${symbol}${formatted} ${code}`
  }
  return `${formatted} ${code}`
}

function readCachedRates(): CachedFxPayload | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(FX_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CachedFxPayload>
    if (
      typeof parsed.fetchedAt === 'number' &&
      parsed.ratesPerPhp &&
      typeof parsed.ratesPerPhp === 'object'
    ) {
      return {
        fetchedAt: parsed.fetchedAt,
        ratesPerPhp: parsed.ratesPerPhp,
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return null
}

function writeCachedRates(ratesPerPhp: Record<string, number>): void {
  try {
    if (typeof localStorage === 'undefined') return
    const payload: CachedFxPayload = {
      fetchedAt: Date.now(),
      ratesPerPhp,
    }
    localStorage.setItem(FX_CACHE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchLiveRatesPerPhp(
  signal?: AbortSignal,
): Promise<Record<string, number> | null> {
  // Primary: open.er-api.com (free, no key, supports PHP + 160+ currencies)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/PHP', {
      signal,
    })
    if (res.ok) {
      const data = (await res.json()) as {
        result?: string
        rates?: Record<string, number>
      }
      if (data.rates && typeof data.rates === 'object' && data.rates.USD) {
        return data.rates
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
  }

  // Secondary fallback: Frankfurter API (ECB rates)
  try {
    const res = await fetch('https://api.frankfurter.app/latest?from=PHP', {
      signal,
    })
    if (res.ok) {
      const data = (await res.json()) as {
        rates?: Record<string, number>
      }
      if (data.rates && typeof data.rates === 'object' && data.rates.USD) {
        return { PHP: 1, ...data.rates }
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
  }

  return null
}

function roundPhp(value: number): number {
  return Math.round(value * 100) / 100
}

export async function convertToPhp(
  amount: number,
  currencyRaw: string,
  options?: { signal?: AbortSignal },
): Promise<CurrencyConversionResult> {
  const currency = normalizeCurrencyCode(currencyRaw)
  const originalAmount = roundPhp(amount)

  if (currency === 'PHP') {
    return {
      originalAmount,
      currency: 'PHP',
      phpAmount: originalAmount,
      rateToPhp: 1,
      source: 'live',
    }
  }

  // 1. Check fresh localStorage cache first (avoids extra latency on repeated scans)
  const cached = readCachedRates()
  if (
    cached &&
    Date.now() - cached.fetchedAt < FX_CACHE_TTL_MS &&
    cached.ratesPerPhp[currency] &&
    cached.ratesPerPhp[currency] > 0
  ) {
    const rateToPhp = 1 / cached.ratesPerPhp[currency]
    return {
      originalAmount,
      currency,
      phpAmount: roundPhp(originalAmount * rateToPhp),
      rateToPhp,
      source: 'cached',
    }
  }

  // 2. Fetch live FX rates
  const liveRates = await fetchLiveRatesPerPhp(options?.signal)
  if (liveRates) {
    writeCachedRates(liveRates)
    const perPhp = liveRates[currency]
    if (typeof perPhp === 'number' && Number.isFinite(perPhp) && perPhp > 0) {
      const rateToPhp = 1 / perPhp
      return {
        originalAmount,
        currency,
        phpAmount: roundPhp(originalAmount * rateToPhp),
        rateToPhp,
        source: 'live',
      }
    }
  }

  // 3. Stale cache if live fetch failed
  if (
    cached &&
    cached.ratesPerPhp[currency] &&
    cached.ratesPerPhp[currency] > 0
  ) {
    const rateToPhp = 1 / cached.ratesPerPhp[currency]
    return {
      originalAmount,
      currency,
      phpAmount: roundPhp(originalAmount * rateToPhp),
      rateToPhp,
      source: 'cached',
    }
  }

  // 4. Built-in fallback table
  const fallbackRate = FALLBACK_PHP_PER_UNIT[currency]
  if (fallbackRate) {
    return {
      originalAmount,
      currency,
      phpAmount: roundPhp(originalAmount * fallbackRate),
      rateToPhp: fallbackRate,
      source: 'fallback',
    }
  }

  // Unknown currency with no rate available: keep amount as-is at 1:1
  return {
    originalAmount,
    currency,
    phpAmount: originalAmount,
    rateToPhp: 1,
    source: 'fallback',
  }
}
