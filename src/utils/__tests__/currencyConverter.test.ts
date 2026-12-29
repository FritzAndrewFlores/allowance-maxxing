import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  convertToPhp,
  formatForeignAmount,
  normalizeCurrencyCode,
} from '../currencyConverter'

describe('normalizeCurrencyCode', () => {
  it('maps currency symbols and names to ISO codes', () => {
    expect(normalizeCurrencyCode('$')).toBe('USD')
    expect(normalizeCurrencyCode('US$')).toBe('USD')
    expect(normalizeCurrencyCode('€')).toBe('EUR')
    expect(normalizeCurrencyCode('¥')).toBe('JPY')
    expect(normalizeCurrencyCode('₩')).toBe('KRW')
    expect(normalizeCurrencyCode('S$')).toBe('SGD')
    expect(normalizeCurrencyCode('₱')).toBe('PHP')
    expect(normalizeCurrencyCode('usd')).toBe('USD')
  })

  it('defaults missing or invalid values to PHP', () => {
    expect(normalizeCurrencyCode(undefined)).toBe('PHP')
    expect(normalizeCurrencyCode('')).toBe('PHP')
    expect(normalizeCurrencyCode('unknown-currency')).toBe('PHP')
  })
})

describe('formatForeignAmount', () => {
  it('formats decimal and zero-decimal currencies cleanly', () => {
    expect(formatForeignAmount(19.99, 'USD')).toBe('$19.99 USD')
    expect(formatForeignAmount(2500, 'JPY')).toBe('¥2,500 JPY')
    expect(formatForeignAmount(12.5, 'EUR')).toBe('€12.50 EUR')
  })
})

describe('convertToPhp', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns PHP amounts unchanged without network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const res = await convertToPhp(450.25, 'PHP')
    expect(res).toEqual({
      originalAmount: 450.25,
      currency: 'PHP',
      phpAmount: 450.25,
      rateToPhp: 1,
      source: 'live',
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('converts USD to PHP using live FX API rates', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        result: 'success',
        rates: { PHP: 1, USD: 0.0172413793 }, // 1 USD = 58.00 PHP
      }),
    } as Response)

    const res = await convertToPhp(10, 'USD')
    expect(res.currency).toBe('USD')
    expect(res.originalAmount).toBe(10)
    expect(res.phpAmount).toBe(580)
    expect(res.rateToPhp).toBeCloseTo(58, 2)
    expect(res.source).toBe('live')
  })

  it('falls back to built-in rates when live FX APIs fail', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))

    const res = await convertToPhp(1000, 'JPY')
    expect(res.currency).toBe('JPY')
    expect(res.phpAmount).toBe(380)
    expect(res.source).toBe('fallback')
  })
})
