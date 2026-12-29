import type { Subscription, SubscriptionPaymentRecord } from '../types'
import {
  getManilaToday,
  monthYearFormatter,
  pad2,
  shortMonthYearFormatter,
} from './format'

export const MONTHS = [
  { num: 1, short: 'Jan', full: 'January' },
  { num: 2, short: 'Feb', full: 'February' },
  { num: 3, short: 'Mar', full: 'March' },
  { num: 4, short: 'Apr', full: 'April' },
  { num: 5, short: 'May', full: 'May' },
  { num: 6, short: 'Jun', full: 'June' },
  { num: 7, short: 'Jul', full: 'July' },
  { num: 8, short: 'Aug', full: 'August' },
  { num: 9, short: 'Sep', full: 'September' },
  { num: 10, short: 'Oct', full: 'October' },
  { num: 11, short: 'Nov', full: 'November' },
  { num: 12, short: 'Dec', full: 'December' },
] as const

export type SubscriptionMonthStatus =
  | 'paid'
  | 'overdue'
  | 'due-today'
  | 'upcoming'
  | 'flexible'

export interface SubscriptionOccurrence {
  subscription: Subscription
  monthKey: string
  /** YYYY-MM-DD for dated dues; '' for flexible no-due-date items */
  dueDate: string
  status: SubscriptionMonthStatus
  payment?: SubscriptionPaymentRecord
  /** For flexible items: total paid during this specific monthKey */
  flexiblePaidInMonth?: number
  /** For flexible items: unpaid balance still remaining right now */
  flexibleRemaining?: number
}

export function getFlexiblePaidAmount(sub: Subscription): number {
  if (sub.type !== 'flexible') return 0
  const fromField =
    typeof sub.paidAmount === 'number' && Number.isFinite(sub.paidAmount)
      ? sub.paidAmount
      : Array.isArray(sub.payments)
        ? sub.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        : 0
  return Math.min(sub.amount, Math.max(0, Number(fromField.toFixed(2))))
}

export function getFlexibleRemaining(sub: Subscription): number {
  if (sub.type !== 'flexible') return 0
  return Math.max(
    0,
    Number((sub.amount - getFlexiblePaidAmount(sub)).toFixed(2)),
  )
}

export function getMonthKeyFromYMD(ymd: string): string {
  return ymd.slice(0, 7)
}

export function getCurrentMonthKey(today = getManilaToday()): string {
  return today.slice(0, 7)
}

export function getNextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (m === 12) {
    return `${y + 1}-01`
  }
  return `${y}-${pad2(m + 1)}`
}

export function getPrevMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (m === 1) return `${y - 1}-12`
  return `${y}-${pad2(m - 1)}`
}

export function getMonthNumber(monthKey: string): number {
  return Number(monthKey.split('-')[1])
}

export function formatMonthYear(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m) return monthKey
  const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0))
  return monthYearFormatter.format(dt)
}

export function formatShortMonthYear(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m) return monthKey
  const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0))
  return shortMonthYearFormatter.format(dt)
}

export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate()
}

/**
 * Returns the due date (YYYY-MM-DD) for a subscription in the given monthKey (YYYY-MM),
 * or null if the subscription is not active in that month.
 */
export function getSubscriptionDueDateForMonth(
  sub: Subscription,
  monthKey: string,
): string | null {
  if (sub.type === 'flexible') {
    return null
  }
  if (sub.type === 'one-time') {
    if (!sub.dueDate) return null
    return sub.dueDate.slice(0, 7) === monthKey ? sub.dueDate : null
  }

  const [year, month] = monthKey.split('-').map(Number)
  if (!year || !month) return null

  const activeMonths = Array.isArray(sub.activeMonths) ? sub.activeMonths : []
  if (!activeMonths.includes(month)) return null

  const maxDay = getDaysInMonth(year, month)
  const clampedDay = Math.min(Math.max(1, Math.round(sub.dueDay || 1)), maxDay)
  const dueDate = `${year}-${pad2(month)}-${pad2(clampedDay)}`

  if (sub.startDate && dueDate < sub.startDate) return null
  if (sub.endDate && dueDate > sub.endDate) return null

  return dueDate
}

export function getSubscriptionOccurrencesForMonth(
  subscriptions: Subscription[],
  monthKey: string,
  today = getManilaToday(),
): SubscriptionOccurrence[] {
  const occurrences: SubscriptionOccurrence[] = []
  const currentMonthKey = getCurrentMonthKey(today)

  for (const sub of subscriptions) {
    if (sub.type === 'flexible') {
      const payments = Array.isArray(sub.payments) ? sub.payments : []
      const monthPayments = payments.filter(
        (p) => p.date.slice(0, 7) === monthKey,
      )
      const paidInMonth = Number(
        monthPayments
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          .toFixed(2),
      )
      const totalPaid = getFlexiblePaidAmount(sub)
      const remaining = getFlexibleRemaining(sub)

      if (monthKey === currentMonthKey) {
        if (remaining > 0) {
          occurrences.push({
            subscription: sub,
            monthKey,
            dueDate: '',
            status: 'flexible',
            flexiblePaidInMonth: paidInMonth,
            flexibleRemaining: remaining,
          })
        } else if (
          paidInMonth > 0 ||
          (totalPaid > 0 && (sub.updatedAt ?? '').slice(0, 7) === monthKey)
        ) {
          const latest =
            monthPayments[monthPayments.length - 1] ??
            payments[payments.length - 1]
          occurrences.push({
            subscription: sub,
            monthKey,
            dueDate: '',
            status: 'paid',
            flexiblePaidInMonth: paidInMonth || totalPaid,
            flexibleRemaining: 0,
            ...(latest
              ? {
                  payment: {
                    paidAt: latest.paidAt,
                    transactionId: latest.transactionId,
                    amount: paidInMonth || totalPaid,
                    wallet: latest.wallet,
                  },
                }
              : {}),
          })
        }
      } else if (monthKey < currentMonthKey && paidInMonth > 0) {
        const latestInMonth = monthPayments[monthPayments.length - 1]
        occurrences.push({
          subscription: sub,
          monthKey,
          dueDate: '',
          status: 'paid',
          flexiblePaidInMonth: paidInMonth,
          flexibleRemaining: 0,
          ...(latestInMonth
            ? {
                payment: {
                  paidAt: latestInMonth.paidAt,
                  transactionId: latestInMonth.transactionId,
                  amount: paidInMonth,
                  wallet: latestInMonth.wallet,
                },
              }
            : {}),
        })
      }
      continue
    }

    const dueDate = getSubscriptionDueDateForMonth(sub, monthKey)
    if (!dueDate) continue

    const payment = sub.paidMonths?.[monthKey]
    let status: SubscriptionMonthStatus
    if (payment) {
      status = 'paid'
    } else if (dueDate < today) {
      status = 'overdue'
    } else if (dueDate === today) {
      status = 'due-today'
    } else {
      status = 'upcoming'
    }

    occurrences.push({
      subscription: sub,
      monthKey,
      dueDate,
      status,
      payment,
    })
  }

  const statusOrder: Record<SubscriptionMonthStatus, number> = {
    overdue: 0,
    'due-today': 1,
    upcoming: 2,
    flexible: 3,
    paid: 4,
  }

  return occurrences.sort((a, b) => {
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status]
    }
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate)
    }
    return a.subscription.name.localeCompare(b.subscription.name)
  })
}

export function summarizeOccurrences(occurrences: SubscriptionOccurrence[]) {
  let total = 0
  let paid = 0
  let remaining = 0
  let overdueCount = 0
  let unpaidCount = 0
  let paidCount = 0

  for (const occ of occurrences) {
    if (occ.subscription.type === 'flexible') {
      const paidHere = occ.flexiblePaidInMonth ?? 0
      const remHere = occ.flexibleRemaining ?? 0
      total += paidHere + remHere
      paid += paidHere
      remaining += remHere
      if (occ.status === 'paid') {
        paidCount += 1
      } else {
        unpaidCount += 1
      }
      continue
    }

    const amt = occ.payment ? occ.payment.amount : occ.subscription.amount
    total += amt
    if (occ.status === 'paid') {
      paid += amt
      paidCount += 1
    } else {
      remaining += occ.subscription.amount
      unpaidCount += 1
      if (occ.status === 'overdue') {
        overdueCount += 1
      }
    }
  }

  return {
    total: Number(total.toFixed(2)),
    paid: Number(paid.toFixed(2)),
    remaining: Number(remaining.toFixed(2)),
    overdueCount,
    unpaidCount,
    paidCount,
    count: occurrences.length,
  }
}

export function formatActiveMonthsSummary(activeMonths: number[]): string {
  const uniqueSorted = Array.from(new Set(activeMonths))
    .filter((m) => m >= 1 && m <= 12)
    .sort((a, b) => a - b)

  if (uniqueSorted.length === 0) return 'No months selected'
  if (uniqueSorted.length === 12) return 'Every month'
  return uniqueSorted
    .map((m) => MONTHS.find((item) => item.num === m)?.short ?? String(m))
    .join(', ')
}
