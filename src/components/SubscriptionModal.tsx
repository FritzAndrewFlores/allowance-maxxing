import { Bell, Calendar, HandCoins, Repeat, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type {
  NewSubscriptionInput,
  Subscription,
  SubscriptionType,
  WalletType,
} from '../types'
import { formatPeso, getManilaToday } from '../utils/format'
import {
  getCurrentMonthKey,
  getFlexiblePaidAmount,
  getMonthNumber,
  getNextMonthKey,
  MONTHS,
} from '../utils/subscriptions'
import { ModalPortal } from './ModalPortal'

export type SubscriptionModalPreset =
  | 'default'
  | 'this-month-only'
  | 'flexible'

interface SubscriptionModalProps {
  open: boolean
  editingSubscription?: Subscription | null
  preset?: SubscriptionModalPreset
  onClose: () => void
  onSubmit: (data: NewSubscriptionInput, editingId?: string) => Promise<void>
}

function SubscriptionForm({
  editingSubscription,
  preset = 'default',
  onClose,
  onSubmit,
}: Omit<SubscriptionModalProps, 'open'>) {
  const today = getManilaToday()
  const currentMonthKey = getCurrentMonthKey(today)
  const currentMonthNum = getMonthNumber(currentMonthKey)
  const nextMonthNum = getMonthNumber(getNextMonthKey(currentMonthKey))

  const existingFlexiblePaid = editingSubscription
    ? getFlexiblePaidAmount(editingSubscription)
    : 0
  const lockFlexibleType =
    editingSubscription?.type === 'flexible' &&
    (editingSubscription.payments?.length ?? 0) > 0

  const [type, setType] = useState<SubscriptionType>(() =>
    editingSubscription
      ? editingSubscription.type
      : preset === 'this-month-only'
        ? 'one-time'
        : preset === 'flexible'
          ? 'flexible'
          : 'recurring',
  )
  const [name, setName] = useState(() => editingSubscription?.name || '')
  const [amount, setAmount] = useState(() =>
    editingSubscription ? String(editingSubscription.amount) : '',
  )
  const [wallet, setWallet] = useState<WalletType>(() =>
    editingSubscription?.wallet ??
    (editingSubscription?.type === 'flexible' || preset === 'flexible'
      ? 'cash'
      : 'ewallet'),
  )
  const [dueDay, setDueDay] = useState(() =>
    editingSubscription
      ? String(editingSubscription.dueDay || 1)
      : preset === 'this-month-only'
        ? String(Number(today.slice(8, 10)) || 15)
        : '15',
  )
  const [dueDate, setDueDate] = useState(
    () => editingSubscription?.dueDate || today,
  )
  const [activeMonths, setActiveMonths] = useState<number[]>(() =>
    editingSubscription
      ? editingSubscription.activeMonths.length > 0
        ? [...editingSubscription.activeMonths]
        : [currentMonthNum]
      : preset === 'this-month-only'
        ? [currentMonthNum]
        : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  )
  const [startDate, setStartDate] = useState(
    () => editingSubscription?.startDate || '',
  )
  const [endDate, setEndDate] = useState(
    () => editingSubscription?.endDate || '',
  )
  const [notes, setNotes] = useState(() => editingSubscription?.notes || '')
  const [reminderEnabled, setReminderEnabled] = useState(
    () => editingSubscription?.reminderEnabled ?? true,
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: saving,
  })

  const toggleMonth = (monthNum: number) => {
    setActiveMonths((prev) =>
      prev.includes(monthNum)
        ? prev.filter((m) => m !== monthNum)
        : [...prev, monthNum].sort((a, b) => a - b),
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedName = name.trim()
    const parsedAmount = parseFloat(amount)

    if (!trimmedName) {
      setError('Please enter a name for this subscription or fee.')
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter an amount greater than 0.')
      return
    }
    if (type === 'flexible' && parsedAmount < existingFlexiblePaid) {
      setError(
        `Amount cannot be less than already paid (${formatPeso(existingFlexiblePaid)}).`,
      )
      return
    }

    if (type === 'recurring') {
      const parsedDay = parseInt(dueDay, 10)
      if (!Number.isFinite(parsedDay) || parsedDay < 1 || parsedDay > 31) {
        setError('Due day must be between 1 and 31.')
        return
      }
      if (activeMonths.length === 0) {
        setError('Select at least one active month.')
        return
      }
      if (startDate && endDate && startDate > endDate) {
        setError('End date cannot be earlier than start date.')
        return
      }
    } else if (type === 'one-time' && !dueDate) {
      setError('Please pick a due date for this one-time fee.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const dueDayVal =
        type === 'recurring'
          ? Math.min(31, Math.max(1, parseInt(dueDay, 10) || 1))
          : type === 'one-time'
            ? Number(dueDate.slice(8, 10)) || 1
            : 1

      await onSubmit(
        {
          name: trimmedName,
          amount: parsedAmount,
          type,
          dueDay: dueDayVal,
          ...(type === 'one-time' ? { dueDate } : {}),
          activeMonths: type === 'recurring' ? activeMonths : [],
          ...(type === 'recurring' && startDate ? { startDate } : {}),
          ...(type === 'recurring' && endDate ? { endDate } : {}),
          wallet,
          notes: notes.trim(),
          reminderEnabled: type === 'flexible' ? false : reminderEnabled,
        },
        editingSubscription?.id,
      )
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save subscription.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalPortal
      onBackdropClick={() => {
        if (!saving) onClose()
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        className="animate-sheet-in am-modal-sheet w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-zinc-800/80 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center -mt-2 mb-3">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-zinc-50">
              {editingSubscription
                ? 'Edit Subscription / Due'
                : preset === 'this-month-only'
                  ? 'Add Fee for This Month'
                  : preset === 'flexible'
                    ? 'Add Flexible Due (No Date)'
                    : 'New Subscription / Due'}
            </h2>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close"
              className="am-hw-icon-btn h-8 w-8 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3-Way Type Switcher */}
        <div className="am-hw-bezel grid grid-cols-3 gap-1.5 p-1 rounded-full mb-5">
          <button
            type="button"
            disabled={lockFlexibleType}
            onClick={() => {
              setType('recurring')
              if (!editingSubscription) setWallet('ewallet')
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              type === 'recurring'
                ? 'am-glow-btn am-glow-emerald'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Repeat className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Recurring</span>
          </button>
          <button
            type="button"
            disabled={lockFlexibleType}
            onClick={() => {
              setType('one-time')
              if (!editingSubscription) setWallet('ewallet')
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              type === 'one-time'
                ? 'am-glow-btn am-glow-amber'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">One-time</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setType('flexible')
              if (!editingSubscription) setWallet('cash')
            }}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
              type === 'flexible'
                ? 'am-glow-btn am-glow-sky'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <HandCoins className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">No Date</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Name
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  type === 'flexible'
                    ? 'e.g. Owe Marco, Org shirt, Group lunch'
                    : 'e.g. Gym, TikTok PayLater'
                }
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Amount (₱)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm font-semibold text-zinc-50 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {type === 'recurring' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Due Day of Month (1–31)
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  Months with fewer days automatically use the last day of that
                  month.
                </p>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-medium text-zinc-400">
                    Active Months ({activeMonths.length}/12)
                  </label>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
                      }
                      className="am-glow-btn am-glow-neutral px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMonths([currentMonthNum])}
                      className="am-glow-btn am-glow-emerald px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      This month
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMonths([nextMonthNum])}
                      className="am-glow-btn am-glow-neutral px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      Next month
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMonths([])}
                      className="am-glow-btn am-glow-neutral px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-px bg-zinc-800/80 border border-zinc-800/80 select-none">
                  {MONTHS.map((m) => {
                    const selected = activeMonths.includes(m.num)
                    return (
                      <button
                        key={m.num}
                        type="button"
                        onClick={() => toggleMonth(m.num)}
                        className={`py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'am-glow-btn am-glow-emerald'
                            : 'bg-zinc-950 text-zinc-400 hover:bg-zinc-800/45 hover:text-zinc-200'
                        }`}
                      >
                        {m.short}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Start Date (optional)
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    End Date (optional)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </>
          ) : type === 'one-time' ? (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Due Date
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Applies only to the month of this date.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-sky-400/25 bg-sky-400/8 px-3.5 py-2.5 text-xs text-sky-200/90 leading-relaxed">
              No exact deadline — stays in <strong>This Month</strong> without
              overdue alerts and supports full or partial payments whenever
              you&apos;re ready.
            </div>
          )}

          {/* Preferred Payment Wallet */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Preferred payment wallet (can still choose when paying)
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
              {(['cash', 'ewallet'] as const).map((w) => {
                const active = wallet === w
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWallet(w)}
                    className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      active
                        ? w === 'ewallet'
                          ? 'am-glow-btn am-glow-sky'
                          : 'am-glow-btn am-glow-neutral'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    {w === 'cash' ? 'Cash' : 'E-Wallet (GCash / Maya)'}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Notes (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                type === 'flexible'
                  ? 'e.g. Pay back when allowance arrives, via GCash...'
                  : 'e.g. Auto-debit via GCash, installment 2 of 6'
              }
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {type !== 'flexible' && (
            <label className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-zinc-400" />
                <div>
                  <p className="text-xs font-medium text-zinc-200">
                    Due reminders
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    3 days before, 1 day before, and on due date
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-500 rounded cursor-pointer"
              />
            </label>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`am-glow-btn px-5 py-3 rounded-full text-sm font-semibold active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed ${
                type === 'flexible'
                  ? 'am-glow-sky'
                  : type === 'one-time'
                    ? 'am-glow-amber'
                    : 'am-glow-emerald'
              }`}
            >
              {saving
                ? 'Saving...'
                : editingSubscription
                  ? 'Save Changes'
                  : type === 'flexible'
                    ? 'Add Flexible Due'
                    : type === 'one-time'
                      ? 'Add One-Time Fee'
                      : 'Add Subscription'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  )
}

export function SubscriptionModal(props: SubscriptionModalProps) {
  if (!props.open) return null
  const formKey = props.editingSubscription?.id ?? props.preset ?? 'default'
  return <SubscriptionForm key={formKey} {...props} />
}
