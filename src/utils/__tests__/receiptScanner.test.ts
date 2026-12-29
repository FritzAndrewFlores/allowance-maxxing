import { describe, expect, it } from 'vitest'
import { parseReceiptScanResponse } from '../receiptScanner'

describe('parseReceiptScanResponse', () => {
  const today = '2026-12-28'

  it('parses a GCash Express Send expense screenshot cleanly', () => {
    const raw = JSON.stringify({
      isReceipt: true,
      sourceApp: 'GCash',
      type: 'expense',
      amount: 350.5,
      feeIncluded: 15,
      wallet: 'ewallet',
      category: 'Food & Drinks',
      date: '2026-12-27',
      merchant: 'Juan Dela Cruz',
      note: 'GCash to Juan Dela Cruz (dinner split)',
      referenceNo: '901234567890',
      confidence: 'high',
    })

    const res = parseReceiptScanResponse(raw, today)
    expect(res.sourceApp).toBe('GCash')
    expect(res.confidence).toBe('high')
    expect(res.feeIncluded).toBe(15)
    expect(res.referenceNo).toBe('901234567890')
    expect(res.draft).toEqual({
      type: 'expense',
      amount: 350.5,
      category: 'Food & Drinks',
      note: 'GCash to Juan Dela Cruz (dinner split)',
      date: '2026-12-27',
      wallet: 'ewallet',
      source: 'manual',
    })
  })

  it('parses a GCash Receive Money income screenshot and strips markdown fences', () => {
    const raw = [
      '```json',
      JSON.stringify({
        isReceipt: true,
        sourceApp: 'GCash',
        type: 'income',
        amount: '₱1,500.00',
        wallet: 'ewallet',
        category: 'Allowance',
        date: '2026-12-28',
        merchant: 'Mama',
        note: 'Received from Mama',
        confidence: 'high',
      }),
      '```',
    ].join('\n')

    const res = parseReceiptScanResponse(raw, today)
    expect(res.draft.type).toBe('income')
    expect(res.draft.amount).toBe(1500)
    expect(res.draft.wallet).toBe('ewallet')
    expect(res.draft.category).toBe('Cash / Baon')
  })

  it('parses a Cash In transfer between Cash and E-Wallet', () => {
    const raw = JSON.stringify({
      isReceipt: true,
      sourceApp: 'Maya',
      type: 'transfer',
      amount: 1000,
      wallet: 'cash',
      toWallet: 'ewallet',
      category: 'Transfer',
      date: '2026-12-28',
      note: '7-Eleven Maya Cash In',
      confidence: 'medium',
    })

    const res = parseReceiptScanResponse(raw, today)
    expect(res.draft).toEqual({
      type: 'transfer',
      amount: 1000,
      category: 'Wallet Transfer',
      note: '7-Eleven Maya Cash In',
      date: '2026-12-28',
      wallet: 'cash',
      toWallet: 'ewallet',
      source: 'transfer',
    })
  })

  it('falls back to today on invalid dates and maps unknown categories to Other', () => {
    const raw = JSON.stringify({
      isReceipt: true,
      sourceApp: 'Paper Receipt',
      type: 'expense',
      amount: 189,
      wallet: 'cash',
      category: 'Random Unlisted Stuff',
      date: '2026-02-31',
      merchant: 'Local Sari-Sari Store',
      confidence: 'low',
    })

    const res = parseReceiptScanResponse(raw, today)
    expect(res.draft.date).toBe(today)
    expect(res.draft.category).toBe('Other')
    expect(res.draft.wallet).toBe('cash')
    expect(res.draft.note).toBe('Local Sari-Sari Store')
  })

  it('rejects non-receipt images with a clear error message', () => {
    const raw = JSON.stringify({
      isReceipt: false,
      error: 'This looks like a selfie, not a payment receipt.',
    })
    expect(() => parseReceiptScanResponse(raw, today)).toThrow(
      'This looks like a selfie, not a payment receipt.',
    )
  })

  it('rejects zero or missing amounts', () => {
    const raw = JSON.stringify({
      isReceipt: true,
      sourceApp: 'GCash',
      type: 'expense',
      amount: 0,
    })
    expect(() => parseReceiptScanResponse(raw, today)).toThrow(
      /valid transaction amount/i,
    )
  })

  it('extracts foreign currency codes and symbols for auto-conversion', () => {
    const raw = JSON.stringify({
      isReceipt: true,
      sourceApp: 'OpenAI',
      currency: '$',
      type: 'expense',
      amount: '$20.00',
      wallet: 'ewallet',
      category: 'Subscriptions',
      date: '2026-12-28',
      merchant: 'OpenAI',
      note: 'ChatGPT Plus',
      confidence: 'high',
    })

    const res = parseReceiptScanResponse(raw, today)
    expect(res.originalCurrency).toBe('USD')
    expect(res.draft.amount).toBe(20)
    expect(res.draft.category).toBe('Subscriptions')
  })
})
