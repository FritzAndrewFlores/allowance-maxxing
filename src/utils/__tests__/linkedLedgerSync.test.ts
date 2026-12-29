import { describe, expect, it } from 'vitest'
import type { Loan, Subscription, Transaction } from '../../types'
import {
  computeLinkedDeleteForTransaction,
  computeLinkedUpdateForTransaction,
} from '../linkedLedgerSync'

const baseLoan: Loan = {
  id: 'loan-1',
  borrower: 'Mama',
  amount: 1000,
  paidAmount: 400,
  date: '2026-12-10',
  wallet: 'cash',
  note: 'Groceries',
  status: 'partial',
  lendingTransactionId: 'tx-principal',
  payments: [
    {
      id: 'pay-1',
      amount: 400,
      date: '2026-12-15',
      wallet: 'ewallet',
      transactionId: 'tx-repay-1',
      paidAt: '2026-12-15T10:00:00+08:00',
    },
  ],
  createdAt: '2026-12-10T08:00:00+08:00',
  updatedAt: '2026-12-15T10:00:00+08:00',
}

describe('linkedLedgerSync', () => {
  it('syncs loan principal amount, wallet, date, and status when editing lending transaction', () => {
    const principalTx: Transaction = {
      id: 'tx-principal',
      type: 'expense',
      amount: 1000,
      category: 'Lent Money',
      note: 'Lent to Mama',
      date: '2026-12-10',
      wallet: 'cash',
      source: 'loan',
      sourceId: 'loan-1',
      createdAt: '2026-12-10T08:00:00+08:00',
      updatedAt: '2026-12-10T08:00:00+08:00',
    }

    const res = computeLinkedUpdateForTransaction({
      transactionId: 'tx-principal',
      updates: { amount: 1200, wallet: 'ewallet', date: '2026-12-11' },
      existingTx: principalTx,
      loans: [baseLoan],
    })

    expect(res.txAmountOverride).toBe(1200)
    expect(res.loanPatch).toEqual({
      loanId: 'loan-1',
      data: {
        amount: 1200,
        status: 'partial',
        wallet: 'ewallet',
        date: '2026-12-11',
      },
    })

    // Clamps principal floor to already-paid amount so paidAmount <= amount always holds
    const clamped = computeLinkedUpdateForTransaction({
      transactionId: 'tx-principal',
      updates: { amount: 250 },
      existingTx: principalTx,
      loans: [baseLoan],
    })
    expect(clamped.txAmountOverride).toBe(400)
    expect(clamped.loanPatch?.data).toEqual({
      amount: 400,
      status: 'paid',
    })
  })

  it('syncs loan repayment edits and expands loan principal if repayment exceeds original principal', () => {
    const repayTx: Transaction = {
      id: 'tx-repay-1',
      type: 'income',
      amount: 400,
      category: 'Loan Repayment',
      note: 'Repayment from Mama',
      date: '2026-12-15',
      wallet: 'ewallet',
      source: 'loan',
      sourceId: 'loan-1',
      createdAt: '2026-12-15T10:00:00+08:00',
      updatedAt: '2026-12-15T10:00:00+08:00',
    }

    const settled = computeLinkedUpdateForTransaction({
      transactionId: 'tx-repay-1',
      updates: { amount: 1000, wallet: 'cash' },
      existingTx: repayTx,
      loans: [baseLoan],
    })
    expect(settled.loanPatch?.data.paidAmount).toBe(1000)
    expect(settled.loanPatch?.data.status).toBe('paid')
    expect(settled.loanPatch?.data.payments?.[0].wallet).toBe('cash')

    const overpaid = computeLinkedUpdateForTransaction({
      transactionId: 'tx-repay-1',
      updates: { amount: 1150 },
      existingTx: repayTx,
      loans: [baseLoan],
    })
    expect(overpaid.loanPatch?.data.amount).toBe(1150)
    expect(overpaid.loanPatch?.data.paidAmount).toBe(1150)
    expect(overpaid.loanPatch?.data.status).toBe('paid')
  })

  it('computes atomic delete rollbacks for loan repayments and recurring/flexible subscriptions', () => {
    const loanDel = computeLinkedDeleteForTransaction({
      transactionId: 'tx-repay-1',
      loan: baseLoan,
    })
    expect(loanDel.loanRollback).toEqual({
      loanId: 'loan-1',
      data: {
        paidAmount: 0,
        status: 'unpaid',
        payments: [],
      },
    })

    const recurringSub: Subscription = {
      id: 'sub-1',
      name: 'Spotify',
      amount: 149,
      type: 'recurring',
      dueDay: 15,
      activeMonths: [12],
      notes: '',
      reminderEnabled: true,
      paidMonths: {
        '2026-12': {
          paidAt: '2026-12-15T08:00:00+08:00',
          transactionId: 'tx-sub-dec',
          amount: 149,
        },
      },
      createdAt: '2026-12-01T08:00:00+08:00',
      updatedAt: '2026-12-15T08:00:00+08:00',
    }
    expect(
      computeLinkedDeleteForTransaction({
        transactionId: 'tx-sub-dec',
        subscription: recurringSub,
      }).subscriptionRollback,
    ).toEqual({
      subId: 'sub-1',
      clearMonthKey: '2026-12',
    })

    const flexSub: Subscription = {
      id: 'sub-flex',
      name: 'AI HAT+',
      amount: 2900,
      type: 'flexible',
      dueDay: 1,
      activeMonths: [],
      notes: '',
      reminderEnabled: false,
      paidMonths: {},
      paidAmount: 900,
      payments: [
        {
          id: 'inst-1',
          amount: 900,
          date: '2026-12-20',
          wallet: 'ewallet',
          transactionId: 'tx-flex-1',
          paidAt: '2026-12-20T09:00:00+08:00',
        },
      ],
      createdAt: '2026-12-01T08:00:00+08:00',
      updatedAt: '2026-12-20T09:00:00+08:00',
    }
    expect(
      computeLinkedDeleteForTransaction({
        transactionId: 'tx-flex-1',
        subscription: flexSub,
      }).subscriptionRollback,
    ).toEqual({
      subId: 'sub-flex',
      flexiblePatch: {
        paidAmount: 0,
        payments: [],
      },
    })
  })
})
