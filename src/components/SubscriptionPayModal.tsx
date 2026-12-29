import {
  Calendar,
  CheckCircle2,
  HandCoins,
  RotateCcw,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type { Subscription, WalletType } from '../types'
import { formatPeso, formatShortDate, getManilaToday } from '../utils/format'
import { getWalletLabel } from '../utils/ledger'
import {
  formatMonthYear,
  getFlexiblePaidAmount,
  getFlexibleRemaining,
} from '../utils/subscriptions'
import { ModalPortal } from './ModalPortal'

const QUICK_PARTIAL_AMOUNTS = [50, 100, 200, 500]

interface SubscriptionPayModalProps {
  open: boolean
  subscription: Subscription | null
  monthKey: string
  onClose: () => void
  onPayDated: (
    sub: Subscription,
    monthKey: string,
    wallet: WalletType,
  ) => Promise<void>
  onPayFlexible: (
    sub: Subscription,
    payment: {
      amount: number
      date: string
      wallet: WalletType
      note?: string
    },
  ) => Promise<void>
  onRevertFlexibleInstallment?: (
    sub: Subscription,
    installmentId: string,
  ) => Promise<void>
}

function SubscriptionPaySheet({
  subscription,
  monthKey,
  onClose,
  onPayDated,
  onPayFlexible,
  onRevertFlexibleInstallment,
}: Omit<SubscriptionPayModalProps, 'open' | 'subscription'> & {
  subscription: Subscription
}) {
  const today = getManilaToday()
  const isFlexible = subscription.type === 'flexible'
  const paidSoFar = isFlexible ? getFlexiblePaidAmount(subscription) : 0
  const remaining = isFlexible
    ? getFlexibleRemaining(subscription)
    : subscription.amount
  const preferredWallet: WalletType =
    subscription.wallet ?? (isFlexible ? 'cash' : 'ewallet')

  const [amount, setAmount] = useState(() =>
    remaining > 0 ? String(remaining) : '',
  )
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [savingWallet, setSavingWallet] = useState<WalletType | null>(null)
  const [revertingId, setRevertingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const busy = Boolean(savingWallet || revertingId)
  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: busy,
  })

  const parsedAmount = isFlexible ? parseFloat(amount) : subscription.amount

  const handlePayWithWallet = async (wallet: WalletType) => {
    setError(null)
    if (!isFlexible) {
      setSavingWallet(wallet)
      try {
        await onPayDated(subscription, monthKey, wallet)
        onClose()
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to record payment.',
        )
      } finally {
        setSavingWallet(null)
      }
      return
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter an amount greater than 0.')
      return
    }
    if (parsedAmount > remaining) {
      setError(
        `Cannot pay more than the remaining ${formatPeso(remaining)}.`,
      )
      return
    }

    setSavingWallet(wallet)
    try {
      await onPayFlexible(subscription, {
        amount: parsedAmount,
        date,
        wallet,
        note: note.trim() || undefined,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.')
    } finally {
      setSavingWallet(null)
    }
  }

  const handleRevertInstallment = async (installmentId: string) => {
    if (!onRevertFlexibleInstallment) return
    setRevertingId(installmentId)
    setError(null)
    try {
      await onRevertFlexibleInstallment(subscription, installmentId)
      if ((subscription.payments?.length ?? 0) <= 1) {
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to undo payment.')
    } finally {
      setRevertingId(null)
    }
  }

  const payments = isFlexible ? (subscription.payments ?? []) : []

  return (
    <ModalPortal
      onBackdropClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        className="animate-sheet-in w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center -mt-1 mb-3">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="h-8 w-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                {isFlexible ? (
                  <HandCoins className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-50 truncate">
                  Pay {subscription.name}
                </h2>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {isFlexible
                    ? remaining > 0
                      ? `Remaining: ${formatPeso(remaining, true)} of ${formatPeso(subscription.amount, true)}`
                      : `Fully settled (${formatPeso(subscription.amount, true)})`
                    : `${formatMonthYear(monthKey)} · ${formatPeso(subscription.amount, true)}`}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3.5">
          {isFlexible ? (
            remaining > 0 ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Amount to pay (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={remaining}
                    value={amount}
                    onChange={(e) => {
                      setError(null)
                      setAmount(e.target.value)
                    }}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-lg font-semibold tabular-nums text-zinc-50 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null)
                      setAmount(String(remaining))
                    }}
                    className="rounded-full border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1 text-xs font-semibold text-emerald-300 tabular-nums transition cursor-pointer"
                  >
                    Full ({formatPeso(remaining, true)})
                  </button>
                  {remaining >= 20 && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null)
                        setAmount(String(Number((remaining / 2).toFixed(2))))
                      }}
                      className="rounded-full border border-zinc-800 bg-zinc-950 hover:border-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-300 tabular-nums transition cursor-pointer"
                    >
                      Half
                    </button>
                  )}
                  {QUICK_PARTIAL_AMOUNTS.filter((amt) => amt < remaining).map(
                    (amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setError(null)
                          setAmount(String(amt))
                        }}
                        className="rounded-full border border-zinc-800 bg-zinc-950 hover:border-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-300 tabular-nums transition cursor-pointer"
                      >
                        ₱{amt}
                      </button>
                    ),
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Note (optional, e.g. GCash partial)..."
                    className="flex-1 min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                  />
                  <label className="relative inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 hover:border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-200 transition cursor-pointer shrink-0">
                    <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                    <span>
                      {date === today ? 'Today' : formatShortDate(date)}
                    </span>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => {
                        if (e.target.value) setDate(e.target.value)
                      }}
                      className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                    />
                  </label>
                </div>
              </>
            ) : null
          ) : (
            <div className="am-well p-3.5 flex items-center justify-between">
              <span className="text-xs text-zinc-400">Amount due</span>
              <span className="text-lg font-bold text-zinc-50 tabular-nums">
                {formatPeso(subscription.amount)}
              </span>
            </div>
          )}

          {/* Past partial/full payments list for flexible items */}
          {isFlexible && payments.length > 0 && (
            <div className="am-well p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Payment History ({payments.length})
                </p>
                <span className="text-[11px] font-semibold text-emerald-400 tabular-nums">
                  {formatPeso(paidSoFar, true)} paid
                </span>
              </div>
              <ul className="space-y-1.5 max-h-32 overflow-y-auto text-xs">
                {payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 text-zinc-300"
                  >
                    <span className="truncate text-zinc-400">
                      {formatShortDate(p.date)} &middot;{' '}
                      {getWalletLabel(p.wallet)}
                      {p.note ? ` · ${p.note}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-semibold text-emerald-400 tabular-nums">
                        {formatPeso(p.amount, true)}
                      </span>
                      {onRevertFlexibleInstallment && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRevertInstallment(p.id)}
                          className="p-1 rounded text-zinc-500 hover:text-rose-300 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
                          title="Undo this payment"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {(!isFlexible || remaining > 0) && (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] text-zinc-400 text-center">
                Choose wallet to deduct{' '}
                {Number.isFinite(parsedAmount) && parsedAmount > 0
                  ? formatPeso(parsedAmount, true)
                  : 'payment'}{' '}
                from:
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePayWithWallet('cash')}
                  className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
                    preferredWallet === 'cash'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                      : 'border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 text-zinc-100'
                  }`}
                >
                  {savingWallet === 'cash' ? 'Paying...' : 'Pay with Cash'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePayWithWallet('ewallet')}
                  className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
                    preferredWallet === 'ewallet'
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                      : 'border border-sky-400/35 bg-sky-400/12 hover:bg-sky-400/20 text-sky-200'
                  }`}
                >
                  {savingWallet === 'ewallet'
                    ? 'Paying...'
                    : 'Pay with E-Wallet'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  )
}

export function SubscriptionPayModal(props: SubscriptionPayModalProps) {
  if (!props.open || !props.subscription) return null
  const key = `${props.subscription.id}-${props.monthKey}-${props.subscription.paidAmount ?? 0}`
  return <SubscriptionPaySheet key={key} {...props} subscription={props.subscription} />
}
