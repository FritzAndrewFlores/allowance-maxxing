import {
  Calendar,
  CheckCircle2,
  HandCoins,
  Trash2,
  X,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type { Loan, NewLoanInput, WalletType } from '../types'
import { formatPeso, formatShortDate, getManilaToday } from '../utils/format'
import { getLoanRemaining, getWalletLabel } from '../utils/ledger'
import { ModalPortal } from './ModalPortal'

export type LoanModalMode = 'create' | 'edit' | 'collect'

interface LoanModalProps {
  open: boolean
  mode: LoanModalMode
  loan?: Loan | null
  onClose: () => void
  onSaveLoan: (input: NewLoanInput, existing?: Loan) => Promise<void>
  onCollectLoan: (
    loan: Loan,
    payment: {
      amount: number
      date: string
      wallet: WalletType
      note?: string
    },
  ) => Promise<void>
  onDeleteLoan: (loan: Loan) => Promise<void>
}

const QUICK_COLLECT = [50, 100, 200, 500]

function LoanForm({
  mode,
  loan,
  onClose,
  onSaveLoan,
  onCollectLoan,
  onDeleteLoan,
}: Omit<LoanModalProps, 'open'>) {
  const today = getManilaToday()
  const isCollect = mode === 'collect' && Boolean(loan)
  const remaining = loan ? getLoanRemaining(loan) : 0

  const [borrower, setBorrower] = useState(() => loan?.borrower ?? '')
  const [amount, setAmount] = useState(() =>
    isCollect
      ? remaining > 0
        ? String(remaining)
        : ''
      : loan
        ? String(loan.amount)
        : '',
  )
  const [wallet, setWallet] = useState<WalletType>(() => loan?.wallet ?? 'cash')
  const [date, setDate] = useState(() =>
    isCollect ? today : (loan?.date ?? today),
  )
  const [dueDate, setDueDate] = useState(() => loan?.dueDate ?? '')
  const [note, setNote] = useState(() => (isCollect ? '' : (loan?.note ?? '')))
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: saving,
  })

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedAmount = parseFloat(amount)

    if (isCollect && loan) {
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setError('Enter an amount greater than 0.')
        return
      }
      if (parsedAmount > remaining) {
        setError(
          `Cannot collect more than the remaining ${formatPeso(remaining)}.`,
        )
        return
      }
      setSaving(true)
      try {
        await onCollectLoan(loan, {
          amount: parsedAmount,
          date,
          wallet,
          note: note.trim() || undefined,
        })
        onClose()
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to record repayment.',
        )
      } finally {
        setSaving(false)
      }
      return
    }

    const trimmedBorrower = borrower.trim()
    if (!trimmedBorrower) {
      setError('Please enter who borrowed the money.')
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Amount must be greater than 0.')
      return
    }
    if (loan && parsedAmount < loan.paidAmount) {
      setError(
        `Amount cannot be less than already repaid (${formatPeso(loan.paidAmount)}).`,
      )
      return
    }

    setSaving(true)
    try {
      await onSaveLoan(
        {
          borrower: trimmedBorrower,
          amount: parsedAmount,
          date,
          dueDate: dueDate || undefined,
          wallet,
          note: note.trim(),
        },
        loan ?? undefined,
      )
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!loan) return
    setSaving(true)
    try {
      await onDeleteLoan(loan)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete entry.')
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
        className="animate-sheet-in am-modal-sheet w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-zinc-800/80 p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center -mt-1 mb-3">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`am-glow-btn h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isCollect ? 'am-glow-emerald' : 'am-glow-amber'
                }`}
              >
                {isCollect ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <HandCoins className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-50 truncate">
                  {mode === 'create'
                    ? 'Record Lent Money'
                    : mode === 'edit'
                      ? 'Edit Lent Money'
                      : `Collect from ${loan?.borrower}`}
                </h2>
                {isCollect && loan && (
                  <p className="text-xs text-zinc-400 tabular-nums">
                    Remaining: {formatPeso(remaining, true)} of{' '}
                    {formatPeso(loan.amount, true)}
                  </p>
                )}
              </div>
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {!isCollect && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Who borrowed?
              </label>
              <input
                type="text"
                required
                autoFocus
                value={borrower}
                onChange={(e) => setBorrower(e.target.value)}
                placeholder="e.g. Juan, Alex, Classmate"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              {isCollect ? 'Amount received (₱)' : 'Amount lent (₱)'}
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={isCollect ? remaining : undefined}
              required
              autoFocus={isCollect}
              value={amount}
              onChange={(e) => {
                setError(null)
                setAmount(e.target.value)
              }}
              placeholder="0.00"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-lg font-semibold tabular-nums text-zinc-50 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {isCollect && remaining > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setAmount(String(remaining))
                }}
                className="am-glow-btn am-glow-emerald rounded-full px-3 py-1 text-xs font-semibold tabular-nums cursor-pointer"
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
                  className="am-glow-btn am-glow-neutral rounded-full px-3 py-1 text-xs font-semibold tabular-nums cursor-pointer"
                >
                  Half
                </button>
              )}
              {QUICK_COLLECT.filter((amt) => amt < remaining).map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    setError(null)
                    setAmount(String(amt))
                  }}
                  className="am-glow-btn am-glow-neutral rounded-full px-3 py-1 text-xs font-semibold tabular-nums cursor-pointer"
                >
                  ₱{amt}
                </button>
              ))}
            </div>
          )}

          {/* Wallet selector */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              {isCollect ? 'Received in wallet' : 'Lent from wallet'}
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
              {(['cash', 'ewallet'] as const).map((w) => {
                const active = wallet === w
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWallet(w)}
                    className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      active
                        ? w === 'ewallet'
                          ? 'am-glow-btn am-glow-sky'
                          : 'am-glow-btn am-glow-neutral'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    {w === 'cash' ? 'Cash' : 'E-Wallet'}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={`grid gap-2.5 ${isCollect ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {isCollect ? 'Date received' : 'Date lent'}
              </label>
              <label className="am-glow-btn am-glow-neutral relative flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer">
                <Calendar className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>{date === today ? 'Today' : formatShortDate(date)}</span>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) setDate(e.target.value)
                  }}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                />
              </label>
            </div>

            {!isCollect && (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Expected pay date (optional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Note (optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isCollect
                  ? 'e.g. Sent via GCash, partial payment...'
                  : 'e.g. Lunch, jeep fare, project print...'
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <p className="text-[11px] text-zinc-500">
            {isCollect
              ? `Adds back to your ${getWalletLabel(wallet)} balance automatically.`
              : `Deducts from your ${getWalletLabel(wallet)} balance (excluded from your Daily Spend Cap).`}
          </p>

          {/* Past repayments list when collecting */}
          {isCollect && loan && loan.payments.length > 0 && (
            <div className="am-well p-3 space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Repayment History ({loan.payments.length})
              </p>
              <ul className="space-y-1 max-h-24 overflow-y-auto text-xs">
                {loan.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 text-zinc-300"
                  >
                    <span className="truncate text-zinc-400">
                      {formatShortDate(p.date)} &middot; {getWalletLabel(p.wallet)}
                      {p.note ? ` · ${p.note}` : ''}
                    </span>
                    <span className="font-semibold text-emerald-400 tabular-nums shrink-0">
                      +{formatPeso(p.amount, true)}
                    </span>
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

          <div className="flex items-center justify-between gap-2 pt-1">
            {mode === 'edit' && loan ? (
              confirmDelete ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="am-glow-btn am-glow-rose inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-3 py-2.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Confirm Delete
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                  className="am-glow-btn am-glow-rose inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-3 py-2.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saving}
              className="am-glow-btn am-glow-emerald flex-1 sm:flex-none px-5 py-3 rounded-full text-sm font-semibold active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed"
            >
              {saving
                ? 'Saving...'
                : mode === 'create'
                  ? 'Save Lent Money'
                  : mode === 'edit'
                    ? 'Save Changes'
                    : 'Record Repayment'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  )
}

export function LoanModal(props: LoanModalProps) {
  if (!props.open) return null
  const formKey = `${props.mode}-${props.loan?.id ?? 'new'}`
  return <LoanForm key={formKey} {...props} />
}
