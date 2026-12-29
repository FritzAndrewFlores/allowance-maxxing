import { describe, expect, it } from 'vitest'
import type {
  Subscription,
  Transaction,
  UserProfile,
} from '../../types'
import {
  buildBalanceOverTime,
  buildMonthlySummary,
  buildSpendingByCategory,
  buildWeeklyIncomeVsExpense,
} from '../analytics'

const baseProfile: UserProfile = {
  uid: 'user-1',
  displayName: 'Test Student',
  email: 'student@example.com',
  photoURL: null,
  isFritz: false,
  startingBalance: 1000,
  startingBalanceDate: '2026-11-01',
  allowanceConfig: {
    dailyAmount: 200,
    weekdays: [1, 2, 3, 4, 5],
    customSchedule: true,
  },
  onboardingCompleted: true,
  createdAt: '2026-11-01T00:00:00+08:00',
  updatedAt: '2026-11-01T00:00:00+08:00',
}

function makeTx(
  overrides: Partial<Transaction> &
    Pick<Transaction, 'id' | 'type' | 'amount' | 'date'>,
): Transaction {
  return {
    category: 'Food & Drinks',
    note: '',
    source: 'manual',
    createdAt: '2026-11-01T00:00:00+08:00',
    updatedAt: '2026-11-01T00:00:00+08:00',
    ...overrides,
  }
}

describe('analytics calculations', () => {
  it('buildMonthlySummary ignores other months and wallet transfers', () => {
    const txs: Transaction[] = [
      makeTx({ id: '1', type: 'income', amount: 1000, date: '2026-11-05' }),
      makeTx({ id: '2', type: 'expense', amount: 350, date: '2026-11-10' }),
      makeTx({
        id: '3',
        type: 'transfer',
        amount: 500,
        date: '2026-11-12',
        wallet: 'cash',
        toWallet: 'ewallet',
      }),
      makeTx({ id: '4', type: 'expense', amount: 999, date: '2026-10-31' }),
    ]

    expect(buildMonthlySummary(txs, '2026-11')).toEqual({
      income: 1000,
      expenses: 350,
      net: 650,
      txCount: 2,
    })
  })

  it('buildWeeklyIncomeVsExpense creates accurate week buckets (28, 29, and 30/31 days) and skips transfers', () => {
    const febNonLeap = buildWeeklyIncomeVsExpense([], '2026-02')
    expect(febNonLeap).toHaveLength(4)

    const febLeap = buildWeeklyIncomeVsExpense([], '2028-02')
    expect(febLeap).toHaveLength(5)
    expect(febLeap[4].week).toBe('Day 29')

    const novPoints = buildWeeklyIncomeVsExpense(
      [
        makeTx({ id: '1', type: 'income', amount: 400, date: '2026-11-02' }),
        makeTx({ id: '2', type: 'expense', amount: 120, date: '2026-11-29' }),
        makeTx({
          id: '3',
          type: 'transfer',
          amount: 300,
          date: '2026-11-29',
        }),
      ],
      '2026-11',
    )
    expect(novPoints).toHaveLength(5)
    expect(novPoints[0]).toEqual({
      week: 'Days 1–7',
      income: 400,
      expenses: 0,
    })
    expect(novPoints[4]).toEqual({
      week: 'Days 29–30',
      income: 0,
      expenses: 120,
    })
  })

  it('buildSpendingByCategory sorts descending, calculates percentages, and ignores transfers/income', () => {
    const items = buildSpendingByCategory(
      [
        makeTx({
          id: '1',
          type: 'expense',
          amount: 150,
          category: 'Transport',
          date: '2026-11-03',
        }),
        makeTx({
          id: '2',
          type: 'expense',
          amount: 450,
          category: 'Food & Drinks',
          date: '2026-11-04',
        }),
        makeTx({
          id: '3',
          type: 'transfer',
          amount: 1000,
          category: 'Wallet Transfer',
          date: '2026-11-05',
        }),
        makeTx({
          id: '4',
          type: 'income',
          amount: 500,
          category: 'Allowance',
          date: '2026-11-06',
        }),
      ],
      '2026-11',
    )

    expect(items).toHaveLength(2)
    expect(items[0].category).toBe('Food & Drinks')
    expect(items[0].amount).toBe(450)
    expect(items[0].percentage).toBe(75)
    expect(items[1].category).toBe('Transport')
    expect(items[1].amount).toBe(150)
    expect(items[1].percentage).toBe(25)
  })

  it('buildBalanceOverTime computes actual + projected timeline for current and future months while ignoring transfers', () => {
    const txs: Transaction[] = [
      makeTx({ id: '1', type: 'income', amount: 500, date: '2026-11-10' }),
      makeTx({ id: '2', type: 'expense', amount: 200, date: '2026-11-15' }),
      // Transfer must not shift actual or projected balance
      makeTx({ id: '3', type: 'transfer', amount: 400, date: '2026-11-15' }),
    ]

    const subs: Subscription[] = [
      {
        id: 'sub-overdue',
        name: 'Cloud Storage',
        amount: 100,
        type: 'recurring',
        dueDay: 12,
        activeMonths: [11, 12],
        notes: '',
        reminderEnabled: true,
        paidMonths: {},
        createdAt: '2026-11-01T00:00:00+08:00',
        updatedAt: '2026-11-01T00:00:00+08:00',
      },
      {
        id: 'sub-upcoming',
        name: 'Gym',
        amount: 800,
        type: 'recurring',
        dueDay: 25,
        activeMonths: [11, 12],
        notes: '',
        reminderEnabled: true,
        paidMonths: {},
        createdAt: '2026-11-01T00:00:00+08:00',
        updatedAt: '2026-11-01T00:00:00+08:00',
      },
    ]

    const today = '2026-11-20'
    const currentMonth = buildBalanceOverTime(
      baseProfile,
      txs,
      subs,
      '2026-11',
      today,
    )

    // Actual up to Nov 20: 1000 + 500 - 200 = 1300
    expect(currentMonth.endActualBalance).toBe(1300)
    // Anchor on Nov 20 deducts overdue Cloud Storage (-100) => 1200,
    // then Nov 25 Gym (-800) => 400
    expect(currentMonth.endProjectedBalance).toBe(400)

    const futureMonth = buildBalanceOverTime(
      baseProfile,
      txs,
      subs,
      '2026-12',
      today,
    )
    expect(futureMonth.endActualBalance).toBeNull()
    // Carries 400 from Nov -> Dec: - 100 (Dec 12 sub) - 800 (Dec 25 sub) = -500
    expect(futureMonth.endProjectedBalance).toBe(-500)

    const pastMonth = buildBalanceOverTime(
      baseProfile,
      txs,
      subs,
      '2026-10',
      today,
    )
    expect(pastMonth.endActualBalance).toBe(1000)
    expect(pastMonth.points.every((pt) => pt.projected === null)).toBe(true)
  })

  it('excludes loan lending and repayment entries from income/expense/category summaries while reflecting them in actual balance', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'inc', type: 'income', amount: 1000, date: '2026-11-05' }),
      makeTx({
        id: 'exp',
        type: 'expense',
        amount: 250,
        category: 'Food & Drinks',
        date: '2026-11-06',
      }),
      makeTx({
        id: 'loan-out',
        type: 'expense',
        amount: 400,
        category: 'Lent Money',
        source: 'loan',
        sourceId: 'loan-1',
        date: '2026-11-07',
      }),
      makeTx({
        id: 'loan-in',
        type: 'income',
        amount: 150,
        category: 'Loan Repayment',
        source: 'loan',
        sourceId: 'loan-1',
        date: '2026-11-10',
      }),
    ]

    expect(buildMonthlySummary(txs, '2026-11')).toEqual({
      income: 1000,
      expenses: 250,
      net: 750,
      txCount: 2,
    })

    const weekly = buildWeeklyIncomeVsExpense(txs, '2026-11')
    expect(weekly[0]).toEqual({
      week: 'Days 1–7',
      income: 1000,
      expenses: 250,
    })
    expect(weekly[1]).toEqual({
      week: 'Days 8–14',
      income: 0,
      expenses: 0,
    })

    const cats = buildSpendingByCategory(txs, '2026-11')
    expect(cats).toHaveLength(1)
    expect(cats[0].category).toBe('Food & Drinks')
    expect(cats[0].amount).toBe(250)

    const balanceSeries = buildBalanceOverTime(
      baseProfile,
      txs,
      [],
      '2026-11',
      '2026-11-15',
    )
    // 1000 starting + 1000 income - 250 expense - 400 lent + 150 repaid = 1500 actual wallet cashflow
    expect(balanceSeries.endActualBalance).toBe(1500)
  })
})
