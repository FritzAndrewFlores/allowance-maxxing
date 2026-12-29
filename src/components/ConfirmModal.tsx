import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ModalPortal } from './ModalPortal'

interface ConfirmModalProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  busy?: boolean
  tone?: 'danger' | 'default'
  requireTypedText?: string
  onCancel: () => void
  onConfirm: () => void | Promise<void>
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  busy = false,
  tone = 'danger',
  requireTypedText,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const [typedText, setTypedText] = useState('')

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        setTypedText('')
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, busy, onCancel])

  if (!open) return null

  const confirmDisabled =
    busy || (Boolean(requireTypedText) && typedText.trim() !== requireTypedText)

  const handleClose = () => {
    setTypedText('')
    onCancel()
  }

  return (
    <ModalPortal
      onBackdropClick={() => {
        if (!busy) handleClose()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-desc"
        className="animate-sheet-in w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center -mt-3 mb-3">
          <div className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>

        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                tone === 'danger'
                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                  : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2
              id="confirm-modal-title"
              className="text-base font-semibold text-zinc-50"
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p
          id="confirm-modal-desc"
          className={`text-sm text-zinc-400 leading-relaxed ${
            requireTypedText ? 'mb-4' : 'mb-6'
          }`}
        >
          {description}
        </p>

        {requireTypedText && (
          <div className="mb-5">
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Type <span className="font-mono font-bold text-rose-300">{requireTypedText}</span> to confirm
            </label>
            <input
              type="text"
              autoFocus
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requireTypedText}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500"
            />
          </div>
        )}

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="px-4 py-2.5 rounded-xl border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 text-sm font-medium text-zinc-300 transition cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={confirmDisabled}
            onClick={async () => {
              await onConfirm()
              setTypedText('')
            }}
            className={`px-5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              tone === 'danger'
                ? 'bg-rose-500 hover:bg-rose-400 text-zinc-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </ModalPortal>
  )
}
