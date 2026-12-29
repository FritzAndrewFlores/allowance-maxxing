import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { triggerHaptic } from '../utils/haptics'
import { loadLocalAiModal } from '../utils/prefetch'
import { Z_INDEX } from '../utils/zIndex'

interface FloatingAiButtonProps {
  onOpen: (origin?: { x: number; y: number }) => void
  isOpen?: boolean
}

interface StoredFreePosition {
  /** Normalized horizontal ratio (0..1) inside the safe horizontal range */
  xRatio: number
  /** Normalized vertical ratio (0..1) inside the safe vertical range */
  yRatio: number
}

const MOBILE_STORAGE_KEY = 'am_floating_ai_pos_v2'
const DESKTOP_STORAGE_KEY = 'am_floating_ai_pos_desktop_v2'
const BTN_SIZE = 48
const TOP_SAFE = 18
const DRAG_THRESHOLD_PX = 5

function isDesktopViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= 768
}

function getStorageKey(): string {
  return isDesktopViewport() ? DESKTOP_STORAGE_KEY : MOBILE_STORAGE_KEY
}

function getSafeBounds(): {
  minX: number
  maxX: number
  minY: number
  maxY: number
} {
  if (typeof window === 'undefined') {
    return { minX: 14, maxX: 300, minY: TOP_SAFE, maxY: 600 }
  }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const edgeMargin = isDesktopViewport() ? 20 : 12
  const bottomSafe = isDesktopViewport() ? 24 : 84
  const minX = edgeMargin
  const maxX = Math.max(minX, vw - BTN_SIZE - edgeMargin)
  const minY = TOP_SAFE
  const maxY = Math.max(minY, vh - bottomSafe - BTN_SIZE)
  return { minX, maxX, minY, maxY }
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function readStoredPosition(): StoredFreePosition {
  if (typeof window === 'undefined') {
    return { xRatio: 1, yRatio: 1 }
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey())
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<
        StoredFreePosition & { side?: 'left' | 'right' }
      >
      const xRatio =
        typeof parsed.xRatio === 'number' && Number.isFinite(parsed.xRatio)
          ? clamp(parsed.xRatio, 0, 1)
          : parsed.side === 'left'
            ? 0
            : 1
      const yRatio =
        typeof parsed.yRatio === 'number' && Number.isFinite(parsed.yRatio)
          ? clamp(parsed.yRatio, 0, 1)
          : 1
      return { xRatio, yRatio }
    }
  } catch {
    // ignore storage errors
  }
  return { xRatio: 1, yRatio: 1 }
}

function saveStoredPosition(pos: StoredFreePosition): void {
  try {
    window.localStorage.setItem(getStorageKey(), JSON.stringify(pos))
  } catch {
    // ignore storage errors
  }
}

function computeCoordsFromRatio(pos: StoredFreePosition): {
  x: number
  y: number
} {
  const { minX, maxX, minY, maxY } = getSafeBounds()
  return {
    x: minX + (maxX - minX) * pos.xRatio,
    y: minY + (maxY - minY) * pos.yRatio,
  }
}

export function FloatingAiButton({
  onOpen,
  isOpen = false,
}: FloatingAiButtonProps) {
  const [ratioPos, setRatioPos] =
    useState<StoredFreePosition>(readStoredPosition)
  const [coords, setCoords] = useState<{ x: number; y: number }>(() =>
    computeCoordsFromRatio(ratioPos),
  )
  const [dragging, setDragging] = useState(false)
  const [gliding, setGliding] = useState(false)

  const coordsRef = useRef(coords)
  const glideTimerRef = useRef<number | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startClientX: number
    startClientY: number
    originX: number
    originY: number
    lastClientX: number
    lastClientY: number
    lastTime: number
    vx: number
    vy: number
    moved: boolean
  } | null>(null)
  const suppressClickRef = useRef(false)

  useEffect(() => {
    coordsRef.current = coords
  }, [coords])

  useEffect(() => {
    const handleResize = () => {
      if (!dragRef.current) {
        setCoords(computeCoordsFromRatio(ratioPos))
      }
    }
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      if (glideTimerRef.current) {
        window.clearTimeout(glideTimerRef.current)
      }
    }
  }, [ratioPos])

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    void loadLocalAiModal()
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (glideTimerRef.current) {
      window.clearTimeout(glideTimerRef.current)
      glideTimerRef.current = null
    }
    setGliding(false)
    e.currentTarget.setPointerCapture(e.pointerId)
    const now = performance.now()
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: coordsRef.current.x,
      originY: coordsRef.current.y,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0,
      moved: false,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    const dx = e.clientX - drag.startClientX
    const dy = e.clientY - drag.startClientY

    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true
      setDragging(true)
    }

    if (!drag.moved) return

    const now = performance.now()
    const dt = Math.max(1, now - drag.lastTime)
    // Exponential smoothing for buttery inertia velocity
    const instVx = (e.clientX - drag.lastClientX) / dt
    const instVy = (e.clientY - drag.lastClientY) / dt
    drag.vx = drag.vx * 0.45 + instVx * 0.55
    drag.vy = drag.vy * 0.45 + instVy * 0.55
    drag.lastClientX = e.clientX
    drag.lastClientY = e.clientY
    drag.lastTime = now

    const { minX, maxX, minY, maxY } = getSafeBounds()
    const nextX = clamp(drag.originX + dx, minX, maxX)
    const nextY = clamp(drag.originY + dy, minY, maxY)
    setCoords({ x: nextX, y: nextY })
  }

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (!drag.moved) return

    suppressClickRef.current = true
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 120)

    const { minX, maxX, minY, maxY } = getSafeBounds()
    // Subtle inertial throw in any direction (360°) with safe clamping
    const throwMs = 115
    const targetX = clamp(coordsRef.current.x + drag.vx * throwMs, minX, maxX)
    const targetY = clamp(coordsRef.current.y + drag.vy * throwMs, minY, maxY)

    const nextRatio: StoredFreePosition = {
      xRatio: maxX > minX ? (targetX - minX) / (maxX - minX) : 1,
      yRatio: maxY > minY ? (targetY - minY) / (maxY - minY) : 1,
    }

    setRatioPos(nextRatio)
    saveStoredPosition(nextRatio)
    setDragging(false)
    setGliding(true)
    setCoords({ x: targetX, y: targetY })

    glideTimerRef.current = window.setTimeout(() => {
      setGliding(false)
      glideTimerRef.current = null
    }, 480)
    triggerHaptic('tap')
  }

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    triggerHaptic('tap')
    onOpen({
      x: coordsRef.current.x + BTN_SIZE / 2,
      y: coordsRef.current.y + BTN_SIZE / 2,
    })
  }

  return (
    <div
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        zIndex: Z_INDEX.nav,
        transform: `translate3d(${coords.x}px, ${coords.y}px, 0px)`,
        transition: dragging
          ? 'none'
          : gliding
            ? 'transform 460ms cubic-bezier(0.34, 1.56, 0.64, 1)'
            : 'transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        willChange: 'transform',
      }}
      className={isOpen ? 'pointer-events-none' : ''}
    >
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={handleClick}
        aria-label="Open FritzGPT (Alt+A)"
        aria-hidden={isOpen}
        tabIndex={isOpen ? -1 : 0}
        title="FritzGPT (Alt+A) — drag anywhere"
        className={`am-ai-orb h-12 w-12 rounded-full flex items-center justify-center select-none touch-none cursor-grab active:cursor-grabbing ${
          isOpen
            ? 'scale-50 opacity-0 pointer-events-none transition-[transform,opacity] duration-200 ease-in'
            : dragging
              ? 'scale-[1.14] ring-2 ring-white/45 transition-transform duration-150 ease-out'
              : 'am-orb-idle hover:scale-[1.1] active:scale-[0.9] transition-[transform,opacity,box-shadow,filter] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]'
        }`}
      >
        <span className="am-ai-orb-core h-7 w-7 rounded-full flex items-center justify-center">
          <Sparkles className="h-4 w-4 stroke-[2.4]" />
        </span>
      </button>
    </div>
  )
}
