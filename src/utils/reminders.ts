import type { Subscription } from '../types'
import { diffDaysYMD, formatPeso, getManilaToday } from './format'
import {
  getCurrentMonthKey,
  getNextMonthKey,
  getSubscriptionOccurrencesForMonth,
} from './subscriptions'

export type ReminderUrgency =
  | 'overdue'
  | 'due-today'
  | 'due-1d'
  | 'due-soon'
  | 'due-3d'

export interface DueReminder {
  id: string
  subscription: Subscription
  monthKey: string
  dueDate: string
  daysUntilDue: number
  urgency: ReminderUrgency
  /** True on exact push notification milestones (3 days before, 1 day before, due date) */
  isPushMilestone: boolean
  label: string
}

export interface NotificationItem {
  id: string
  kind: 'due'
  title: string
  subtitle: string
  amount: number
  urgency: 'overdue' | 'due-today' | 'upcoming'
  dueReminder: DueReminder
}

export function buildNotificationItems(
  dueReminders: DueReminder[],
): NotificationItem[] {
  return dueReminders.map((rem) => ({
    id: `due:${rem.id}:${rem.urgency}`,
    kind: 'due',
    title: rem.subscription.name,
    subtitle: rem.label,
    amount: rem.subscription.amount,
    urgency:
      rem.urgency === 'overdue'
        ? 'overdue'
        : rem.urgency === 'due-today' || rem.urgency === 'due-1d'
          ? 'due-today'
          : 'upcoming',
    dueReminder: rem,
  }))
}

/**
 * Returns all active reminders for unpaid subscriptions with reminderEnabled = true
 * that are overdue or due within the next 3 days (3d, 2d, 1d, today).
 * Checks both this month and next month so cross-month reminders work.
 */
export function getActiveDueReminders(
  subscriptions: Subscription[],
  today = getManilaToday(),
): DueReminder[] {
  const thisMonthKey = getCurrentMonthKey(today)
  const nextMonthKey = getNextMonthKey(thisMonthKey)

  const candidates = [
    ...getSubscriptionOccurrencesForMonth(subscriptions, thisMonthKey, today),
    ...getSubscriptionOccurrencesForMonth(subscriptions, nextMonthKey, today),
  ]

  const reminders: DueReminder[] = []

  for (const occ of candidates) {
    if (occ.status === 'paid' || occ.status === 'flexible' || !occ.dueDate) {
      continue
    }
    if (!occ.subscription.reminderEnabled) continue

    const daysUntilDue = diffDaysYMD(today, occ.dueDate)
    if (daysUntilDue > 3) continue

    let urgency: ReminderUrgency
    let label: string
    let isPushMilestone = false

    if (daysUntilDue < 0) {
      const overdueDays = Math.abs(daysUntilDue)
      urgency = 'overdue'
      label = `Overdue by ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'}`
      isPushMilestone = true
    } else if (daysUntilDue === 0) {
      urgency = 'due-today'
      label = 'Due today'
      isPushMilestone = true
    } else if (daysUntilDue === 1) {
      urgency = 'due-1d'
      label = 'Due tomorrow (1 day left)'
      isPushMilestone = true
    } else if (daysUntilDue === 3) {
      urgency = 'due-3d'
      label = 'Due in 3 days'
      isPushMilestone = true
    } else {
      urgency = 'due-soon'
      label = `Due in ${daysUntilDue} days`
    }

    reminders.push({
      id: `${occ.subscription.id}:${occ.monthKey}`,
      subscription: occ.subscription,
      monthKey: occ.monthKey,
      dueDate: occ.dueDate,
      daysUntilDue,
      urgency,
      isPushMilestone,
      label,
    })
  }

  return reminders.sort((a, b) => {
    if (a.daysUntilDue !== b.daysUntilDue) {
      return a.daysUntilDue - b.daysUntilDue
    }
    return a.subscription.name.localeCompare(b.subscription.name)
  })
}

export function formatReminderNotificationText(reminder: DueReminder): {
  title: string
  body: string
} {
  const amountText = formatPeso(reminder.subscription.amount)
  if (reminder.daysUntilDue < 0) {
    return {
      title: `Overdue: ${reminder.subscription.name}`,
      body: `${amountText} was due on ${reminder.dueDate}. Open Allowance Maxxing to mark it paid.`,
    }
  }
  if (reminder.daysUntilDue === 0) {
    return {
      title: `Due Today: ${reminder.subscription.name}`,
      body: `${amountText} is due today (${reminder.dueDate}).`,
    }
  }
  if (reminder.daysUntilDue === 1) {
    return {
      title: `Due Tomorrow: ${reminder.subscription.name}`,
      body: `${amountText} is due tomorrow (${reminder.dueDate}).`,
    }
  }
  return {
    title: `Upcoming Due in ${reminder.daysUntilDue} Days: ${reminder.subscription.name}`,
    body: `${amountText} is due on ${reminder.dueDate}.`,
  }
}
