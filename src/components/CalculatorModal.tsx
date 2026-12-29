import {
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Delete,
  HandCoins,
  History,
  Minus,
  Plus,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type { Loan, Subscription } from '../types'
import {
  appendCalcToken,
  applyCalcValueWithOp,
  evaluateExpression,
  formatCalcNumber,
  hasCalcOperator,
  insertCalcValue,
} from '../utils/calculator'
import { formatPeso, getManilaToday } from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import type { WalletBalances } from '../utils/ledger'
import {
  formatShortMonthYear,
  getCurrentMonthKey,
  getFlexibleRemaining,
  getNextMonthKey,
  getPrevMonthKey,
  getSubscriptionOccurrencesForMonth,
} from '../utils/subscriptions'
import { ModalPortal } from './ModalPortal'

export interface CalcHistoryItem {
  id: number
  expression: string
  result: number
}

interface CalculatorModalProps {
  open: boolean
  walletBalances: WalletBalances
  loans: Loan[]
  subscriptions: Subscription[]
  privacyMode?: boolean
  history: CalcHistoryItem[]
  onAddHistory: (expression: string, result: number) => void
  onClearHistory: () => void
  onUseAmount: (type: 'expense' | 'income', formattedAmount: string) => void
  onClose: () => void
}

type DrawerMode = 'none' | 'money' | 'lent' | 'dues' | 'history'

interface QuickRefItem {
  id: string
  label: string
  sublabel?: string
  amount: number
  isSummary?: boolean
  tone?: 'emerald' | 'sky' | 'amber' | 'rose'
}

const CALC_BUTTONS: Array<{
  label: string
  token: string
  tone: 'num' | 'op' | 'fn' | 'eq'
}> = [
  { label: 'C', token: 'C', tone: 'fn' },
  { label: '⌫', token: '⌫', tone: 'fn' },
  { label: '%', token: '%', tone: 'fn' },
  { label: '÷', token: '÷', tone: 'op' },
  { label: '7', token: '7', tone: 'num' },
  { label: '8', token: '8', tone: 'num' },
  { label: '9', token: '9', tone: 'num' },
  { label: '×', token: '×', tone: 'op' },
  { label: '4', token: '4', tone: 'num' },
  { label: '5', token: '5', tone: 'num' },
  { label: '6', token: '6', tone: 'num' },
  { label: '−', token: '-', tone: 'op' },
  { label: '1', token: '1', tone: 'num' },
  { label: '2', token: '2', tone: 'num' },
  { label: '3', token: '3', tone: 'num' },
  { label: '+', token: '+', tone: 'op' },
  { label: '00', token: '00', tone: 'num' },
  { label: '0', token: '0', tone: 'num' },
  { label: '.', token: '.', tone: 'num' },
  { label: '=', token: '=', tone: 'eq' },
]

function CalculatorSheet({
  walletBalances,
  loans,
  subscriptions,
  privacyMode = false,
  history,
  onAddHistory,
  onClearHistory,
  onUseAmount,
  onClose,
}: Omit<CalculatorModalProps, 'open'>) {
  const [expression, setExpression] = useState('')
  const [lastFormula, setLastFormula] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [drawer, setDrawer] = useState<DrawerMode>('none')
  const today = useMemo(() => getManilaToday(), [])
  const currentMonthKey = useMemo(() => getCurrentMonthKey(today), [today])
  const [duesMonthKey, setDuesMonthKey] = useState(currentMonthKey)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    handleEscape: false,
  })

  const expressionRef = useRef(expression)
  const onAddHistoryRef = useRef(onAddHistory)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    expressionRef.current = expression
    onAddHistoryRef.current = onAddHistory
    onCloseRef.current = onClose
  }, [expression, onAddHistory, onClose])

  const moneyItems = useMemo<QuickRefItem[]>(
    () => [
      {
        id: 'money-total',
        label: 'Total Balance',
        sublabel: 'Cash + E-Wallet',
        amount: walletBalances.total,
        isSummary: true,
        tone: 'emerald',
      },
      {
        id: 'money-cash',
        label: 'Cash',
        sublabel: 'On-hand wallet',
        amount: walletBalances.cash,
        tone: 'emerald',
      },
      {
        id: 'money-ewallet',
        label: 'E-Wallet',
        sublabel: 'GCash / Maya / Bank',
        amount: walletBalances.ewallet,
        tone: 'sky',
      },
    ],
    [walletBalances.cash, walletBalances.ewallet, walletBalances.total],
  )

  const { lentItems, totalLent } = useMemo(() => {
    const unpaid = loans
      .map((loan) => ({
        loan,
        remaining: Number(Math.max(0, loan.amount - loan.paidAmount).toFixed(2)),
      }))
      .filter((entry) => entry.loan.status !== 'paid' && entry.remaining > 0.005)

    const total = Number(
      unpaid.reduce((sum, entry) => sum + entry.remaining, 0).toFixed(2),
    )

    const items: QuickRefItem[] = []
    if (unpaid.length > 1) {
      items.push({
        id: 'lent-total',
        label: 'All Unpaid Lent',
        sublabel: `${unpaid.length} borrowers`,
        amount: total,
        isSummary: true,
        tone: 'sky',
      })
    }
    for (const { loan, remaining } of unpaid) {
      items.push({
        id: `lent-${loan.id}`,
        label: loan.borrower,
        sublabel:
          loan.paidAmount > 0
            ? `of ${formatPeso(loan.amount, true)}`
            : loan.note || 'Unpaid',
        amount: remaining,
        tone: 'sky',
      })
    }
    return { lentItems: items, totalLent: total }
  }, [loans])

  const { duesItems, totalDues } = useMemo(() => {
    const dueOccurrences = getSubscriptionOccurrencesForMonth(
      subscriptions,
      duesMonthKey,
      today,
    )
    const unpaid = dueOccurrences
      .filter((occ) => occ.status !== 'paid')
      .map((occ) => {
        const remaining =
          occ.subscription.type === 'flexible'
            ? (occ.flexibleRemaining ?? getFlexibleRemaining(occ.subscription))
            : occ.subscription.amount
        return {
          occ,
          remaining: Number(Math.max(0, remaining).toFixed(2)),
        }
      })
      .filter((entry) => entry.remaining > 0.005)

    const total = Number(
      unpaid.reduce((sum, entry) => sum + entry.remaining, 0).toFixed(2),
    )

    const items: QuickRefItem[] = []
    if (unpaid.length > 1) {
      items.push({
        id: 'dues-total',
        label: 'All Unpaid Dues',
        sublabel: `${unpaid.length} unpaid items`,
        amount: total,
        isSummary: true,
        tone: 'amber',
      })
    }
    for (const { occ, remaining } of unpaid) {
      const sublabel =
        occ.status === 'overdue'
          ? 'Overdue'
          : occ.status === 'due-today'
            ? 'Due today'
            : occ.subscription.type === 'flexible'
              ? 'Payable'
              : occ.dueDate
                ? `Due ${occ.dueDate.slice(5)}`
                : 'Upcoming'
      items.push({
        id: `due-${occ.subscription.id}-${occ.monthKey}`,
        label: occ.subscription.name,
        sublabel,
        amount: remaining,
        tone: occ.status === 'overdue' ? 'rose' : 'amber',
      })
    }
    return { duesItems: items, totalDues: total }
  }, [subscriptions, duesMonthKey, today])

  const liveEval = evaluateExpression(expression, { allowPartial: true })
  const activeValue = liveEval.value
  const canLogAmount = activeValue !== null && activeValue > 0

  const handleEquals = () => {
    if (!expression) return
    const res = evaluateExpression(expression, { allowPartial: true })
    if (res.error) {
      setErrorMsg(res.error)
      return
    }
    if (res.value === null) return
    if (hasCalcOperator(expression)) {
      onAddHistory(expression, res.value)
      setLastFormula(`${expression} =`)
    }
    setErrorMsg(null)
    setExpression(formatCalcNumber(res.value))
  }

  const handleToken = (token: string) => {
    triggerHaptic('tap')
    setErrorMsg(null)

    if (token === '=') {
      handleEquals()
      return
    }
    if (token === 'C') {
      setExpression('')
      setLastFormula(null)
      return
    }
    if (token === '00') {
      setExpression((prev) => appendCalcToken(appendCalcToken(prev, '0'), '0'))
      return
    }
    setLastFormula(null)
    setExpression((prev) => appendCalcToken(prev, token))
  }

  const handleInsertChip = (val: number) => {
    triggerHaptic('tap')
    setErrorMsg(null)
    setLastFormula(null)
    setExpression((prev) => insertCalcValue(prev, val))
  }

  const handleApplyWithOp = (op: '+' | '-', val: number) => {
    triggerHaptic('tap')
    setErrorMsg(null)
    setLastFormula(null)
    setExpression((prev) => applyCalcValueWithOp(prev, op, val))
  }

  const toggleDrawer = (mode: DrawerMode) => {
    triggerHaptic('tap')
    setDrawer((prev) => (prev === mode ? 'none' : mode))
  }

  // Full desktop keyboard support (stable listener — zero re-registrations per keystroke)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault()
        setErrorMsg(null)
        setLastFormula(null)
        setExpression((prev) => appendCalcToken(prev, e.key))
      } else if (
        e.key === '.' ||
        e.key === '+' ||
        e.key === '-' ||
        e.key === '*' ||
        e.key === '/' ||
        e.key === '%'
      ) {
        e.preventDefault()
        setErrorMsg(null)
        setLastFormula(null)
        setExpression((prev) => appendCalcToken(prev, e.key))
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        setErrorMsg(null)
        setExpression((prev) => appendCalcToken(prev, '⌫'))
      } else if (e.key === 'Delete' || e.key.toLowerCase() === 'c') {
        e.preventDefault()
        setErrorMsg(null)
        setLastFormula(null)
        setExpression('')
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault()
        const currentExpr = expressionRef.current
        if (!currentExpr) return
        const res = evaluateExpression(currentExpr, { allowPartial: true })
        if (res.error) {
          setErrorMsg(res.error)
          return
        }
        if (res.value !== null) {
          if (hasCalcOperator(currentExpr)) {
            onAddHistoryRef.current(currentExpr, res.value)
            setLastFormula(`${currentExpr} =`)
          }
          setErrorMsg(null)
          setExpression(formatCalcNumber(res.value))
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const duesMonthLabel = useMemo(
    () => formatShortMonthYear(duesMonthKey),
    [duesMonthKey],
  )
  const isCurrentDuesMonth = duesMonthKey === currentMonthKey

  const activeRefList =
    drawer === 'money'
      ? { title: 'Money', items: moneyItems, emptyText: 'No wallets available.' }
      : drawer === 'lent'
        ? {
            title: 'Lent Money',
            items: lentItems,
            emptyText: 'No unpaid lent money.',
          }
        : drawer === 'dues'
          ? {
              title: 'Unpaid Dues',
              items: duesItems,
              emptyText: `No unpaid dues for ${duesMonthLabel}.`,
            }
          : null

  return (
    <ModalPortal onBackdropClick={onClose}>
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Built-in Calculator"
        className="animate-sheet-in w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile swipe-down handle + Header */}
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center pb-2.5">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="am-glow-btn am-glow-emerald h-7 w-7 rounded-lg flex items-center justify-center">
                <Calculator className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-zinc-100">
                Calculator
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleDrawer('history')}
                aria-pressed={drawer === 'history'}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 h-8 text-xs font-medium cursor-pointer ${
                  drawer === 'history'
                    ? 'am-glow-btn am-glow-emerald'
                    : 'am-hw-icon-btn'
                }`}
                title="Recent calculations"
              >
                <History className="h-3.5 w-3.5" />
                {history.length > 0 && (
                  <span className="text-[10px] tabular-nums">
                    {history.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close calculator"
                className="am-hw-icon-btn h-8 w-8 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Display Screen */}
        <div className="am-well px-3.5 py-3 mb-2.5 text-right min-h-[76px] flex flex-col justify-between">
          <div className="text-xs text-zinc-500 tabular-nums truncate min-h-[16px]">
            {errorMsg ? (
              <span className="text-rose-400">{errorMsg}</span>
            ) : hasCalcOperator(expression) && activeValue !== null ? (
              <span className="text-emerald-400">
                = {formatPeso(activeValue)}
              </span>
            ) : (
              lastFormula ?? '\u00A0'
            )}
          </div>
          <div className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-zinc-50 overflow-x-auto no-scrollbar whitespace-nowrap">
            {expression || '0'}
          </div>
        </div>

        {/* 3-Pill Financial Reference Bar: Money · Lent · Dues */}
        <div className="am-hw-bezel rounded-2xl p-1 grid grid-cols-3 gap-1 mb-2.5">
          <button
            type="button"
            onClick={() => toggleDrawer('money')}
            aria-pressed={drawer === 'money'}
            className={`flex flex-col items-start rounded-xl px-2.5 py-1.5 text-left transition cursor-pointer ${
              drawer === 'money'
                ? 'am-glow-btn am-glow-emerald'
                : 'am-hw-key text-zinc-200'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400">
              <Wallet className="h-3 w-3 text-emerald-400" />
              Money
            </span>
            <span className="text-[11px] font-semibold tabular-nums truncate w-full text-zinc-100">
              {privacyMode ? '₱•••' : formatPeso(walletBalances.total, true)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('lent')}
            aria-pressed={drawer === 'lent'}
            className={`flex flex-col items-start rounded-xl px-2.5 py-1.5 text-left transition cursor-pointer ${
              drawer === 'lent'
                ? 'am-glow-btn am-glow-sky'
                : 'am-hw-key text-zinc-200'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400">
              <HandCoins className="h-3 w-3 text-sky-400" />
              Lent
            </span>
            <span className="text-[11px] font-semibold tabular-nums truncate w-full text-zinc-100">
              {privacyMode ? '₱•••' : formatPeso(totalLent, true)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('dues')}
            aria-pressed={drawer === 'dues'}
            className={`flex flex-col items-start rounded-xl px-2.5 py-1.5 text-left transition cursor-pointer ${
              drawer === 'dues'
                ? 'am-glow-btn am-glow-amber'
                : 'am-hw-key text-zinc-200'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400 truncate w-full">
              <CalendarClock className="h-3 w-3 text-amber-400 shrink-0" />
              <span className="truncate">
                {isCurrentDuesMonth
                  ? 'Dues'
                  : `Dues · ${duesMonthLabel.split(' ')[0]}`}
              </span>
            </span>
            <span className="text-[11px] font-semibold tabular-nums truncate w-full text-zinc-100">
              {privacyMode ? '₱•••' : formatPeso(totalDues, true)}
            </span>
          </button>
        </div>

        {/* Inline Scrollable Money / Lent / Dues List */}
        {activeRefList && (
          <div className="animate-panel-in am-well p-2 mb-2.5 max-h-40 overflow-y-auto space-y-1">
            <div className="flex items-center justify-between gap-2 px-1 pb-1 border-b border-zinc-800/60">
              {drawer === 'dues' ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      setDuesMonthKey((m) => getPrevMonthKey(m))
                    }}
                    aria-label="Previous month dues"
                    title="Previous month"
                    className="h-5 w-5 rounded-md border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center transition cursor-pointer"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isCurrentDuesMonth) {
                        triggerHaptic('tap')
                        setDuesMonthKey(currentMonthKey)
                      }
                    }}
                    title={
                      isCurrentDuesMonth
                        ? 'Current month'
                        : 'Tap to return to current month'
                    }
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tracking-wide transition ${
                      isCurrentDuesMonth
                        ? 'text-zinc-300'
                        : 'text-amber-300 hover:bg-amber-500/15 cursor-pointer'
                    }`}
                  >
                    {duesMonthLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      setDuesMonthKey((m) => getNextMonthKey(m))
                    }}
                    aria-label="Next month dues"
                    title="Next month"
                    className="h-5 w-5 rounded-md border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center transition cursor-pointer"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {activeRefList.title} · Tap to insert or + / −
                </span>
              )}
              <button
                type="button"
                onClick={() => setDrawer('none')}
                className="text-[10px] font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer shrink-0"
              >
                Done
              </button>
            </div>

            {activeRefList.items.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-2.5">
                {activeRefList.emptyText}
              </p>
            ) : (
              activeRefList.items.map((item) => {
                const amountTone =
                  item.tone === 'rose'
                    ? 'text-rose-300'
                    : item.tone === 'amber'
                      ? 'text-amber-300'
                      : item.tone === 'sky'
                        ? 'text-sky-300'
                        : 'text-emerald-300'

                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-1.5 rounded-lg px-1.5 py-1 transition ${
                      item.isSummary
                        ? 'bg-zinc-800/45 border border-zinc-800/80'
                        : 'hover:bg-zinc-800/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleInsertChip(item.amount)}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left py-0.5 px-1 rounded-md cursor-pointer"
                      title={`Insert ${item.label}`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {item.label}
                        </div>
                        {item.sublabel && (
                          <div className="text-[10px] text-zinc-500 truncate">
                            {item.sublabel}
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-xs font-semibold tabular-nums shrink-0 ${amountTone}`}
                      >
                        {privacyMode
                          ? '₱ •••'
                          : formatPeso(item.amount, true)}
                      </span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApplyWithOp('-', item.amount)}
                        aria-label={`Subtract ${item.label}`}
                        title={`Subtract ${item.label}`}
                        className="h-7 w-7 rounded-lg border border-rose-500/30 bg-rose-500/12 hover:bg-rose-500/25 active:scale-95 text-rose-300 flex items-center justify-center transition cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyWithOp('+', item.amount)}
                        aria-label={`Add ${item.label}`}
                        title={`Add ${item.label}`}
                        className="h-7 w-7 rounded-lg border border-emerald-500/30 bg-emerald-500/12 hover:bg-emerald-500/25 active:scale-95 text-emerald-300 flex items-center justify-center transition cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* Collapsible Session History Tape */}
        {drawer === 'history' && (
          <div className="animate-panel-in am-well p-2.5 mb-2.5 max-h-36 overflow-y-auto space-y-1">
            {history.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-2">
                No calculations yet this session.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between px-1 pb-1 border-b border-zinc-800/60">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Session History
                  </span>
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="text-[10px] font-medium text-zinc-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleInsertChip(item.result)
                      setDrawer('none')
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-zinc-800/70 text-left transition cursor-pointer"
                  >
                    <span className="text-xs text-zinc-400 truncate tabular-nums">
                      {item.expression}
                    </span>
                    <span className="text-xs font-semibold text-emerald-400 tabular-nums shrink-0">
                      = {formatPeso(item.result)}
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        {/* Tactile 4-Column Keypad with Clear Semantic Key Hierarchy */}
        <div className="am-hw-bezel rounded-2xl p-2 grid grid-cols-4 gap-1.5 select-none">
          {CALC_BUTTONS.map((btn) => {
            const isActiveOp =
              btn.tone === 'op' &&
              expression.length > 0 &&
              expression.endsWith(btn.token)
            const isClear = btn.token === 'C'
            const keyCls =
              btn.tone === 'eq'
                ? 'am-glow-btn am-glow-emerald text-lg font-bold shadow-sm'
                : isActiveOp
                  ? 'am-glow-btn am-glow-emerald text-lg font-bold'
                  : btn.tone === 'op'
                    ? 'bg-emerald-500/14 hover:bg-emerald-500/22 border border-emerald-500/30 text-emerald-400 text-lg font-bold'
                    : isClear
                      ? 'bg-rose-500/14 hover:bg-rose-500/22 border border-rose-500/30 text-rose-400 text-base font-bold'
                      : btn.tone === 'fn'
                        ? 'bg-zinc-800/75 hover:bg-zinc-800 border border-zinc-700/60 text-zinc-200 text-base font-semibold'
                        : 'am-hw-key text-zinc-100 text-base font-semibold'
            return (
              <button
                key={btn.token}
                type="button"
                onClick={() => handleToken(btn.token)}
                className={`h-12 rounded-xl flex items-center justify-center transition active:scale-95 cursor-pointer ${keyCls}`}
              >
                <span className="leading-none">
                  {btn.token === '⌫' ? (
                    <Delete className="h-4 w-4" />
                  ) : (
                    btn.label
                  )}
                </span>
              </button>
            )
          })}
        </div>

        {/* 1-Tap Hand-Off to Quick Add / Deduct */}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button
            type="button"
            disabled={!canLogAmount}
            onClick={() => {
              if (activeValue && activeValue > 0) {
                triggerHaptic('tap')
                onUseAmount('expense', formatCalcNumber(activeValue))
              }
            }}
            className="am-glow-btn am-glow-rose inline-flex items-center justify-center gap-1.5 rounded-xl active:scale-[0.98] text-xs font-semibold py-2.5 px-3 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Log Expense
          </button>
          <button
            type="button"
            disabled={!canLogAmount}
            onClick={() => {
              if (activeValue && activeValue > 0) {
                triggerHaptic('tap')
                onUseAmount('income', formatCalcNumber(activeValue))
              }
            }}
            className="am-glow-btn am-glow-emerald inline-flex items-center justify-center gap-1.5 rounded-xl active:scale-[0.98] text-xs font-semibold py-2.5 px-3 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowDownLeft className="h-3.5 w-3.5" />
            Log Income
          </button>
        </div>
      </div>
    </ModalPortal>
  )
}

export function CalculatorModal(props: CalculatorModalProps) {
  if (!props.open) return null
  return <CalculatorSheet {...props} />
}
