import { Pencil, RotateCcw, Wallet, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type { WalletType } from '../types'
import {
  appendCalcToken,
  evaluateExpression,
  formatCalcNumber,
  hasCalcOperator,
  sanitizeCalcInput,
} from '../utils/calculator'
import { formatPeso } from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import type { WalletBalances } from '../utils/ledger'
import { HairlineKeypad } from './HairlineKeypad'
import { ModalPortal } from './ModalPortal'

interface AdjustBalanceModalProps {
  open: boolean
  walletBalances: WalletBalances
  initialWallet?: WalletType
  onClose: () => void
  onSave: (target: { cash: number; ewallet: number }) => Promise<void>
}

function formatInitialInput(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return Number(value.toFixed(2)).toString()
}

function resolveWalletValue(raw: string, fallback: number): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return 0
  if (trimmed === '-') return null
  const evaluated = evaluateExpression(trimmed)
  if (evaluated.value !== null && Number.isFinite(evaluated.value)) {
    return Math.round((evaluated.value + Number.EPSILON) * 100) / 100
  }
  const direct = Number(trimmed)
  if (Number.isFinite(direct)) {
    return Math.round((direct + Number.EPSILON) * 100) / 100
  }
  return Number.isFinite(fallback) ? null : null
}

function AdjustBalanceForm({
  walletBalances,
  initialWallet = 'cash',
  onClose,
  onSave,
}: Omit<AdjustBalanceModalProps, 'open'>) {
  const [activeWallet, setActiveWallet] = useState<WalletType>(initialWallet)
  const [cashInput, setCashInput] = useState(() =>
    formatInitialInput(walletBalances.cash),
  )
  const [ewalletInput, setEwalletInput] = useState(() =>
    formatInitialInput(walletBalances.ewallet),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: saving,
    handleEscape: false,
  })

  const activeInput = activeWallet === 'cash' ? cashInput : ewalletInput
  const setActiveInput = (updater: (prev: string) => string) => {
    if (activeWallet === 'cash') {
      setCashInput(updater)
    } else {
      setEwalletInput(updater)
    }
  }

  const resolvedCash = resolveWalletValue(cashInput, walletBalances.cash)
  const resolvedEwallet = resolveWalletValue(
    ewalletInput,
    walletBalances.ewallet,
  )
  const activeResolved =
    activeWallet === 'cash' ? resolvedCash : resolvedEwallet
  const isMathExpr = hasCalcOperator(activeInput)

  const isValid = resolvedCash !== null && resolvedEwallet !== null
  const newTotal = isValid
    ? Number((resolvedCash + resolvedEwallet).toFixed(2))
    : walletBalances.total
  const totalDelta = Number((newTotal - walletBalances.total).toFixed(2))
  const cashDelta =
    resolvedCash !== null
      ? Number((resolvedCash - walletBalances.cash).toFixed(2))
      : 0
  const ewalletDelta =
    resolvedEwallet !== null
      ? Number((resolvedEwallet - walletBalances.ewallet).toFixed(2))
      : 0
  const hasChanges =
    Math.abs(cashDelta) >= 0.005 || Math.abs(ewalletDelta) >= 0.005

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
      const update =
        activeWallet === 'cash' ? setCashInput : setEwalletInput
      if (e.key >= '0' && e.key <= '9') {
        setError(null)
        update((prev) => appendCalcToken(prev, e.key))
      } else if (e.key === '.' || e.key === '+' || e.key === '-') {
        setError(null)
        update((prev) => appendCalcToken(prev, e.key))
      } else if (e.key === '*') {
        setError(null)
        update((prev) => appendCalcToken(prev, '×'))
      } else if (e.key === '/') {
        e.preventDefault()
        setError(null)
        update((prev) => appendCalcToken(prev, '÷'))
      } else if (e.key === 'Backspace') {
        setError(null)
        update((prev) => appendCalcToken(prev, '⌫'))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeWallet, onClose, saving])

  const handleNumpadTap = (token: string) => {
    triggerHaptic('tap')
    setError(null)
    setActiveInput((prev) => appendCalcToken(prev, token))
  }

  const collapseExpression = () => {
    if (activeResolved !== null) {
      setActiveInput(() => formatCalcNumber(activeResolved))
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isValid || resolvedCash === null || resolvedEwallet === null) {
      setError('Enter a valid amount for Cash and E-Wallet.')
      return
    }
    if (!hasChanges) {
      onClose()
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave({ cash: resolvedCash, ewallet: resolvedEwallet })
      triggerHaptic('success')
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to adjust balance.',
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
        aria-label="Adjust current balance"
        className="animate-sheet-in am-modal-sheet w-full sm:max-w-md max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-zinc-800/80 p-4 sm:p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center -mt-1 mb-2">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <span className="am-glow-btn am-glow-emerald h-8 w-8 rounded-xl flex items-center justify-center">
                <Pencil className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-zinc-50 leading-tight">
                  Adjust Balance
                </h2>
                <p className="text-[11px] text-zinc-500">
                  Correct small differences without logging income/expense
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close adjust balance"
              className="am-hw-icon-btn h-8 w-8 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Wallet Selector Cards: Cash | E-Wallet */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap')
                setActiveWallet('cash')
              }}
              className={`rounded-xl px-3 py-2 text-left transition cursor-pointer ${
                activeWallet === 'cash'
                  ? 'am-glow-btn am-glow-emerald'
                  : 'border border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
                  <Wallet className="h-3 w-3 text-emerald-400" />
                  Cash
                </span>
                {Math.abs(cashDelta) >= 0.005 && (
                  <span
                    className={`text-[10px] font-semibold tabular-nums ${
                      cashDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {cashDelta > 0 ? '+' : ''}
                    {formatPeso(cashDelta, true)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm font-bold text-zinc-100 tabular-nums truncate">
                {resolvedCash !== null
                  ? formatPeso(resolvedCash, true)
                  : '—'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap')
                setActiveWallet('ewallet')
              }}
              className={`rounded-xl px-3 py-2 text-left transition cursor-pointer ${
                activeWallet === 'ewallet'
                  ? 'am-glow-btn am-glow-sky'
                  : 'border border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  E-Wallet
                </span>
                {Math.abs(ewalletDelta) >= 0.005 && (
                  <span
                    className={`text-[10px] font-semibold tabular-nums ${
                      ewalletDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {ewalletDelta > 0 ? '+' : ''}
                    {formatPeso(ewalletDelta, true)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm font-bold text-sky-300 tabular-nums truncate">
                {resolvedEwallet !== null
                  ? formatPeso(resolvedEwallet, true)
                  : '—'}
              </p>
            </button>
          </div>

          {/* Active Wallet Input Display */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
                Actual {activeWallet === 'cash' ? 'Cash' : 'E-Wallet'} Amount
              </span>
              <div className="flex items-center gap-1.5">
                {activeInput && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      setError(null)
                      setActiveInput(() => '')
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap')
                    setError(null)
                    setActiveInput(() =>
                      formatInitialInput(
                        activeWallet === 'cash'
                          ? walletBalances.cash
                          : walletBalances.ewallet,
                      ),
                    )
                  }}
                  title="Reset to current balance"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Reset
                </button>
              </div>
            </div>

            <div className="flex items-baseline gap-1.5">
              <span className="text-xl font-bold text-zinc-500 select-none">
                ₱
              </span>
              <input
                type="text"
                inputMode="none"
                value={activeInput}
                onChange={(e) => {
                  setError(null)
                  setActiveInput(() => sanitizeCalcInput(e.target.value))
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isMathExpr && activeResolved !== null) {
                    e.preventDefault()
                    collapseExpression()
                  }
                }}
                placeholder="0.00"
                aria-label={`Actual ${activeWallet === 'cash' ? 'Cash' : 'E-Wallet'} amount`}
                className="w-full bg-transparent text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-zinc-50 placeholder:text-zinc-700 focus:outline-none"
              />
            </div>

            {isMathExpr && activeResolved !== null && (
              <button
                type="button"
                onClick={collapseExpression}
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300 tabular-nums cursor-pointer"
              >
                = {formatPeso(activeResolved)}
              </button>
            )}
          </div>

          {/* Live New Total Summary Row */}
          <div className="flex items-center justify-between gap-2 px-1 text-xs">
            <span className="text-zinc-400">New Total Balance</span>
            <div className="flex items-center gap-2 tabular-nums">
              <strong className="text-zinc-100 font-semibold">
                {formatPeso(newTotal)}
              </strong>
              {Math.abs(totalDelta) >= 0.005 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    totalDelta > 0
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {totalDelta > 0 ? '+' : ''}
                  {formatPeso(totalDelta, true)}
                </span>
              )}
            </div>
          </div>

          {/* Edge-to-Edge Hairline Grid Keypad (mobile/tablet only) */}
          <HairlineKeypad onToken={handleNumpadTap} />

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !isValid || !hasChanges}
            className="am-glow-btn am-glow-emerald w-full py-3 rounded-full text-sm font-semibold active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed"
          >
            {saving
              ? 'Saving...'
              : hasChanges
                ? 'Save Adjusted Balance'
                : 'No Changes Yet'}
          </button>
        </form>
      </div>
    </ModalPortal>
  )
}

export function AdjustBalanceModal(props: AdjustBalanceModalProps) {
  if (!props.open) return null
  return <AdjustBalanceForm {...props} />
}
