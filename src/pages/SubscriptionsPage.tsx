import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  HandCoins,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type TouchEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import type { SubscriptionModalPreset } from '../components/SubscriptionModal'
import { SubscriptionPayModal } from '../components/SubscriptionPayModal'
import type { Subscription, WalletType } from '../types'
import {
  diffDaysYMD,
  formatDisplayDate,
  formatPeso,
  formatShortDate,
  getManilaToday,
} from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import { getWalletLabel } from '../utils/ledger'
import {
  formatActiveMonthsSummary,
  formatMonthYear,
  formatOrdinalDay,
  getCurrentMonthKey,
  getFlexiblePaidAmount,
  getFlexibleRemaining,
  getNextMonthKey,
  getSubscriptionOccurrencesForMonth,
  summarizeOccurrences,
  type SubscriptionOccurrence,
} from '../utils/subscriptions'
import { Z_INDEX } from '../utils/zIndex'

type SubTab = 'this-month' | 'next-month' | 'all'

interface SubscriptionsPageProps {
  subscriptions: Subscription[]
  onAdd: (preset?: SubscriptionModalPreset) => void
  onEdit: (sub: Subscription) => void
  onDelete: (sub: Subscription) => Promise<void>
  onMarkPaid: (
    sub: Subscription,
    monthKey: string,
    wallet?: WalletType,
  ) => Promise<void>
  onMarkUnpaid: (sub: Subscription, monthKey: string) => Promise<void>
  onPayFlexible: (
    sub: Subscription,
    payment: {
      amount: number
      date: string
      wallet: WalletType
      note?: string
    },
  ) => Promise<void>
  onRevertFlexibleInstallment: (
    sub: Subscription,
    installmentId: string,
  ) => Promise<void>
  onToggleReminder: (sub: Subscription, enabled: boolean) => Promise<void>
}

function formatDueCountdown(daysUntil: number): string {
  if (daysUntil < 0) {
    const abs = Math.abs(daysUntil)
    return `Overdue by ${abs} ${abs === 1 ? 'day' : 'days'}`
  }
  if (daysUntil === 0) return 'Due today'
  if (daysUntil === 1) return 'Due in 1 day'
  return `Due in ${daysUntil} days`
}

interface SwipeableDueRowProps {
  enabled: boolean
  onSwipePaid: () => void
  rowClassName: string
  children: ReactNode
}

function SwipeableDueRow({
  enabled,
  onSwipePaid,
  rowClassName,
  children,
}: SwipeableDueRowProps) {
  const fgRef = useRef<HTMLDivElement | null>(null)
  const railRef = useRef<HTMLDivElement | null>(null)
  const labelRef = useRef<HTMLSpanElement | null>(null)
  const dragRef = useRef<{
    x: number
    y: number
    dx: number
    locked: 'x' | 'y' | null
  }>({ x: 0, y: 0, dx: 0, locked: null })

  if (!enabled) {
    return (
      <li className={`cv-list-item bg-transparent ${rowClassName}`}>
        {children}
      </li>
    )
  }

  const applySwipe = (dx: number, animate: boolean) => {
    if (fgRef.current) {
      fgRef.current.style.transition = animate
        ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none'
      fgRef.current.style.transform =
        dx > 0 ? `translate3d(${dx}px, 0, 0)` : ''
    }
    if (railRef.current) {
      railRef.current.style.opacity = dx > 0 ? '1' : '0'
      const ready = dx >= 76
      railRef.current.dataset.ready = ready ? 'true' : 'false'
      if (labelRef.current) {
        labelRef.current.textContent = ready
          ? 'Release to Mark Paid'
          : 'Swipe to Mark Paid'
      }
    }
  }

  const handleTouchStart = (e: TouchEvent<HTMLLIElement>) => {
    const t = e.touches[0]
    dragRef.current = { x: t.clientX, y: t.clientY, dx: 0, locked: null }
  }

  const handleTouchMove = (e: TouchEvent<HTMLLIElement>) => {
    const t = e.touches[0]
    const dx = t.clientX - dragRef.current.x
    const dy = t.clientY - dragRef.current.y

    if (!dragRef.current.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25 && dx > 0) {
        dragRef.current.locked = 'x'
      } else if (Math.abs(dy) > 10) {
        dragRef.current.locked = 'y'
      }
    }

    if (dragRef.current.locked === 'x') {
      const clamped = Math.max(0, Math.min(116, dx))
      dragRef.current.dx = clamped
      applySwipe(clamped, false)
    }
  }

  const handleTouchEnd = () => {
    const finalDx = dragRef.current.dx
    dragRef.current.dx = 0
    dragRef.current.locked = null
    if (finalDx === 0) return

    applySwipe(0, true)
    if (finalDx >= 76) {
      onSwipePaid()
    }
  }

  return (
    <li
      className="relative overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {/* Swipe reveal background (zero React re-renders during drag) */}
      <div
        ref={railRef}
        style={{ opacity: 0 }}
        className="pointer-events-none absolute inset-0 flex items-center pl-5 transition-colors bg-emerald-500/20 text-emerald-300 data-[ready=true]:bg-emerald-500 data-[ready=true]:text-zinc-950"
        aria-hidden="true"
      >
        <div className="flex items-center gap-2 text-xs font-bold">
          <Check className="h-4 w-4" />
          <span ref={labelRef}>Swipe to Mark Paid</span>
        </div>
      </div>

      {/* Foreground row */}
      <div ref={fgRef} className={`relative bg-transparent ${rowClassName}`}>
        {children}
      </div>
    </li>
  )
}

export function SubscriptionsPage({
  subscriptions,
  onAdd,
  onEdit,
  onDelete,
  onMarkPaid,
  onMarkUnpaid,
  onPayFlexible,
  onRevertFlexibleInstallment,
  onToggleReminder,
}: SubscriptionsPageProps) {
  const [tab, setTab] = useState<SubTab>('this-month')
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const addMenuRef = useRef<HTMLDivElement | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Subscription | null>(null)
  const [payingTarget, setPayingTarget] = useState<{
    subId: string
    monthKey: string
  } | null>(null)
  const [justPaidKey, setJustPaidKey] = useState<string | null>(null)
  const [undoToast, setUndoToast] = useState<{
    sub: Subscription
    monthKey: string
  } | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const justPaidTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!addMenuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [addMenuOpen])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      if (justPaidTimerRef.current) window.clearTimeout(justPaidTimerRef.current)
    }
  }, [])

  const today = getManilaToday()
  const thisMonthKey = getCurrentMonthKey(today)
  const nextMonthKey = getNextMonthKey(thisMonthKey)

  const thisMonthOccurrences = useMemo(
    () => getSubscriptionOccurrencesForMonth(subscriptions, thisMonthKey, today),
    [subscriptions, thisMonthKey, today],
  )
  const nextMonthOccurrences = useMemo(
    () => getSubscriptionOccurrencesForMonth(subscriptions, nextMonthKey, today),
    [subscriptions, nextMonthKey, today],
  )

  const thisMonthSummary = useMemo(
    () => summarizeOccurrences(thisMonthOccurrences),
    [thisMonthOccurrences],
  )
  const nextMonthSummary = useMemo(
    () => summarizeOccurrences(nextMonthOccurrences),
    [nextMonthOccurrences],
  )

  const activeMonthKey = tab === 'next-month' ? nextMonthKey : thisMonthKey
  const activeOccurrences =
    tab === 'next-month' ? nextMonthOccurrences : thisMonthOccurrences
  const activeSummary =
    tab === 'next-month' ? nextMonthSummary : thisMonthSummary

  const showUndoToast = (sub: Subscription, monthKey: string) => {
    setUndoToast({ sub, monthKey })
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setUndoToast(null)
    }, 5000)
  }

  const activePaySub = payingTarget
    ? (subscriptions.find((s) => s.id === payingTarget.subId) ?? null)
    : null

  const triggerPaidFeedback = (sub: Subscription, monthKey: string) => {
    const key = `${sub.id}:${monthKey}`
    setJustPaidKey(key)
    if (justPaidTimerRef.current) {
      window.clearTimeout(justPaidTimerRef.current)
    }
    justPaidTimerRef.current = window.setTimeout(
      () => setJustPaidKey(null),
      900,
    )
    showUndoToast(sub, monthKey)
  }

  /** Instant 1-gesture mobile swipe full payment (uses preferred wallet) & Undo button handler */
  const handleTogglePay = async (occ: SubscriptionOccurrence) => {
    const key = `${occ.subscription.id}:${occ.monthKey}`
    setBusyKey(key)
    setError(null)
    try {
      if (occ.status === 'paid') {
        setUndoToast(null)
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
        await onMarkUnpaid(occ.subscription, occ.monthKey)
        triggerHaptic('tap')
      } else {
        await onMarkPaid(
          occ.subscription,
          occ.monthKey,
          occ.subscription.wallet,
        )
        triggerHaptic('success')
        triggerPaidFeedback(occ.subscription, occ.monthKey)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update payment status.',
      )
    } finally {
      setBusyKey(null)
    }
  }

  const handleUndoToast = async () => {
    if (!undoToast) return
    const latestSub =
      subscriptions.find((s) => s.id === undoToast.sub.id) ?? undoToast.sub
    const targetMonth = undoToast.monthKey
    setUndoToast(null)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    try {
      await onMarkUnpaid(latestSub, targetMonth)
      triggerHaptic('tap')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to undo payment.')
    }
  }

  const handleDelete = (sub: Subscription) => {
    setPendingDelete(sub)
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    const sub = pendingDelete
    setBusyKey(`del:${sub.id}`)
    setError(null)
    try {
      await onDelete(sub)
      triggerHaptic('delete')
      setPendingDelete(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete subscription.',
      )
    } finally {
      setBusyKey(null)
    }
  }

  const handleToggleReminder = async (sub: Subscription) => {
    setBusyKey(`rem:${sub.id}`)
    setError(null)
    try {
      await onToggleReminder(sub, !sub.reminderEnabled)
      triggerHaptic('tap')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to update reminder setting.',
      )
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
      {/* Seamless Header + Action Buttons + Tabs */}
      <div
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="am-sticky-bar pt-3.5 sm:pt-5 pb-3"
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 space-y-3 xl:space-y-0">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 xl:gap-5">
            <div className="flex items-center justify-between gap-3 h-9 sm:h-8 pr-11 md:pr-0 xl:flex-1 xl:min-w-0">
              <div className="flex items-center gap-4 min-w-0">
                <h2 className="am-page-title truncate shrink-0">
                  <span className="sm:hidden">Dues</span>
                  <span className="hidden sm:inline">Subscriptions &amp; Dues</span>
                </h2>

                {/* Widescreen inline tabs (xl+) */}
                <div className="hidden xl:inline-grid grid-cols-3 gap-1 p-1 am-well">
                  <button
                    type="button"
                    onClick={() => setTab('this-month')}
                    className={`flex items-center justify-center gap-2 py-1 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      tab === 'this-month'
                        ? 'am-glow-btn am-glow-emerald'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>This Month</span>
                    <span className="text-[11px] font-medium opacity-80 tabular-nums">
                      {formatPeso(thisMonthSummary.total, true)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('next-month')}
                    className={`flex items-center justify-center gap-2 py-1 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      tab === 'next-month'
                        ? 'am-glow-btn am-glow-emerald'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>Next Month</span>
                    <span className="text-[11px] font-medium opacity-80 tabular-nums">
                      {formatPeso(nextMonthSummary.total, true)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className={`flex items-center justify-center gap-2 py-1 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      tab === 'all'
                        ? 'am-glow-btn am-glow-emerald'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>All Dues</span>
                    <span className="text-[11px] font-medium opacity-80 tabular-nums">
                      {subscriptions.length}
                    </span>
                  </button>
                </div>
              </div>

              {/* Single Clean "+ Add Due" Pill with 3-Option Popover */}
              <div ref={addMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap')
                    setAddMenuOpen((v) => !v)
                  }}
                  aria-haspopup="menu"
                  aria-expanded={addMenuOpen}
                  className="am-glow-btn am-glow-emerald inline-flex items-center gap-1 h-7 px-3 rounded-full active:scale-95 font-semibold text-[11px] leading-none cursor-pointer"
                >
                  <Plus className="h-3 w-3 stroke-[2.8]" />
                  <span>Add Due</span>
                  <ChevronDown
                    className={`h-3 w-3 stroke-[2.4] transition-transform ${
                      addMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {addMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Choose due type"
                    className="animate-panel-in absolute right-0 top-full mt-2 w-56 rounded-2xl border border-zinc-800 bg-zinc-900/98 p-1.5 shadow-2xl shadow-black/70 backdrop-blur-md z-30 space-y-0.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic('tap')
                        setAddMenuOpen(false)
                        onAdd('default')
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-800/75 transition cursor-pointer"
                    >
                      <span className="am-glow-btn am-glow-emerald h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                        <Repeat className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 leading-tight">
                          Recurring Due
                        </p>
                        <p className="text-[10.5px] text-zinc-400 leading-snug">
                          Monthly bills &amp; subscriptions
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic('tap')
                        setAddMenuOpen(false)
                        onAdd('this-month-only')
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-800/75 transition cursor-pointer"
                    >
                      <span className="am-glow-btn am-glow-amber h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                        <Calendar className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 leading-tight">
                          This Month Only
                        </p>
                        <p className="text-[10.5px] text-zinc-400 leading-snug">
                          One-time dated fee
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic('tap')
                        setAddMenuOpen(false)
                        onAdd('flexible')
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-800/75 transition cursor-pointer"
                    >
                      <span className="am-glow-btn am-glow-sky h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                        <HandCoins className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 leading-tight">
                          No Due Date
                        </p>
                        <p className="text-[10.5px] text-zinc-400 leading-snug">
                          Flexible / pay anytime
                        </p>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Mobile / Tablet Tabs (below xl) */}
            <div className="xl:hidden am-hw-bezel rounded-2xl grid grid-cols-3 gap-1 p-1">
              <button
                type="button"
                onClick={() => setTab('this-month')}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  tab === 'this-month'
                    ? 'am-glow-btn am-glow-emerald'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>This Mo</span>
                <span className="text-[10px] font-medium opacity-80 tabular-nums">
                  {formatPeso(thisMonthSummary.total, true)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTab('next-month')}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  tab === 'next-month'
                    ? 'am-glow-btn am-glow-emerald'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>Next Mo</span>
                <span className="text-[10px] font-medium opacity-80 tabular-nums">
                  {formatPeso(nextMonthSummary.total, true)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTab('all')}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1.5 rounded-xl text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  tab === 'all'
                    ? 'am-glow-btn am-glow-emerald'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>All Dues</span>
                <span className="text-[10px] font-medium opacity-80 tabular-nums">
                  {subscriptions.length}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dues Content (seamless with background) */}
      <div className="w-full pt-2 pb-28 md:pb-12 space-y-5">

      {error && (
        <div className="mx-4 sm:mx-6 lg:mx-8 xl:mx-10 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {tab !== 'all' ? (
        <div key={tab} className="animate-page-in space-y-5">
          {/* Borderless 3-Column Summary Strip */}
          <div className="px-4 sm:px-6 lg:px-8 xl:px-10">
            <div className="grid grid-cols-3 gap-2">
              <div className="py-2 pr-2 sm:pr-5">
                <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
                  Total
                </p>
                <p className="text-base sm:text-2xl font-bold tracking-tight text-zinc-50 mt-1 tabular-nums truncate">
                  {formatPeso(activeSummary.total, true)}
                </p>
                <p className="text-[10px] sm:text-[11px] text-zinc-500 mt-0.5 truncate">
                  {activeSummary.count} {activeSummary.count === 1 ? 'due' : 'dues'}
                </p>
              </div>

              <div className="py-3.5 px-3 sm:px-5">
                <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
                  Paid
                </p>
                <p className="text-base sm:text-2xl font-bold tracking-tight text-emerald-400 mt-1 tabular-nums truncate">
                  {formatPeso(activeSummary.paid, true)}
                </p>
                <p className="text-[10px] sm:text-[11px] text-zinc-500 mt-0.5 truncate">
                  {activeSummary.paidCount}/{activeSummary.count} settled
                </p>
              </div>

              <div
                className={`py-3.5 pl-3 sm:pl-5 ${
                  activeSummary.overdueCount > 0 ? 'bg-rose-500/8' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
                    Left
                  </p>
                  {activeSummary.overdueCount > 0 && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-rose-300 bg-rose-500/20 px-2 py-0.5 rounded-full">
                      <AlertTriangle className="h-3 w-3" />
                      {activeSummary.overdueCount} overdue
                    </span>
                  )}
                </div>
                <p
                  className={`text-base sm:text-2xl font-bold tracking-tight mt-1 tabular-nums truncate ${
                    activeSummary.overdueCount > 0
                      ? 'text-rose-300'
                      : 'text-zinc-100'
                  }`}
                >
                  {formatPeso(activeSummary.remaining, true)}
                </p>
                <p className="text-[10px] sm:text-[11px] text-zinc-500 mt-0.5 truncate">
                  {activeSummary.overdueCount > 0
                    ? `${activeSummary.overdueCount} overdue`
                    : `${activeSummary.unpaidCount} unpaid`}
                </p>
              </div>
            </div>
          </div>

          {/* Monthly Occurrences List (borderless floating rows) */}
          <section>
            <div className="px-4 sm:px-6 lg:px-8 xl:px-10 pb-2 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                {formatMonthYear(activeMonthKey)}
              </h3>
              <span className="text-xs text-zinc-500">
                {activeSummary.unpaidCount} unpaid &middot;{' '}
                {activeSummary.paidCount} paid
              </span>
            </div>

            {activeOccurrences.length === 0 ? (
              <>
                {/* Mobile empty state (unchanged) */}
                <div className="lg:hidden px-6 py-12 text-center space-y-2">
                  <p className="text-sm text-zinc-400">
                    No subscriptions or fees scheduled for{' '}
                    {formatMonthYear(activeMonthKey)}.
                  </p>
                  <p className="text-xs text-zinc-500">
                    Add a recurring subscription or a one-time fee using the
                    buttons above.
                  </p>
                </div>

                {/* Desktop empty state (lg+) */}
                <div className="hidden lg:flex flex-col items-center justify-center px-8 py-14 text-center">
                  <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mb-4">
                    <Repeat className="h-5 w-5" />
                  </div>
                  <h4 className="text-base font-semibold text-zinc-100">
                    No dues scheduled for {formatMonthYear(activeMonthKey)}
                  </h4>
                  <p className="text-xs text-zinc-400 mt-1 max-w-sm leading-relaxed">
                    You&apos;re all clear this month. Add a recurring
                    subscription or a one-time fee whenever you need to track
                    it.
                  </p>

                  {tab === 'this-month' && nextMonthSummary.count > 0 && (
                    <div className="mt-4 inline-flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 px-4 py-2 text-xs">
                      <span className="text-zinc-400">
                        Next month:{' '}
                        <strong className="text-zinc-100 tabular-nums">
                          {formatPeso(nextMonthSummary.total, true)}
                        </strong>{' '}
                        <span className="text-zinc-500">
                          ({nextMonthSummary.count}{' '}
                          {nextMonthSummary.count === 1 ? 'due' : 'dues'})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setTab('next-month')}
                        className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        View next month
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onAdd('default')}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-zinc-950 font-semibold text-sm px-5 py-2.5 transition cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Add subscription
                  </button>
                </div>
              </>
            ) : (
              <ul className="space-y-1">
                {activeOccurrences.map((occ) => {
                  const { subscription: sub, status, dueDate, payment } = occ
                  const key = `${sub.id}:${occ.monthKey}`
                  const isBusy = busyKey === key || busyKey === `del:${sub.id}`
                  const isPaid = status === 'paid'
                  const isFlexible = sub.type === 'flexible'
                  const flexPaidTotal = isFlexible
                    ? getFlexiblePaidAmount(sub)
                    : 0
                  const flexRemaining = isFlexible
                    ? (occ.flexibleRemaining ?? getFlexibleRemaining(sub))
                    : 0
                  const flexPct =
                    isFlexible && sub.amount > 0
                      ? Math.min(
                          100,
                          Math.round((flexPaidTotal / sub.amount) * 100),
                        )
                      : 0

                  const daysUntil =
                    !isFlexible && dueDate ? diffDaysYMD(today, dueDate) : 0
                  const isOverdue = !isPaid && !isFlexible && daysUntil < 0
                  const isDueSoon =
                    !isPaid && !isFlexible && daysUntil >= 0 && daysUntil <= 3
                  const countdownLabel = isFlexible
                    ? 'No due date'
                    : formatDueCountdown(daysUntil)

                  const displayAmount = isFlexible
                    ? isPaid
                      ? (occ.flexiblePaidInMonth || sub.amount)
                      : flexRemaining
                    : payment
                      ? payment.amount
                      : sub.amount

                  const rowTint = 'hover:bg-zinc-800/30'

                  return (
                    <SwipeableDueRow
                      key={key}
                      enabled={!isPaid && !isBusy}
                      onSwipePaid={() => handleTogglePay(occ)}
                      rowClassName={`px-4 sm:px-6 lg:px-8 xl:px-10 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${rowTint}`}
                    >
                      <div className="flex items-start justify-between gap-3 min-w-0 flex-1">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className={`h-9 w-9 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                              isPaid
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : isOverdue
                                  ? 'bg-rose-500/20 text-rose-400'
                                  : isDueSoon
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : isFlexible
                                      ? 'bg-sky-400/15 text-sky-300'
                                      : 'bg-zinc-800 text-zinc-400'
                            } ${justPaidKey === key ? 'animate-check-pop' : ''}`}
                          >
                            {isPaid ? (
                              <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" />
                            ) : isOverdue ? (
                              <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" />
                            ) : isFlexible ? (
                              <HandCoins className="h-4 w-4" />
                            ) : sub.type === 'one-time' ? (
                              <Calendar className="h-4 w-4" />
                            ) : (
                              <Repeat className="h-4 w-4" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                              <p
                                className={`text-sm font-semibold truncate ${
                                  isPaid
                                    ? 'text-emerald-300 line-through'
                                    : 'text-zinc-100'
                                }`}
                              >
                                {sub.name}
                              </p>

                              {isPaid ? (
                                <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                  Paid
                                </span>
                              ) : isFlexible ? (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-400/15 text-sky-300 border border-sky-400/30">
                                  No due date
                                </span>
                              ) : isOverdue ? (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                  {countdownLabel}
                                </span>
                              ) : isDueSoon ? (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                  {countdownLabel}
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                                  {countdownLabel}
                                </span>
                              )}

                              {sub.type === 'one-time' && (
                                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-800/80 text-zinc-400">
                                  One-time
                                </span>
                              )}
                              {isFlexible && !isPaid && flexPaidTotal > 0 && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 tabular-nums">
                                  {formatPeso(flexPaidTotal, true)} of{' '}
                                  {formatPeso(sub.amount, true)} paid
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs text-zinc-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {isFlexible
                                  ? 'Pay anytime'
                                  : `Due ${formatShortDate(dueDate)}`}
                              </span>
                              {sub.wallet && (
                                <span
                                  className={
                                    sub.wallet === 'ewallet'
                                      ? 'text-sky-400'
                                      : 'text-zinc-400'
                                  }
                                >
                                  &middot; {getWalletLabel(sub.wallet)}
                                </span>
                              )}
                              {isPaid && payment?.paidAt && (
                                <span className="text-emerald-400">
                                  Paid{' '}
                                  {formatShortDate(payment.paidAt.slice(0, 10))}
                                </span>
                              )}
                              {sub.notes && (
                                <span className="truncate max-w-xs text-zinc-400">
                                  &middot; {sub.notes}
                                </span>
                              )}
                            </div>

                            {isFlexible && !isPaid && flexPaidTotal > 0 && (
                              <div className="mt-2 h-1.5 w-full max-w-xs rounded-full bg-zinc-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                  style={{ width: `${Math.max(5, flexPct)}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Mobile top-right amount */}
                        <div className="sm:hidden text-right shrink-0">
                          <span
                            className={`text-sm font-bold tabular-nums ${
                              isPaid
                                ? 'text-emerald-400'
                                : isOverdue
                                  ? 'text-rose-300'
                                  : isDueSoon
                                    ? 'text-amber-300'
                                    : 'text-zinc-100'
                            }`}
                          >
                            {formatPeso(displayAmount)}
                          </span>
                          {isFlexible && !isPaid && flexPaidTotal > 0 && (
                            <span className="block text-[10px] text-zinc-500">
                              left
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0">
                        <div className="hidden sm:block text-right">
                          <span
                            className={`text-sm font-bold tabular-nums ${
                              isPaid
                                ? 'text-emerald-400'
                                : isOverdue
                                  ? 'text-rose-300'
                                  : isDueSoon
                                    ? 'text-amber-300'
                                    : 'text-zinc-100'
                            }`}
                          >
                            {formatPeso(displayAmount)}
                          </span>
                          {isFlexible && !isPaid && flexPaidTotal > 0 && (
                            <span className="block text-[10px] text-zinc-500">
                              left
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-1.5">
                          {isPaid ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleTogglePay(occ)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-medium px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
                              title="Undo payment and remove expense transaction"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {busyKey === key ? 'Undoing...' : 'Undo'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setPayingTarget({
                                  subId: sub.id,
                                  monthKey: occ.monthKey,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-zinc-950 text-xs font-semibold px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {busyKey === key
                                ? 'Paying...'
                                : isFlexible
                                  ? flexPaidTotal > 0
                                    ? 'Pay More'
                                    : 'Pay / Partial'
                                  : 'Mark Paid'}
                            </button>
                          )}

                          <div className="flex items-center gap-1">
                            {!isFlexible && (
                              <button
                                type="button"
                                disabled={
                                  isBusy || busyKey === `rem:${sub.id}`
                                }
                                onClick={() => handleToggleReminder(sub)}
                                className={`p-1.5 rounded-lg transition cursor-pointer disabled:opacity-50 ${
                                  sub.reminderEnabled
                                    ? 'text-emerald-400 hover:bg-emerald-500/10'
                                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'
                                }`}
                                title={
                                  sub.reminderEnabled
                                    ? 'Reminders on (3d, 1d, due date) — click to mute'
                                    : 'Reminders muted — click to enable'
                                }
                              >
                                {sub.reminderEnabled ? (
                                  <Bell className="h-3.5 w-3.5" />
                                ) : (
                                  <BellOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onEdit(sub)}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
                              title="Edit due"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(sub)}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-50"
                              title="Delete due"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </SwipeableDueRow>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      ) : (
        /* All Subscriptions Management Tab (flat header + edge-to-edge shaded rows) */
        <section key="all" className="animate-page-in">
          <div className="px-4 sm:px-6 lg:px-8 xl:px-10 pb-2 border-b border-zinc-800/70 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
              All Configured Subscriptions &amp; Fees
            </h3>
            <span className="text-xs text-zinc-500">
              {subscriptions.length}{' '}
              {subscriptions.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {subscriptions.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-zinc-400">
                No subscriptions or fees added yet.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-800/55 border-b border-zinc-800/50">
              {subscriptions.map((sub) => {
                const isDeleting = busyKey === `del:${sub.id}`
                const isFlexible = sub.type === 'flexible'
                const paidCount = Object.keys(sub.paidMonths ?? {}).length
                const flexPaid = isFlexible ? getFlexiblePaidAmount(sub) : 0
                const flexRem = isFlexible ? getFlexibleRemaining(sub) : 0
                const flexSettled = isFlexible && flexRem <= 0

                return (
                  <li
                    key={sub.id}
                    className="cv-list-item bg-transparent px-4 sm:px-6 lg:px-8 xl:px-10 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-800/30 transition"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-zinc-800 text-zinc-300 flex items-center justify-center shrink-0 mt-0.5">
                        {isFlexible ? (
                          <HandCoins className="h-4 w-4 text-sky-300" />
                        ) : sub.type === 'one-time' ? (
                          <Calendar className="h-4 w-4 text-amber-400" />
                        ) : (
                          <Repeat className="h-4 w-4 text-emerald-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            className={`text-sm font-semibold truncate ${
                              flexSettled
                                ? 'text-emerald-300 line-through'
                                : 'text-zinc-100'
                            }`}
                          >
                            {sub.name}
                          </p>
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              isFlexible
                                ? 'bg-sky-400/15 text-sky-300'
                                : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {isFlexible
                              ? 'No due date'
                              : sub.type === 'one-time'
                                ? 'One-time'
                                : 'Recurring'}
                          </span>
                          {isFlexible ? (
                            flexSettled ? (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                                Settled
                              </span>
                            ) : flexPaid > 0 ? (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 tabular-nums">
                                {formatPeso(flexPaid, true)} paid
                              </span>
                            ) : null
                          ) : (
                            paidCount > 0 && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                                {paidCount}{' '}
                                {paidCount === 1 ? 'month' : 'months'} paid
                              </span>
                            )
                          )}
                        </div>

                        <p className="text-xs text-zinc-400 mt-1">
                          {isFlexible
                            ? flexSettled
                              ? `Paid in full (${formatPeso(sub.amount, true)})`
                              : `${formatPeso(flexRem, true)} remaining of ${formatPeso(sub.amount, true)} · Pay anytime`
                            : sub.type === 'one-time'
                              ? `Due ${sub.dueDate ? formatDisplayDate(sub.dueDate) : 'unspecified'}`
                              : `Every ${formatOrdinalDay(sub.dueDay)} · ${formatActiveMonthsSummary(sub.activeMonths)}`}
                        </p>

                        {(sub.startDate || sub.endDate || sub.notes) && (
                          <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                            {sub.startDate &&
                              `From ${formatDisplayDate(sub.startDate)}`}
                            {sub.startDate && sub.endDate && ' · '}
                            {sub.endDate &&
                              `Until ${formatDisplayDate(sub.endDate)}`}
                            {(sub.startDate || sub.endDate) &&
                              sub.notes &&
                              ' · '}
                            {sub.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-13 sm:pl-0">
                      <span className="text-sm font-bold text-zinc-100 tabular-nums">
                        {formatPeso(isFlexible && !flexSettled ? flexRem : sub.amount)}
                      </span>
                      <div className="flex items-center gap-1">
                        {isFlexible && (
                          <button
                            type="button"
                            onClick={() =>
                              setPayingTarget({
                                subId: sub.id,
                                monthKey: thisMonthKey,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold px-2.5 py-1 transition cursor-pointer mr-1"
                          >
                            {flexSettled ? 'History' : 'Pay'}
                          </button>
                        )}
                        {!isFlexible && (
                          <button
                            type="button"
                            disabled={busyKey === `rem:${sub.id}`}
                            onClick={() => handleToggleReminder(sub)}
                            className={`p-1.5 rounded-lg transition cursor-pointer disabled:opacity-50 ${
                              sub.reminderEnabled
                                ? 'text-emerald-400 hover:bg-emerald-500/10'
                                : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'
                            }`}
                            title={
                              sub.reminderEnabled
                                ? 'Reminders on — click to mute'
                                : 'Reminders muted — click to enable'
                            }
                          >
                            {sub.reminderEnabled ? (
                              <Bell className="h-3.5 w-3.5" />
                            ) : (
                              <BellOff className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEdit(sub)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                          title="Edit due"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDelete(sub)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-50"
                          title="Delete due"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {/* Undo Toast after marking paid (portaled to document.body) */}
      {undoToast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{ zIndex: Z_INDEX.toast }}
            className="animate-sheet-in fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-2xl border border-emerald-500/35 bg-zinc-900/95 backdrop-blur px-4 py-3 shadow-2xl"
          >
            <span className="animate-check-pop h-6 w-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Check className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs sm:text-sm font-medium text-zinc-100 whitespace-nowrap">
              Marked <strong>{undoToast.sub.name}</strong> paid
            </span>
            <button
              type="button"
              onClick={handleUndoToast}
              className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-emerald-300 text-xs font-semibold px-2.5 py-1 transition cursor-pointer"
            >
              Undo
            </button>
          </div>,
          document.body,
        )}

      <SubscriptionPayModal
        open={Boolean(payingTarget && activePaySub)}
        subscription={activePaySub}
        monthKey={payingTarget?.monthKey ?? thisMonthKey}
        onClose={() => setPayingTarget(null)}
        onPayDated={async (sub, monthKey, wallet) => {
          await onMarkPaid(sub, monthKey, wallet)
          triggerPaidFeedback(sub, monthKey)
        }}
        onPayFlexible={async (sub, payment) => {
          await onPayFlexible(sub, payment)
          triggerPaidFeedback(sub, payingTarget?.monthKey ?? thisMonthKey)
        }}
        onRevertFlexibleInstallment={onRevertFlexibleInstallment}
      />

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete Subscription?"
        description={
          pendingDelete
            ? `Delete "${pendingDelete.name}" (${formatPeso(pendingDelete.amount)})? Previously recorded expense transactions will remain in your ledger.`
            : ''
        }
        confirmLabel="Delete"
        busy={Boolean(pendingDelete && busyKey === `del:${pendingDelete.id}`)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
      </div>
    </div>
  )
}
