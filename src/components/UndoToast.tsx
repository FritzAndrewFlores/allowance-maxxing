import { RotateCcw, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Z_INDEX } from '../utils/zIndex'

export interface UndoToastState {
  id: number
  message: string
  undo: () => Promise<void>
}

interface UndoToastProps {
  toast: UndoToastState | null
  busy: boolean
  onUndo: () => void
  onDismiss: () => void
}

export function UndoToast({ toast, busy, onUndo, onDismiss }: UndoToastProps) {
  if (!toast || typeof document === 'undefined') return null

  return createPortal(
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      style={{ zIndex: Z_INDEX.toast }}
      className="animate-sheet-in fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100vw-2rem)] max-w-md flex items-center justify-between gap-3 rounded-2xl border border-zinc-700 bg-zinc-900/95 backdrop-blur px-4 py-3 shadow-2xl"
    >
      <span className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
        {toast.message}
      </span>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={onUndo}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-zinc-950 text-xs font-semibold px-3 py-1.5 transition cursor-pointer disabled:opacity-60"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {busy ? 'Undoing...' : 'Undo'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDismiss}
          aria-label="Dismiss undo notification"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>,
    document.body,
  )
}
