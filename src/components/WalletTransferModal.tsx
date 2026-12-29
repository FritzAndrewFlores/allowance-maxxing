import { ArrowLeftRight, Calendar, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type { WalletType } from '../types'
import {
  appendCalcToken,
  evaluateExpression,
  formatCalcNumber,
  hasCalcOperator,
  sanitizeCalcInput,
} from '../utils/calculator'
import { formatPeso, formatShortDate, getManilaToday } from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import type { WalletBalances } from '../utils/ledger'
import { HairlineKeypad } from './HairlineKeypad'
import { ModalPortal } from './ModalPortal'

interface WalletTransferModalProps {
  open: boolean
  walletBalances: WalletBalances
  onClose: () => void
  onTransfer: (
    fromWallet: WalletType,
    amount: number,
    date: string,
    note?: string,
  ) => Promise<void>
}

const QUICK_TRANSFERS = [100, 200, 500, 1000]

function WalletTransferForm({
  walletBalances,
  onClose,
  onTransfer,
}: Omit<WalletTransferModalProps, 'open'>) {
  const today = getManilaToday()
  const [fromWallet, setFromWallet] = useState<WalletType>('cash')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [noteExpanded, setNoteExpanded] = useState(false)
  const [noteFocused, setNoteFocused] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const noteInputRef = useRef<HTMLInputElement | null>(null)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: saving,
    handleEscape: false,
  })

  const evalResult = amount ? evaluateExpression(amount) : { value: null, error: null }
  const isMathExpr = hasCalcOperator(amount)
  const resolvedAmount =
    evalResult.value !== null && Number.isFinite(evalResult.value)
      ? Math.round((evalResult.value + Number.EPSILON) * 100) / 100
      : null
  const isValid = resolvedAmount !== null && resolvedAmount > 0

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
      if (e.key >= '0' && e.key <= '9') {
        setError(null)
        setAmount((prev) => appendCalcToken(prev, e.key))
      } else if (e.key === '.' || e.key === '+' || e.key === '-') {
        setError(null)
        setAmount((prev) => appendCalcToken(prev, e.key))
      } else if (e.key === '*') {
        setError(null)
        setAmount((prev) => appendCalcToken(prev, '×'))
      } else if (e.key === '/') {
        e.preventDefault()
        setError(null)
        setAmount((prev) => appendCalcToken(prev, '÷'))
      } else if (e.key === 'Backspace') {
        setError(null)
        setAmount((prev) => appendCalcToken(prev, '⌫'))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, saving])

  const handleNumpadTap = (token: string) => {
    triggerHaptic('tap')
    setError(null)
    setAmount((prev) => appendCalcToken(prev, token))
  }

  const collapseExpression = () => {
    if (evalResult.value !== null && evalResult.value > 0) {
      setAmount(formatCalcNumber(evalResult.value))
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isValid || resolvedAmount === null) {
      setError('Enter an amount greater than 0.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onTransfer(fromWallet, resolvedAmount, date, note)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to record transfer.',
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
        aria-label="Transfer between Cash and E-Wallet"
        className="animate-sheet-in am-modal-sheet w-full sm:max-w-md max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-zinc-800/80 p-4 sm:p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center -mt-1 mb-2">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <span className="am-glow-btn am-glow-sky h-8 w-8 rounded-xl flex items-center justify-center">
                <ArrowLeftRight className="h-4 w-4" />
              </span>
              <h2 className="text-base font-semibold text-zinc-50">
                Wallet Transfer
              </h2>
            </div>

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

        {/* Current Wallet Balances */}
        <div className="grid grid-cols-2 gap-2 mb-3 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
            <span className="text-zinc-500">Cash</span>
            <p className="text-sm font-bold text-zinc-100 tabular-nums mt-0.5">
              {formatPeso(walletBalances.cash, true)}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
            <span className="text-zinc-500">E-Wallet</span>
            <p className="text-sm font-bold text-sky-300 tabular-nums mt-0.5">
              {formatPeso(walletBalances.ewallet, true)}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Direction toggle */}
          <div className="am-hw-bezel grid grid-cols-2 gap-1.5 p-1 rounded-full">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap')
                setFromWallet('cash')
              }}
              className={`py-2 rounded-full text-xs font-semibold transition cursor-pointer ${
                fromWallet === 'cash'
                  ? 'am-glow-btn am-glow-sky'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              Cash &rarr; E-Wallet
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap')
                setFromWallet('ewallet')
              }}
              className={`py-2 rounded-full text-xs font-semibold transition cursor-pointer ${
                fromWallet === 'ewallet'
                  ? 'am-glow-btn am-glow-emerald'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              E-Wallet &rarr; Cash
            </button>
          </div>

          {/* Clean Borderless Amount Display */}
          <div className="px-2 py-2">
            {/* Mobile display (custom numpad drives it — no system keyboard) */}
            <div className="flex lg:hidden items-baseline justify-center gap-1 overflow-x-auto no-scrollbar py-0.5">
              <span className="text-2xl font-bold shrink-0 text-sky-400">
                ₱
              </span>
              <span
                className={`text-4xl font-bold tracking-tight tabular-nums whitespace-nowrap ${
                  amount ? 'text-zinc-50' : 'text-zinc-600'
                }`}
              >
                {amount || '0'}
              </span>
            </div>

            {/* Desktop direct keyboard input */}
            <div className="hidden lg:flex items-baseline justify-center gap-1 py-1">
              <span className="text-2xl font-bold shrink-0 text-sky-400">
                ₱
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
                  aria-label="Transfer amount in PHP (supports +, -, *, /)"
                  className="col-start-1 row-start-1 w-0 min-w-full bg-transparent text-left text-4xl font-bold tracking-tight tabular-nums text-zinc-50 placeholder:text-zinc-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Live inline math evaluation preview */}
            {isMathExpr && (
              <div className="mt-1 flex justify-center">
                {resolvedAmount !== null && resolvedAmount > 0 ? (
                  <button
                    type="button"
                    onClick={collapseExpression}
                    className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 tabular-nums cursor-pointer"
                  >
                    = {formatPeso(resolvedAmount)}
                  </button>
                ) : (
                  <span className="text-[11px] text-zinc-500">
                    {evalResult.error ?? '…'}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Quick Transfer Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_TRANSFERS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => {
                  triggerHaptic('tap')
                  setError(null)
                  setAmount(String(amt))
                }}
                className="am-glow-btn am-glow-neutral rounded-full px-3 py-1 text-xs font-semibold tabular-nums cursor-pointer"
              >
                ₱{amt}
              </button>
            ))}
          </div>

          {/* Collapsible Note + Date Chip */}
          <div className="flex items-center gap-2">
            {noteExpanded ? (
              <div className="flex-1 min-w-0 flex items-center gap-1.5">
                <input
                  ref={noteInputRef}
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onFocus={() => setNoteFocused(true)}
                  onBlur={() => setNoteFocused(false)}
                  placeholder="Optional note (e.g. GCash cash-in)..."
                  className="flex-1 min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
                {noteFocused && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      noteInputRef.current?.blur()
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
                className="flex-1 min-w-0 inline-flex items-center gap-1.5 rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200 transition cursor-pointer text-left"
              >
                <Plus className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                <span>Add note</span>
              </button>
            )}

            <label className="am-glow-btn am-glow-neutral relative inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer shrink-0">
              <Calendar className="h-3.5 w-3.5 text-emerald-400" />
              <span>{date === today ? 'Today' : formatShortDate(date)}</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value)
                }}
                aria-label="Transfer date"
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              />
            </label>
          </div>

          {/* Edge-to-Edge Hairline Grid Keypad (mobile/tablet only) */}
          {!noteFocused && <HairlineKeypad onToken={handleNumpadTap} />}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !isValid}
            className={`am-glow-btn w-full py-3 rounded-full text-sm font-semibold active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed ${
              fromWallet === 'cash' ? 'am-glow-sky' : 'am-glow-emerald'
            }`}
          >
            {saving
              ? 'Transferring...'
              : fromWallet === 'cash'
                ? 'Transfer Cash → E-Wallet'
                : 'Transfer E-Wallet → Cash'}
          </button>
        </form>
      </div>
    </ModalPortal>
  )
}

export function WalletTransferModal(props: WalletTransferModalProps) {
  if (!props.open) return null
  return <WalletTransferForm {...props} />
}
