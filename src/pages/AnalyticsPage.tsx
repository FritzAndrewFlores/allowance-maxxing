import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  PieChart as PieChartIcon,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useIsDesktop } from '../hooks/useIsDesktop'
import type {
  Subscription,
  Transaction,
  UserProfile,
} from '../types'
import {
  buildBalanceOverTime,
  buildMonthlySummary,
  buildSpendingByCategory,
  buildWeeklyIncomeVsExpense,
} from '../utils/analytics'
import {
  formatDisplayDate,
  formatPeso,
  formatShortDate,
  getManilaToday,
} from '../utils/format'
import {
  formatMonthYear,
  formatShortMonthYear,
  getCurrentMonthKey,
  getNextMonthKey,
  getPrevMonthKey,
  getSubscriptionOccurrencesForMonth,
} from '../utils/subscriptions'
import { Z_INDEX } from '../utils/zIndex'

interface AnalyticsPageProps {
  profile: UserProfile
  transactions: Transaction[]
  subscriptions: Subscription[]
}

interface DueChartMarker {
  id: string
  day: string
  dueDate: string
  name: string
  amount: number
  status: 'paid' | 'overdue' | 'due-today' | 'upcoming'
  yValue: number
}

function formatAxisPeso(val: number): string {
  const abs = Math.abs(val)
  const sign = val < 0 ? '-' : ''
  if (abs >= 1000) {
    const k = abs / 1000
    return `${sign}₱${Number.isInteger(k) ? k : k.toFixed(1)}k`
  }
  return `${sign}₱${Math.round(abs)}`
}

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--color-zinc-900)',
  border: '1px solid var(--color-zinc-700)',
  borderRadius: '10px',
  fontSize: '11px',
  color: 'var(--color-zinc-100)',
  padding: '6px 10px',
  boxShadow: '0 8px 24px rgba(0,0,0,0.28)',
}

const SLIDE_TRANSITION = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'

/**
 * GPU-composited translate3d swipe track on mobile (bypasses Android Blink's
 * scroll-snap end-of-scroll hitch on SVG charts) and a standard 2-col grid on desktop.
 */
function ChartCarousel({
  isDesktop,
  cashflowCard,
  categoriesCard,
}: {
  isDesktop: boolean
  cashflowCard: ReactNode
  categoriesCard: ReactNode
}) {
  const [activeSlide, setActiveSlide] = useState<0 | 1>(0)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    startX: number
    startY: number
    startTime: number
    lastDx: number
    locked: 'x' | 'y' | null
  }>({ startX: 0, startY: 0, startTime: 0, lastDx: 0, locked: null })

  if (isDesktop) {
    return (
      <div className="grid grid-cols-2 gap-6">
        {cashflowCard}
        {categoriesCard}
      </div>
    )
  }

  const baseTranslate = (slide: 0 | 1) =>
    slide === 0 ? 'translate3d(0%, 0, 0)' : 'translate3d(-50%, 0, 0)'

  const goToSlide = (index: 0 | 1) => {
    const track = trackRef.current
    if (track) {
      track.style.transition = SLIDE_TRANSITION
      track.style.transform = baseTranslate(index)
    }
    setActiveSlide(index)
  }

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0]
    dragRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      lastDx: 0,
      locked: null,
    }
  }

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0]
    const dx = t.clientX - dragRef.current.startX
    const dy = t.clientY - dragRef.current.startY

    if (!dragRef.current.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        dragRef.current.locked = 'x'
      } else if (Math.abs(dy) > 10) {
        dragRef.current.locked = 'y'
      }
    }

    if (dragRef.current.locked !== 'x') return

    dragRef.current.lastDx = dx
    const track = trackRef.current
    if (!track) return

    // Apply soft resistance when dragging past outer edges
    const isPastEdge =
      (activeSlide === 0 && dx > 0) || (activeSlide === 1 && dx < 0)
    const visualDx = isPastEdge ? dx * 0.25 : dx
    const basePct = activeSlide === 0 ? '0%' : '-50%'
    track.style.transition = 'none'
    track.style.transform = `translate3d(calc(${basePct} + ${visualDx}px), 0, 0)`
  }

  const handleTouchEnd = () => {
    if (dragRef.current.locked !== 'x') {
      dragRef.current.locked = null
      return
    }
    const dx = dragRef.current.lastDx
    const elapsed = Date.now() - dragRef.current.startTime
    dragRef.current.locked = null

    const isSwipe = Math.abs(dx) > 48 || (Math.abs(dx) > 24 && elapsed < 220)
    let next: 0 | 1 = activeSlide
    if (isSwipe && dx < 0 && activeSlide === 0) next = 1
    else if (isSwipe && dx > 0 && activeSlide === 1) next = 0

    goToSlide(next)
  }

  return (
    <div className="space-y-3">
      {/* Mobile pill switcher */}
      <div className="am-hw-bezel grid grid-cols-2 gap-1.5 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => goToSlide(0)}
          className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            activeSlide === 0
              ? 'am-glow-btn am-glow-emerald'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Cashflow
        </button>
        <button
          type="button"
          onClick={() => goToSlide(1)}
          className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
            activeSlide === 1
              ? 'am-glow-btn am-glow-emerald'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Categories
        </button>
      </div>

      {/* GPU-composited 2-slide track */}
      <div
        className="overflow-hidden rounded-2xl"
        style={{ touchAction: 'pan-y' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <div
          ref={trackRef}
          className="flex w-[200%]"
          style={{
            transform: baseTranslate(activeSlide),
            transition: SLIDE_TRANSITION,
            willChange: 'transform',
          }}
        >
          <div className="w-1/2 shrink-0">{cashflowCard}</div>
          <div className="w-1/2 shrink-0">{categoriesCard}</div>
        </div>
      </div>

      {/* Mobile pagination dots */}
      <div className="flex items-center justify-center gap-2 pt-0.5">
        {([0, 1] as const).map((idx) => {
          const active = activeSlide === idx
          return (
            <button
              key={idx}
              type="button"
              onClick={() => goToSlide(idx)}
              aria-label={
                idx === 0 ? 'Show Cashflow chart' : 'Show Categories chart'
              }
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                active ? 'w-5 bg-emerald-400' : 'w-1.5 bg-zinc-700'
              }`}
            />
          )
        })}
      </div>
    </div>
  )
}

export function AnalyticsPage({
  profile,
  transactions,
  subscriptions,
}: AnalyticsPageProps) {
  const today = getManilaToday()
  const isDesktop = useIsDesktop()
  const currentMonthKey = getCurrentMonthKey(today)
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey)
  const [viewMode, setViewMode] = useState<'expenses' | 'income' | 'overview'>(
    'expenses',
  )
  const [selectedDueMarkerId, setSelectedDueMarkerId] = useState<string | null>(
    null,
  )

  const summary = useMemo(
    () => buildMonthlySummary(transactions, selectedMonth),
    [transactions, selectedMonth],
  )

  const weeklyData = useMemo(
    () =>
      viewMode === 'overview'
        ? buildWeeklyIncomeVsExpense(transactions, selectedMonth)
        : [],
    [viewMode, transactions, selectedMonth],
  )

  const balanceTimeline = useMemo(
    () =>
      viewMode === 'overview'
        ? buildBalanceOverTime(
            profile,
            transactions,
            subscriptions,
            selectedMonth,
            today,
          )
        : { points: [], endActualBalance: null, endProjectedBalance: 0 },
    [viewMode, profile, transactions, subscriptions, selectedMonth, today],
  )

  const dueMarkers = useMemo<DueChartMarker[]>(() => {
    if (viewMode !== 'overview') return []
    const occs = getSubscriptionOccurrencesForMonth(
      subscriptions,
      selectedMonth,
      today,
    )
    const pointsByDay = new Map(
      balanceTimeline.points.map((pt) => [pt.day, pt]),
    )
    const markers: DueChartMarker[] = []

    for (const occ of occs) {
      if (occ.status === 'flexible' || !occ.dueDate) continue
      const dayStr = String(Number(occ.dueDate.slice(8, 10)))
      const pt = pointsByDay.get(dayStr)
      const yValue = pt?.actual ?? pt?.projected
      if (yValue === null || yValue === undefined) continue
      markers.push({
        id: `${occ.subscription.id}:${occ.monthKey}`,
        day: dayStr,
        dueDate: occ.dueDate,
        name: occ.subscription.name,
        amount: occ.subscription.amount,
        status: occ.status,
        yValue,
      })
    }
    return markers
  }, [viewMode, subscriptions, selectedMonth, today, balanceTimeline.points])

  const activeDueMarker = useMemo(
    () => dueMarkers.find((m) => m.id === selectedDueMarkerId) ?? null,
    [dueMarkers, selectedDueMarkerId],
  )

  const desktopBalanceYDomain = useMemo<[number, number] | undefined>(() => {
    if (!isDesktop || viewMode !== 'overview') return undefined
    const vals: number[] = []
    for (const pt of balanceTimeline.points) {
      if (pt.actual !== null) vals.push(pt.actual)
      if (pt.projected !== null) vals.push(pt.projected)
    }
    if (vals.length === 0) return undefined

    const minVal = Math.min(...vals)
    const maxVal = Math.max(...vals)
    const range = maxVal - minVal
    const pad =
      range === 0
        ? Math.max(100, Math.round(Math.abs(maxVal) * 0.1))
        : Math.max(50, Math.round(range * 0.15))

    const step = range > 2000 ? 100 : 50
    const low = Math.floor((minVal - pad) / step) * step
    const high = Math.ceil((maxVal + pad) / step) * step
    return [low, high]
  }, [isDesktop, viewMode, balanceTimeline.points])

  const categorySpend = useMemo(
    () =>
      viewMode === 'income'
        ? []
        : buildSpendingByCategory(transactions, selectedMonth),
    [viewMode, transactions, selectedMonth],
  )

  const incomeByCategory = useMemo(() => {
    if (viewMode !== 'income') return []
    const palette = [
      'var(--chart-cat-1)',
      'var(--chart-cat-2)',
      'var(--chart-cat-3)',
      'var(--chart-cat-4)',
      'var(--chart-cat-5)',
      'var(--chart-cat-6)',
    ]
    const map = new Map<string, number>()
    let total = 0
    for (const tx of transactions) {
      if (tx.type !== 'income' || !tx.date.startsWith(selectedMonth)) continue
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amount)
      total += tx.amount
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([category, amount], idx) => ({
        category,
        amount,
        percentage: total > 0 ? Math.round((amount / total) * 100) : 0,
        color: palette[idx % palette.length],
      }))
  }, [viewMode, transactions, selectedMonth])

  const monthFilteredTx = useMemo(() => {
    const targetType = viewMode === 'income' ? 'income' : 'expense'
    return transactions
      .filter((t) => t.type === targetType && t.date.startsWith(selectedMonth))
      .slice(0, 8)
  }, [transactions, selectedMonth, viewMode])

  const activeDonutData =
    viewMode === 'income' ? incomeByCategory : categorySpend
  const activeTotal =
    viewMode === 'income' ? summary.income : summary.expenses
  const monthOnlyName = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
      month: 'long',
      timeZone: 'UTC',
    })
  }, [selectedMonth])

  const hasWeeklyActivity = weeklyData.some(
    (w) => w.income > 0 || w.expenses > 0,
  )

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
      {/* Seamless Header + Month Picker */}
      <div
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="am-sticky-bar pt-3.5 sm:pt-5 pb-2.5"
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="flex items-center justify-between gap-2 h-9 sm:h-8">
          <h2 className="am-page-title truncate">
            <span className="sm:hidden">Charts</span>
            <span className="hidden sm:inline">Monthly View &amp; Charts</span>
          </h2>

          <div className="flex items-center gap-1.5 shrink-0 mr-[42px] md:mr-0">
            {selectedMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(currentMonthKey)
                  setSelectedDueMarkerId(null)
                }}
                className="am-glow-btn am-glow-emerald h-9 sm:h-8 rounded-full active:scale-95 text-xs font-semibold px-3 cursor-pointer"
              >
                <span className="sm:hidden">Now</span>
                <span className="hidden sm:inline">This Month</span>
              </button>
            )}

            <div className="am-hw-bezel rounded-xl inline-flex items-center p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth((m) => getPrevMonthKey(m))
                  setSelectedDueMarkerId(null)
                }}
                className="am-hw-icon-btn h-7 w-7 cursor-pointer shrink-0"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <label className="relative flex items-center justify-center px-1.5 sm:px-2 py-0.5 rounded-lg hover:bg-zinc-800/50 transition cursor-pointer min-w-[4.5rem] sm:min-w-[8.5rem]">
                <span className="sm:hidden text-xs font-semibold text-zinc-100 whitespace-nowrap">
                  {formatShortMonthYear(selectedMonth)}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-zinc-100 whitespace-nowrap">
                  {formatMonthYear(selectedMonth)}
                </span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedMonth(e.target.value)
                      setSelectedDueMarkerId(null)
                    }
                  }}
                  aria-label="Select month"
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  setSelectedMonth((m) => getNextMonthKey(m))
                  setSelectedDueMarkerId(null)
                }}
                className="am-hw-icon-btn h-7 w-7 cursor-pointer shrink-0"
                aria-label="Next month"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Charts Content (seamless with background) */}
      <div className="w-full max-w-6xl mx-auto px-5 sm:px-7 lg:px-10 pt-3 sm:pt-5 pb-28 md:pb-12 space-y-6">
          {/* Minimalist Neobank Pill Tabs: Expenses · Income · Overview */}
          <div className="grid grid-cols-3 gap-2 max-w-md">
            {(
              [
                { id: 'expenses', label: 'Expenses' },
                { id: 'income', label: 'Income' },
                { id: 'overview', label: 'Overview' },
              ] as const
            ).map((item) => {
              const active = viewMode === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setViewMode(item.id)}
                  className={`py-2 px-3 rounded-full text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'am-glow-btn am-glow-emerald'
                      : 'border border-zinc-800/90 bg-zinc-900/75 text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          {viewMode !== 'overview' ? (
            /* Clean Neobank Donut + Recent Transactions View (matches reference middle phone) */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-6 space-y-5">
                <div>
                  <p className="text-xs font-medium text-zinc-500">
                    {viewMode === 'income' ? 'Total income' : 'Total expenses'}
                  </p>
                  <p className="text-[2rem] sm:text-[2.35rem] leading-tight font-bold tracking-[-0.03em] text-zinc-50 tabular-nums mt-0.5">
                    {formatPeso(activeTotal)}
                  </p>
                </div>

                {activeDonutData.length === 0 ? (
                  <div className="rounded-3xl border border-zinc-800/80 bg-zinc-900 p-10 text-center">
                    <p className="text-sm font-medium text-zinc-400">
                      No {viewMode} logged in {formatMonthYear(selectedMonth)}.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="relative h-64 w-full flex items-center justify-center">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={activeDonutData}
                            dataKey="amount"
                            nameKey="category"
                            cx="50%"
                            cy="50%"
                            innerRadius={72}
                            outerRadius={94}
                            paddingAngle={5}
                            cornerRadius={8}
                            stroke="none"
                          >
                            {activeDonutData.map((entry) => (
                              <Cell key={entry.category} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={TOOLTIP_STYLE}
                            formatter={(value) => formatPeso(Number(value))}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-[11px] font-medium text-zinc-500">
                          {viewMode === 'income'
                            ? 'Total income'
                            : 'Total expenses'}
                        </span>
                        <span className="text-base font-bold text-zinc-50 mt-0.5">
                          {monthOnlyName}
                        </span>
                      </div>
                    </div>

                    {/* Clean 1-line horizontal dot legend */}
                    <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar pb-1">
                      {activeDonutData.map((item) => (
                        <span
                          key={item.category}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0"
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span>{item.category}</span>
                          <span className="text-zinc-500 tabular-nums">
                            {item.percentage}%
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Transactions for this month & type */}
              <div className="lg:col-span-6 space-y-3">
                <h3 className="text-base font-semibold tracking-[-0.015em] text-zinc-50">
                  Recent {viewMode === 'income' ? 'income' : 'expenses'}
                </h3>
                {monthFilteredTx.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4">
                    Nothing recorded for {formatMonthYear(selectedMonth)}.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {monthFilteredTx.map((tx) => (
                      <li
                        key={tx.id}
                        className="cv-list-item flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-2xl hover:bg-zinc-900/75 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${
                              tx.type === 'income'
                                ? 'bg-emerald-500/12 text-emerald-400'
                                : 'bg-rose-500/12 text-rose-400'
                            }`}
                          >
                            {tx.type === 'income' ? (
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
                        <span
                          className={`text-sm font-semibold tabular-nums shrink-0 ${
                            tx.type === 'income'
                              ? 'text-emerald-400'
                              : 'text-zinc-100'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatPeso(tx.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5 sm:space-y-6">
      {/* Borderless Monthly KPI Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-2">
        <div className="py-3 pr-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Income</span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight text-emerald-400 mt-1 tabular-nums">
            {formatPeso(summary.income, true)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {formatMonthYear(selectedMonth)}
          </p>
        </div>

        <div className="py-3 pl-4 lg:px-5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Expenses</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-rose-400" />
          </div>
          <p className="text-xl sm:text-2xl font-bold tracking-tight text-rose-400 mt-1 tabular-nums">
            {formatPeso(summary.expenses, true)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {summary.txCount} {summary.txCount === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="py-3.5 pr-4 lg:px-5 border-r border-zinc-800/65">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Net Cashflow</span>
            <Wallet className="h-3.5 w-3.5 text-zinc-400" />
          </div>
          <p
            className={`text-xl sm:text-2xl font-bold tracking-tight mt-1 tabular-nums ${
              summary.net >= 0 ? 'text-zinc-100' : 'text-rose-400'
            }`}
          >
            {summary.net > 0 ? '+' : ''}
            {formatPeso(summary.net, true)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">Actual recorded</p>
        </div>

        <div className="py-3.5 pl-4 lg:pl-5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Projected End</span>
            <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <p
            className={`text-xl sm:text-2xl font-bold tracking-tight mt-1 tabular-nums ${
              balanceTimeline.endProjectedBalance < 0
                ? 'text-rose-400'
                : 'text-sky-300'
            }`}
          >
            {formatPeso(balanceTimeline.endProjectedBalance, true)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Includes upcoming dues
          </p>
        </div>
      </div>

      {/* Balance Over Time Line Chart (Actual + Projected + Due Date Markers) */}
      <section className="am-glow-card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-zinc-100">
            Balance Over Time &middot; {formatMonthYear(selectedMonth)}
          </h3>
        </div>

        {/* Tapped Due Marker Label Pill */}
        {activeDueMarker && (
          <div className="animate-panel-in mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Calendar className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="font-semibold text-zinc-100">
                {activeDueMarker.name}
              </span>
              <span className="font-bold text-amber-200 tabular-nums">
                {formatPeso(activeDueMarker.amount)}
              </span>
              <span className="text-zinc-400">
                &middot; Due {formatDisplayDate(activeDueMarker.dueDate)}
              </span>
              <span
                className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-full ${
                  activeDueMarker.status === 'paid'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : activeDueMarker.status === 'overdue'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {activeDueMarker.status}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDueMarkerId(null)}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0"
              aria-label="Dismiss due marker label"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="h-72 lg:h-[340px] xl:h-[380px] w-full" style={{ touchAction: 'pan-y' }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={balanceTimeline.points}
              margin={{ top: 44, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--color-zinc-800)"
                vertical={false}
              />
              <XAxis
                dataKey="day"
                stroke="var(--color-zinc-500)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="var(--color-zinc-500)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={formatAxisPeso}
                width={62}
                domain={desktopBalanceYDomain ?? ['auto', 'auto']}
              />
              <Tooltip
                position={{ y: 0 }}
                wrapperStyle={{ pointerEvents: 'none', zIndex: 20 }}
                contentStyle={TOOLTIP_STYLE}
                labelFormatter={(_, payload) => {
                  const rawDate = payload?.[0]?.payload?.date as
                    | string
                    | undefined
                  return rawDate ? formatDisplayDate(rawDate) : ''
                }}
                formatter={(value, name) => [
                  formatPeso(Number(value ?? 0)),
                  name === 'actual' ? 'Actual' : 'Projected',
                ]}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                formatter={(value) =>
                  value === 'actual' ? 'Actual' : 'Projected'
                }
              />
              <Line
                type="monotone"
                dataKey="actual"
                stroke="var(--color-emerald-400)"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4, fill: 'var(--color-emerald-400)' }}
                connectNulls={false}
                style={{
                  filter:
                    'drop-shadow(0 0 6px color-mix(in srgb, var(--color-emerald-500) 48%, transparent))',
                }}
                isAnimationActive={isDesktop}
                animationDuration={220}
              />
              <Line
                type="monotone"
                dataKey="projected"
                stroke="var(--color-sky-400)"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                activeDot={{ r: 4, fill: 'var(--color-sky-400)' }}
                connectNulls={false}
                isAnimationActive={isDesktop}
                animationDuration={220}
              />
              {dueMarkers.map((marker) => {
                const isSelected = marker.id === selectedDueMarkerId
                const fill =
                  marker.status === 'paid'
                    ? 'var(--color-emerald-500)'
                    : marker.status === 'overdue'
                      ? 'var(--color-rose-500)'
                      : 'var(--color-amber-400)'
                return (
                  <ReferenceDot
                    key={marker.id}
                    x={marker.day}
                    y={marker.yValue}
                    r={isSelected ? 7 : 5}
                    fill={fill}
                    stroke="var(--color-zinc-950)"
                    strokeWidth={2}
                    onClick={() =>
                      setSelectedDueMarkerId((prev) =>
                        prev === marker.id ? null : marker.id,
                      )
                    }
                  />
                )
              })}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Tappable Due Marker Pills */}
        {dueMarkers.length > 0 && (
          <div className="mt-3 pt-3 border-t border-zinc-800/70 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-500 mr-1">Due markers:</span>
            {dueMarkers.map((m) => {
              const active = m.id === selectedDueMarkerId
              const dotColor =
                m.status === 'paid'
                  ? 'bg-emerald-400'
                  : m.status === 'overdue'
                    ? 'bg-rose-400'
                    : 'bg-amber-400'
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    setSelectedDueMarkerId((prev) =>
                      prev === m.id ? null : m.id,
                    )
                  }
                  className={`am-glow-btn inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    active ? 'am-glow-amber' : 'am-glow-neutral'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                  <span>{m.name}</span>
                  <span className="text-zinc-500">
                    ({formatShortDate(m.dueDate)})
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Bottom Charts: GPU translate3d swipe track on mobile + 2-col desktop grid */}
      <ChartCarousel
        isDesktop={isDesktop}
        cashflowCard={
          <section className="w-full [contain:layout_paint] am-glow-card p-5 sm:p-6">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-zinc-100">
              Income vs Expenses
            </h3>
            <p className="text-xs text-zinc-500">
              Weekly cashflow comparison for {formatMonthYear(selectedMonth)}.
            </p>
          </div>

          {!hasWeeklyActivity ? (
            <div className="h-64 flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm text-zinc-400">
                No income or expenses recorded in{' '}
                {formatMonthYear(selectedMonth)}.
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Confirm daily allowance or log transactions to populate this
                chart.
              </p>
            </div>
          ) : (
            <div className="h-64 lg:h-72 w-full" style={{ touchAction: 'pan-y' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={weeklyData}
                  margin={{ top: 38, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="amBarIncomeGrad"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--color-emerald-400)"
                        stopOpacity={1}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--color-emerald-500)"
                        stopOpacity={0.55}
                      />
                    </linearGradient>
                    <linearGradient
                      id="amBarExpenseGrad"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--color-rose-400)"
                        stopOpacity={1}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--color-rose-500)"
                        stopOpacity={0.55}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--color-zinc-800)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="week"
                    stroke="var(--color-zinc-500)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="var(--color-zinc-500)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={formatAxisPeso}
                    width={54}
                  />
                  <Tooltip
                    position={{ y: 0 }}
                    wrapperStyle={{ pointerEvents: 'none', zIndex: 20 }}
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{
                      fill: 'color-mix(in srgb, var(--color-zinc-500) 10%, transparent)',
                    }}
                    formatter={(value, name) => [
                      formatPeso(Number(value ?? 0)),
                      name === 'income' ? 'Income' : 'Expenses',
                    ]}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                    formatter={(value) =>
                      value === 'income' ? 'Income' : 'Expenses'
                    }
                  />
                  <Bar
                    dataKey="income"
                    fill="url(#amBarIncomeGrad)"
                    stroke="var(--color-emerald-400)"
                    strokeOpacity={0.65}
                    strokeWidth={1}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={isDesktop}
                    animationDuration={220}
                  />
                  <Bar
                    dataKey="expenses"
                    fill="url(#amBarExpenseGrad)"
                    stroke="var(--color-rose-400)"
                    strokeOpacity={0.65}
                    strokeWidth={1}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={isDesktop}
                    animationDuration={220}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
        }
        categoriesCard={
          <section className="w-full [contain:layout_paint] am-glow-card p-5 sm:p-6">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-zinc-100">
              Spending by Category
            </h3>
            <p className="text-xs text-zinc-500">
              Expense distribution for {formatMonthYear(selectedMonth)}.
            </p>
          </div>

          {categorySpend.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center px-4">
              <PieChartIcon className="h-8 w-8 text-zinc-700 mb-2" />
              <p className="text-sm text-zinc-400">
                No expenses recorded in {formatMonthYear(selectedMonth)}.
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Expenses and paid subscriptions will break down by category
                here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-56 lg:h-64 w-full" style={{ touchAction: 'pan-y' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <defs>
                      <filter
                        id="amDonutGlow"
                        x="-15%"
                        y="-15%"
                        width="130%"
                        height="130%"
                      >
                        <feDropShadow
                          dx="0"
                          dy="0"
                          stdDeviation="4"
                          floodColor="var(--color-emerald-500)"
                          floodOpacity="0.22"
                        />
                      </filter>
                    </defs>
                    <Pie
                      data={categorySpend}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2.5}
                      stroke="rgba(0,0,0,0.35)"
                      strokeWidth={1}
                      style={{ filter: 'url(#amDonutGlow)' }}
                      isAnimationActive={isDesktop}
                      animationDuration={220}
                    >
                      {categorySpend.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      position={{ y: 0 }}
                      wrapperStyle={{ pointerEvents: 'none', zIndex: 20 }}
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value) => formatPeso(Number(value ?? 0))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <ul className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {categorySpend.map((item) => (
                  <li key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-medium text-zinc-200 truncate">
                          {item.category}
                        </span>
                      </div>
                      <span className="font-semibold text-zinc-100 tabular-nums shrink-0">
                        {formatPeso(item.amount, true)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, item.percentage)}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                      <span className="text-[11px] text-zinc-500 tabular-nums w-10 text-right">
                        {item.percentage}%
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        }
      />
            </div>
          )}
      </div>
    </div>
  )
}
