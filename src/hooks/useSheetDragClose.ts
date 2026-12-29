import { useEffect, useRef, type TouchEvent } from 'react'

const SHEET_SPRING = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'

/**
 * Shared mobile bottom-sheet GPU swipe-down-to-close + desktop Escape handler.
 * Updates DOM transform directly via ref so touch dragging causes zero React re-renders.
 */
export function useSheetDragClose({
  onClose,
  disabled = false,
  handleEscape = true,
}: {
  onClose: () => void
  disabled?: boolean
  handleEscape?: boolean
}) {
  const sheetRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  const disabledRef = useRef(disabled)
  const dragRef = useRef<{ startY: number; startTime: number; dy: number }>({
    startY: 0,
    startTime: 0,
    dy: 0,
  })

  useEffect(() => {
    onCloseRef.current = onClose
    disabledRef.current = disabled
  }, [onClose, disabled])

  useEffect(() => {
    if (!handleEscape) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disabledRef.current) {
        onCloseRef.current()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [handleEscape])

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (disabledRef.current) return
    dragRef.current = {
      startY: e.touches[0].clientY,
      startTime: Date.now(),
      dy: 0,
    }
  }

  const onTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (disabledRef.current) return
    const dy = Math.max(0, e.touches[0].clientY - dragRef.current.startY)
    dragRef.current.dy = dy
    if (sheetRef.current && dy > 0) {
      sheetRef.current.style.transition = 'none'
      sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`
    }
  }

  const onTouchEnd = () => {
    const { dy, startTime } = dragRef.current
    dragRef.current.dy = 0
    if (dy === 0) return

    const elapsed = Date.now() - startTime
    const shouldClose = dy > 90 || (dy > 45 && elapsed < 220)
    if (shouldClose && !disabledRef.current) {
      onCloseRef.current()
      return
    }
    if (sheetRef.current) {
      sheetRef.current.style.transition = SHEET_SPRING
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)'
    }
  }

  return {
    sheetRef,
    dragHandleProps: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    },
  }
}
