import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Filter,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  memo,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
} from 'react'
import { ConfirmModal } from '../components/ConfirmModal'
import { DarkDatePicker } from '../components/DarkDatePicker'
import {
  ALL_CATEGORIES,
  type Transaction,
  type TransactionType,
  type WalletType,
} from '../types'
import {
  addDaysToYMD,
  formatDisplayDate,
  formatPeso,
  getManilaToday,
  pad2,
} from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import { getWalletLabel } from '../utils/ledger'
import { getCurrentMonthKey, getDaysInMonth } from '../utils/subscriptions'
import { Z_INDEX } from '../utils/zIndex'

interface TransactionsPageProps {
  transactions: Transaction[]
  initialCategory?: string | null
  onEdit: (tx: Transaction) => void
  onDelete: (tx: Transaction) => Promise<void>
}

const PAGE_SIZE = 50

interface TransactionRowProps {
  tx: Transaction
  isDeleting: boolean
  onEdit: (tx: Transaction) => void
  onDelete: (tx: Transaction) => void
}

const SWIPE_MAX = 104
const SWIPE_THRESHOLD = 68

const TransactionRow = memo(function TransactionRow({
  tx,
  isDeleting,
  onEdit,
  onDelete,
}: TransactionRowProps) {
  const isTransfer = tx.type === 'transfer'
  const fgRef = useRef<HTMLDivElement | null>(null)
  const editRailRef = useRef<HTMLDivElement | null>(null)
  const deleteRailRef = useRef<HTMLDivElement | null>(null)
  const editLabelRef = useRef<HTMLSpanElement | null>(null)
  const deleteLabelRef = useRef<HTMLSpanElement | null>(null)
  const dragRef = useRef<{
    x: number
    y: number
    dx: number
    locked: 'x' | 'y' | null
  }>({ x: 0, y: 0, dx: 0, locked: null })

  const applySwipeStyles = (dx: number, animate: boolean) => {
    const fg = fgRef.current
    if (fg) {
      fg.style.transition = animate
        ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none'
      fg.style.transform = dx !== 0 ? `translate3d(${dx}px, 0, 0)` : ''
    }
    const editRail = editRailRef.current
    if (editRail) {
      editRail.style.opacity = dx > 0 ? '1' : '0'
      const ready = dx >= SWIPE_THRESHOLD
      editRail.dataset.ready = ready ? 'true' : 'false'
      if (editLabelRef.current) {
        editLabelRef.current.textContent = ready ? 'Release to Edit' : 'Edit'
      }
    }
    const delRail = deleteRailRef.current
    if (delRail) {
      delRail.style.opacity = dx < 0 ? '1' : '0'
      const ready = dx <= -SWIPE_THRESHOLD
      delRail.dataset.ready = ready ? 'true' : 'false'
      if (deleteLabelRef.current) {
        deleteLabelRef.current.textContent = ready
          ? 'Release to Delete'
          : 'Delete'
      }
    }
  }

  const handleTouchStart = (e: TouchEvent<HTMLLIElement>) => {
    if (isDeleting) return
    const t = e.touches[0]
    dragRef.current = { x: t.clientX, y: t.clientY, dx: 0, locked: null }
  }

  const handleTouchMove = (e: TouchEvent<HTMLLIElement>) => {
    if (isDeleting) return
    const t = e.touches[0]
    const dx = t.clientX - dragRef.current.x
    const dy = t.clientY - dragRef.current.y

    if (!dragRef.current.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        dragRef.current.locked = 'x'
      } else if (Math.abs(dy) > 10) {
        dragRef.current.locked = 'y'
      }
    }

    if (dragRef.current.locked === 'x') {
      const clamped = Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, dx))
      dragRef.current.dx = clamped
      applySwipeStyles(clamped, false)
    }
  }

  const handleTouchEnd = () => {
    const finalDx = dragRef.current.dx
    dragRef.current.dx = 0
    dragRef.current.locked = null
    if (finalDx === 0) return

    applySwipeStyles(0, true)

    if (finalDx <= -SWIPE_THRESHOLD) {
      triggerHaptic('tap')
      onDelete(tx)
    } else if (finalDx >= SWIPE_THRESHOLD) {
      triggerHaptic('tap')
      onEdit(tx)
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
      {/* Mobile swipe-right Edit rail (zero React re-renders during drag) */}
      <div
        ref={editRailRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute inset-0 flex items-center justify-start px-5 transition-colors bg-emerald-500/20 text-emerald-300 data-[ready=true]:bg-emerald-500 data-[ready=true]:text-zinc-950"
      >
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Pencil className="h-3.5 w-3.5" />
          <span ref={editLabelRef}>Edit</span>
        </div>
      </div>

      {/* Mobile swipe-left Delete rail (zero React re-renders during drag) */}
      <div
        ref={deleteRailRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute inset-0 flex items-center justify-end px-5 transition-colors bg-rose-500/20 text-rose-300 data-[ready=true]:bg-rose-500 data-[ready=true]:text-zinc-950"
      >
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <span ref={deleteLabelRef}>Delete</span>
          <Trash2 className="h-3.5 w-3.5" />
        </div>
      </div>

      <div
        ref={fgRef}
        className="relative group bg-transparent flex items-start sm:items-center justify-between gap-3 lg:gap-4 px-4 sm:px-6 lg:px-8 xl:px-10 py-3 hover:bg-zinc-800/30 transition-colors"
      >
        <div className="flex items-start lg:items-center gap-3 min-w-0 flex-1">
          <div
            className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 lg:mt-0 pointer-events-none ${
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
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-zinc-100 line-clamp-2 lg:line-clamp-1 break-words leading-snug">
              {tx.note || tx.category}
            </p>
            <p className="lg:hidden text-xs text-zinc-500 mt-0.5 leading-snug">
              {tx.category} &middot; {formatDisplayDate(tx.date)}
              {!isTransfer && (
                <span
                  className={
                    tx.wallet === 'ewallet' ? 'text-sky-400' : 'text-zinc-500'
                  }
                >
                  {' '}
                  &middot; {getWalletLabel(tx.wallet)}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Desktop aligned Category column */}
        <div className="hidden lg:flex items-center w-36 xl:w-44 shrink-0">
          <span className="inline-flex items-center rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-2.5 py-0.5 text-xs font-medium text-zinc-300 truncate">
            {tx.category}
          </span>
        </div>

        {/* Desktop aligned Wallet column */}
        <div className="hidden lg:flex items-center w-24 xl:w-28 shrink-0">
          <span
            className={`text-xs font-medium ${
              isTransfer
                ? 'text-sky-300/90'
                : tx.wallet === 'ewallet'
                  ? 'text-sky-400'
                  : 'text-zinc-400'
            }`}
          >
            {isTransfer ? 'Transfer' : getWalletLabel(tx.wallet)}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-3 lg:gap-4 shrink-0">
          <span
            className={`text-sm font-semibold tabular-nums whitespace-nowrap lg:w-28 xl:w-32 lg:text-right ${
              isTransfer
                ? 'text-sky-300'
                : tx.type === 'income'
                  ? 'text-emerald-400'
                  : 'text-rose-400'
            }`}
          >
            {isTransfer ? '' : tx.type === 'income' ? '+' : '-'}
            {formatPeso(tx.amount)}
          </span>

          <div className="flex items-center gap-1.5 lg:opacity-70 lg:group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => onEdit(tx)}
              className="am-hw-icon-btn h-7 w-7 cursor-pointer"
              title="Edit entry"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => onDelete(tx)}
              className="am-hw-icon-btn h-7 w-7 hover:text-rose-400 cursor-pointer"
              title="Delete entry"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </li>
  )
})

export function TransactionsPage({
  transactions,
  initialCategory,
  onEdit,
  onDelete,
}: TransactionsPageProps) {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [category, setCategory] = useState(() => initialCategory || 'all')
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all')
  const [walletFilter, setWalletFilter] = useState<'all' | WalletType>('all')
  const [search, setSearch] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(() => Boolean(initialCategory))
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null)
  const [pagination, setPagination] = useState<{
    filterKey: string
    limit: number
  }>({ filterKey: '', limit: PAGE_SIZE })

  const deferredStartDate = useDeferredValue(startDate)
  const deferredEndDate = useDeferredValue(endDate)
  const deferredCategory = useDeferredValue(category)
  const deferredTypeFilter = useDeferredValue(typeFilter)
  const deferredWalletFilter = useDeferredValue(walletFilter)
  const deferredSearch = useDeferredValue(search)

  const filterKey = `${deferredStartDate}|${deferredEndDate}|${deferredCategory}|${deferredTypeFilter}|${deferredWalletFilter}|${deferredSearch}`
  const visibleLimit =
    pagination.filterKey === filterKey ? pagination.limit : PAGE_SIZE

  const categoriesInUse = useMemo(() => {
    const set = new Set<string>(ALL_CATEGORIES)
    transactions.forEach((t) => set.add(t.category))
    return Array.from(set).sort()
  }, [transactions])

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()
    return transactions.filter((tx) => {
      if (deferredStartDate && tx.date < deferredStartDate) return false
      if (deferredEndDate && tx.date > deferredEndDate) return false
      if (deferredCategory !== 'all' && tx.category !== deferredCategory)
        return false
      if (deferredTypeFilter !== 'all' && tx.type !== deferredTypeFilter)
        return false
      if (deferredWalletFilter !== 'all') {
        const txWallet: WalletType = tx.wallet === 'ewallet' ? 'ewallet' : 'cash'
        const involvesWallet =
          txWallet === deferredWalletFilter ||
          (tx.type === 'transfer' && tx.toWallet === deferredWalletFilter)
        if (!involvesWallet) return false
      }
      if (
        q &&
        !tx.note.toLowerCase().includes(q) &&
        !tx.category.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [
    transactions,
    deferredStartDate,
    deferredEndDate,
    deferredCategory,
    deferredTypeFilter,
    deferredWalletFilter,
    deferredSearch,
  ])

  const visibleFiltered = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit],
  )
  const remainingCount = Math.max(0, filtered.length - visibleFiltered.length)

  const groupedByDate = useMemo(() => {
    const groups: Array<{
      date: string
      net: number
      items: Transaction[]
    }> = []
    const byDate = new Map<
      string,
      { date: string; net: number; items: Transaction[] }
    >()

    for (const tx of visibleFiltered) {
      let group = byDate.get(tx.date)
      if (!group) {
        group = { date: tx.date, net: 0, items: [] }
        byDate.set(tx.date, group)
        groups.push(group)
      }
      group.items.push(tx)
      if (tx.type === 'income') group.net += tx.amount
      else if (tx.type === 'expense') group.net -= tx.amount
    }

    return groups
  }, [visibleFiltered])

  const today = getManilaToday()
  const currentMonthKey = getCurrentMonthKey(today)
  const [cmYear, cmMonth] = currentMonthKey.split('-').map(Number)
  const thisMonthStart = `${currentMonthKey}-01`
  const thisMonthEnd = `${currentMonthKey}-${pad2(getDaysInMonth(cmYear, cmMonth))}`
  const last7Start = addDaysToYMD(today, -6)

  const activeDatePreset =
    !startDate && !endDate
      ? 'all'
      : startDate === today && endDate === today
        ? 'today'
        : startDate === last7Start && endDate === today
          ? 'last7'
          : startDate === thisMonthStart && endDate === thisMonthEnd
            ? 'thisMonth'
            : null

  const applyDatePreset = (preset: 'today' | 'last7' | 'thisMonth' | 'all') => {
    if (preset === 'today') {
      setStartDate(today)
      setEndDate(today)
    } else if (preset === 'last7') {
      setStartDate(last7Start)
      setEndDate(today)
    } else if (preset === 'thisMonth') {
      setStartDate(thisMonthStart)
      setEndDate(thisMonthEnd)
    } else {
      setStartDate('')
      setEndDate('')
    }
  }

  const activeExtraFilterCount =
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0) +
    (category !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (walletFilter !== 'all' ? 1 : 0)

  const hasFilters = Boolean(activeExtraFilterCount > 0 || search)

  const clearFilters = () => {
    setStartDate('')
    setEndDate('')
    setCategory('all')
    setTypeFilter('all')
    setWalletFilter('all')
    setSearch('')
  }

  const handleDelete = (tx: Transaction) => {
    setPendingDelete(tx)
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    const tx = pendingDelete
    setDeletingId(tx.id)
    try {
      await onDelete(tx)
      triggerHaptic('delete')
      setPendingDelete(null)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
      {/* Seamless Header + Search/Filters (scrolls smoothly with gradient background) */}
      <div
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="am-sticky-bar pt-3.5 sm:pt-5 pb-3"
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 space-y-3">
        <div className="flex items-center justify-between gap-3 h-9 sm:h-8 pr-11 md:pr-0">
          <div className="flex items-center gap-4 xl:gap-5 min-w-0">
            <h2 className="am-page-title shrink-0">Transactions</h2>

            {/* Widescreen inline quick date presets (xl+) */}
            <div className="hidden xl:flex items-center gap-1.5">
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: 'last7', label: 'Last 7 days' },
                  { id: 'thisMonth', label: 'This month' },
                  { id: 'all', label: 'All time' },
                ] as const
              ).map((preset) => {
                const active = activeDatePreset === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyDatePreset(preset.id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'am-glow-btn am-glow-emerald'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                )
              })}
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="ml-1 inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer whitespace-nowrap"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Medium-laptop preset row (1024px-1279px) so chips never collide with top-right pills */}
        <div className="hidden lg:flex xl:hidden items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'last7', label: 'Last 7 days' },
                { id: 'thisMonth', label: 'This month' },
                { id: 'all', label: 'All time' },
              ] as const
            ).map((preset) => {
              const active = activeDatePreset === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyDatePreset(preset.id)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer whitespace-nowrap"
            >
              <X className="h-3 w-3" />
              Clear filters
            </button>
          )}
        </div>

      {/* Filters (directly on full-bleed header, no nested card box) */}
      <div className="space-y-2.5">
        {/* Mobile Search + Collapsible Filter Toggle */}
        <div className="flex items-center gap-2 lg:hidden">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search note or category..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer shrink-0 ${
              filtersOpen || activeExtraFilterCount > 0
                ? 'am-glow-btn am-glow-emerald'
                : 'am-hw-key text-zinc-300'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filters</span>
            {activeExtraFilterCount > 0 && (
              <span className="h-4 min-w-4 px-1 rounded-full bg-emerald-500 text-zinc-950 text-[10px] font-bold flex items-center justify-center">
                {activeExtraFilterCount}
              </span>
            )}
          </button>
        </div>

        <div
          className={`${
            filtersOpen ? 'flex flex-col animate-panel-in' : 'hidden'
          } lg:grid lg:grid-cols-7 gap-2.5`}
        >
          {/* Desktop Search */}
          <div className="relative hidden lg:block lg:col-span-2">
            <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search note or category..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Mobile Quick Date Presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'last7', label: '7 Days' },
                { id: 'thisMonth', label: 'This Month' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((preset) => {
              const active = activeDatePreset === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyDatePreset(preset.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'am-glow-btn am-glow-emerald'
                      : 'am-hw-key text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>

          {/* Mobile Side-by-Side Labeled "From → To" Date Range */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 lg:hidden">
            <div className="relative flex items-center justify-between gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 focus-within:border-emerald-500">
              <label className="relative flex-1 min-w-0 cursor-pointer">
                <span className="block text-[9.5px] font-semibold uppercase tracking-[0.06em] text-zinc-500 leading-none">
                  From
                </span>
                <span
                  className={`mt-1 flex items-center gap-1.5 text-xs truncate ${
                    startDate
                      ? 'text-zinc-100 font-medium'
                      : 'text-zinc-500'
                  }`}
                >
                  <Calendar className="h-3 w-3 text-zinc-500 shrink-0" />
                  <span className="truncate">
                    {startDate ? formatDisplayDate(startDate) : 'Start date'}
                  </span>
                </span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="From date"
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
              </label>
              {startDate && (
                <button
                  type="button"
                  onClick={() => setStartDate('')}
                  aria-label="Clear from date"
                  className="relative z-10 p-1 rounded-md text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <ArrowRight className="h-3.5 w-3.5 text-zinc-600 shrink-0" />

            <div className="relative flex items-center justify-between gap-1 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 focus-within:border-emerald-500">
              <label className="relative flex-1 min-w-0 cursor-pointer">
                <span className="block text-[9.5px] font-semibold uppercase tracking-[0.06em] text-zinc-500 leading-none">
                  To
                </span>
                <span
                  className={`mt-1 flex items-center gap-1.5 text-xs truncate ${
                    endDate ? 'text-zinc-100 font-medium' : 'text-zinc-500'
                  }`}
                >
                  <Calendar className="h-3 w-3 text-zinc-500 shrink-0" />
                  <span className="truncate">
                    {endDate ? formatDisplayDate(endDate) : 'End date'}
                  </span>
                </span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="To date"
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
              </label>
              {endDate && (
                <button
                  type="button"
                  onClick={() => setEndDate('')}
                  aria-label="Clear to date"
                  className="relative z-10 p-1 rounded-md text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Desktop Date Pickers */}
          <div className="hidden lg:block">
            <DarkDatePicker
              value={startDate}
              onChange={setStartDate}
              placeholder="From date"
              ariaLabel="From date"
            />
          </div>

          <div className="hidden lg:block">
            <DarkDatePicker
              value={endDate}
              onChange={setEndDate}
              placeholder="To date"
              ariaLabel="To date"
            />
          </div>

          {/* Mobile Compact 2-Col Type + Wallet Row */}
          <div className="grid grid-cols-2 gap-2 lg:hidden">
            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'all' | TransactionType)
              }
              aria-label="Type"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">All types</option>
              <option value="income">Income only</option>
              <option value="expense">Expenses only</option>
              <option value="transfer">Transfers only</option>
            </select>

            <select
              value={walletFilter}
              onChange={(e) =>
                setWalletFilter(e.target.value as 'all' | WalletType)
              }
              aria-label="Wallet"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="all">All wallets</option>
              <option value="cash">Cash</option>
              <option value="ewallet">E-Wallet</option>
            </select>
          </div>

          {/* Category (full-width on mobile, column 5 on desktop) */}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Category"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All categories</option>
            {categoriesInUse.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {/* Desktop Type & Wallet Columns */}
          <select
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as 'all' | TransactionType)
            }
            aria-label="Type"
            className="hidden lg:block w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All types</option>
            <option value="income">Income only</option>
            <option value="expense">Expenses only</option>
            <option value="transfer">Transfers only</option>
          </select>

          <select
            value={walletFilter}
            onChange={(e) =>
              setWalletFilter(e.target.value as 'all' | WalletType)
            }
            aria-label="Wallet"
            className="hidden lg:block w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All wallets</option>
            <option value="cash">Cash</option>
            <option value="ewallet">E-Wallet</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="lg:hidden inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
              Clear all filters
            </button>
          )}
        </div>
      </div>
        </div>
      </div>

      {/* Transactions List (seamless with background, zero clipping) */}
      <div className="w-full pt-2 pb-28 md:pb-12">
      <section>
        {filtered.length === 0 ? (
          <div className="px-6 py-14 flex flex-col items-center justify-center text-center">
            <div className="h-10 w-10 rounded-xl bg-zinc-800/70 border border-zinc-700/60 flex items-center justify-center text-zinc-400 mb-3">
              <Search className="h-4 w-4" />
            </div>
            <p className="text-sm font-medium text-zinc-300">
              {transactions.length === 0
                ? 'No transactions yet'
                : 'No matching transactions'}
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              {transactions.length === 0
                ? 'Add income, log an expense, or record a wallet transfer above.'
                : 'Try adjusting your search or active filters.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Desktop column legend */}
            <div className="hidden lg:flex items-center gap-4 px-8 xl:px-10 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
              <span className="flex-1 pl-11">Description</span>
              <span className="w-36 xl:w-44 shrink-0">Category</span>
              <span className="w-24 xl:w-28 shrink-0">Wallet</span>
              <span className="w-28 xl:w-32 text-right shrink-0">Amount</span>
              <span className="w-[60px] shrink-0" aria-hidden="true" />
            </div>

            {groupedByDate.map((group, groupIdx) => (
              <div
                key={group.date}
                className={groupIdx > 0 ? 'cv-day-group' : undefined}
              >
                {/* Clean Borderless Day Group Header */}
                <div className="flex items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 xl:px-10 pb-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                    {group.date === today
                      ? `Today · ${formatDisplayDate(group.date)}`
                      : formatDisplayDate(group.date)}
                  </span>
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      group.net > 0
                        ? 'text-emerald-400'
                        : group.net < 0
                          ? 'text-rose-400'
                          : 'text-zinc-400'
                    }`}
                  >
                    {group.net > 0 ? '+' : ''}
                    {formatPeso(group.net)}
                  </span>
                </div>

                <ul className="space-y-0.5">
                  {group.items.map((tx) => (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      isDeleting={deletingId === tx.id}
                      onEdit={onEdit}
                      onDelete={handleDelete}
                    />
                  ))}
                </ul>
              </div>
            ))}

            {remainingCount > 0 && (
              <div className="pt-2 pb-3 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setPagination({
                      filterKey,
                      limit: visibleLimit + PAGE_SIZE,
                    })
                  }
                  className="rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold px-4 py-2 transition cursor-pointer"
                >
                  Show {Math.min(PAGE_SIZE, remainingCount)} more (
                  {remainingCount} older)
                </button>
                {remainingCount > PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() =>
                      setPagination({ filterKey, limit: filtered.length })
                    }
                    className="text-xs font-medium text-zinc-400 hover:text-zinc-200 px-2 py-2 transition cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete Entry?"
        description={
          pendingDelete
            ? `Delete "${pendingDelete.note || pendingDelete.category}" (${formatPeso(pendingDelete.amount)})?`
            : ''
        }
        confirmLabel="Delete"
        busy={Boolean(deletingId)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
