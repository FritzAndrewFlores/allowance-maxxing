import { Check, ChevronDown, Search, X } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { triggerHaptic } from '../utils/haptics'
import { ModalPortal } from './ModalPortal'
import {
  applyThemeToDocument,
  AUTO_DARK_TARGET,
  AUTO_LIGHT_TARGET,
  getSystemPreferredTheme,
  getThemeEntry,
  getThemePillTokens,
  THEME_REGISTRY,
  type ResolvedThemeId,
  type ThemeEntry,
  type ThemeId,
} from '../utils/themes'

interface ThemePaletteProps {
  activeTheme: ThemeId
  onSelectTheme: (themeId: ThemeId) => void
}

const PREVIEW_DELAY_MS = 100

/**
 * 3-dot color pill generated strictly from real THEME_REGISTRY tokens
 * (Primary/Scan, Secondary/Log, Tertiary/Calc on the theme's canvas).
 * Auto renders a split light/dark pill.
 */
function ThemeColorPill({ themeId }: { themeId: ThemeId }) {
  if (themeId === 'auto') {
    const light = getThemePillTokens(AUTO_LIGHT_TARGET)
    const dark = getThemePillTokens(AUTO_DARK_TARGET)
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center gap-1 rounded-full px-2 py-1 border shrink-0"
        style={{
          background: `linear-gradient(90deg, ${light.surface} 50%, ${dark.surface} 50%)`,
          borderColor: dark.border,
        }}
      >
        <span
          className="h-2.5 w-2.5 rounded-full ring-1 ring-black/15"
          style={{ backgroundColor: light.textDot }}
        />
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: dark.accentDot }}
        />
        <span
          className="h-2.5 w-2.5 rounded-full ring-1 ring-white/15"
          style={{ backgroundColor: dark.textDot }}
        />
      </span>
    )
  }

  const pill = getThemePillTokens(themeId as ResolvedThemeId)
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center gap-1 rounded-full px-2 py-1 border shrink-0"
      style={{
        backgroundColor: pill.surface,
        borderColor: pill.border,
      }}
    >
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={{ backgroundColor: pill.accentDot }}
      />
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={{ backgroundColor: pill.secondaryDot }}
      />
      <span
        className="h-2.5 w-2.5 rounded-full"
        style={{ backgroundColor: pill.tertiaryDot }}
      />
    </span>
  )
}

interface ThemePaletteModalProps {
  activeTheme: ThemeId
  systemThemeName: string
  onCommit: (themeId: ThemeId) => void
  onCancel: () => void
}

function ThemePaletteModal({
  activeTheme,
  systemThemeName,
  onCommit,
  onCancel,
}: ThemePaletteModalProps) {
  const [query, setQuery] = useState('')
  const [highlightedId, setHighlightedId] = useState<ThemeId>(activeTheme)
  const [touchPreviewId, setTouchPreviewId] = useState<ThemeId | null>(null)

  const modalRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const optionRefs = useRef<Partial<Record<ThemeId, HTMLButtonElement | null>>>(
    {},
  )
  const previewTimerRef = useRef<number | null>(null)
  const isPreviewingRef = useRef(false)
  const committedRef = useRef(false)
  const savedThemeRef = useRef(activeTheme)

  useEffect(() => {
    savedThemeRef.current = activeTheme
  }, [activeTheme])

  const trimmedQuery = query.trim().toLowerCase()
  const isSearching = trimmedQuery.length > 0

  const filteredThemes = useMemo<ThemeEntry[]>(() => {
    if (!isSearching) return [...THEME_REGISTRY]
    return THEME_REGISTRY.filter(
      (t) =>
        t.name.toLowerCase().includes(trimmedQuery) ||
        t.id.toLowerCase().includes(trimmedQuery),
    )
  }, [isSearching, trimmedQuery])

  // Keep highlightedId valid against the current filtered list without effect setState
  const effectiveHighlightedId: ThemeId | null = useMemo(() => {
    if (filteredThemes.length === 0) return null
    if (filteredThemes.some((t) => t.id === highlightedId)) {
      return highlightedId
    }
    return filteredThemes[0].id
  }, [filteredThemes, highlightedId])

  const clearPreviewTimer = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current)
      previewTimerRef.current = null
    }
  }, [])

  // Previews only mutate CSS tokens on :root; never localStorage, Firestore, or PWA meta
  const applyPreview = useCallback((id: ThemeId) => {
    isPreviewingRef.current = id !== savedThemeRef.current
    applyThemeToDocument(id, { transition: true, updateMeta: false })
  }, [])

  const schedulePreview = useCallback(
    (id: ThemeId) => {
      clearPreviewTimer()
      previewTimerRef.current = window.setTimeout(() => {
        previewTimerRef.current = null
        applyPreview(id)
      }, PREVIEW_DELAY_MS)
    },
    [clearPreviewTimer, applyPreview],
  )

  const revertPreview = useCallback(
    (transition = true) => {
      clearPreviewTimer()
      if (isPreviewingRef.current) {
        isPreviewingRef.current = false
        applyThemeToDocument(savedThemeRef.current, {
          transition,
          updateMeta: false,
        })
      }
    },
    [clearPreviewTimer],
  )

  const handleCommit = useCallback(
    (id: ThemeId) => {
      clearPreviewTimer()
      committedRef.current = true
      isPreviewingRef.current = false
      triggerHaptic('tap')
      onCommit(id)
    },
    [clearPreviewTimer, onCommit],
  )

  const handleCancel = useCallback(() => {
    revertPreview(true)
    onCancel()
  }, [revertPreview, onCancel])

  // Autofocus search input on mount + clean revert on unexpected unmount
  useEffect(() => {
    inputRef.current?.focus()
    return () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current)
      }
      if (!committedRef.current && isPreviewingRef.current) {
        isPreviewingRef.current = false
        applyThemeToDocument(savedThemeRef.current, {
          transition: false,
          updateMeta: false,
        })
      }
    }
  }, [])

  // Revert preview if the browser tab loses focus while previewing
  useEffect(() => {
    const handleFocusLoss = () => {
      if (!committedRef.current && isPreviewingRef.current) {
        revertPreview(false)
      }
    }
    const handleVisibility = () => {
      if (document.hidden) handleFocusLoss()
    }
    window.addEventListener('blur', handleFocusLoss)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('blur', handleFocusLoss)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [revertPreview])

  // Auto-scroll highlighted option into view
  useEffect(() => {
    if (!effectiveHighlightedId) return
    optionRefs.current[effectiveHighlightedId]?.scrollIntoView({
      block: 'nearest',
    })
  }, [effectiveHighlightedId])

  const moveSelection = (delta: number) => {
    if (filteredThemes.length === 0) return
    const currentIdx = effectiveHighlightedId
      ? filteredThemes.findIndex((t) => t.id === effectiveHighlightedId)
      : -1
    const nextIdx =
      currentIdx === -1
        ? 0
        : (currentIdx + delta + filteredThemes.length) % filteredThemes.length
    const nextTheme = filteredThemes[nextIdx]
    setHighlightedId(nextTheme.id)
    schedulePreview(nextTheme.id)
  }

  const handleModalKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      handleCancel()
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      moveSelection(1)
      return
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault()
      moveSelection(-1)
      return
    }

    if (e.key === 'Home' && e.target !== inputRef.current) {
      e.preventDefault()
      if (filteredThemes.length > 0) {
        setHighlightedId(filteredThemes[0].id)
        schedulePreview(filteredThemes[0].id)
      }
      return
    }

    if (e.key === 'End' && e.target !== inputRef.current) {
      e.preventDefault()
      if (filteredThemes.length > 0) {
        const last = filteredThemes[filteredThemes.length - 1]
        setHighlightedId(last.id)
        schedulePreview(last.id)
      }
      return
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      if (effectiveHighlightedId) {
        handleCommit(effectiveHighlightedId)
      }
      return
    }

    // Focus trap inside modal
    if (e.key === 'Tab' && modalRef.current) {
      const focusables = modalRef.current.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
      return
    }

    // Typing any printable character anywhere in modal routes straight to search
    if (
      e.target !== inputRef.current &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      inputRef.current?.focus()
    }
  }

  const handleRowPointerEnter = (
    e: ReactPointerEvent<HTMLButtonElement>,
    id: ThemeId,
  ) => {
    if (e.pointerType !== 'mouse') return
    setHighlightedId(id)
    schedulePreview(id)
  }

  const handleRowClick = (
    e: ReactPointerEvent<HTMLButtonElement> | React.MouseEvent<HTMLButtonElement>,
    id: ThemeId,
  ) => {
    const pointerType =
      'nativeEvent' in e && 'pointerType' in e.nativeEvent
        ? (e.nativeEvent as PointerEvent).pointerType
        : 'mouse'

    // Touch: first tap previews, second tap on same row commits
    if (pointerType === 'touch' || pointerType === 'pen') {
      if (touchPreviewId === id) {
        handleCommit(id)
      } else {
        clearPreviewTimer()
        triggerHaptic('tap')
        setHighlightedId(id)
        setTouchPreviewId(id)
        applyPreview(id)
      }
      return
    }

    // Mouse / keyboard click: commit immediately
    handleCommit(id)
  }

  const renderRow = (entry: ThemeEntry) => {
    const isHighlighted = effectiveHighlightedId === entry.id
    const isSaved = activeTheme === entry.id
    return (
      <button
        key={entry.id}
        id={`theme-opt-${entry.id}`}
        ref={(el) => {
          optionRefs.current[entry.id] = el
        }}
        type="button"
        role="option"
        aria-selected={isHighlighted}
        tabIndex={-1}
        onPointerEnter={(e) => handleRowPointerEnter(e, entry.id)}
        onClick={(e) => handleRowClick(e, entry.id)}
        className={`w-full flex items-center justify-between gap-3 px-4 py-3 sm:py-2 min-h-[44px] sm:min-h-0 text-left transition-colors cursor-pointer outline-none ${
          isHighlighted
            ? 'bg-zinc-800/80 text-zinc-50'
            : 'text-zinc-400 hover:bg-zinc-800/50'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-4 flex items-center justify-center shrink-0">
            {isSaved && (
              <Check
                className="h-3.5 w-3.5 text-emerald-400 stroke-[2.75]"
                aria-label="Currently saved theme"
              />
            )}
          </span>
          <span
            className={`text-sm lowercase truncate ${
              isHighlighted ? 'font-medium text-zinc-50' : 'text-zinc-400'
            }`}
          >
            {entry.name}
          </span>
          {entry.id === 'auto' && (
            <span className="text-[11px] text-zinc-500 lowercase truncate">
              ({systemThemeName})
            </span>
          )}
        </div>

        <ThemeColorPill themeId={entry.id} />
      </button>
    )
  }

  const autoEntries = filteredThemes.filter((t) => t.group === 'auto')
  const darkEntries = filteredThemes.filter((t) => t.group === 'dark')
  const lightEntries = filteredThemes.filter((t) => t.group === 'light')
  const activeOptionId = effectiveHighlightedId
    ? `theme-opt-${effectiveHighlightedId}`
    : undefined

  return (
    <ModalPortal onBackdropClick={handleCancel} onKeyDown={handleModalKeyDown}>
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Theme palette"
        className="animate-sheet-in w-full sm:max-w-md h-[92dvh] sm:h-auto sm:max-h-[75dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>

        {/* Pinned Search Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-800 shrink-0">
          <Search
            className="h-4 w-4 text-zinc-500 shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Theme..."
            aria-label="Search themes"
            aria-controls="theme-palette-listbox"
            aria-activedescendant={activeOptionId}
            className="flex-1 min-w-0 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              aria-label="Clear search"
              className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close theme palette"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Theme List */}
        <div
          id="theme-palette-listbox"
          role="listbox"
          aria-label="Themes"
          className="flex-1 overflow-y-auto py-1.5"
        >
          {filteredThemes.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-zinc-500">
              no themes found
            </div>
          ) : isSearching ? (
            filteredThemes.map(renderRow)
          ) : (
            <>
              {autoEntries.map(renderRow)}

              {darkEntries.length > 0 && (
                <div className="mt-1">
                  <div className="px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 select-none">
                    dark
                  </div>
                  {darkEntries.map(renderRow)}
                </div>
              )}

              {lightEntries.length > 0 && (
                <div className="mt-1">
                  <div className="px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 select-none">
                    light
                  </div>
                  {lightEntries.map(renderRow)}
                </div>
              )}
            </>
          )}
        </div>

        {/* Mobile Pinned Apply / Cancel Bar */}
        <div className="sm:hidden border-t border-zinc-800 bg-zinc-950/80 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCancel}
            className="flex-1 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-sm font-medium text-zinc-300 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!effectiveHighlightedId}
            onClick={() => {
              if (effectiveHighlightedId) {
                handleCommit(effectiveHighlightedId)
              }
            }}
            className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition cursor-pointer disabled:opacity-50"
          >
            Apply
          </button>
        </div>
      </div>
    </ModalPortal>
  )
}

export function ThemePalette({
  activeTheme,
  onSelectTheme,
}: ThemePaletteProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  const currentEntry = getThemeEntry(activeTheme)
  const systemThemeName = getThemeEntry(getSystemPreferredTheme()).name

  const closeAndRestoreFocus = useCallback(() => {
    setOpen(false)
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus()
    })
  }, [])

  // Ctrl+K / Cmd+K opens the theme palette while on Settings
  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          triggerHaptic('tap')
          setOpen(true)
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="am-glow-btn am-glow-neutral w-full sm:w-auto inline-flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
      >
        <span className="inline-flex items-center gap-2.5 min-w-0">
          <ThemeColorPill themeId={activeTheme} />
          <span className="font-medium text-zinc-100 lowercase truncate">
            {currentEntry.name}
          </span>
          {activeTheme === 'auto' && (
            <span className="text-xs text-zinc-500 lowercase truncate">
              ({systemThemeName})
            </span>
          )}
        </span>

        <span className="inline-flex items-center gap-2 shrink-0">
          <kbd className="hidden lg:inline-block rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-mono text-zinc-500">
            Ctrl K
          </kbd>
          <ChevronDown className="h-4 w-4 text-zinc-400" />
        </span>
      </button>

      {open && (
        <ThemePaletteModal
          activeTheme={activeTheme}
          systemThemeName={systemThemeName}
          onCommit={(id) => {
            onSelectTheme(id)
            closeAndRestoreFocus()
          }}
          onCancel={closeAndRestoreFocus}
        />
      )}
    </>
  )
}
