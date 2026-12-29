import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatDisplayDate, getManilaToday, pad2 } from '../utils/format'
import {
  formatMonthYear,
  getCurrentMonthKey,
  getDaysInMonth,
  getNextMonthKey,
  getPrevMonthKey,
} from '../utils/subscriptions'
import { Z_INDEX } from '../utils/zIndex'

interface DarkDatePickerProps {
  value: string
  onChange: (ymd: string) => void
  placeholder: string
  ariaLabel: string
}

const DAY_HEADERS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

export function DarkDatePicker({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: DarkDatePickerProps) {
  const today = getManilaToday()
  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState(() =>
    value ? value.slice(0, 7) : getCurrentMonthKey(today),
  )
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const handleToggle = () => {
    if (!open) {
      setViewMonth(value ? value.slice(0, 7) : getCurrentMonthKey(today))
    }
    setOpen((prev) => !prev)
  }

  const [year, month] = viewMonth.split('-').map(Number)
  const daysInMonth = getDaysInMonth(year, month)
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0)).getUTCDay()

  const cells: Array<number | null> = []
  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`flex items-center justify-between gap-2 w-full rounded-xl border bg-zinc-950 px-3 py-2 text-sm transition ${
          open
            ? 'border-emerald-500 text-zinc-100'
            : 'border-zinc-800 hover:border-zinc-700 text-zinc-100'
        }`}
      >
        <button
          type="button"
          onClick={handleToggle}
          aria-label={ariaLabel}
          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
        >
          <Calendar className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
          <span
            className={`truncate ${
              value ? 'text-zinc-100 font-medium' : 'text-zinc-500'
            }`}
          >
            {value ? formatDisplayDate(value) : placeholder}
          </span>
        </button>

        {value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChange('')
            }}
            className="p-0.5 rounded text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
            aria-label={`Clear ${ariaLabel}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          style={{ zIndex: Z_INDEX.popover }}
          className="animate-panel-in absolute left-0 top-full mt-2 w-68 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 shadow-2xl"
        >
          {/* Month navigation */}
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => setViewMonth((m) => getPrevMonthKey(m))}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-zinc-100">
              {formatMonthYear(viewMonth)}
            </span>
            <button
              type="button"
              onClick={() => setViewMonth((m) => getNextMonthKey(m))}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday headers */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {DAY_HEADERS.map((d) => (
              <span
                key={d}
                className="text-center text-[10px] font-medium text-zinc-500 py-1"
              >
                {d}
              </span>
            ))}
          </div>

          {/* Day grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, idx) => {
              if (!day) {
                return <span key={`empty-${idx}`} className="h-8" />
              }
              const ymd = `${viewMonth}-${pad2(day)}`
              const isSelected = value === ymd
              const isToday = ymd === today
              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => {
                    onChange(ymd)
                    setOpen(false)
                  }}
                  className={`h-8 w-full rounded-lg text-xs font-medium transition cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500 text-zinc-950 font-semibold'
                      : isToday
                        ? 'border border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/15'
                        : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  {day}
                </button>
              )
            })}
          </div>

          {/* Footer shortcuts */}
          <div className="mt-3 pt-2.5 border-t border-zinc-800 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                onChange(today)
                setOpen(false)
              }}
              className="font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
              className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
