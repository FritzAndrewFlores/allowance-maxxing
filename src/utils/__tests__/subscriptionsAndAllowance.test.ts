import { describe, expect, it } from 'vitest'
import type { Subscription } from '../../types'
import { addDaysToYMD } from '../format'
import { getActiveDueReminders } from '../reminders'
import {
  getPrevMonthKey,
  getSubscriptionDueDateForMonth,
  getSubscriptionOccurrencesForMonth,
  summarizeOccurrences,
} from '../subscriptions'

function makeSub(
  overrides: Partial<Subscription> & Pick<Subscription, 'id' | 'name'>,
): Subscription {
  return {
    amount: 500,
    type: 'recurring',
    dueDay: 15,
    activeMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    notes: '',
    reminderEnabled: true,
    paidMonths: {},
    createdAt: '2026-01-01T00:00:00+08:00',
    updatedAt: '2026-01-01T00:00:00+08:00',
    ...overrides,
  }
}

describe('subscriptions, flexible payables, and date helpers', () => {
  describe('getSubscriptionDueDateForMonth', () => {
    it('clamps recurring dueDay=31 in Feb (non-leap & leap) and 30-day months', () => {
      const endOfMonthSub = makeSub({
        id: 's1',
        name: 'Internet Bill',
        dueDay: 31,
      })

      expect(getSubscriptionDueDateForMonth(endOfMonthSub, '2026-02')).toBe(
        '2026-02-28',
      )
      expect(getSubscriptionDueDateForMonth(endOfMonthSub, '2028-02')).toBe(
        '2028-02-29',
      )
      expect(getSubscriptionDueDateForMonth(endOfMonthSub, '2026-04')).toBe(
        '2026-04-30',
      )
      expect(getSubscriptionDueDateForMonth(endOfMonthSub, '2026-05')).toBe(
        '2026-05-31',
      )
    })

    it('respects activeMonths, startDate/endDate bounds, and one-time due dates', () => {
      const bounded = makeSub({
        id: 's2',
        name: 'PayLater',
        dueDay: 16,
        activeMonths: [12, 1, 2],
        startDate: '2026-12-01',
        endDate: '2027-02-15',
      })

      expect(getSubscriptionDueDateForMonth(bounded, '2026-11')).toBeNull()
      expect(getSubscriptionDueDateForMonth(bounded, '2026-12')).toBe(
        '2026-12-16',
      )
      // Feb 16 is after endDate 2027-02-15 -> null
      expect(getSubscriptionDueDateForMonth(bounded, '2027-02')).toBeNull()

      const oneTime = makeSub({
        id: 's3',
        name: 'Lab Fee',
        type: 'one-time',
        dueDate: '2026-12-10',
      })
      expect(getSubscriptionDueDateForMonth(oneTime, '2026-12')).toBe(
        '2026-12-10',
      )
      expect(getSubscriptionDueDateForMonth(oneTime, '2027-01')).toBeNull()
    })
  })

  describe('occurrences & cross-month due reminders', () => {
    it('classifies paid, overdue, due-today, and upcoming occurrences and summarizes totals', () => {
      const subs: Subscription[] = [
        makeSub({
          id: 'paid',
          name: 'Spotify',
          amount: 149,
          dueDay: 5,
          paidMonths: {
            '2026-11': {
              paidAt: '2026-11-05T09:00:00+08:00',
              transactionId: 'tx-1',
              amount: 149,
            },
          },
        }),
        makeSub({ id: 'overdue', name: 'Gym', amount: 800, dueDay: 10 }),
        makeSub({ id: 'today', name: 'Load', amount: 99, dueDay: 20 }),
        makeSub({ id: 'upcoming', name: 'PayLater', amount: 1530, dueDay: 28 }),
      ]

      const occs = getSubscriptionOccurrencesForMonth(
        subs,
        '2026-11',
        '2026-11-20',
      )
      expect(occs.map((o) => o.status)).toEqual([
        'overdue',
        'due-today',
        'upcoming',
        'paid',
      ])

      const summary = summarizeOccurrences(occs)
      expect(summary).toEqual({
        total: 2578,
        paid: 149,
        remaining: 2429,
        overdueCount: 1,
        unpaidCount: 3,
        paidCount: 1,
        count: 4,
      })
    })

    it('detects cross-month Dec -> Jan reminders within 3 days and skips disabled/paid subs', () => {
      const subs: Subscription[] = [
        makeSub({
          id: 'dec-overdue',
          name: 'Overdue Sub',
          dueDay: 28,
          activeMonths: [12],
        }),
        makeSub({
          id: 'dec-today',
          name: 'Today Sub',
          dueDay: 30,
          activeMonths: [12],
        }),
        makeSub({
          id: 'jan-2d',
          name: 'New Year Sub',
          dueDay: 1,
          activeMonths: [1],
        }),
        makeSub({
          id: 'jan-3d',
          name: 'Jan Second Sub',
          dueDay: 2,
          activeMonths: [1],
        }),
        makeSub({
          id: 'jan-4d',
          name: 'Too Far Sub',
          dueDay: 3,
          activeMonths: [1],
        }),
        makeSub({
          id: 'muted',
          name: 'Muted Sub',
          dueDay: 31,
          activeMonths: [12],
          reminderEnabled: false,
        }),
      ]

      const reminders = getActiveDueReminders(subs, '2026-12-30')
      expect(reminders.map((r) => [r.subscription.id, r.urgency])).toEqual([
        ['dec-overdue', 'overdue'],
        ['dec-today', 'due-today'],
        ['jan-2d', 'due-soon'],
        ['jan-3d', 'due-3d'],
      ])
    })

    it('handles flexible (no-due-date) payables: partial payments, rollover, no overdue alerts, and no next-month double count', () => {
      const flexUnpaid = makeSub({
        id: 'flex-1',
        name: 'Owe Marco',
        type: 'flexible',
        amount: 500,
        activeMonths: [],
        reminderEnabled: false,
        paidAmount: 200,
        payments: [
          {
            id: 'p1',
            amount: 200,
            date: '2026-11-18',
            wallet: 'ewallet',
            transactionId: 'tx-p1',
            paidAt: '2026-11-18T10:00:00+08:00',
          },
        ],
      })

      // Viewing Nov 2026 while today is Nov 25: 200 paid in Nov + 300 remaining = 500 total, 0 overdue
      const novOccs = getSubscriptionOccurrencesForMonth(
        [flexUnpaid],
        '2026-11',
        '2026-11-25',
      )
      expect(novOccs).toHaveLength(1)
      expect(novOccs[0].status).toBe('flexible')
      expect(summarizeOccurrences(novOccs)).toEqual({
        total: 500,
        paid: 200,
        remaining: 300,
        overdueCount: 0,
        unpaidCount: 1,
        paidCount: 0,
        count: 1,
      })

      // Viewing Next Month (Dec 2026 while today is Nov 25): not duplicated in Next Month
      expect(
        getSubscriptionOccurrencesForMonth(
          [flexUnpaid],
          '2026-12',
          '2026-11-25',
        ),
      ).toHaveLength(0)

      // Never generates overdue/countdown reminders
      expect(getActiveDueReminders([flexUnpaid], '2026-11-25')).toEqual([])

      // Once December arrives (today = 2026-12-05), remaining 300 rolls over into Dec, while Nov keeps 200 paid history
      const decRollover = getSubscriptionOccurrencesForMonth(
        [flexUnpaid],
        '2026-12',
        '2026-12-05',
      )
      expect(summarizeOccurrences(decRollover)).toMatchObject({
        total: 300,
        paid: 0,
        remaining: 300,
        unpaidCount: 1,
      })
      const novHistory = getSubscriptionOccurrencesForMonth(
        [flexUnpaid],
        '2026-11',
        '2026-12-05',
      )
      expect(novHistory[0].status).toBe('paid')
      expect(summarizeOccurrences(novHistory)).toMatchObject({
        total: 200,
        paid: 200,
        remaining: 0,
        paidCount: 1,
      })
    })
  })

  describe('date boundary helpers', () => {
    it('steps across month and year boundaries in addDaysToYMD and getPrevMonthKey', () => {
      expect(addDaysToYMD('2026-11-30', 1)).toBe('2026-12-01')
      expect(addDaysToYMD('2026-12-31', 1)).toBe('2027-01-01')
      expect(getPrevMonthKey('2027-01')).toBe('2026-12')
      expect(getPrevMonthKey('2026-11')).toBe('2026-10')
    })
  })
})
