import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  Download,
  Loader2,
  Mic,
  MicOff,
  Pencil,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type NewTransactionInput,
  type Transaction,
  type WalletType,
} from '../types'
import {
  addDaysToYMD,
  formatPeso,
  formatShortDate,
  getManilaToday,
} from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import {
  buildPersonalLedgerModel,
  parseNaturalQuickLog,
  type QuickLogType,
} from '../utils/naturalLanguage'
import { ModalPortal } from './ModalPortal'

interface SmartQuickLogModalProps {
  open: boolean
  autoStartVoice?: boolean
  transactions: Transaction[]
  onClose: () => void
  onQuickSave: (data: NewTransactionInput) => Promise<void>
  onEditDraft: (draft: NewTransactionInput) => void
}

const EXAMPLE_PHRASES = [
  '150 jollibee gcash',
  '85 angkas cash',
  '500 balon mama',
] as const

function SmartQuickLogForm({
  autoStartVoice = false,
  transactions,
  onClose,
  onQuickSave,
  onEditDraft,
}: Omit<SmartQuickLogModalProps, 'open'>) {
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [typeOverride, setTypeOverride] = useState<QuickLogType | null>(null)
  const [walletOverride, setWalletOverride] = useState<WalletType | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const autoStartedRef = useRef(false)

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: saving,
    handleEscape: true,
  })

  const today = getManilaToday()
  const yesterday = addDaysToYMD(today, -1)

  const personalModel = useMemo(
    () => buildPersonalLedgerModel(transactions),
    [transactions],
  )

  const parsed = useMemo(
    () => parseNaturalQuickLog(input, { today, model: personalModel }),
    [input, today, personalModel],
  )

  const effectiveType: QuickLogType = typeOverride ?? parsed.type
  const effectiveWallet: WalletType = walletOverride ?? parsed.wallet

  const effectiveCategory = useMemo(() => {
    if (effectiveType === parsed.type) return parsed.category
    if (effectiveType === 'income') {
      return (INCOME_CATEGORIES as readonly string[]).includes(parsed.category)
        ? parsed.category
        : INCOME_CATEGORIES[0]
    }
    return (EXPENSE_CATEGORIES as readonly string[]).includes(parsed.category)
      ? parsed.category
      : EXPENSE_CATEGORIES[0]
  }, [effectiveType, parsed.type, parsed.category])

  const handleVoiceTranscript = useCallback((text: string) => {
    setInput(text)
    setTypeOverride(null)
    setWalletOverride(null)
  }, [])

  const speech = useSpeechRecognition({
    lang: 'en-PH',
    onTranscript: handleVoiceTranscript,
  })

  useEffect(() => {
    if (autoStartedRef.current) return
    autoStartedRef.current = true
    if (autoStartVoice && speech.supported) {
      const timer = window.setTimeout(() => {
        speech.start()
      }, 120)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 80)
    return () => window.clearTimeout(timer)
  }, [autoStartVoice, speech])

  const hasText = input.trim().length > 0
  const canLog = Boolean(parsed.amount && parsed.amount > 0) && !saving

  const buildDraft = (): NewTransactionInput | null => {
    if (!parsed.amount || parsed.amount <= 0) return null
    return {
      type: effectiveType,
      amount: parsed.amount,
      category: effectiveCategory,
      wallet: effectiveWallet,
      date: parsed.date,
      note: parsed.note,
      source: 'manual',
    }
  }

  const handleLog = async (e?: FormEvent) => {
    if (e) e.preventDefault()
    const draft = buildDraft()
    if (!draft || saving) return

    setSaving(true)
    try {
      if (speech.listening) speech.stop()
      await onQuickSave(draft)
      triggerHaptic('success')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const handleOpenEdit = () => {
    const draft = buildDraft()
    if (!draft) return
    if (speech.listening) speech.stop()
    onEditDraft(draft)
  }

  const dateLabel =
    parsed.date === today
      ? 'Today'
      : parsed.date === yesterday
        ? 'Yesterday'
        : formatShortDate(parsed.date)

  const isExpense = effectiveType === 'expense'

  return (
    <ModalPortal
      onBackdropClick={() => {
        if (!saving) {
          if (speech.listening) speech.stop()
          onClose()
        }
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Smart Voice and Text Quick Log"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-800/90 bg-zinc-950 shadow-2xl overflow-hidden"
      >
        {/* Drag Handle (Mobile) */}
        <div
          {...dragHandleProps}
          className="sm:hidden flex justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
        >
          <span className="h-1 w-10 rounded-full bg-zinc-700/80" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 pt-3 pb-2.5 border-b border-zinc-800/75">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 leading-tight">
                Smart Quick Log
              </h2>
              <p className="text-[11px] text-zinc-500">
                Speak or type in Taglish &amp; English
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (speech.listening) speech.stop()
              onClose()
            }}
            aria-label="Close Smart Quick Log"
            className="h-8 w-8 rounded-xl border border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            void handleLog(e)
          }}
          className="p-4 sm:p-5 space-y-4"
        >
          {/* Voice + Text Input Box */}
          <div
            className={`am-well flex items-center gap-2 px-3 py-2.5 transition-all ${
              speech.listening
                ? 'border-rose-500/60 ring-1 ring-rose-500/30'
                : 'focus-within:border-emerald-500/50 focus-within:ring-1 focus-within:ring-emerald-500/20'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                setTypeOverride(null)
                setWalletOverride(null)
              }}
              placeholder={
                speech.transcribing
                  ? 'Transcribing locally on device…'
                  : speech.listening
                    ? speech.activeEngine === 'offline'
                      ? `Recording (${speech.recordingSeconds}s)… tap mic to stop`
                      : 'Listening… say "150 Jollibee GCash"'
                    : 'e.g. "150 jollibee gcash" or "500 baon"'
              }
              aria-label="Smart quick log phrase"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />

            {hasText && (
              <button
                type="button"
                onClick={() => {
                  setInput('')
                  setTypeOverride(null)
                  setWalletOverride(null)
                  inputRef.current?.focus()
                }}
                aria-label="Clear input"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {speech.supported && (
              <button
                type="button"
                disabled={speech.transcribing}
                onClick={() => {
                  triggerHaptic('tap')
                  speech.toggle()
                }}
                aria-label={
                  speech.transcribing
                    ? 'Transcribing voice locally'
                    : speech.listening
                      ? 'Stop voice input'
                      : 'Start voice input'
                }
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer disabled:opacity-60 ${
                  speech.transcribing
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : speech.listening
                      ? 'border-rose-500/60 bg-rose-500/20 text-rose-200 animate-pulse'
                      : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
                }`}
              >
                {speech.transcribing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : speech.listening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          {/* Offline On-Device Voice (Whisper Tiny) Status & Controls */}
          {speech.micCaptureSupported && (
            <div className="flex flex-col gap-1.5 -mt-1.5">
              {speech.offlineModelState === 'downloading' ? (
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                      <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                      Downloading Offline Voice (Whisper Tiny)…
                    </span>
                    <span className="font-semibold text-emerald-400 tabular-nums">
                      {speech.downloadProgress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${speech.downloadProgress}%` }}
                    />
                  </div>
                </div>
              ) : speech.offlineModelState === 'ready' ? (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="inline-flex items-center rounded-lg border border-zinc-800/80 bg-zinc-900/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap')
                        speech.setVoiceMode('auto')
                      }}
                      className={`px-2 py-0.5 rounded-md font-medium transition cursor-pointer ${
                        speech.voiceMode === 'auto'
                          ? 'bg-zinc-800 text-zinc-100'
                          : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap')
                        speech.setVoiceMode('offline')
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium transition cursor-pointer ${
                        speech.voiceMode === 'offline'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      <WifiOff className="h-2.5 w-2.5" />
                      Always Offline
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-zinc-500">
                      {speech.activeEngine === 'offline'
                        ? 'On-device ready'
                        : 'Online · offline backup'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap')
                        void speech.clearOfflineModel()
                      }}
                      title="Delete cached ~40 MB offline voice model"
                      aria-label="Delete offline voice cache"
                      className="p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/70 bg-zinc-900/45 px-3 py-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0 truncate">
                    <WifiOff className="h-3 w-3 text-zinc-500 shrink-0" />
                    <span className="truncate">
                      Offline voice (Whisper Tiny · ~40 MB)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      void speech.downloadOfflineModel()
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition cursor-pointer shrink-0"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </button>
                </div>
              )}
            </div>
          )}

          {speech.error && (
            <p className="text-xs text-rose-300 -mt-2">{speech.error}</p>
          )}

          {/* Live Parsed Preview OR Example Chips */}
          {hasText ? (
            parsed.amount && parsed.amount > 0 ? (
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/55 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      setTypeOverride(isExpense ? 'income' : 'expense')
                    }}
                    title="Tap to switch between Expense and Income"
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-sm font-bold tabular-nums transition cursor-pointer ${
                      isExpense
                        ? 'border-rose-500/35 bg-rose-500/14 text-rose-200 hover:bg-rose-500/22'
                        : 'border-emerald-500/35 bg-emerald-500/14 text-emerald-200 hover:bg-emerald-500/22'
                    }`}
                  >
                    {isExpense ? (
                      <ArrowUpRight className="h-4 w-4 text-rose-400" />
                    ) : (
                      <ArrowDownLeft className="h-4 w-4 text-emerald-400" />
                    )}
                    <span>
                      {isExpense ? '−' : '+'}
                      {formatPeso(parsed.amount)}
                    </span>
                  </button>

                  {parsed.note && (
                    <span className="truncate text-xs font-medium text-zinc-300">
                      &ldquo;{parsed.note}&rdquo;
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    title={
                      parsed.learnedFromHistory
                        ? 'Auto-picked from your past ledger notes'
                        : 'Auto-detected category'
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1 text-xs font-medium text-zinc-200"
                  >
                    <Tag className="h-3 w-3 text-zinc-400" />
                    <span>{effectiveCategory}</span>
                    {parsed.learnedFromHistory && (
                      <Sparkles
                        className="h-2.5 w-2.5 text-emerald-400"
                        aria-label="Learned from history"
                      />
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      setWalletOverride(
                        effectiveWallet === 'cash' ? 'ewallet' : 'cash',
                      )
                    }}
                    title="Tap to switch between Cash and E-Wallet"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/70 hover:border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-300 transition cursor-pointer"
                  >
                    <Wallet className="h-3 w-3 text-zinc-400" />
                    <span>
                      {effectiveWallet === 'ewallet' ? 'E-Wallet' : 'Cash'}
                    </span>
                  </button>

                  <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800/80 bg-zinc-950/50 px-2.5 py-1 text-xs text-zinc-400">
                    <Calendar className="h-3 w-3" />
                    <span>{dateLabel}</span>
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-400 px-1">
                Add an amount (e.g.{' '}
                <span className="text-zinc-200 font-medium">150</span> or{' '}
                <span className="text-zinc-200 font-medium">1.5k</span>) to log.
              </p>
            )
          ) : (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-zinc-500">
                Try saying or tapping:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_PHRASES.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap')
                      setInput(phrase)
                      setTypeOverride(null)
                      setWalletOverride(null)
                    }}
                    className="rounded-lg border border-dashed border-zinc-800 bg-zinc-900/50 hover:border-zinc-700 hover:text-zinc-200 px-2.5 py-1 text-xs text-zinc-400 transition cursor-pointer"
                  >
                    {phrase}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Action Row */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleOpenEdit}
              disabled={!canLog}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3.5 py-2.5 text-xs font-semibold text-zinc-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="submit"
              disabled={!canLog}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold active:scale-[0.98] transition cursor-pointer disabled:bg-zinc-800/90 disabled:text-zinc-500 disabled:border disabled:border-zinc-700/60 disabled:cursor-not-allowed ${
                isExpense
                  ? 'bg-rose-500 hover:bg-rose-400 text-zinc-950'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
              }`}
            >
              <Check className="h-4 w-4" />
              {saving
                ? 'Logging…'
                : isExpense
                  ? 'Log Expense'
                  : 'Log Income'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  )
}

export function SmartQuickLogModal(props: SmartQuickLogModalProps) {
  if (!props.open) return null
  return (
    <SmartQuickLogForm
      key={props.autoStartVoice ? 'voice' : 'text'}
      autoStartVoice={props.autoStartVoice}
      transactions={props.transactions}
      onClose={props.onClose}
      onQuickSave={props.onQuickSave}
      onEditDraft={props.onEditDraft}
    />
  )
}
