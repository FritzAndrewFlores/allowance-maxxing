import { describe, expect, it } from 'vitest'
import type { UserProfile } from '../../types'
import { createBackupPayload, parseAndValidateBackup } from '../backup'

const sampleProfile: UserProfile = {
  uid: 'sensitive-uid',
  displayName: 'Fritz Andrew',
  email: 'fritz@example.com',
  photoURL: null,
  isFritz: true,
  startingBalance: 2500,
  startingEwalletBalance: 750,
  startingBalanceDate: '2026-11-23',
  dailySpendLimit: 180,
  allowanceConfig: {
    dailyAmount: 200,
    weekdays: [1, 2, 3, 4, 5],
    customSchedule: true,
  },
  fritzSeeded: true,
  notificationsEnabled: true,
  fcmTokens: ['secret-fcm-token-1'],
  theme: 'midnight-cobalt',
  onboardingCompleted: true,
  createdAt: '2026-11-23T08:00:00+08:00',
  updatedAt: '2026-11-27T08:00:00+08:00',
}

describe('JSON backup creation & validation', () => {
  it('round-trips a full v1 backup while stripping uid and fcmTokens', () => {
    const payload = createBackupPayload({
      profile: sampleProfile,
      transactions: [
        {
          id: 'tx-1',
          type: 'transfer',
          amount: 300,
          category: 'Wallet Transfer',
          note: 'Cash in',
          date: '2026-11-25',
          wallet: 'cash',
          toWallet: 'ewallet',
          source: 'transfer',
          createdAt: '2026-11-25T10:00:00+08:00',
          updatedAt: '2026-11-25T10:00:00+08:00',
        },
      ],
      subscriptions: [
        {
          id: 'sub-1',
          name: 'Gym',
          amount: 800,
          type: 'recurring',
          dueDay: 23,
          activeMonths: [11, 12],
          notes: '',
          reminderEnabled: true,
          paidMonths: {
            '2026-11': {
              paidAt: '2026-11-23T09:00:00+08:00',
              transactionId: 'tx-sub-1',
              amount: 800,
            },
          },
          createdAt: '2026-11-23T08:00:00+08:00',
          updatedAt: '2026-11-23T09:00:00+08:00',
        },
        {
          id: 'sub-flex-1',
          name: 'Owe Marco',
          amount: 400,
          type: 'flexible',
          dueDay: 1,
          activeMonths: [],
          wallet: 'cash',
          notes: 'Group lunch',
          reminderEnabled: false,
          paidMonths: {},
          paidAmount: 150,
          payments: [
            {
              id: 'fp-1',
              amount: 150,
              date: '2026-11-26',
              wallet: 'ewallet',
              transactionId: 'tx-fp-1',
              paidAt: '2026-11-26T12:00:00+08:00',
            },
          ],
          createdAt: '2026-11-25T08:00:00+08:00',
          updatedAt: '2026-11-26T12:00:00+08:00',
        },
      ],
      loans: [
        {
          id: 'loan-1',
          borrower: 'Juan',
          amount: 500,
          paidAmount: 200,
          date: '2026-11-24',
          dueDate: '2026-11-30',
          wallet: 'cash',
          note: 'Lunch & prints',
          status: 'partial',
          lendingTransactionId: 'tx-loan-1',
          payments: [
            {
              id: 'pay-1',
              amount: 200,
              date: '2026-11-26',
              wallet: 'ewallet',
              transactionId: 'tx-pay-1',
              note: 'Partial GCash',
              paidAt: '2026-11-26T08:00:00+08:00',
            },
          ],
          createdAt: '2026-11-24T08:00:00+08:00',
          updatedAt: '2026-11-26T08:00:00+08:00',
        },
      ],
    })

    expect('uid' in payload.profile).toBe(false)
    expect('fcmTokens' in payload.profile).toBe(false)

    const raw = JSON.stringify(payload, null, 2)
    const parsed = parseAndValidateBackup(raw)

    expect(parsed.app).toBe('allowance-maxxing')
    expect(parsed.version).toBe(1)
    expect(parsed.profile.startingBalance).toBe(2500)
    expect(parsed.profile.startingEwalletBalance).toBe(750)
    expect(parsed.profile.dailySpendLimit).toBe(180)
    expect(parsed.profile.theme).toBe('midnight-cobalt')
    expect(parsed.transactions[0]).toMatchObject({
      id: 'tx-1',
      type: 'transfer',
      wallet: 'cash',
      toWallet: 'ewallet',
    })
    expect(parsed.subscriptions[0].paidMonths['2026-11']?.amount).toBe(800)
    expect(parsed.subscriptions[1]).toMatchObject({
      id: 'sub-flex-1',
      name: 'Owe Marco',
      type: 'flexible',
      wallet: 'cash',
      paidAmount: 150,
      reminderEnabled: false,
    })
    expect(parsed.subscriptions[1].payments?.[0]).toMatchObject({
      id: 'fp-1',
      amount: 150,
      wallet: 'ewallet',
      transactionId: 'tx-fp-1',
    })
    expect(parsed.loans).toHaveLength(1)
    expect(parsed.loans?.[0]).toMatchObject({
      id: 'loan-1',
      borrower: 'Juan',
      amount: 500,
      paidAmount: 200,
      status: 'partial',
      lendingTransactionId: 'tx-loan-1',
    })
    expect(parsed.loans?.[0].payments[0]).toMatchObject({
      id: 'pay-1',
      amount: 200,
      wallet: 'ewallet',
      transactionId: 'tx-pay-1',
    })
  })

  it('normalizes legacy/removed theme IDs to neobank-obsidian during restore', () => {
    const raw = JSON.stringify({
      app: 'allowance-maxxing',
      version: 1,
      profile: {
        displayName: 'Legacy User',
        startingBalance: 100,
        startingBalanceDate: '2026-11-23',
        allowanceConfig: { dailyAmount: 200, weekdays: [1, 2, 3, 4, 5] },
        theme: 'obsidian',
      },
      transactions: [],
      subscriptions: [],
      allowanceDays: [],
      savingsGoals: [{ id: 'goal-legacy', name: 'Old Goal', targetAmount: 500, savedAmount: 100 }],
    })

    const parsed = parseAndValidateBackup(raw)
    expect(parsed.profile.theme).toBe('neobank-obsidian')
    expect(parsed.loans).toEqual([])
  })

  it('rejects invalid JSON, wrong app identifier, unsupported version, or missing collections', () => {
    expect(() => parseAndValidateBackup('{broken')).toThrow(/Invalid JSON/i)
    expect(() =>
      parseAndValidateBackup(JSON.stringify({ app: 'other-app', version: 1 })),
    ).toThrow(/not an Allowance Maxxing backup/i)
    expect(() =>
      parseAndValidateBackup(
        JSON.stringify({ app: 'allowance-maxxing', version: 99 }),
      ),
    ).toThrow(/Unsupported backup version/i)
    expect(() =>
      parseAndValidateBackup(
        JSON.stringify({
          app: 'allowance-maxxing',
          version: 1,
          profile: {},
          transactions: 'not-an-array',
        }),
      ),
    ).toThrow(/missing required data collections/i)
  })

  it('clamps oversized strings, numeric bounds, unknown keys, and slash/duplicate IDs for firestore.rules', () => {
    const longText = 'x'.repeat(800)
    const raw = JSON.stringify({
      app: 'allowance-maxxing',
      version: 1,
      profile: {
        displayName: 'A'.repeat(200),
        startingBalance: 999_999_999_999,
        startingBalanceDate: '2026-12-01',
        unexpectedField: 'should-be-dropped',
      },
      transactions: [
        {
          id: 'bad/slash/id',
          type: 'expense',
          amount: 500_000_000,
          category: 'C'.repeat(120),
          note: longText,
          date: '2026-12-02',
          extraHackKey: true,
        },
        {
          id: 'bad/slash/id',
          type: 'income',
          amount: 50,
          category: 'Allowance',
          note: 'Duplicate id collision',
          date: '2026-12-03',
        },
      ],
      subscriptions: [
        {
          id: 'sub-dup-months',
          name: 'N'.repeat(180),
          amount: 200,
          type: 'recurring',
          dueDay: 99,
          activeMonths: [1, 1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 15],
          notes: longText,
          paidMonths: {},
        },
      ],
      loans: [
        {
          id: 'loan/slash',
          borrower: 'B'.repeat(180),
          amount: 100,
          paidAmount: 999,
          date: '2026-12-01',
          wallet: 'cash',
          note: longText,
        },
      ],
    })

    const clean = parseAndValidateBackup(raw)
    expect(clean.profile.displayName).toHaveLength(120)
    expect(clean.profile.startingBalance).toBe(100_000_000)
    expect('unexpectedField' in clean.profile).toBe(false)

    expect(clean.transactions[0].id).toBe('bad_slash_id')
    expect(clean.transactions[1].id).toBe('bad_slash_id-2')
    expect(clean.transactions[0].amount).toBe(100_000_000)
    expect(clean.transactions[0].category).toHaveLength(80)
    expect(clean.transactions[0].note).toHaveLength(500)
    expect('extraHackKey' in clean.transactions[0]).toBe(false)

    expect(clean.subscriptions[0].name).toHaveLength(120)
    expect(clean.subscriptions[0].dueDay).toBe(31)
    expect(clean.subscriptions[0].activeMonths).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(clean.subscriptions[0].notes).toHaveLength(500)

    expect(clean.loans[0].id).toBe('loan_slash')
    expect(clean.loans[0].borrower).toHaveLength(120)
    expect(clean.loans[0].paidAmount).toBe(100)
    expect(clean.loans[0].status).toBe('paid')
    expect(clean.loans[0].note).toHaveLength(500)
  })
})
