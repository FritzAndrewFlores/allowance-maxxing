import type {
  Subscription,
  Transaction,
  UserProfile,
} from '../types'
import { getManilaToday, pad2 } from './format'
import {
  getCurrentMonthKey,
  getDaysInMonth,
  getNextMonthKey,
  getSubscriptionOccurrencesForMonth,
} from './subscriptions'

export interface MonthlySummary {
  income: number
  expenses: number
  net: number
  txCount: number
}

export interface WeeklyCashflowPoint {
  week: string
  income: number
  expenses: number
}

export interface BalanceTimelinePoint {
  day: string
  date: string
  actual: number | null
  projected: number | null
}

export interface CategorySpendItem {
  category: string
  amount: number
  percentage: number
  count: number
  color: string
}

const CATEGORY_COLORS = [
  'var(--chart-cat-1)',
  'var(--chart-cat-2)',
  'var(--chart-cat-3)',
  'var(--chart-cat-4)',
  'var(--chart-cat-5)',
  'var(--chart-cat-6)',
  'var(--chart-cat-7)',
  'var(--chart-cat-8)',
  'var(--chart-cat-9)',
]

export function buildMonthlySummary(
  transactions: Transaction[],
  monthKey: string,
): MonthlySummary {
  let income = 0
  let expenses = 0
  let txCount = 0

  for (const tx of transactions) {
    if (tx.date.slice(0, 7) !== monthKey) continue
    if (tx.type === 'transfer' || tx.source === 'loan') continue
    txCount += 1
    if (tx.type === 'income') income += tx.amount
    else if (tx.type === 'expense') expenses += tx.amount
  }

  return {
    income,
    expenses,
    net: income - expenses,
    txCount,
  }
}

export function buildWeeklyIncomeVsExpense(
  transactions: Transaction[],
  monthKey: string,
): WeeklyCashflowPoint[] {
  const [year, month] = monthKey.split('-').map(Number)
  const daysInMonth = getDaysInMonth(year, month)

  const buckets: Array<{ label: string; start: number; end: number }> = [
    { label: 'Days 1–7', start: 1, end: 7 },
    { label: 'Days 8–14', start: 8, end: 14 },
    { label: 'Days 15–21', start: 15, end: 21 },
    { label: 'Days 22–28', start: 22, end: 28 },
  ]
  if (daysInMonth > 28) {
    buckets.push({
      label: daysInMonth === 29 ? 'Day 29' : `Days 29–${daysInMonth}`,
      start: 29,
      end: daysInMonth,
    })
  }

  const points: WeeklyCashflowPoint[] = buckets.map((b) => ({
    week: b.label,
    income: 0,
    expenses: 0,
  }))

  for (const tx of transactions) {
    if (tx.date.slice(0, 7) !== monthKey) continue
    if (tx.type === 'transfer' || tx.source === 'loan') continue
    const day = Number(tx.date.slice(8, 10))
    const idx = Math.min(points.length - 1, Math.floor((day - 1) / 7))
    if (idx < 0) continue
    if (tx.type === 'income') {
      points[idx].income += tx.amount
    } else if (tx.type === 'expense') {
      points[idx].expenses += tx.amount
    }
  }

  return points
}

/**
 * Builds daily Actual + Projected balance timeline for the selected month.
 * - Actual line plots up to `today`.
 * - Projected line connects at `today` (or carries forward through intermediate
 *   months when viewing a future month) and deducts unpaid subscriptions/dues (-).
 */
export function buildBalanceOverTime(
  profile: UserProfile,
  transactions: Transaction[],
  subscriptions: Subscription[],
  monthKey: string,
  today = getManilaToday(),
): {
  points: BalanceTimelinePoint[]
  endActualBalance: number | null
  endProjectedBalance: number
} {
  const [year, month] = monthKey.split('-').map(Number)
  const daysInMonth = getDaysInMonth(year, month)
  const monthStart = `${monthKey}-01`
  const currentMonthKey = getCurrentMonthKey(today)

  // Map actual transaction net change by YYYY-MM-DD
  const txNetByDate = new Map<string, number>()
  let actualBeforeMonth = profile.startingBalance ?? 0
  let actualUpToToday = profile.startingBalance ?? 0

  for (const tx of transactions) {
    if (tx.type === 'transfer') continue
    const delta = tx.type === 'income' ? tx.amount : -tx.amount
    txNetByDate.set(tx.date, (txNetByDate.get(tx.date) ?? 0) + delta)
    if (tx.date < monthStart) {
      actualBeforeMonth += delta
    }
    if (tx.date <= today) {
      actualUpToToday += delta
    }
  }

  // Helper to build unpaid subscription deltas for a month
  const getProjectedMonthDeltas = (targetMonth: string) => {
    const [tYear, tMonth] = targetMonth.split('-').map(Number)
    const targetDaysInMonth = getDaysInMonth(tYear, tMonth)
    const duesByDate = new Map<string, number>()
    let overdueUnpaidInMonth = 0
    const occs = getSubscriptionOccurrencesForMonth(
      subscriptions,
      targetMonth,
      today,
    )
    for (const occ of occs) {
      if (occ.status === 'paid') continue
      if (occ.status === 'flexible' || !occ.dueDate) {
        const monthEndYmd = `${targetMonth}-${pad2(targetDaysInMonth)}`
        const rem = occ.flexibleRemaining ?? occ.subscription.amount
        duesByDate.set(monthEndYmd, (duesByDate.get(monthEndYmd) ?? 0) + rem)
        continue
      }
      if (occ.dueDate < today && targetMonth === currentMonthKey) {
        overdueUnpaidInMonth += occ.subscription.amount
      } else {
        duesByDate.set(
          occ.dueDate,
          (duesByDate.get(occ.dueDate) ?? 0) + occ.subscription.amount,
        )
      }
    }

    return { duesByDate, overdueUnpaidInMonth }
  }

  const points: BalanceTimelinePoint[] = []

  // Case 1: Selected month is completely in the past (< currentMonthKey)
  if (monthKey < currentMonthKey) {
    let running = actualBeforeMonth
    for (let day = 1; day <= daysInMonth; day++) {
      const ymd = `${monthKey}-${pad2(day)}`
      running += txNetByDate.get(ymd) ?? 0
      points.push({
        day: String(day),
        date: ymd,
        actual: Number(running.toFixed(2)),
        projected: null,
      })
    }
    return {
      points,
      endActualBalance: Number(running.toFixed(2)),
      endProjectedBalance: Number(running.toFixed(2)),
    }
  }

  // Case 2: Selected month is the current month
  if (monthKey === currentMonthKey) {
    const { duesByDate, overdueUnpaidInMonth } =
      getProjectedMonthDeltas(monthKey)

    let actualRunning = actualBeforeMonth
    let projectedRunning = actualBeforeMonth
    let lastActual: number | null = null

    for (let day = 1; day <= daysInMonth; day++) {
      const ymd = `${monthKey}-${pad2(day)}`
      const txDelta = txNetByDate.get(ymd) ?? 0

      if (ymd < today) {
        actualRunning += txDelta
        lastActual = Number(actualRunning.toFixed(2))
        points.push({
          day: String(day),
          date: ymd,
          actual: lastActual,
          projected: null,
        })
      } else if (ymd === today) {
        actualRunning += txDelta
        lastActual = Number(actualRunning.toFixed(2))
        const todayUnpaidDues = duesByDate.get(ymd) ?? 0
        projectedRunning =
          actualRunning - todayUnpaidDues - overdueUnpaidInMonth
        points.push({
          day: String(day),
          date: ymd,
          actual: lastActual,
          projected: Number(projectedRunning.toFixed(2)),
        })
      } else {
        const unpaidDues = duesByDate.get(ymd) ?? 0
        projectedRunning += txDelta - unpaidDues
        points.push({
          day: String(day),
          date: ymd,
          actual: null,
          projected: Number(projectedRunning.toFixed(2)),
        })
      }
    }

    return {
      points,
      endActualBalance: lastActual,
      endProjectedBalance: Number(projectedRunning.toFixed(2)),
    }
  }

  // Case 3: Selected month is in the future (> currentMonthKey)
  // Roll projected balance forward from today through intermediate months
  let projectedRunning = actualUpToToday
  let cursorMonth = currentMonthKey
  let guard = 0

  while (cursorMonth < monthKey && guard < 24) {
    const [cy, cm] = cursorMonth.split('-').map(Number)
    const cDays = getDaysInMonth(cy, cm)
    const { duesByDate, overdueUnpaidInMonth } =
      getProjectedMonthDeltas(cursorMonth)

    if (cursorMonth === currentMonthKey) {
      projectedRunning -= overdueUnpaidInMonth
    }

    for (let d = 1; d <= cDays; d++) {
      const ymd = `${cursorMonth}-${pad2(d)}`
      if (ymd < today) continue
      const futureTx = ymd > today ? (txNetByDate.get(ymd) ?? 0) : 0
      projectedRunning += futureTx - (duesByDate.get(ymd) ?? 0)
    }

    cursorMonth = getNextMonthKey(cursorMonth)
    guard += 1
  }

  const { duesByDate } = getProjectedMonthDeltas(monthKey)
  for (let day = 1; day <= daysInMonth; day++) {
    const ymd = `${monthKey}-${pad2(day)}`
    projectedRunning +=
      (txNetByDate.get(ymd) ?? 0) - (duesByDate.get(ymd) ?? 0)
    points.push({
      day: String(day),
      date: ymd,
      actual: null,
      projected: Number(projectedRunning.toFixed(2)),
    })
  }

  return {
    points,
    endActualBalance: null,
    endProjectedBalance: Number(projectedRunning.toFixed(2)),
  }
}

export function buildSpendingByCategory(
  transactions: Transaction[],
  monthKey: string,
): CategorySpendItem[] {
  const map = new Map<string, { amount: number; count: number }>()
  let totalExpense = 0

  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.source === 'loan') continue
    if (tx.date.slice(0, 7) !== monthKey) continue
    totalExpense += tx.amount
    const prev = map.get(tx.category) ?? { amount: 0, count: 0 }
    map.set(tx.category, {
      amount: prev.amount + tx.amount,
      count: prev.count + 1,
    })
  }

  if (totalExpense <= 0) return []

  return Array.from(map.entries())
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([category, info], idx) => ({
      category,
      amount: Number(info.amount.toFixed(2)),
      percentage: Number(((info.amount / totalExpense) * 100).toFixed(1)),
      count: info.count,
      color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
    }))
}
