import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  HandCoins,
  LayoutList,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { ConfirmModal } from '../components/ConfirmModal'
import type { LoanModalMode } from '../components/LoanModal'
import type { Loan } from '../types'
import {
  diffDaysYMD,
  formatDisplayDate,
  formatPeso,
  formatShortDate,
  getManilaToday,
} from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import {
  calculateLoansSummary,
  getLoanRemaining,
  getWalletLabel,
} from '../utils/ledger'
import { Z_INDEX } from '../utils/zIndex'

interface LentPageProps {
  loans: Loan[]
  currentBalance: number
  privacyMode: boolean
  onOpenLoanModal: (mode: LoanModalMode, loan?: Loan) => void
  onDeleteLoan: (loan: Loan) => Promise<void>
  onBackHome: () => void
}

type LentFilter = 'active' | 'partial' | 'settled'
type LentViewMode = 'grouped' | 'flat'

interface BorrowerGroup {
  key: string
  name: string
  loans: Loan[]
  totalOriginal: number
  totalPaid: number
  totalRemaining: number
  hasOverdue: boolean
  earliestDue: string | null
}

function getBorrowerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatDueBadge(today: string, dueDate?: string): {
  label: string
  tone: 'rose' | 'amber' | 'neutral'
} | null {
  if (!dueDate) return null
  const days = diffDaysYMD(today, dueDate)
  if (days < 0) {
    const abs = Math.abs(days)
    return {
      label: `Overdue ${abs}d`,
      tone: 'rose',
    }
  }
  if (days === 0) return { label: 'Due today', tone: 'amber' }
  if (days <= 3) return { label: `Due in ${days}d`, tone: 'amber' }
  return { label: `Due ${formatShortDate(dueDate)}`, tone: 'neutral' }
}

function buildReminderMessage(borrowerName: string, loans: Loan[]): string {
  const unpaid = loans.filter((l) => getLoanRemaining(l) > 0)
  const total = unpaid.reduce((sum, l) => sum + getLoanRemaining(l), 0)
  if (unpaid.length <= 1) {
    const item = unpaid[0] ?? loans[0]
    const detail = item?.note ? ` (${item.note})` : ''
    const dateText = item ? ` · ${formatShortDate(item.date)}` : ''
    return `Hi ${borrowerName}! Friendly reminder on ${formatPeso(total)}${detail}${dateText}. Let me know whenever it's convenient. Thanks!`
  }

  const lines = unpaid.map((l) => {
    const rem = getLoanRemaining(l)
    const notePart = l.note ? ` — ${l.note}` : ''
    return `• ${formatPeso(rem)}${notePart} (${formatShortDate(l.date)})`
  })
  return `Hi ${borrowerName}! Friendly reminder on your total balance of ${formatPeso(total)}:\n${lines.join('\n')}\nLet me know whenever it's convenient. Thanks!`
}

export function LentPage({
  loans,
  currentBalance,
  privacyMode,
  onOpenLoanModal,
  onDeleteLoan,
  onBackHome,
}: LentPageProps) {
  const today = getManilaToday()
  const [filter, setFilter] = useState<LentFilter>('active')
  const [viewMode, setViewMode] = useState<LentViewMode>('grouped')
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  )
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Loan | null>(null)
  const [deleting, setDeleting] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  const mask = (formatted: string) => (privacyMode ? '₱ ••••' : formatted)

  const summary = useMemo(() => calculateLoansSummary(loans), [loans])

  const { activeLoans, partialLoans, settledLoans, totalLentEver, totalCollectedEver } =
    useMemo(() => {
      const active: Loan[] = []
      const partial: Loan[] = []
      const settled: Loan[] = []
      let lentSum = 0
      let collectedSum = 0

      for (const loan of loans) {
        const rem = getLoanRemaining(loan)
        lentSum += loan.amount
        collectedSum += Math.min(loan.amount, loan.paidAmount)
        if (loan.status === 'paid' || rem <= 0) {
          settled.push(loan)
        } else {
          active.push(loan)
          if (loan.paidAmount > 0) partial.push(loan)
        }
      }
      return {
        activeLoans: active,
        partialLoans: partial,
        settledLoans: settled,
        totalLentEver: lentSum,
        totalCollectedEver: collectedSum,
      }
    }, [loans])

  const filteredLoans = useMemo(() => {
    if (filter === 'partial') return partialLoans
    if (filter === 'settled') return settledLoans
    return activeLoans
  }, [filter, activeLoans, partialLoans, settledLoans])

  const borrowerGroups = useMemo<BorrowerGroup[]>(() => {
    const map = new Map<string, BorrowerGroup>()
    for (const loan of filteredLoans) {
      const key = loan.borrower.trim().toLowerCase() || loan.id
      const rem = getLoanRemaining(loan)
      const isOverdue =
        rem > 0 && Boolean(loan.dueDate) && diffDaysYMD(today, loan.dueDate!) < 0
      const existing = map.get(key)
      if (existing) {
        existing.loans.push(loan)
        existing.totalOriginal += loan.amount
        existing.totalPaid += Math.min(loan.amount, loan.paidAmount)
        existing.totalRemaining += rem
        if (isOverdue) existing.hasOverdue = true
        if (
          rem > 0 &&
          loan.dueDate &&
          (!existing.earliestDue || loan.dueDate < existing.earliestDue)
        ) {
          existing.earliestDue = loan.dueDate
        }
      } else {
        map.set(key, {
          key,
          name: loan.borrower.trim() || 'Unknown',
          loans: [loan],
          totalOriginal: loan.amount,
          totalPaid: Math.min(loan.amount, loan.paidAmount),
          totalRemaining: rem,
          hasOverdue: isOverdue,
          earliestDue: rem > 0 && loan.dueDate ? loan.dueDate : null,
        })
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (filter === 'settled') return b.totalOriginal - a.totalOriginal
      if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1
      return b.totalRemaining - a.totalRemaining
    })
  }, [filteredLoans, filter, today])

  const activeBorrowerCount = useMemo(() => {
    const set = new Set<string>()
    for (const loan of activeLoans) {
      set.add(loan.borrower.trim().toLowerCase())
    }
    return set.size
  }, [activeLoans])

  const recoveryPct =
    totalLentEver > 0
      ? Math.min(100, Math.round((totalCollectedEver / totalLentEver) * 100))
      : 0

  const handleCopyReminder = async (key: string, borrower: string, list: Loan[]) => {
    const text = buildReminderMessage(borrower, list)
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const el = document.createElement('textarea')
      el.value = text
      el.style.position = 'fixed'
      el.style.opacity = '0'
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    triggerHaptic('success')
    setCopiedKey(key)
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey(null)
    }, 2000)
  }

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await onDeleteLoan(pendingDelete)
      triggerHaptic('delete')
      setPendingDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !(prev[key] ?? true) }))
  }

  const renderLoanDetail = (loan: Loan, showBorrowerName: boolean) => {
    const remaining = getLoanRemaining(loan)
    const isSettled = loan.status === 'paid' || remaining <= 0
    const paidPct =
      loan.amount > 0
        ? Math.min(100, Math.round((loan.paidAmount / loan.amount) * 100))
        : 0
    const dueBadge = !isSettled ? formatDueBadge(today, loan.dueDate) : null
    const loanCopyKey = `loan:${loan.id}`

    return (
      <div
        key={loan.id}
        className="cv-list-item rounded-2xl border border-zinc-800/70 bg-zinc-900/65 p-4 space-y-3 transition hover:border-zinc-700/80"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {showBorrowerName && (
                <p className="text-sm font-semibold text-zinc-50 truncate">
                  {loan.borrower}
                </p>
              )}
              {!showBorrowerName && (
                <p className="text-sm font-semibold text-zinc-100 truncate">
                  {loan.note || 'Lent money'}
                </p>
              )}
              {isSettled ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  Settled
                </span>
              ) : dueBadge ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                    dueBadge.tone === 'rose'
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                      : dueBadge.tone === 'amber'
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        : 'bg-zinc-800/70 border-zinc-700/60 text-zinc-400'
                  }`}
                >
                  {dueBadge.tone === 'rose' ? (
                    <AlertTriangle className="h-2.5 w-2.5" />
                  ) : (
                    <Clock className="h-2.5 w-2.5" />
                  )}
                  {dueBadge.label}
                </span>
              ) : null}
            </div>

            <p className="text-xs text-zinc-500 truncate">
              {formatDisplayDate(loan.date)} &middot;{' '}
              <span
                className={
                  loan.wallet === 'ewallet' ? 'text-sky-400' : 'text-zinc-400'
                }
              >
                {getWalletLabel(loan.wallet)}
              </span>
              {showBorrowerName && loan.note ? ` · ${loan.note}` : ''}
            </p>
          </div>

          <div className="text-right shrink-0">
            <p
              className={`text-base font-bold tabular-nums ${
                isSettled ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {mask(formatPeso(isSettled ? loan.amount : remaining))}
            </p>
            {!isSettled && loan.paidAmount > 0 && (
              <p className="text-[11px] text-zinc-500 tabular-nums">
                of {mask(formatPeso(loan.amount, true))}
              </p>
            )}
          </div>
        </div>

        {/* Partial payment progress bar */}
        {loan.paidAmount > 0 && !isSettled && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-emerald-400 font-medium tabular-nums">
                {mask(formatPeso(loan.paidAmount, true))} paid back
              </span>
              <span className="text-zinc-500 font-medium tabular-nums">
                {paidPct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${Math.max(4, paidPct)}%` }}
              />
            </div>
          </div>
        )}

        {/* Repayment timeline */}
        {loan.payments.length > 0 && (
          <div className="rounded-xl bg-zinc-950/60 border border-zinc-800/60 px-3 py-2 space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Repayment Timeline ({loan.payments.length})
            </p>
            <ul className="space-y-1">
              {loan.payments.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-zinc-400 truncate">
                    {formatShortDate(p.date)} &middot; {getWalletLabel(p.wallet)}
                    {p.note ? ` · ${p.note}` : ''}
                  </span>
                  <span className="font-semibold text-emerald-400 tabular-nums shrink-0">
                    +{mask(formatPeso(p.amount))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Action row */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            {!isSettled && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap')
                  onOpenLoanModal('collect', loan)
                }}
                className="am-glow-btn am-glow-emerald inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>{loan.paidAmount > 0 ? 'Collect More' : 'Collect'}</span>
              </button>
            )}

            {!isSettled && showBorrowerName && (
              <button
                type="button"
                onClick={() => handleCopyReminder(loanCopyKey, loan.borrower, [loan])}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition cursor-pointer"
                title="Copy polite reminder message"
              >
                {copiedKey === loanCopyKey ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Remind</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpenLoanModal('edit', loan)}
              className="am-hw-icon-btn h-8 w-8 rounded-full cursor-pointer"
              title="Edit loan"
              aria-label={`Edit ${loan.borrower} loan`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPendingDelete(loan)}
              className="am-hw-icon-btn h-8 w-8 rounded-full hover:text-rose-400 cursor-pointer"
              title="Delete loan"
              aria-label={`Delete ${loan.borrower} loan`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
      {/* Seamless Header */}
      <div
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="am-sticky-bar pt-3.5 sm:pt-5 pb-3"
      >
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="flex items-center justify-between gap-3 h-9 sm:h-8 pr-11 md:pr-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBackHome}
                aria-label="Back to Home"
                className="md:hidden h-8 w-8 rounded-full border border-zinc-800/80 bg-zinc-900/75 flex items-center justify-center text-zinc-200 hover:bg-zinc-900 transition cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <h2 className="am-page-title truncate">Lent Money</h2>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap')
                onOpenLoanModal('create')
              }}
              className="am-glow-btn am-glow-emerald inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.6]" />
              <span>Record Lent</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 pt-2 pb-28 md:pb-12 space-y-6">
        {/* Hero Receivables Card (explicit high-contrast light-on-dark colors across all themes) */}
        <section className="am-wallet-card-lent rounded-[26px] p-5 sm:p-6 lg:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/75 inline-flex items-center gap-1.5">
                <HandCoins className="h-3.5 w-3.5 text-[#fcd34d]" />
                Total Unpaid Receivables
              </p>
              <p className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-white tabular-nums">
                {mask(formatPeso(summary.totalOutstanding))}
              </p>
            </div>

            <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-2.5 backdrop-blur-sm">
              <p className="text-[10.5px] font-medium uppercase tracking-wider text-white/75">
                Expected Balance If Collected
              </p>
              <p className="text-lg font-bold text-[#6ee7b7] tabular-nums mt-0.5">
                {mask(formatPeso(currentBalance + summary.totalOutstanding))}
              </p>
            </div>
          </div>

          {/* Recovery Progress Bar */}
          {totalLentEver > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/85 font-medium">
                  Collected back:{' '}
                  <strong className="text-white tabular-nums">
                    {mask(formatPeso(totalCollectedEver, true))}
                  </strong>{' '}
                  <span className="text-white/65">
                    of {mask(formatPeso(totalLentEver, true))}
                  </span>
                </span>
                <span className="text-[#fcd34d] font-bold tabular-nums">
                  {recoveryPct}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(recoveryPct > 0 ? 4 : 0, recoveryPct)}%`,
                    background:
                      'linear-gradient(90deg, #fcd34d 0%, #34d399 100%)',
                  }}
                />
              </div>
            </div>
          )}

          {/* Compact Stats Strip */}
          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/12 text-xs">
            <div>
              <p className="text-white/65 text-[11px]">Borrowers</p>
              <p className="text-base font-bold text-white tabular-nums mt-0.5">
                {activeBorrowerCount}
              </p>
            </div>
            <div>
              <p className="text-white/65 text-[11px]">Active Loans</p>
              <p className="text-base font-bold text-[#fcd34d] tabular-nums mt-0.5">
                {activeLoans.length}
              </p>
            </div>
            <div>
              <p className="text-white/65 text-[11px]">Settled</p>
              <p className="text-base font-bold text-[#6ee7b7] tabular-nums mt-0.5">
                {settledLoans.length}
              </p>
            </div>
          </div>
        </section>

        {/* Filter Pills + By Person / Flat Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 p-1 rounded-full am-hw-bezel">
            {(
              [
                { id: 'active', label: 'Active', count: activeLoans.length },
                { id: 'partial', label: 'Partial', count: partialLoans.length },
                { id: 'settled', label: 'Settled', count: settledLoans.length },
              ] as const
            ).map((item) => {
              const active = filter === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'am-glow-btn am-glow-emerald'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-[10.5px] opacity-80 tabular-nums">
                    {item.count}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-full am-hw-bezel">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                viewMode === 'grouped'
                  ? 'am-glow-btn am-glow-emerald'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>By Person</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                viewMode === 'flat'
                  ? 'am-glow-btn am-glow-emerald'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>Flat</span>
            </button>
          </div>
        </div>

        {/* Loans Display */}
        {filteredLoans.length === 0 ? (
          <div className="rounded-3xl border border-zinc-800/70 bg-zinc-900/60 p-10 text-center space-y-3">
            <div className="h-12 w-12 mx-auto rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center text-amber-400">
              <HandCoins className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-100">
                {filter === 'partial'
                  ? 'No partially paid loans'
                  : filter === 'settled'
                    ? 'No settled loans yet'
                    : 'No active lent money'}
              </p>
              <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                {filter === 'active'
                  ? 'Tap Record Lent whenever someone borrows from your Cash or E-Wallet.'
                  : 'Loans will appear here as repayments are recorded.'}
              </p>
            </div>
            {filter === 'active' && (
              <button
                type="button"
                onClick={() => onOpenLoanModal('create')}
                className="am-glow-btn am-glow-emerald inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Lent
              </button>
            )}
          </div>
        ) : viewMode === 'grouped' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {borrowerGroups.map((group) => {
              const isExpanded =
                expandedGroups[group.key] ?? group.loans.length <= 2
              const groupPct =
                group.totalOriginal > 0
                  ? Math.min(
                      100,
                      Math.round((group.totalPaid / group.totalOriginal) * 100),
                    )
                  : 0
              const groupCopyKey = `group:${group.key}`

              return (
                <section
                  key={group.key}
                  className="am-card p-4 sm:p-5 space-y-3.5"
                >
                  {/* Borrower Header */}
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <span className="h-10 w-10 rounded-full bg-emerald-500/14 border border-emerald-500/25 text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0">
                        {getBorrowerInitials(group.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-base font-bold text-zinc-50 truncate group-hover:opacity-80 transition">
                            {group.name}
                          </h3>
                          <span className="rounded-full bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-400 tabular-nums">
                            {group.loans.length}{' '}
                            {group.loans.length === 1 ? 'loan' : 'loans'}
                          </span>
                          {group.hasOverdue && (
                            <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
                              Overdue
                            </span>
                          )}
                        </div>
                        {group.totalPaid > 0 && filter !== 'settled' && (
                          <p className="text-[11px] text-emerald-400 mt-0.5 tabular-nums">
                            {mask(formatPeso(group.totalPaid, true))} of{' '}
                            {mask(formatPeso(group.totalOriginal, true))} repaid (
                            {groupPct}%)
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p
                          className={`text-base font-bold tabular-nums ${
                            filter === 'settled'
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {mask(
                            formatPeso(
                              filter === 'settled'
                                ? group.totalOriginal
                                : group.totalRemaining,
                            ),
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.key)}
                        aria-label={isExpanded ? 'Collapse loans' : 'Expand loans'}
                        className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60 transition cursor-pointer"
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Quick Borrower Actions (1-tap Copy Reminder for all their unpaid loans) */}
                  {filter !== 'settled' && (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyReminder(groupCopyKey, group.name, group.loans)
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950/70 hover:bg-zinc-800/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition cursor-pointer"
                      >
                        {copiedKey === groupCopyKey ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-400">
                              Reminder copied!
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Reminder</span>
                          </>
                        )}
                      </button>

                      {group.loans.length === 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('tap')
                            onOpenLoanModal('collect', group.loans[0])
                          }}
                          className="am-glow-btn am-glow-emerald inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          <span>Collect</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Individual Loans inside Group */}
                  {isExpanded && (
                    <div className="space-y-2.5 pt-1">
                      {group.loans.map((loan) => renderLoanDetail(loan, false))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            {filteredLoans.map((loan) => renderLoanDetail(loan, true))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete Lent Record?"
        description={
          pendingDelete
            ? `Delete lent record for ${pendingDelete.borrower} (${formatPeso(pendingDelete.amount)})? Its linked ledger transactions will also be cleaned up.`
            : ''
        }
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
