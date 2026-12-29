import { describe, expect, it } from 'vitest'
import type { Loan, Subscription, Transaction } from '../../types'
import {
  buildFullAppGeminiSystemPrompt,
  buildScopedFinanceQuery,
  findUngroundedPesoAmounts,
} from '../aiFinanceContext'

const SAMPLE_TRANSACTIONS: Transaction[] = [
  {
    id: 't1',
    type: 'expense',
    amount: 150,
    category: 'Food & Drinks',
    note: 'Jollibee',
    date: '2026-12-20',
    wallet: 'ewallet',
    source: 'manual',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
  },
  {
    id: 't2',
    type: 'income',
    amount: 500,
    category: 'Cash / Baon',
    note: 'Mama baon',
    date: '2026-12-18',
    wallet: 'cash',
    source: 'manual',
    createdAt: '2026-12-18T08:00:00Z',
    updatedAt: '2026-12-18T08:00:00Z',
  },
  {
    id: 't3',
    type: 'expense',
    amount: 120,
    category: 'Food & Drinks',
    note: 'Jollibee burger',
    date: '2026-11-28',
    wallet: 'cash',
    source: 'manual',
    createdAt: '2026-11-28T12:00:00Z',
    updatedAt: '2026-11-28T12:00:00Z',
  },
]

const SAMPLE_SUBS: Subscription[] = [
  {
    id: 's1',
    name: 'Gym Membership',
    amount: 600,
    type: 'recurring',
    dueDay: 25,
    activeMonths: [12],
    notes: '',
    reminderEnabled: true,
    paidMonths: {},
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
]

const SAMPLE_LOANS: Loan[] = [
  {
    id: 'l1',
    borrower: 'Lyka',
    amount: 200,
    paidAmount: 50,
    date: '2026-12-19',
    wallet: 'ewallet',
    note: 'Lunch',
    status: 'partial',
    lendingTransactionId: 'lt1',
    payments: [],
    createdAt: '2026-12-19T00:00:00Z',
    updatedAt: '2026-12-19T00:00:00Z',
  },
]

const BASE_CTX = {
  walletBalances: { total: 1728.34, cash: 601, ewallet: 1127.34 },
  transactions: SAMPLE_TRANSACTIONS,
  subscriptions: SAMPLE_SUBS,
  loans: SAMPLE_LOANS,
  today: '2026-12-20',
  displayName: 'Fritz',
}

describe('question-aware financial fact engine & hallucination guard', () => {
  it('computes exact affordability & headroom after unpaid dues', () => {
    const res = buildScopedFinanceQuery(
      'Can I afford a ₱500 purchase right now?',
      BASE_CTX,
    )
    expect(res.intent).toBe('affordability')
    // 1728.34 - 500 = 1228.34; 1728.34 - 600 unpaid gym - 500 = 628.34
    expect(res.systemPrompt).toContain('₱1,228.34')
    expect(res.systemPrompt).toContain('₱628.34')
    expect(res.systemPrompt).toContain('Yes — fits even after unpaid dues')
    expect(res.facts).toHaveLength(4)
  })

  it('scans full history for merchant/category queries', () => {
    const res = buildScopedFinanceQuery(
      'How much did I spend on Jollibee?',
      BASE_CTX,
    )
    expect(res.intent).toBe('category_or_search')
    expect(res.systemPrompt).toContain('₱150.00 across 1 entry')
    expect(res.systemPrompt).toContain('₱270.00 across 2 entry')
  })

  it('scopes loans and dues queries cleanly', () => {
    const loansRes = buildScopedFinanceQuery('Who still owes me money?', BASE_CTX)
    expect(loansRes.intent).toBe('loans')
    expect(loansRes.systemPrompt).toContain('Lyka: owes ₱150.00')

    const duesRes = buildScopedFinanceQuery('What dues are coming up next?', BASE_CTX)
    expect(duesRes.intent).toBe('dues')
    expect(duesRes.systemPrompt).toContain('Gym Membership: ₱600.00')
  })

  it('flags ungrounded peso figures invented by the LLM', () => {
    const allowed = [1728.34, 600, 1128.34]
    expect(
      findUngroundedPesoAmounts(
        'Your balance is ₱1,728.34 and after ₱600 dues you have ₱1,128.34 left.',
        allowed,
      ),
    ).toEqual([])

    expect(
      findUngroundedPesoAmounts(
        'Your balance is ₱4,250.00 after paying ₱600.',
        allowed,
      ),
    ).toEqual(['₱4,250.00'])
  })

  it('builds a full-app Gemini prompt containing balances, dues, loans, transactions, and feature guide', () => {
    const prompt = buildFullAppGeminiSystemPrompt(BASE_CTX)
    expect(prompt).toContain('APP FEATURES GUIDE (Allowance Maxxing)')
    expect(prompt).toContain('₱1,728.34')
    expect(prompt).toContain('Gym Membership: ₱600.00')
    expect(prompt).toContain('Lyka: ₱150.00 left')
    expect(prompt).toContain('Jollibee')
  })
})
