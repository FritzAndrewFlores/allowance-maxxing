import { describe, expect, it } from 'vitest'
import type { Loan, Transaction } from '../../types'
import {
  calculateLoansSummary,
  calculateWalletBalances,
  computeAdjustedStartingBalances,
  getLoanRemaining,
  getWalletLabel,
} from '../ledger'

function makeTx(
  overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'amount'>,
): Transaction {
  return {
    category: 'Food & Drinks',
    note: '',
    date: '2026-11-27',
    source: 'manual',
    createdAt: '2026-11-27T08:00:00+08:00',
    updatedAt: '2026-11-27T08:00:00+08:00',
    ...overrides,
  }
}

describe('ledger math utilities', () => {
  it('formats wallet labels with Cash fallback', () => {
    expect(getWalletLabel('cash')).toBe('Cash')
    expect(getWalletLabel('ewallet')).toBe('E-Wallet')
    expect(getWalletLabel(undefined)).toBe('Cash')
  })

  describe('calculateWalletBalances', () => {
    it('returns zeros when profile is null and there are no transactions', () => {
      expect(calculateWalletBalances(null, [])).toEqual({
        total: 0,
        cash: 0,
        ewallet: 0,
      })
    })

    it('splits startingBalance into Cash and E-Wallet and defaults legacy transactions to Cash', () => {
      const balances = calculateWalletBalances(
        { startingBalance: 2000, startingEwalletBalance: 600 },
        [
          // Untagged legacy income -> Cash (+200)
          makeTx({ id: 't1', type: 'income', amount: 200 }),
          // Untagged legacy expense -> Cash (-125.5)
          makeTx({ id: 't2', type: 'expense', amount: 125.5 }),
          // Explicit E-Wallet income (+500)
          makeTx({
            id: 't3',
            type: 'income',
            amount: 500,
            wallet: 'ewallet',
          }),
          // Explicit E-Wallet expense (-199.25)
          makeTx({
            id: 't4',
            type: 'expense',
            amount: 199.25,
            wallet: 'ewallet',
          }),
        ],
      )

      // Cash: (2000 - 600) + 200 - 125.5 = 1474.5
      // E-Wallet: 600 + 500 - 199.25 = 900.75
      // Total: 2375.25
      expect(balances).toEqual({
        cash: 1474.5,
        ewallet: 900.75,
        total: 2375.25,
      })
      expect(balances.cash + balances.ewallet).toBeCloseTo(balances.total, 2)
    })

    it('moves funds on Cash <-> E-Wallet transfers without changing total balance', () => {
      const balances = calculateWalletBalances(
        { startingBalance: 1500, startingEwalletBalance: 300 },
        [
          // Cash (1200) -> E-Wallet (300): 400 moved
          makeTx({
            id: 'tr-1',
            type: 'transfer',
            amount: 400,
            wallet: 'cash',
            toWallet: 'ewallet',
            source: 'transfer',
          }),
          // E-Wallet -> Cash with implicit destination fallback: 150 moved back
          makeTx({
            id: 'tr-2',
            type: 'transfer',
            amount: 150,
            wallet: 'ewallet',
            source: 'transfer',
          }),
          // Same-wallet no-op guard
          makeTx({
            id: 'tr-noop',
            type: 'transfer',
            amount: 999,
            wallet: 'cash',
            toWallet: 'cash',
            source: 'transfer',
          }),
        ],
      )

      expect(balances).toEqual({
        cash: 950,
        ewallet: 550,
        total: 1500,
      })
    })

    it('reconciles Cash and E-Wallet to exact target balances without adding transactions', () => {
      const profile = { startingBalance: 2500, startingEwalletBalance: 500 }
      const txs: Transaction[] = [
        makeTx({ id: 't1', type: 'expense', amount: 399, wallet: 'cash' }),
        makeTx({ id: 't2', type: 'income', amount: 627.34, wallet: 'ewallet' }),
      ]
      const before = calculateWalletBalances(profile, txs)
      expect(before).toEqual({ cash: 1601, ewallet: 1127.34, total: 2728.34 })

      const adjusted = computeAdjustedStartingBalances(profile, before, {
        cash: 1610,
        ewallet: 1125,
      })
      const after = calculateWalletBalances(adjusted, txs)
      expect(after).toEqual({ cash: 1610, ewallet: 1125, total: 2735 })
    })
  })

  describe('loans / lent money summary', () => {
    it('computes remaining owed per loan and total outstanding across active & settled loans', () => {
      const loans: Loan[] = [
        {
          id: 'l1',
          borrower: 'Juan',
          amount: 500,
          paidAmount: 200,
          date: '2026-12-10',
          wallet: 'cash',
          note: 'Lunch',
          status: 'partial',
          lendingTransactionId: 'tx-l1',
          payments: [],
          createdAt: '2026-12-10T10:00:00+08:00',
          updatedAt: '2026-12-11T10:00:00+08:00',
        },
        {
          id: 'l2',
          borrower: 'Alex',
          amount: 150.5,
          paidAmount: 0,
          date: '2026-12-11',
          wallet: 'ewallet',
          note: '',
          status: 'unpaid',
          lendingTransactionId: 'tx-l2',
          payments: [],
          createdAt: '2026-12-11T10:00:00+08:00',
          updatedAt: '2026-12-11T10:00:00+08:00',
        },
        {
          id: 'l3',
          borrower: 'Sam',
          amount: 300,
          paidAmount: 300,
          date: '2026-12-01',
          wallet: 'cash',
          note: '',
          status: 'paid',
          lendingTransactionId: 'tx-l3',
          payments: [],
          createdAt: '2026-12-01T10:00:00+08:00',
          updatedAt: '2026-12-05T10:00:00+08:00',
        },
      ]

      expect(getLoanRemaining(loans[0])).toBe(300)
      expect(getLoanRemaining(loans[2])).toBe(0)
      expect(calculateLoansSummary(loans)).toEqual({
        totalOutstanding: 450.5,
        activeCount: 2,
        settledCount: 1,
      })
    })
  })
})
