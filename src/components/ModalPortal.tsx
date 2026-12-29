import {
  useEffect,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Z_INDEX } from '../utils/zIndex'

let activeModalCount = 0
let previousBodyOverflow: string | null = null

function lockBodyScroll() {
  if (typeof document === 'undefined') return
  if (activeModalCount === 0) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  activeModalCount += 1
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') return
  activeModalCount = Math.max(0, activeModalCount - 1)
  if (activeModalCount === 0 && previousBodyOverflow !== null) {
    document.body.style.overflow = previousBodyOverflow
    previousBodyOverflow = null
  }
}

interface ModalPortalProps {
  onBackdropClick?: () => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  children: ReactNode
}

/**
 * Shared full-viewport overlay rendered directly into document.body via a React
 * portal so ancestor transforms/filters/overflow can never clip the backdrop.
 * Locks body scroll while mounted and restores it cleanly on unmount.
 */
export function ModalPortal({
  onBackdropClick,
  onKeyDown,
  children,
}: ModalPortalProps) {
  useEffect(() => {
    lockBodyScroll()
    return () => {
      unlockBodyScroll()
    }
  }, [])

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      style={{ zIndex: Z_INDEX.modal }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onBackdropClick?.()
        }
      }}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>,
    document.body,
  )
}
