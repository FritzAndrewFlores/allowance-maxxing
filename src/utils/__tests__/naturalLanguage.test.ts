import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../types'
import {
  buildPersonalLedgerModel,
  parseNaturalQuickLog,
  parsedQuickLogToInput,
} from '../naturalLanguage'

const TODAY = '2026-12-14'

function makeTx(partial: Partial<Transaction> & { id: string }): Transaction {
  return {
    type: 'expense',
    amount: 100,
    category: 'Other',
    note: '',
    date: TODAY,
    wallet: 'cash',
    source: 'manual',
    createdAt: '2026-12-14T00:00:00Z',
    updatedAt: '2026-12-14T00:00:00Z',
    ...partial,
  }
}

describe('parseNaturalQuickLog', () => {
  it('parses basic Philippine expense with e-wallet and merchant note', () => {
    const res = parseNaturalQuickLog('150 jollibee gcash', { today: TODAY })
    expect(res.type).toBe('expense')
    expect(res.amount).toBe(150)
    expect(res.category).toBe('Food & Drinks')
    expect(res.wallet).toBe('ewallet')
    expect(res.walletExplicit).toBe(true)
    expect(res.date).toBe(TODAY)
    expect(res.note).toBe('Jollibee')
  })

  it('parses Taglish transport expense with cash wallet and kahapon date', () => {
    const res = parseNaturalQuickLog('gumastos ng 85 sa angkas cash kahapon', {
      today: TODAY,
    })
    expect(res.type).toBe('expense')
    expect(res.amount).toBe(85)
    expect(res.category).toBe('Transport')
    expect(res.wallet).toBe('cash')
    expect(res.date).toBe('2026-12-13')
    expect(res.dateExplicit).toBe(true)
    expect(res.note).toBe('Angkas')
  })

  it('supports k-shorthand, currency symbols, and inline arithmetic', () => {
    const kRes = parseNaturalQuickLog('1.5k shopee maya', { today: TODAY })
    expect(kRes.amount).toBe(1500)
    expect(kRes.category).toBe('Shopping')
    expect(kRes.wallet).toBe('ewallet')

    const mathRes = parseNaturalQuickLog('50+25 kape', { today: TODAY })
    expect(mathRes.amount).toBe(75)
    expect(mathRes.category).toBe('Food & Drinks')

    const pesoRes = parseNaturalQuickLog('₱250.50 grabfood', { today: TODAY })
    expect(pesoRes.amount).toBe(250.5)
    expect(pesoRes.category).toBe('Food & Drinks')
  })

  it('detects income from Taglish/English cues and explicit + sign', () => {
    const baon = parseNaturalQuickLog('received 500 balon mama', {
      today: TODAY,
    })
    expect(baon.type).toBe('income')
    expect(baon.amount).toBe(500)
    expect(baon.category).toBe('Cash / Baon')
    expect(baon.note).toBe('Balon mama')

    const freelance = parseNaturalQuickLog('+1200 freelance client gcash', {
      today: TODAY,
    })
    expect(freelance.type).toBe('income')
    expect(freelance.amount).toBe(1200)
    expect(freelance.category).toBe('Freelance / Gig')
    expect(freelance.wallet).toBe('ewallet')
  })

  it('extracts relative and explicit dates without confusing day numbers for amounts', () => {
    const twoDays = parseNaturalQuickLog('99 spotify 2 days ago', {
      today: TODAY,
    })
    expect(twoDays.amount).toBe(99)
    expect(twoDays.date).toBe('2026-12-12')
    expect(twoDays.category).toBe('Subscriptions')

    const explicit = parseNaturalQuickLog('dec 10 320 grocery', {
      today: TODAY,
    })
    expect(explicit.amount).toBe(320)
    expect(explicit.date).toBe('2026-12-10')
    expect(explicit.category).toBe('Shopping')
  })

  it('learns personal categories, types, and wallets from past ledger history', () => {
    const history: Transaction[] = [
      makeTx({
        id: '1',
        type: 'expense',
        amount: 65,
        category: 'Food & Drinks',
        wallet: 'ewallet',
        note: 'Aling Nena',
      }),
      makeTx({
        id: '2',
        type: 'expense',
        amount: 70,
        category: 'Food & Drinks',
        wallet: 'ewallet',
        note: 'Aling Nena lunch',
      }),
      makeTx({
        id: '3',
        type: 'income',
        amount: 200,
        category: 'Allowance', // Legacy category should normalize to Cash / Baon
        wallet: 'cash',
        note: 'tita lorna',
      }),
      makeTx({
        id: '4',
        type: 'income',
        amount: 200,
        category: 'Allowance',
        wallet: 'cash',
        note: 'tita lorna',
      }),
    ]

    const model = buildPersonalLedgerModel(history)

    const learnedExpense = parseNaturalQuickLog('80 aling nena', {
      today: TODAY,
      model,
    })
    expect(learnedExpense.type).toBe('expense')
    expect(learnedExpense.category).toBe('Food & Drinks')
    expect(learnedExpense.wallet).toBe('ewallet')
    expect(learnedExpense.learnedFromHistory).toBe(true)

    const learnedIncome = parseNaturalQuickLog('300 tita lorna', {
      today: TODAY,
      model,
    })
    expect(learnedIncome.type).toBe('income')
    expect(learnedIncome.category).toBe('Cash / Baon')
    expect(learnedIncome.learnedFromHistory).toBe(true)
  })

  it('converts valid parsed results to NewTransactionInput and rejects missing amounts', () => {
    const empty = parseNaturalQuickLog('jollibee gcash', { today: TODAY })
    expect(parsedQuickLogToInput(empty)).toBeNull()

    const valid = parseNaturalQuickLog('120 jollibee gcash', { today: TODAY })
    expect(parsedQuickLogToInput(valid)).toEqual({
      type: 'expense',
      amount: 120,
      category: 'Food & Drinks',
      wallet: 'ewallet',
      date: TODAY,
      note: 'Jollibee',
      source: 'manual',
    })
  })
})
