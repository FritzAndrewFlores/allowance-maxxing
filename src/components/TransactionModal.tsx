import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  Bus,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Gift,
  HeartPulse,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  RotateCcw,
  ShoppingBag,
  Tag,
  Utensils,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type NewTransactionInput,
  type Transaction,
  type TransactionType,
  type WalletType,
} from '../types'
import {
  appendCalcToken,
  evaluateExpression,
  formatCalcNumber,
  hasCalcOperator,
  sanitizeCalcInput,
} from '../utils/calculator'
import { formatPeso, formatShortDate, getManilaToday } from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import { lazyWithRetry } from '../utils/lazyWithRetry'
import { loadCashScannerModal } from '../utils/prefetch'
import { HairlineKeypad } from './HairlineKeypad'
import { ModalPortal } from './ModalPortal'

const CashScannerModal = lazyWithRetry(() =>
  loadCashScannerModal().then((m) => ({ default: m.CashScannerModal })),
)

interface TransactionModalProps {
  open: boolean
  initialType?: 'income' | 'expense'
  initialAmount?: string
  initialDraft?: Partial<NewTransactionInput> | null
  allowTypeSwitch?: boolean
  editingTransaction?: Transaction | null
  transactions?: Transaction[]
  onClose: () => void
  onSubmit: (data: NewTransactionInput, editingId?: string) => Promise<void>
}

interface QuickPreset {
  key: string
  label: string
  amount: number
  category: string
  note: string
  wallet: WalletType
}

function buildFrequentPresets(
  transactions: Transaction[],
  type: TransactionType,
  limit = 5,
): QuickPreset[] {
  if (type === 'transfer') return []
  const counts = new Map<
    string,
    { count: number; latestDate: string; preset: QuickPreset }
  >()

  for (const tx of transactions) {
    if (tx.type !== type) continue
    if (tx.source && tx.source !== 'manual') continue
    if (tx.amount <= 0) continue

    const trimmedNote = tx.note.trim()
    const wallet: WalletType = tx.wallet === 'ewallet' ? 'ewallet' : 'cash'
    const key = `${tx.category}|${tx.amount}|${trimmedNote.toLowerCase()}`
    const existing = counts.get(key)
    if (existing) {
      existing.count += 1
      if (tx.date > existing.latestDate) existing.latestDate = tx.date
    } else {
      counts.set(key, {
        count: 1,
        latestDate: tx.date,
        preset: {
          key,
          label: trimmedNote || tx.category,
          amount: tx.amount,
          category: tx.category,
          note: trimmedNote,
          wallet,
        },
      })
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count
      return b.latestDate.localeCompare(a.latestDate)
    })
    .slice(0, limit)
    .map((entry) => entry.preset)
}

interface CategoryTile {
  label: string
  value: string
  icon: LucideIcon
}

const CORE_EXPENSE_TILES: readonly CategoryTile[] = [
  { label: 'Food', value: 'Food & Drinks', icon: Utensils },
  { label: 'Transport', value: 'Transport', icon: Bus },
  { label: 'School', value: 'School / Supplies', icon: BookOpen },
  { label: 'Shopping', value: 'Shopping', icon: ShoppingBag },
  { label: 'Other', value: 'Other', icon: Tag },
]

const EXTRA_EXPENSE_TILES: readonly CategoryTile[] = [
  { label: 'Subscriptions', value: 'Subscriptions', icon: Repeat },
  { label: 'Bills & Load', value: 'Bills & Load', icon: Receipt },
  { label: 'Health', value: 'Health & Fitness', icon: HeartPulse },
  { label: 'Fun', value: 'Entertainment', icon: Gamepad2 },
]

const INCOME_TILES: readonly CategoryTile[] = [
  { label: 'Cash / Baon', value: 'Cash / Baon', icon: Wallet },
  { label: 'Freelance', value: 'Freelance / Gig', icon: Briefcase },
  { label: 'Gift', value: 'Gift', icon: Gift },
  { label: 'Refund', value: 'Refund', icon: RotateCcw },
  { label: 'Savings', value: 'Savings Transfer', icon: PiggyBank },
  { label: 'Other', value: 'Other', icon: Tag },
]

function TransactionForm({
  initialType = 'expense',
  initialAmount,
  initialDraft,
  allowTypeSwitch = false,
  editingTransaction,
  transactions = [],
  onClose,
  onSubmit,
}: Omit<TransactionModalProps, 'open'>) {
  const today = getManilaToday()
  const isTransferEdit = editingTransaction?.type === 'transfer'
  const isLinkedLoan = editingTransaction?.source === 'loan'
  const isLinkedSource =
    editingTransaction?.source === 'subscription' ||
    isLinkedLoan ||
    isTransferEdit
  const showTypeToggle = allowTypeSwitch && !isLinkedSource

  const resolvedInitialType: TransactionType =
    editingTransaction?.type ?? initialDraft?.type ?? initialType

  const [type, setType] = useState<TransactionType>(() => resolvedInitialType)
  const [wallet, setWallet] = useState<WalletType>(
    () => editingTransaction?.wallet ?? initialDraft?.wallet ?? 'cash',
  )
  const [amount, setAmount] = useState(() =>
    editingTransaction
      ? String(editingTransaction.amount)
      : initialDraft?.amount !== undefined
        ? String(initialDraft.amount)
        : (initialAmount ?? ''),
  )
  const [category, setCategory] = useState<string>(() =>
    editingTransaction
      ? editingTransaction.category
      : initialDraft?.category
        ? initialDraft.category
        : resolvedInitialType === 'income'
          ? INCOME_CATEGORIES[0]
          : EXPENSE_CATEGORIES[0],
  )
  const [date, setDate] = useState(
    () => editingTransaction?.date ?? initialDraft?.date ?? today,
  )
  const [note, setNote] = useState(
    () => editingTransaction?.note ?? initialDraft?.note ?? '',
  )
  const [noteExpanded, setNoteExpanded] = useState(() =>
    Boolean(editingTransaction?.note || initialDraft?.note),
  )
  const [noteFocused, setNoteFocused] = useState(false)
  const [showMoreCats, setShowMoreCats] = useState(() => {
    const initCat = editingTransaction?.category ?? initialDraft?.category
    return Boolean(
      initCat &&
        resolvedInitialType === 'expense' &&
        EXTRA_EXPENSE_TILES.some((c) => c.value === initCat),
    )
  })
  const [viewportMaxHeight, setViewportMaxHeight] = useState<number | null>(
    null,
  )
  const [saving, setSaving] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: saving,
    handleEscape: false,
  })
  const noteInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const syncHeight = () => {
      setViewportMaxHeight(Math.round(vv.height - 12))
    }
    syncHeight()
    vv.addEventListener('resize', syncHeight)
    return () => vv.removeEventListener('resize', syncHeight)
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (scannerOpen) return
      if (e.key === 'Escape') {
        if (!saving) onClose()
        return
      }
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return
      }
      if (
        (e.key >= '0' && e.key <= '9') ||
        e.key === '.' ||
        e.key === '+' ||
        e.key === '-' ||
        e.key === '*' ||
        e.key === '/'
      ) {
        e.preventDefault()
        setError(null)
        setAmount((prev) => appendCalcToken(prev, e.key))
      } else if (e.key === '=') {
        e.preventDefault()
        setError(null)
        setAmount((prev) => {
          const res = evaluateExpression(prev, { allowPartial: true })
          return res.value !== null && res.value >= 0
            ? formatCalcNumber(res.value)
            : prev
        })
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        setError(null)
        setAmount((prev) => appendCalcToken(prev, '⌫'))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [saving, scannerOpen, onClose])

  const handleTypeChange = (nextType: 'income' | 'expense') => {
    if (!showTypeToggle) return
    setType(nextType)
    const nextCats: readonly string[] =
      nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
    if (!nextCats.includes(category)) {
      setCategory(nextCats[0])
    }
  }

  const handleNumpadTap = (token: string) => {
    triggerHaptic('tap')
    setError(null)
    setAmount((prev) => appendCalcToken(prev, token))
  }

  const isMathExpr = hasCalcOperator(amount)
  const evalResult = evaluateExpression(amount, { allowPartial: true })
  const parsedAmount = evalResult.value ?? NaN
  const isValidAmount =
    !evalResult.error && Number.isFinite(parsedAmount) && parsedAmount > 0

  const collapseExpression = () => {
    if (evalResult.value !== null && evalResult.value >= 0) {
      triggerHaptic('tap')
      setAmount(formatCalcNumber(evalResult.value))
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isValidAmount) {
      setError('Enter an amount greater than 0.')
      return
    }
    if (!date) {
      setError('Pick a date.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await onSubmit(
        {
          type,
          amount: parsedAmount,
          category,
          date,
          note: note.trim(),
          wallet,
          ...(isTransferEdit
            ? { toWallet: wallet === 'cash' ? 'ewallet' : 'cash' }
            : {}),
          source: editingTransaction?.source ?? 'manual',
          ...(editingTransaction?.sourceId
            ? { sourceId: editingTransaction.sourceId }
            : {}),
        },
        editingTransaction?.id,
      )
      triggerHaptic('success')
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save transaction.',
      )
    } finally {
      setSaving(false)
    }
  }

  const isExtraSelected = EXTRA_EXPENSE_TILES.some((c) => c.value === category)

  const usualPresets = useMemo(
    () => (editingTransaction ? [] : buildFrequentPresets(transactions, type)),
    [editingTransaction, transactions, type],
  )

  const applyPreset = (preset: QuickPreset) => {
    triggerHaptic('tap')
    setError(null)
    setAmount(String(preset.amount))
    setCategory(preset.category)
    setNote(preset.note)
    setWallet(preset.wallet)
    if (preset.note) setNoteExpanded(true)
    if (
      type === 'expense' &&
      EXTRA_EXPENSE_TILES.some((c) => c.value === preset.category)
    ) {
      setShowMoreCats(true)
    }
  }

  const signPrefix =
    type === 'income' ? '+₱' : type === 'expense' ? '-₱' : '₱'
  const signColor =
    type === 'income'
      ? 'text-emerald-400'
      : type === 'expense'
        ? 'text-rose-400'
        : 'text-sky-400'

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
        aria-label={
          editingTransaction
            ? 'Edit Transaction'
            : type === 'income'
              ? 'Add Income'
              : 'Add Expense'
        }
        style={
          viewportMaxHeight
            ? { maxHeight: `${viewportMaxHeight}px` }
            : undefined
        }
        className="animate-sheet-in am-modal-sheet w-full sm:max-w-md max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-zinc-800/80 px-4 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Swipe-down handle + header */}
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center pb-2.5">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-2 mb-2.5">
            {showTypeToggle ? (
              <div className="am-hw-bezel grid grid-cols-2 gap-1 p-1 rounded-full flex-1">
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                    type === 'expense'
                      ? 'am-glow-btn am-glow-rose'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Expense
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                    type === 'income'
                      ? 'am-glow-btn am-glow-emerald'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  Income
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span
                  className={`h-7 w-7 rounded-lg flex items-center justify-center ${
                    type === 'income'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : type === 'expense'
                        ? 'bg-rose-500/15 text-rose-400'
                        : 'bg-sky-400/15 text-sky-400'
                  }`}
                >
                  {type === 'income' ? (
                    <ArrowDownLeft className="h-4 w-4" />
                  ) : type === 'expense' ? (
                    <ArrowUpRight className="h-4 w-4" />
                  ) : (
                    <ArrowLeftRight className="h-4 w-4" />
                  )}
                </span>
                <h2 className="text-sm font-semibold text-zinc-100">
                  {editingTransaction
                    ? isTransferEdit
                      ? 'Edit Transfer'
                      : 'Edit Transaction'
                    : type === 'income'
                      ? 'Add Income'
                      : 'Add Expense'}
                </h2>
              </div>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="am-hw-icon-btn h-8 w-8 cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Clean Borderless Amount Hero + Wallet Pills & Scan */}
          <div className="px-1 pt-1 pb-2">
            {isTransferEdit ? (
              <div className="flex items-center justify-center mb-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800/80">
                  {(['cash', 'ewallet'] as const).map((fromW) => {
                    const active = wallet === fromW
                    return (
                      <button
                        key={fromW}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setWallet(fromW)
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-sky-400/20 text-sky-300 border border-sky-400/35'
                            : 'text-zinc-500 hover:text-zinc-300 border border-transparent'
                        }`}
                      >
                        {fromW === 'cash'
                          ? 'Cash → E-Wallet'
                          : 'E-Wallet → Cash'}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="am-hw-bezel inline-flex items-center p-0.5 rounded-xl gap-0.5">
                  {(['cash', 'ewallet'] as const).map((w) => {
                    const active = wallet === w
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setWallet(w)
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? w === 'ewallet'
                              ? 'am-glow-btn am-glow-sky'
                              : 'am-glow-btn am-glow-emerald'
                            : 'text-zinc-500 hover:text-zinc-300 border border-transparent'
                        }`}
                      >
                        {w === 'cash' ? 'Cash' : 'E-Wallet'}
                      </button>
                    )
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap')
                    setScannerOpen(true)
                  }}
                  className="am-glow-btn am-glow-emerald inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold active:scale-[0.97] cursor-pointer"
                  title="Scan Philippine Peso bills & coins with camera"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Scan Cash</span>
                </button>
              </div>
            )}

            {/* Mobile display */}
            <div className="flex lg:hidden items-baseline justify-center gap-1 overflow-x-auto no-scrollbar py-0.5">
              <span className={`text-2xl font-bold shrink-0 ${signColor}`}>
                {signPrefix}
              </span>
              <span
                className={`text-4xl font-bold tracking-tight tabular-nums whitespace-nowrap ${
                  amount ? 'text-zinc-50' : 'text-zinc-600'
                }`}
              >
                {amount || '0'}
              </span>
            </div>

            {/* Desktop direct keyboard input — auto-sized so +₱ sits tightly next to the digits */}
            <div className="hidden lg:flex items-baseline justify-center gap-1 py-1">
              <span className={`text-2xl font-bold shrink-0 ${signColor}`}>
                {signPrefix}
              </span>
              <div className="inline-grid items-center max-w-[16rem]">
                <span
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 px-0.5 text-4xl font-bold tracking-tight tabular-nums whitespace-pre"
                >
                  {amount || '0'}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  size={1}
                  autoFocus
                  value={amount}
                  onChange={(e) => {
                    setError(null)
                    setAmount(sanitizeCalcInput(e.target.value))
                  }}
                  onKeyDown={(e) => {
                    if (e.key === '=') {
                      e.preventDefault()
                      collapseExpression()
                    }
                  }}
                  placeholder="0"
                  aria-label="Amount in PHP (supports +, -, *, /)"
                  className="col-start-1 row-start-1 w-0 min-w-full bg-transparent text-left text-4xl font-bold tracking-tight tabular-nums text-zinc-50 placeholder:text-zinc-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Live inline math evaluation preview */}
            {isMathExpr && (
              <div className="mt-1 flex justify-center">
                {evalResult.error ? (
                  <span className="text-[11px] font-medium text-rose-400">
                    {evalResult.error}
                  </span>
                ) : evalResult.value !== null ? (
                  <button
                    type="button"
                    onClick={collapseExpression}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 tabular-nums cursor-pointer"
                    title="Tap to apply calculated result"
                  >
                    = {formatPeso(evalResult.value)}
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {/* Subtle 1-Tap Quick Fill Shortcuts (visually distinct from Category tiles) */}
          {usualPresets.length > 0 && !noteFocused && (
            <div className="space-y-1">
              <div className="flex items-center gap-1 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <Zap className="h-2.5 w-2.5 text-zinc-500" />
                <span>Quick fill</span>
              </div>
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto -mx-1 pl-1 pr-6 [mask-image:linear-gradient(to_right,black_88%,transparent)]">
                {usualPresets.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="inline-flex items-center gap-1.5 shrink-0 rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 hover:bg-zinc-800/70 px-2.5 py-1 text-[11px] transition cursor-pointer"
                  >
                    <span className="font-medium text-zinc-300 max-w-28 truncate">
                      {preset.label}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPeso(preset.amount, true)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Symmetrical 3-Column Icon Category Tile Grid */}
          {!isTransferEdit && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5">
                {type === 'expense' ? (
                  <>
                    {CORE_EXPENSE_TILES.map((tile) => {
                      const active = category === tile.value
                      const Icon = tile.icon
                      return (
                        <button
                          key={tile.value}
                          type="button"
                          onClick={() => {
                            triggerHaptic('tap')
                            setCategory(tile.value)
                          }}
                          className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-semibold transition cursor-pointer min-w-0 ${
                            active
                              ? 'am-glow-btn am-glow-rose'
                              : 'border border-zinc-800/90 bg-zinc-950/90 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                          }`}
                        >
                          <Icon
                            className={`h-3.5 w-3.5 shrink-0 ${
                              active ? 'text-rose-300' : 'text-zinc-500'
                            }`}
                          />
                          <span className="truncate">{tile.label}</span>
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap')
                        setShowMoreCats((prev) => !prev)
                      }}
                      className={`flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        showMoreCats || isExtraSelected
                          ? 'border-zinc-600 bg-zinc-800/90 text-zinc-100'
                          : 'border-zinc-800/90 bg-zinc-950/60 text-zinc-500 hover:text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      {showMoreCats ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                          <span>Less</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                          <span>More</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  INCOME_TILES.map((tile) => {
                    const active = category === tile.value
                    const Icon = tile.icon
                    return (
                      <button
                        key={tile.value}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setCategory(tile.value)
                        }}
                        className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-full text-xs font-semibold transition cursor-pointer min-w-0 ${
                          active
                            ? 'am-glow-btn am-glow-emerald'
                            : 'border border-zinc-800/85 bg-zinc-900/75 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-current' : 'text-zinc-500'
                          }`}
                        />
                        <span className="truncate">{tile.label}</span>
                      </button>
                    )
                  })
                )}
              </div>

              {type === 'expense' && (showMoreCats || isExtraSelected) && (
                <div className="animate-panel-in grid grid-cols-2 gap-1.5">
                  {EXTRA_EXPENSE_TILES.map((tile) => {
                    const active = category === tile.value
                    const Icon = tile.icon
                    return (
                      <button
                        key={tile.value}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setCategory(tile.value)
                        }}
                        className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-full text-xs font-semibold transition cursor-pointer min-w-0 ${
                          active
                            ? 'am-glow-btn am-glow-rose'
                            : 'border border-zinc-800/85 bg-zinc-900/75 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-current' : 'text-zinc-500'
                          }`}
                        />
                        <span className="truncate">{tile.label}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Collapsible Note Row + Date Chip */}
          <div className="flex items-center gap-2">
            {noteExpanded ? (
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <input
                  ref={noteInputRef}
                  type="text"
                  value={note}
                  onFocus={() => setNoteFocused(true)}
                  onBlur={() => setNoteFocused(false)}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    type === 'income'
                      ? 'Note (e.g. Cash in, side gig)...'
                      : 'Note (e.g. Lunch, jeepney)...'
                  }
                  className="flex-1 min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
                {noteFocused && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      noteInputRef.current?.blur()
                      setNoteFocused(false)
                    }}
                    className="lg:hidden rounded-xl border border-zinc-700 bg-zinc-800 px-2.5 py-2 text-xs font-semibold text-zinc-200 shrink-0 cursor-pointer"
                  >
                    Done
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNoteExpanded(true)
                  window.requestAnimationFrame(() => {
                    noteInputRef.current?.focus()
                  })
                }}
                className="flex-1 min-w-0 inline-flex items-center gap-1.5 rounded-full border border-zinc-800/80 bg-zinc-900/70 hover:border-zinc-700 px-3.5 py-2 text-xs text-zinc-400 hover:text-zinc-200 transition cursor-pointer text-left"
              >
                <Plus className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                <span>Add note</span>
              </button>
            )}

            <label className="am-glow-btn am-glow-neutral relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shrink-0 cursor-pointer">
              <Calendar className="h-3.5 w-3.5 text-emerald-400" />
              <span>{date === today ? 'Today' : formatShortDate(date)}</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value)
                }}
                aria-label="Transaction date"
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              />
            </label>
          </div>

          {isLinkedSource && !isTransferEdit && (
            <p className="text-[11px] text-zinc-500">
              Linked to {isLinkedLoan ? 'Lent Money' : 'Subscriptions'} — amount
              changes stay synced automatically.
            </p>
          )}

          {/* Edge-to-Edge Hairline Grid Keypad (mobile/tablet only) */}
          {!noteFocused && <HairlineKeypad onToken={handleNumpadTap} />}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Single Full-Width Primary Pill Action Button */}
          <button
            type="submit"
            disabled={saving || !isValidAmount}
            className={`am-glow-btn w-full py-3 rounded-full text-sm font-semibold active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed ${
              type === 'expense'
                ? 'am-glow-rose'
                : type === 'transfer'
                  ? 'am-glow-sky'
                  : 'am-glow-emerald'
            }`}
          >
            {saving
              ? 'Saving...'
              : editingTransaction
                ? 'Save Changes'
                : type === 'income'
                  ? 'Add Income'
                  : 'Add Expense'}
          </button>
        </form>
      </div>

      {scannerOpen && (
        <Suspense fallback={null}>
          <CashScannerModal
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onUseAmount={(detectedTotal) => {
              setError(null)
              setWallet('cash')
              setAmount(formatCalcNumber(detectedTotal))
            }}
          />
        </Suspense>
      )}
    </ModalPortal>
  )
}

export function TransactionModal(props: TransactionModalProps) {
  if (!props.open) return null
  const formKey =
    props.editingTransaction?.id ??
    `${props.initialType ?? 'expense'}-${props.allowTypeSwitch ? 'switch' : 'fixed'}-${props.initialDraft?.amount ?? ''}-${props.initialDraft?.note ?? ''}`
  return <TransactionForm key={formKey} {...props} />
}
