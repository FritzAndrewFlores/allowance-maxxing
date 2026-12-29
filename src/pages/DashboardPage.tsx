import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Eye,
  EyeOff,
  HandCoins,
  Moon,
  Pencil,
  Plus,
  Sun,
  Wallet,
  Wifi,
} from 'lucide-react'
import { useMemo } from 'react'
import { UserAvatar } from '../components/UserAvatar'
import type { Loan, NavTab, Transaction, WalletType } from '../types'
import {
  buildMonthlySummary,
  buildSpendingByCategory,
} from '../utils/analytics'
import {
  formatPeso,
  formatShortDate,
  getManilaToday,
} from '../utils/format'
import {
  calculateLoansSummary,
  getLoanRemaining,
  getWalletLabel,
  type WalletBalances,
} from '../utils/ledger'
import {
  formatMonthYear,
  getCurrentMonthKey,
} from '../utils/subscriptions'

interface DashboardPageProps {
  displayName?: string
  email?: string | null
  photoURL?: string | null
  unreadCount?: number
  transactions: Transaction[]
  loans: Loan[]
  walletBalances: WalletBalances
  privacyMode: boolean
  isDarkTheme?: boolean
  onToggleTheme?: () => void
  onTogglePrivacy: () => void
  onAddTransaction: () => void
  onOpenTransfer: () => void
  onOpenAdjustBalance: (wallet?: WalletType) => void
  onOpenNotifications: () => void
  onEditTransaction: (tx: Transaction) => void
  onNavigate: (tab: NavTab) => void
  onOpenLentTab?: () => void
  onOpenCategoryInLedger?: (category: string) => void
}

export function DashboardPage({
  displayName,
  email,
  photoURL,
  unreadCount = 0,
  transactions,
  loans,
  walletBalances,
  privacyMode,
  isDarkTheme = true,
  onToggleTheme,
  onTogglePrivacy,
  onAddTransaction,
  onOpenTransfer,
  onOpenAdjustBalance,
  onOpenNotifications,
  onEditTransaction,
  onNavigate,
  onOpenLentTab,
  onOpenCategoryInLedger,
}: DashboardPageProps) {
  const today = getManilaToday()
  const thisMonthKey = getCurrentMonthKey(today)

  const maskAmount = (formatted: string) => (privacyMode ? '₱ ••••' : formatted)

  const recentTransactions = useMemo(
    () => transactions.slice(0, 8),
    [transactions],
  )

  const monthSummary = useMemo(
    () => buildMonthlySummary(transactions, thisMonthKey),
    [transactions, thisMonthKey],
  )

  const topCategories = useMemo(
    () => buildSpendingByCategory(transactions, thisMonthKey).slice(0, 4),
    [transactions, thisMonthKey],
  )

  const userLabel = (displayName ?? '').trim() || 'Account'

  const currentBalance = walletBalances.total
  const loansSummary = useMemo(() => calculateLoansSummary(loans), [loans])
  const unpaidLoans = useMemo(
    () => loans.filter((l) => l.status !== 'paid' && getLoanRemaining(l) > 0),
    [loans],
  )
  const unpaidLoanCount = unpaidLoans.length

  const walletCards = (
    <div className="flex lg:grid lg:grid-cols-3 gap-3.5 lg:gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-5 -mx-5 px-5 lg:mx-0 lg:px-0 pb-1">
      {/* Card 1: Cash Wallet */}
      <button
        type="button"
        onClick={() => onOpenAdjustBalance('cash')}
        className="am-wallet-card-cash snap-start shrink-0 w-[78%] sm:w-[280px] lg:w-full rounded-[22px] p-5 lg:p-6 text-left flex flex-col justify-between min-h-[150px] lg:min-h-[164px] transition hover:-translate-y-0.5 active:scale-[0.985] cursor-pointer"
        title="Tap to adjust Cash balance"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-white/65">
              Cash Wallet
            </p>
            <p className="mt-1.5 text-2xl lg:text-[1.65rem] font-bold tracking-tight text-white tabular-nums whitespace-nowrap">
              {maskAmount(formatPeso(walletBalances.cash))}
            </p>
          </div>
          <span className="h-8 w-8 lg:h-9 lg:w-9 rounded-full bg-white/10 flex items-center justify-center text-white/80 shrink-0">
            <Wallet className="h-4 w-4" />
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 pt-5">
          <div>
            <p className="text-[11px] font-medium text-white/75">
              Physical Peso
            </p>
            <p className="text-[11px] text-white/50 tracking-widest mt-0.5">
              •••• CASH
            </p>
          </div>
          <span className="flex items-center -space-x-1.5 opacity-90 shrink-0">
            <span className="h-5 w-5 rounded-full bg-emerald-400/90" />
            <span className="h-5 w-5 rounded-full bg-teal-300/80" />
          </span>
        </div>
      </button>

      {/* Card 2: E-Wallet */}
      <button
        type="button"
        onClick={() => onOpenAdjustBalance('ewallet')}
        className="am-wallet-card-ewallet snap-start shrink-0 w-[78%] sm:w-[280px] lg:w-full rounded-[22px] p-5 lg:p-6 text-left flex flex-col justify-between min-h-[150px] lg:min-h-[164px] transition hover:-translate-y-0.5 active:scale-[0.985] cursor-pointer"
        title="Tap to adjust E-Wallet balance"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-white/75">
              E-Wallet
            </p>
            <p className="mt-1.5 text-2xl lg:text-[1.65rem] font-bold tracking-tight text-white tabular-nums whitespace-nowrap">
              {maskAmount(formatPeso(walletBalances.ewallet))}
            </p>
          </div>
          <span className="h-8 w-8 lg:h-9 lg:w-9 rounded-full bg-white/15 flex items-center justify-center text-white/90 shrink-0">
            <Wifi className="h-4 w-4 rotate-90" />
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/85 truncate">
              GCash &middot; Maya &middot; Bank
            </p>
            <p className="text-[11px] text-white/60 tracking-widest mt-0.5">
              •••• DIGITAL
            </p>
          </div>
          <span className="flex items-center -space-x-1.5 opacity-90 shrink-0">
            <span className="h-5 w-5 rounded-full bg-sky-200/90" />
            <span className="h-5 w-5 rounded-full bg-cyan-300/80" />
          </span>
        </div>
      </button>

      {/* Card 3: Lent Money */}
      <button
        type="button"
        onClick={() =>
          onOpenLentTab ? onOpenLentTab() : onNavigate('subscriptions')
        }
        className="am-wallet-card-lent snap-start shrink-0 w-[78%] sm:w-[280px] lg:w-full rounded-[22px] p-5 lg:p-6 text-left flex flex-col justify-between min-h-[150px] lg:min-h-[164px] transition hover:-translate-y-0.5 active:scale-[0.985] cursor-pointer"
        title="Open Lent Money"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-300/80">
              Lent Money
            </p>
            <p className="mt-1.5 text-2xl lg:text-[1.65rem] font-bold tracking-tight text-white tabular-nums whitespace-nowrap">
              {maskAmount(formatPeso(loansSummary.totalOutstanding))}
            </p>
          </div>
          <span className="h-8 w-8 lg:h-9 lg:w-9 rounded-full bg-white/12 flex items-center justify-center text-[#fcd34d] shrink-0">
            <HandCoins className="h-4 w-4" />
          </span>
        </div>

        <div className="flex items-end justify-between gap-2 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-white/85 truncate">
              {unpaidLoanCount > 0
                ? `${unpaidLoanCount} unpaid · Collect →`
                : 'All settled · Tap to record'}
            </p>
            <p className="text-[11px] text-white/60 mt-0.5 truncate tabular-nums">
              {unpaidLoanCount > 0
                ? `If paid: ${maskAmount(formatPeso(currentBalance + loansSummary.totalOutstanding, true))}`
                : '•••• RECEIVABLES'}
            </p>
          </div>
          <span className="flex items-center -space-x-1.5 opacity-95 shrink-0">
            <span className="h-5 w-5 rounded-full bg-[#fcd34d]" />
            <span className="h-5 w-5 rounded-full bg-[#818cf8]" />
          </span>
        </div>
      </button>
    </div>
  )

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
      <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-7 lg:px-10 xl:px-12 pt-5 sm:pt-7 pb-28 md:pb-12 space-y-6 lg:space-y-8">
        {/* Full-Width Top Hero: Profile (mobile) + Balance + Action Buttons */}
        <header className="space-y-4">
          <div className="flex items-center justify-between gap-3 md:hidden">
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
            >
              <UserAvatar
                photoURL={photoURL}
                name={displayName}
                email={email}
                size="sm"
              />
              <span className="text-[15px] font-bold tracking-[-0.015em] text-zinc-50 truncate group-hover:opacity-80 transition">
                {userLabel}
              </span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={
                    isDarkTheme
                      ? 'Switch to light theme'
                      : 'Switch to dark theme'
                  }
                  title={
                    isDarkTheme
                      ? 'Switch to light theme'
                      : 'Switch to dark theme'
                  }
                  className="h-9 w-9 rounded-full border border-zinc-800/80 bg-zinc-900/75 hover:bg-zinc-900 text-zinc-100 flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
                >
                  {isDarkTheme ? (
                    <Sun className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 text-zinc-200" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="Open notifications"
                title="Notifications"
                className="relative h-9 w-9 rounded-full border border-zinc-800/80 bg-zinc-900/75 hover:bg-zinc-900 text-zinc-100 flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-zinc-900" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-zinc-400">
                Total Balance
              </span>
              <button
                type="button"
                onClick={onTogglePrivacy}
                aria-pressed={privacyMode}
                aria-label={privacyMode ? 'Show balances' : 'Hide balances'}
                title={privacyMode ? 'Show balances' : 'Hide balances'}
                className="p-1 rounded-full text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition cursor-pointer"
              >
                {privacyMode ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenAdjustBalance('cash')}
                title="Tap to adjust balance"
                aria-label="Adjust current balance"
                className="group min-w-0 inline-flex items-center gap-2 text-left cursor-pointer"
              >
                <span
                  className={`text-[1.8rem] sm:text-[2.45rem] lg:text-[2.75rem] leading-none font-bold tracking-[-0.035em] tabular-nums truncate group-hover:opacity-80 transition ${
                    privacyMode
                      ? 'text-zinc-200 select-none'
                      : currentBalance < 0
                        ? 'text-rose-400'
                        : 'text-zinc-50'
                  }`}
                >
                  {maskAmount(formatPeso(currentBalance))}
                </span>
                <Pencil className="h-3.5 w-3.5 lg:h-4 lg:w-4 text-zinc-500 opacity-40 group-hover:opacity-100 transition shrink-0" />
              </button>

              {/* Compact icon buttons on mobile; clean labeled pills on desktop */}
              <div className="flex items-center gap-2 lg:gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onAddTransaction}
                  aria-label="Add Expense or Income"
                  title="Add Expense or Income"
                  className="am-glow-btn am-glow-emerald h-9 w-9 lg:h-10 lg:w-auto lg:px-4 rounded-xl lg:rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                  <span className="hidden lg:inline">Add Entry</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenTransfer}
                  aria-label="Transfer between Cash and E-Wallet"
                  title="Transfer between Cash and E-Wallet"
                  className="am-glow-btn am-glow-emerald h-9 w-9 lg:h-10 lg:w-auto lg:px-4 rounded-xl lg:rounded-full flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
                >
                  <ArrowLeftRight className="h-4 w-4 stroke-[2.2]" />
                  <span className="hidden lg:inline">Transfer</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Full-Width 3-Card Debit Wallet Strip */}
        {walletCards}

        {/* Balanced 2-Column Lower Grid on Desktop */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 xl:gap-10 items-start">
          {/* LEFT: Recent Transactions */}
          <section className="lg:col-span-7 lg:rounded-3xl lg:border lg:border-zinc-800/70 lg:bg-zinc-900/75 lg:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-[-0.015em] text-zinc-50">
                  Recent transactions
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('transactions')}
                  className="text-xs font-semibold text-emerald-400 hover:opacity-80 transition cursor-pointer"
                >
                  View all
                </button>
              </div>

              {recentTransactions.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900 p-6 text-center space-y-2">
                  <p className="text-sm font-medium text-zinc-300">
                    No transactions yet
                  </p>
                  <p className="text-xs text-zinc-500">
                    Tap + or − above to log your first entry.
                  </p>
                </div>
              ) : (
                <ul className="space-y-1">
                  {recentTransactions.map((tx) => {
                    const isTransfer = tx.type === 'transfer'
                    return (
                      <li
                        key={tx.id}
                        onClick={() => onEditTransaction(tx)}
                        className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-2xl hover:bg-zinc-900/85 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span
                            className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${
                              isTransfer
                                ? 'bg-sky-500/12 text-sky-400'
                                : tx.type === 'income'
                                  ? 'bg-emerald-500/12 text-emerald-400'
                                  : 'bg-rose-500/12 text-rose-400'
                            }`}
                          >
                            {isTransfer ? (
                              <ArrowLeftRight className="h-4 w-4" />
                            ) : tx.type === 'income' ? (
                              <ArrowDownLeft className="h-4 w-4" />
                            ) : (
                              <ArrowUpRight className="h-4 w-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-zinc-100 truncate">
                              {tx.note || tx.category}
                            </p>
                            <p className="text-xs text-zinc-500 truncate mt-0.5">
                              {formatShortDate(tx.date)} &middot; {tx.category}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`text-sm font-semibold tabular-nums ${
                              privacyMode
                                ? 'text-zinc-300'
                                : isTransfer
                                  ? 'text-sky-400'
                                  : tx.type === 'income'
                                    ? 'text-emerald-400'
                                    : 'text-zinc-100'
                            }`}
                          >
                            {privacyMode
                              ? '₱ ••••'
                              : `${isTransfer ? '' : tx.type === 'income' ? '+' : '-'}${formatPeso(tx.amount)}`}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-0.5">
                            {isTransfer
                              ? 'Transfer'
                              : getWalletLabel(tx.wallet)}
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
          </section>

          {/* DESKTOP SECONDARY COLUMN (hidden on mobile to keep Home ultra-strict minimal) */}
          <aside className="hidden lg:block lg:col-span-5 space-y-6">
            <section className="rounded-3xl border border-zinc-800/70 bg-zinc-900/75 p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-zinc-500">
                    {formatMonthYear(thisMonthKey)}
                  </p>
                  <h3 className="text-base font-semibold text-zinc-50 mt-0.5">
                    Monthly Overview
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="text-xs font-semibold text-emerald-400 hover:opacity-80 inline-flex items-center gap-1 cursor-pointer"
                >
                  Analytics
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800/65 p-3">
                  <p className="text-[11px] font-medium text-zinc-500">
                    Income
                  </p>
                  <p className="text-sm xl:text-base font-bold text-emerald-400 tabular-nums mt-1 truncate">
                    {privacyMode
                      ? '₱ ••••'
                      : `+${formatPeso(monthSummary.income)}`}
                  </p>
                </div>
                <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800/65 p-3">
                  <p className="text-[11px] font-medium text-zinc-500">
                    Expenses
                  </p>
                  <p className="text-sm xl:text-base font-bold text-zinc-100 tabular-nums mt-1 truncate">
                    {privacyMode
                      ? '₱ ••••'
                      : `-${formatPeso(monthSummary.expenses)}`}
                  </p>
                </div>
                <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800/65 p-3">
                  <p className="text-[11px] font-medium text-zinc-500">
                    Net
                  </p>
                  <p
                    className={`text-sm xl:text-base font-bold tabular-nums mt-1 truncate ${
                      monthSummary.net >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {privacyMode
                      ? '₱ ••••'
                      : `${monthSummary.net >= 0 ? '+' : '-'}${formatPeso(Math.abs(monthSummary.net))}`}
                  </p>
                </div>
              </div>

              {topCategories.length > 0 && (
                <div className="space-y-3 pt-1">
                  <p className="text-xs font-medium text-zinc-500">
                    Top Categories
                  </p>
                  <ul className="space-y-2.5">
                    {topCategories.map((item) => (
                      <li key={item.category}>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCategoryInLedger
                              ? onOpenCategoryInLedger(item.category)
                              : onNavigate('transactions')
                          }
                          className="w-full text-left space-y-1.5 group cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-2 font-medium text-zinc-200 group-hover:text-zinc-50 truncate">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="truncate">{item.category}</span>
                            </span>
                            <span className="font-semibold text-zinc-100 tabular-nums shrink-0">
                              {privacyMode ? '••••' : formatPeso(item.amount)}{' '}
                              <span className="text-zinc-500 font-normal">
                                {item.percentage}%
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-zinc-800/80 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(4, item.percentage)}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Receivables / Lent Money Quick List on Desktop to balance right column */}
            {unpaidLoans.length > 0 && (
              <section className="rounded-3xl border border-zinc-800/70 bg-zinc-900/75 p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-zinc-500">
                      Receivables
                    </p>
                    <h3 className="text-base font-semibold text-zinc-50 mt-0.5">
                      Pending Collections
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLentTab
                        ? onOpenLentTab()
                        : onNavigate('subscriptions')
                    }
                    className="text-xs font-semibold text-emerald-400 hover:opacity-80 inline-flex items-center gap-1 cursor-pointer"
                  >
                    Manage
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <ul className="space-y-2.5">
                  {unpaidLoans.slice(0, 4).map((loan) => {
                    const remaining = getLoanRemaining(loan)
                    return (
                      <li
                        key={loan.id}
                        onClick={() =>
                          onOpenLentTab
                            ? onOpenLentTab()
                            : onNavigate('subscriptions')
                        }
                        className="flex items-center justify-between gap-3 py-1.5 px-2 -mx-2 rounded-xl hover:bg-zinc-950/60 transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-100 truncate">
                            {loan.borrower}
                          </p>
                          <p className="text-xs text-zinc-500 truncate">
                            {formatShortDate(loan.date)} &middot;{' '}
                            {getWalletLabel(loan.wallet)}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-amber-400 tabular-nums shrink-0">
                          {privacyMode ? '₱ ••••' : formatPeso(remaining)}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}
