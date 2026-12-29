import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  Globe,
  HandCoins,
  KeyRound,
  Loader2,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Wallet,
  WifiOff,
  Zap,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import type { Loan, Subscription, Transaction } from '../types'
import {
  describeAiAction,
  extractAiActionsFromReply,
  type AiAction,
} from '../utils/aiActions'
import {
  buildFullAppGeminiSystemPrompt,
  buildScopedFinanceQuery,
  findUngroundedPesoAmounts,
  type VerifiedFactItem,
} from '../utils/aiFinanceContext'
import {
  loadVaultAiKeys,
  readByokGeminiKey,
  saveByokGeminiKey,
  subscribeAiKeyVault,
} from '../utils/aiKeyVault'
import { formatPeso, getManilaToday } from '../utils/format'
import {
  CLOUD_GEMINI_MODELS,
  DEFAULT_CLOUD_MODEL,
  getCloudGeminiModelSpec,
  hasManagedGeminiKey,
  isCloudGeminiModelId,
  isGeminiConfigured,
  streamGeminiChat,
  type CloudGeminiModelId,
} from '../utils/geminiClient'
import { triggerHaptic } from '../utils/haptics'
import { calculateLoansSummary, type WalletBalances } from '../utils/ledger'
import {
  getCurrentMonthKey,
  getSubscriptionOccurrencesForMonth,
  summarizeOccurrences,
} from '../utils/subscriptions'
import {
  abortLocalLlmGeneration,
  checkLlmModelCached,
  clearLocalLlmCache,
  detectBrowserWebGpu,
  disposeLocalLlmWorker,
  downloadLocalLlmModel,
  getLlmModelSpec,
  isLocalLlmTier,
  LOCAL_LLM_MODELS,
  readSavedLlmTier,
  saveLlmTier,
  streamLocalLlmChat,
  type LocalLlmTier,
} from '../utils/localLlmClient'
import {
  getOpenRouterModelSpec,
  hasEnvOpenRouterKey,
  isOpenRouterConfigured,
  isOpenRouterModelId,
  OPENROUTER_MODELS,
  readByokOpenRouterKey,
  saveOpenRouterApiKey,
  streamOpenRouterChat,
  type OpenRouterModelId,
} from '../utils/openRouterClient'
import { ModalPortal } from './ModalPortal'

interface LocalAiModalProps {
  open: boolean
  displayName?: string
  walletBalances: WalletBalances
  transactions: Transaction[]
  subscriptions: Subscription[]
  loans: Loan[]
  origin?: { x: number; y: number } | null
  onExecuteAction?: (action: AiAction) => Promise<void>
  onClose: () => void
}

type AiModelChoice = CloudGeminiModelId | OpenRouterModelId | LocalLlmTier

const MODEL_CHOICE_STORAGE_KEY = 'am_ai_model_choice_v2'

function isOnlineModel(
  choice: AiModelChoice,
): choice is CloudGeminiModelId | OpenRouterModelId {
  return isCloudGeminiModelId(choice) || isOpenRouterModelId(choice)
}

function readInitialModelChoice(): AiModelChoice {
  const geminiReady = isGeminiConfigured()
  try {
    const raw = localStorage.getItem(MODEL_CHOICE_STORAGE_KEY)
    if (isCloudGeminiModelId(raw)) {
      return geminiReady ? raw : readSavedLlmTier()
    }
    if (isOpenRouterModelId(raw)) {
      return isOpenRouterConfigured()
        ? raw
        : geminiReady
          ? DEFAULT_CLOUD_MODEL
          : readSavedLlmTier()
    }
    if (isLocalLlmTier(raw)) {
      return raw
    }
  } catch {
    // ignore storage errors
  }
  return geminiReady ? DEFAULT_CLOUD_MODEL : readSavedLlmTier()
}

function saveModelChoice(choice: AiModelChoice): void {
  try {
    localStorage.setItem(MODEL_CHOICE_STORAGE_KEY, choice)
    if (isLocalLlmTier(choice)) {
      saveLlmTier(choice)
    }
  } catch {
    // ignore storage errors
  }
}

type ActionCardStatus = 'pending' | 'applying' | 'applied' | 'dismissed' | 'error'

interface ProposedActionItem {
  key: string
  action: AiAction
  status: ActionCardStatus
  error?: string
}

interface ChatEntry {
  id: number
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
  facts?: VerifiedFactItem[]
  ungroundedAmounts?: string[]
  proposedActions?: ProposedActionItem[]
  hasPendingActionsBlock?: boolean
}

const STARTER_CARDS = [
  {
    prompt: 'Can I afford a ₱500 purchase right now?',
    icon: Wallet,
    tone: 'am-glow-emerald',
  },
  {
    prompt: 'Audit my entries this month for errors',
    icon: ShieldCheck,
    tone: 'am-glow-sky',
  },
  {
    prompt: 'What dues are coming up next?',
    icon: CalendarClock,
    tone: 'am-glow-amber',
  },
  {
    prompt: 'Who still owes me money?',
    icon: HandCoins,
    tone: 'am-glow-rose',
  },
] as const

function renderInlineMarkdown(text: string): ReactNode[] {
  const normalized =
    (text.match(/\*\*/g)?.length ?? 0) % 2 === 1
      ? text.replace(/\*\*([^*]*)$/, '$1')
      : text

  const nodes: ReactNode[] = []
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(normalized.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-zinc-50">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic text-zinc-300">
          {token.slice(1, -1)}
        </em>,
      )
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-zinc-800/90 px-1 py-0.5 text-[11px] font-mono text-emerald-300"
        >
          {token.slice(1, -1)}
        </code>,
      )
    }
    lastIndex = tokenRegex.lastIndex
  }

  if (lastIndex < normalized.length) {
    nodes.push(normalized.slice(lastIndex))
  }
  return nodes
}

function AssistantMarkdown({
  content,
  streaming,
}: {
  content: string
  streaming?: boolean
}) {
  const lines = content.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let listItems: string[] = []
  let listType: 'ul' | 'ol' | null = null
  let blockKey = 0

  const flushList = () => {
    if (listItems.length === 0 || !listType) return
    const items = listItems
    const kind = listType
    listItems = []
    listType = null
    if (kind === 'ul') {
      blocks.push(
        <ul
          key={`b-${blockKey++}`}
          className="list-disc pl-4 space-y-1 marker:text-emerald-400"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      )
    } else {
      blocks.push(
        <ol
          key={`b-${blockKey++}`}
          className="list-decimal pl-4 space-y-1 marker:text-emerald-400"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>,
      )
    }
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      flushList()
      continue
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/)
    if (bulletMatch) {
      if (listType === 'ol') flushList()
      listType = 'ul'
      listItems.push(bulletMatch[1])
      continue
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/)
    if (orderedMatch) {
      if (listType === 'ul') flushList()
      listType = 'ol'
      listItems.push(orderedMatch[1])
      continue
    }

    flushList()
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/)
    if (headingMatch) {
      blocks.push(
        <p key={`b-${blockKey++}`} className="font-semibold text-zinc-50">
          {renderInlineMarkdown(headingMatch[1])}
        </p>,
      )
    } else {
      blocks.push(
        <p key={`b-${blockKey++}`}>{renderInlineMarkdown(trimmed)}</p>,
      )
    }
  }
  flushList()

  return (
    <div className="space-y-2">
      {blocks}
      {streaming && (
        <span className="inline-block h-3 w-1.5 align-middle bg-emerald-400 animate-pulse" />
      )}
    </div>
  )
}

function createEmptyCacheMap(): Record<LocalLlmTier, boolean> {
  return {
    'qwen3-0.6b': false,
    'gemma3-1b': false,
    'llama3.2-1b': false,
    'qwen3-1.7b': false,
    'smollm3-3b': false,
    'qwen3-4b': false,
  }
}

function LocalAiAssistantSheet({
  origin,
  displayName,
  walletBalances,
  transactions,
  subscriptions,
  loans,
  onExecuteAction,
  onClose,
}: Omit<LocalAiModalProps, 'open'>) {
  const [, setVaultTick] = useState(0)
  const geminiAvailable = isGeminiConfigured()
  const geminiManaged = hasManagedGeminiKey()
  const openRouterBakedIn = hasEnvOpenRouterKey()
  const [selectedModel, setSelectedModel] = useState<AiModelChoice>(
    readInitialModelChoice,
  )
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [cachedByTier, setCachedByTier] =
    useState<Record<LocalLlmTier, boolean>>(createEmptyCacheMap)
  const [checkingCache, setCheckingCache] = useState(true)
  const [hasWebGpu, setHasWebGpu] = useState<boolean | null>(null)

  const [modelPopoverOpen, setModelPopoverOpen] = useState(false)
  const [popoverPage, setPopoverPage] = useState<'main' | 'openrouter' | 'offline'>(
    'main',
  )
  const [byokGeminiInput, setByokGeminiInput] = useState(readByokGeminiKey)
  const [openRouterKeyInput, setOpenRouterKeyInput] = useState(
    readByokOpenRouterKey,
  )
  const openRouterKeySaved = isOpenRouterConfigured()

  const [downloadingTier, setDownloadingTier] = useState<LocalLlmTier | null>(
    null,
  )
  const [downloadProgress, setDownloadProgress] = useState(0)
  const [downloadPhase, setDownloadPhase] = useState<
    'downloading' | 'initializing'
  >('downloading')

  const [messages, setMessages] = useState<ChatEntry[]>([])
  const [input, setInput] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null)

  const livePulse = useMemo(() => {
    const today = getManilaToday()
    const monthKey = getCurrentMonthKey(today)
    const occs = getSubscriptionOccurrencesForMonth(
      subscriptions,
      monthKey,
      today,
    )
    const duesRemaining = summarizeOccurrences(occs).remaining
    const lentOutstanding = calculateLoansSummary(loans).totalOutstanding
    return {
      balance: walletBalances.total,
      duesRemaining,
      lentOutstanding,
    }
  }, [walletBalances.total, subscriptions, loans])

  const handleCopyReply = async (msgId: number, text: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(text)
      triggerHaptic('tap')
      setCopiedMsgId(msgId)
      window.setTimeout(() => {
        setCopiedMsgId((curr) => (curr === msgId ? null : curr))
      }, 1800)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const seqRef = useRef(0)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const unmountedRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const voiceBaseInputRef = useRef('')

  const speech = useSpeechRecognition({
    lang: 'en-PH',
    onTranscript: (text, isFinal) => {
      const base = voiceBaseInputRef.current.trim()
      const spoken = text.trim()
      const combined = base && spoken ? `${base} ${spoken}` : base || spoken
      setInput(combined)
      if (isFinal) {
        voiceBaseInputRef.current = combined
        window.setTimeout(() => inputRef.current?.focus(), 40)
      }
    },
  })

  const handleToggleVoice = () => {
    if (generating || speech.transcribing) return
    triggerHaptic('tap')
    if (!speech.listening) {
      voiceBaseInputRef.current = input.trim()
    }
    speech.toggle()
  }

  const stopActiveGeneration = useCallback(() => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    abortLocalLlmGeneration()
  }, [])

  const [morphPhase, setMorphPhase] = useState<'entering' | 'open' | 'closing'>(
    'entering',
  )
  const closingRef = useRef(false)
  const closeTimerRef = useRef<number | null>(null)

  const morphDelta = useMemo(() => {
    if (typeof window === 'undefined') return { dx: 0, dy: 0 }
    const vw = window.innerWidth
    const vh = window.innerHeight
    const targetX = vw / 2
    const targetY = vw >= 640 ? vh / 2 : vh * 0.62
    const ox = origin?.x ?? vw - 44
    const oy = origin?.y ?? vh - 48
    return {
      dx: Math.round(ox - targetX),
      dy: Math.round(oy - targetY),
    }
  }, [origin])

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) {
      const id = window.requestAnimationFrame(() => setMorphPhase('open'))
      return () => window.cancelAnimationFrame(id)
    }
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setMorphPhase('open')
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      if (raf2) window.cancelAnimationFrame(raf2)
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
    }
  }, [])

  const handleSafeClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    if (speech.listening) {
      speech.stop()
    }
    if (generating) {
      stopActiveGeneration()
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) {
      onClose()
      return
    }
    setMorphPhase('closing')
    closeTimerRef.current = window.setTimeout(() => {
      onClose()
    }, 220)
  }, [generating, onClose, speech, stopActiveGeneration])

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose: handleSafeClose,
    disabled: downloadingTier !== null,
    handleEscape: true,
  })

  useEffect(() => {
    const unsub = subscribeAiKeyVault(() => {
      setVaultTick((t) => t + 1)
      setSelectedModel((curr) => {
        // Once the authenticated vault unlocks for Fritz/girlfriend, auto-upgrade
        // to the default cloud model if no offline model was actively chosen/cached.
        if (isLocalLlmTier(curr) && !cachedByTier[curr] && isGeminiConfigured()) {
          return DEFAULT_CLOUD_MODEL
        }
        return curr
      })
    })
    void loadVaultAiKeys()
    return unsub
  }, [cachedByTier])

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const refreshCacheStatus = useCallback(async () => {
    const [results, gpu] = await Promise.all([
      Promise.all(
        LOCAL_LLM_MODELS.map(async (m) => [
          m.id,
          await checkLlmModelCached(m.id),
        ] as const),
      ),
      detectBrowserWebGpu(),
    ])
    if (unmountedRef.current) return
    const nextMap = createEmptyCacheMap()
    for (const [id, cached] of results) {
      nextMap[id] = cached
    }
    setCachedByTier(nextMap)
    setHasWebGpu(gpu)
    setCheckingCache(false)

    // If a local model is selected but not cached, switch to the first cached local model if any
    setSelectedModel((curr) => {
      if (!isLocalLlmTier(curr)) return curr
      if (nextMap[curr]) return curr
      const firstReady = LOCAL_LLM_MODELS.find((m) => nextMap[m.id])?.id
      if (firstReady) {
        saveModelChoice(firstReady)
        return firstReady
      }
      return curr
    })
  }, [])

  useEffect(() => {
    unmountedRef.current = false
    void refreshCacheStatus()
    return () => {
      unmountedRef.current = true
      abortControllerRef.current?.abort()
      abortControllerRef.current = null
      disposeLocalLlmWorker()
    }
  }, [refreshCacheStatus])

  useEffect(() => {
    const el = scrollRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages])

  useEffect(() => {
    if (!modelPopoverOpen) return
    const handleOutsideClick = (e: MouseEvent) => {
      if (downloadingTier) return
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setModelPopoverOpen(false)
        setPopoverPage('main')
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !downloadingTier) {
        e.stopPropagation()
        setModelPopoverOpen(false)
        setPopoverPage('main')
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [modelPopoverOpen, downloadingTier])

  const cachedOfflineFallback: LocalLlmTier | null =
    LOCAL_LLM_MODELS.find((m) => cachedByTier[m.id])?.id ?? null

  const isAutoOfflineFallback =
    isOnlineModel(selectedModel) && !isOnline && cachedOfflineFallback !== null
  const effectiveModel: AiModelChoice = isAutoOfflineFallback
    ? cachedOfflineFallback
    : selectedModel

  const usingOnline = isOnlineModel(effectiveModel)
  const isSelectedReady = isCloudGeminiModelId(effectiveModel)
    ? geminiAvailable
    : isOpenRouterModelId(effectiveModel)
      ? openRouterKeySaved
      : cachedByTier[effectiveModel]

  const activePillShortLabel = isCloudGeminiModelId(effectiveModel)
    ? getCloudGeminiModelSpec(effectiveModel).name
    : isOpenRouterModelId(effectiveModel)
      ? getOpenRouterModelSpec(effectiveModel).name
      : getLlmModelSpec(effectiveModel).shortName

  const cachedOfflineCount = LOCAL_LLM_MODELS.filter(
    (m) => cachedByTier[m.id],
  ).length

  const handleSelectModel = (choice: AiModelChoice) => {
    triggerHaptic('tap')
    setError(null)
    setSelectedModel(choice)
    saveModelChoice(choice)
    setModelPopoverOpen(false)
    setPopoverPage('main')
    window.setTimeout(() => inputRef.current?.focus(), 80)
  }

  const openOfflineModelsMenu = () => {
    triggerHaptic('tap')
    setPopoverPage('offline')
    setModelPopoverOpen(true)
  }

  const handleSaveOpenRouterKey = () => {
    triggerHaptic('tap')
    saveOpenRouterApiKey(openRouterKeyInput)
    setVaultTick((t) => t + 1)
  }

  const handleSaveByokGeminiKey = () => {
    triggerHaptic('tap')
    saveByokGeminiKey(byokGeminiInput)
    if (byokGeminiInput.trim()) {
      setSelectedModel(DEFAULT_CLOUD_MODEL)
      saveModelChoice(DEFAULT_CLOUD_MODEL)
    }
  }

  const handleDownloadModel = async (tier: LocalLlmTier) => {
    if (downloadingTier) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('Connect to the internet once to download this offline model.')
      return
    }

    triggerHaptic('tap')
    setError(null)
    setDownloadingTier(tier)
    setDownloadProgress(1)
    setDownloadPhase('downloading')

    try {
      await downloadLocalLlmModel(tier, (pct, phase) => {
        if (!unmountedRef.current) {
          setDownloadPhase(phase)
          setDownloadProgress((prev) => Math.max(prev, Math.min(99, pct)))
        }
      })
      if (unmountedRef.current) return
      setCachedByTier((prev) => ({ ...prev, [tier]: true }))
      setSelectedModel(tier)
      saveModelChoice(tier)
      setModelPopoverOpen(false)
      setPopoverPage('main')
      triggerHaptic('success')
      window.setTimeout(() => inputRef.current?.focus(), 80)
    } catch (err) {
      if (!unmountedRef.current) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to download offline model.',
        )
      }
    } finally {
      if (!unmountedRef.current) {
        setDownloadingTier(null)
        setDownloadProgress(0)
        setDownloadPhase('downloading')
      }
    }
  }

  const handleDeleteModel = async (tier: LocalLlmTier) => {
    if (downloadingTier || generating) return
    triggerHaptic('delete')
    setError(null)
    await clearLocalLlmCache(tier)
    if (unmountedRef.current) return
    setCachedByTier((prev) => {
      const next = { ...prev, [tier]: false }
      if (selectedModel === tier) {
        const nextLocal = LOCAL_LLM_MODELS.find((m) => next[m.id])?.id
        const fallback: AiModelChoice = geminiAvailable
          ? DEFAULT_CLOUD_MODEL
          : (nextLocal ?? 'qwen3-0.6b')
        setSelectedModel(fallback)
        saveModelChoice(fallback)
      }
      return next
    })
  }

  const sendQuestion = async (rawText: string) => {
    if (speech.listening) {
      speech.stop()
    }
    const trimmed = rawText.trim()
    if (!trimmed || generating || !isSelectedReady) return

    if (usingOnline && !isOnline) {
      setError(
        cachedOfflineFallback
          ? 'You are offline. Switch to your downloaded offline model below.'
          : 'You are offline. Connect to Wi-Fi/data or download an offline model.',
      )
      return
    }

    triggerHaptic('tap')
    setError(null)
    setInput('')

    const financeCtx = {
      walletBalances,
      transactions,
      subscriptions,
      loans,
      displayName,
    }
    const scoped = buildScopedFinanceQuery(trimmed, financeCtx)

    const userMsg: ChatEntry = {
      id: ++seqRef.current,
      role: 'user',
      content: trimmed,
    }
    const assistantId = ++seqRef.current
    const assistantPlaceholder: ChatEntry = {
      id: assistantId,
      role: 'assistant',
      content: '',
      streaming: true,
      facts: scoped.facts,
    }

    const recentHistory = messages
      .filter((m) => !m.streaming && m.content.trim().length > 0)
      .slice(usingOnline ? -8 : -4)
      .map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder])
    setGenerating(true)

    try {
      if (isCloudGeminiModelId(effectiveModel) || isOpenRouterModelId(effectiveModel)) {
        const controller = new AbortController()
        abortControllerRef.current = controller
        const systemPrompt = buildFullAppGeminiSystemPrompt(financeCtx)
        let rawBuffer = ''

        const handleOnlineToken = (token: string) => {
          if (unmountedRef.current) return
          rawBuffer += token
          const parsed = extractAiActionsFromReply(rawBuffer)
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: parsed.displayText,
                    hasPendingActionsBlock: parsed.hasPendingActionsBlock,
                  }
                : m,
            ),
          )
        }

        const result = isCloudGeminiModelId(effectiveModel)
          ? await streamGeminiChat({
              modelId: effectiveModel,
              systemPrompt,
              messages: [...recentHistory, { role: 'user', content: trimmed }],
              signal: controller.signal,
              onToken: handleOnlineToken,
            })
          : await streamOpenRouterChat({
              modelId: effectiveModel,
              systemPrompt,
              messages: [...recentHistory, { role: 'user', content: trimmed }],
              signal: controller.signal,
              onToken: handleOnlineToken,
            })

        if (unmountedRef.current) return
        const finalRaw = rawBuffer || result.text
        const parsedFinal = extractAiActionsFromReply(finalRaw)
        const proposedActions: ProposedActionItem[] | undefined =
          parsedFinal.actions.length > 0
            ? parsedFinal.actions.map((action, idx) => ({
                key: `${assistantId}-${idx}`,
                action,
                status: 'pending',
              }))
            : undefined

        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantId) return m
            const finalContent =
              parsedFinal.displayText ||
              (proposedActions
                ? 'Ready to apply the action(s) below:'
                : result.aborted
                  ? 'Stopped.'
                  : 'No response generated.')
            return {
              ...m,
              content: finalContent,
              streaming: false,
              hasPendingActionsBlock: false,
              proposedActions,
            }
          }),
        )
      } else {
        const result = await streamLocalLlmChat({
          tier: effectiveModel,
          messages: [
            { role: 'system', content: scoped.systemPrompt },
            ...recentHistory,
            { role: 'user', content: trimmed },
          ],
          onToken: (token) => {
            if (unmountedRef.current) return
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + token }
                  : m,
              ),
            )
          },
        })

        if (unmountedRef.current) return
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantId) return m
            const finalContent =
              m.content.trim() ||
              result.text ||
              (result.aborted ? 'Stopped.' : 'No response generated.')
            const ungrounded = findUngroundedPesoAmounts(
              finalContent,
              scoped.allowedNumbers,
            )
            return {
              ...m,
              content: finalContent,
              streaming: false,
              ungroundedAmounts: ungrounded.length > 0 ? ungrounded : undefined,
            }
          }),
        )
      }
    } catch (err) {
      if (unmountedRef.current) return
      const errMsg =
        err instanceof Error ? err.message : 'AI generation failed.'
      setError(errMsg)
      setMessages((prev) => prev.filter((m) => m.id !== assistantId))
    } finally {
      abortControllerRef.current = null
      if (!unmountedRef.current) {
        setGenerating(false)
      }
    }
  }

  const handleApplyAction = async (msgId: number, actionKey: string) => {
    if (!onExecuteAction) return
    const targetMsg = messages.find((m) => m.id === msgId)
    const targetItem = targetMsg?.proposedActions?.find(
      (a) => a.key === actionKey,
    )
    if (
      !targetItem ||
      targetItem.status === 'applying' ||
      targetItem.status === 'applied'
    ) {
      return
    }

    triggerHaptic('tap')
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              proposedActions: m.proposedActions?.map((a) =>
                a.key === actionKey
                  ? { ...a, status: 'applying', error: undefined }
                  : a,
              ),
            }
          : m,
      ),
    )

    try {
      await onExecuteAction(targetItem.action)
      if (unmountedRef.current) return
      triggerHaptic('success')
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposedActions: m.proposedActions?.map((a) =>
                  a.key === actionKey ? { ...a, status: 'applied' } : a,
                ),
              }
            : m,
        ),
      )
    } catch (err) {
      if (unmountedRef.current) return
      const errMsg =
        err instanceof Error ? err.message : 'Failed to apply action.'
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                proposedActions: m.proposedActions?.map((a) =>
                  a.key === actionKey
                    ? { ...a, status: 'error', error: errMsg }
                    : a,
                ),
              }
            : m,
        ),
      )
    }
  }

  const handleDismissAction = (msgId: number, actionKey: string) => {
    triggerHaptic('tap')
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              proposedActions: m.proposedActions?.map((a) =>
                a.key === actionKey ? { ...a, status: 'dismissed' } : a,
              ),
            }
          : m,
      ),
    )
  }

  const handleApplyAllActions = async (msgId: number) => {
    const targetMsg = messages.find((m) => m.id === msgId)
    const pending =
      targetMsg?.proposedActions?.filter(
        (a) => a.status === 'pending' || a.status === 'error',
      ) ?? []
    for (const item of pending) {
      await handleApplyAction(msgId, item.key)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void sendQuestion(input)
  }

  return (
    <ModalPortal
      onBackdropClick={() => {
        if (!downloadingTier) {
          handleSafeClose()
        }
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="FritzGPT"
        onClick={(e) => e.stopPropagation()}
        style={
          morphPhase === 'open'
            ? {
                transform: 'translate3d(0px, 0px, 0px) scale(1)',
                opacity: 1,
                transition:
                  'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
                willChange: 'transform, opacity',
              }
            : {
                transform: `translate3d(${morphDelta.dx}px, ${morphDelta.dy}px, 0px) scale(0.08)`,
                opacity: 0,
                transition:
                  morphPhase === 'closing'
                    ? 'transform 220ms cubic-bezier(0.4, 0, 0.2, 1), opacity 180ms ease-in'
                    : 'none',
                willChange: 'transform, opacity',
              }
        }
        className="w-full sm:max-w-xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-zinc-800/90 bg-zinc-950 shadow-2xl shadow-black/80 overflow-hidden"
      >
        {/* Drag Handle (Mobile) */}
        <div
          {...dragHandleProps}
          className="sm:hidden shrink-0 flex justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
        >
          <span className="h-1 w-10 rounded-full bg-zinc-700/80" />
        </div>

        {/* Obsidian-Glow Minimal Header: Sparkles + FritzGPT + Status Dot */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 pt-3 pb-2.5 border-b border-zinc-800/75 bg-[linear-gradient(180deg,rgba(16,185,129,0.06)_0%,transparent_100%)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="am-glow-btn am-glow-emerald flex h-8 w-8 shrink-0 items-center justify-center rounded-xl pointer-events-none">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100 leading-tight truncate">
                FritzGPT
              </h2>
              <span
                title={usingOnline ? (isOnline ? 'Online' : 'Offline') : 'Offline model'}
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  usingOnline && !isOnline ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  triggerHaptic('tap')
                  setMessages([])
                }}
                title="New chat"
                aria-label="New chat"
                className="am-glow-btn am-glow-neutral h-8 px-2.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">New</span>
              </button>
            )}

            <button
              type="button"
              disabled={Boolean(downloadingTier)}
              onClick={handleSafeClose}
              aria-label="Minimize FritzGPT"
              title="Minimize to orb"
              className="am-glow-btn am-glow-neutral h-8 w-8 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {checkingCache ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
            <p className="text-xs">Preparing FritzGPT…</p>
          </div>
        ) : (
          <>
            {usingOnline && !isOnline && (
              <div className="shrink-0 mx-4 sm:mx-5 mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-200">
                <span className="leading-snug">
                  You&apos;re offline — online models need internet.
                </span>
                {cachedOfflineFallback ? (
                  <button
                    type="button"
                    onClick={() => handleSelectModel(cachedOfflineFallback)}
                    className="shrink-0 rounded-lg bg-emerald-500 text-zinc-950 px-2.5 py-1 text-[11px] font-semibold cursor-pointer hover:bg-emerald-400 transition"
                  >
                    Switch to Offline
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openOfflineModelsMenu}
                    className="shrink-0 rounded-lg border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold cursor-pointer hover:bg-amber-500/15 transition"
                  >
                    Offline Models
                  </button>
                )}
              </div>
            )}

            {/* Conversation Stream */}
            <div
              ref={scrollRef}
              className="flex-1 min-h-[290px] overflow-y-auto p-4 sm:p-5 space-y-3.5"
            >
              {messages.length === 0 ? (
                <div className="py-4 sm:py-6 flex flex-col items-center text-center space-y-5">
                  {/* Ambient Halo + Emblem + Title */}
                  <div className="relative flex flex-col items-center gap-2.5">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-6 h-28 w-48 rounded-full bg-emerald-500/15 blur-2xl"
                    />
                    <span className="am-glow-btn am-glow-emerald relative h-11 w-11 rounded-2xl flex items-center justify-center pointer-events-none">
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <div className="relative space-y-1">
                      <p className="text-base sm:text-lg font-semibold tracking-tight text-zinc-50">
                        How can I help with your finances?
                      </p>
                    </div>
                  </div>

                  {/* Compact 1-Row Live Financial Pulse Strip */}
                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] tabular-nums">
                    <span className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 pointer-events-none">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      <span className="text-zinc-400">Balance</span>
                      <strong className="font-semibold text-zinc-100">
                        {formatPeso(livePulse.balance, true)}
                      </strong>
                    </span>
                    <span className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 pointer-events-none">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                      <span className="text-zinc-400">Dues</span>
                      <strong className="font-semibold text-zinc-100">
                        {formatPeso(livePulse.duesRemaining, true)}
                      </strong>
                    </span>
                    <span className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 pointer-events-none">
                      <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                      <span className="text-zinc-400">Lent</span>
                      <strong className="font-semibold text-zinc-100">
                        {formatPeso(livePulse.lentOutstanding, true)}
                      </strong>
                    </span>
                  </div>

                  {/* Icon-Paired Obsidian-Glow Starter Cards */}
                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {STARTER_CARDS.map((card) => {
                      const Icon = card.icon
                      return (
                        <button
                          key={card.prompt}
                          type="button"
                          onClick={() => void sendQuestion(card.prompt)}
                          className="am-glow-btn am-glow-neutral flex items-start gap-2.5 text-left rounded-xl px-3 py-2.5 active:scale-[0.99] cursor-pointer"
                        >
                          <span
                            className={`am-glow-btn ${card.tone} h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 pointer-events-none`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="text-xs font-medium text-zinc-200 leading-snug">
                            {card.prompt}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {msg.role === 'assistant' &&
                      msg.facts &&
                      msg.facts.length > 0 && (
                        <div className="w-full max-w-[92%] am-glow-card px-3.5 py-2.5 space-y-2">
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-emerald-400">
                            <ShieldCheck className="h-3 w-3" />
                            <span>Verified Facts</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                            {msg.facts.map((fact) => (
                              <div key={fact.label} className="min-w-0">
                                <p className="text-[10px] text-zinc-500 truncate">
                                  {fact.label}
                                </p>
                                <p
                                  className={`text-xs font-semibold tabular-nums truncate ${
                                    fact.tone === 'positive'
                                      ? 'text-emerald-400'
                                      : fact.tone === 'negative'
                                        ? 'text-rose-400'
                                        : fact.tone === 'accent'
                                          ? 'text-sky-300'
                                          : 'text-zinc-100'
                                  }`}
                                >
                                  {fact.value}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed break-words ${
                        msg.role === 'user'
                          ? 'am-glow-btn am-glow-emerald font-medium text-zinc-50 rounded-br-md whitespace-pre-wrap'
                          : 'am-glow-card text-zinc-100 rounded-bl-md'
                      }`}
                    >
                      {msg.content ? (
                        msg.role === 'assistant' ? (
                          <AssistantMarkdown
                            content={msg.content}
                            streaming={msg.streaming}
                          />
                        ) : (
                          msg.content
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-zinc-400">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                          Thinking…
                        </span>
                      )}

                      {!msg.streaming &&
                        msg.ungroundedAmounts &&
                        msg.ungroundedAmounts.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-zinc-800/80 flex items-center gap-1.5 text-[11px] text-amber-300">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Verify numbers against the Verified Facts card
                              above.
                            </span>
                          </div>
                        )}

                      {msg.role === 'assistant' &&
                        !msg.streaming &&
                        msg.content && (
                          <div className="mt-2 pt-1.5 border-t border-zinc-800/60 flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyReply(msg.id, msg.content)
                              }
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10.5px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span className="text-emerald-300">
                                    Copied
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                    </div>

                    {msg.role === 'assistant' && msg.hasPendingActionsBlock && (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-[11px] text-zinc-400">
                        <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                        <span>Preparing action card…</span>
                      </div>
                    )}

                    {msg.role === 'assistant' &&
                      msg.proposedActions &&
                      msg.proposedActions.length > 0 &&
                      onExecuteAction && (
                        <div className="w-full max-w-[92%] space-y-2">
                          {msg.proposedActions.filter(
                            (a) =>
                              a.status === 'pending' || a.status === 'error',
                          ).length >= 2 && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleApplyAllActions(msg.id)
                                }
                                className="am-glow-btn am-glow-emerald inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                              >
                                <Check className="h-3 w-3" />
                                Apply All (
                                {
                                  msg.proposedActions.filter(
                                    (a) =>
                                      a.status === 'pending' ||
                                      a.status === 'error',
                                  ).length
                                }
                                )
                              </button>
                            </div>
                          )}

                          {msg.proposedActions.map((item) => {
                            const desc = describeAiAction(item.action, {
                              walletBalances,
                              transactions,
                              subscriptions,
                              loans,
                            })
                            const badgeTone =
                              desc.tone === 'emerald'
                                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                                : desc.tone === 'rose'
                                  ? 'border-rose-500/35 bg-rose-500/12 text-rose-300'
                                  : desc.tone === 'amber'
                                    ? 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                                    : 'border-sky-500/35 bg-sky-500/12 text-sky-300'

                            return (
                              <div
                                key={item.key}
                                className={`rounded-2xl border px-3 py-2.5 space-y-2 transition ${
                                  item.status === 'applied'
                                    ? 'border-emerald-500/35 bg-emerald-500/8'
                                    : item.status === 'dismissed'
                                      ? 'border-zinc-800/60 bg-zinc-900/30 opacity-60'
                                      : 'border-zinc-800/90 bg-zinc-900/75'
                                }`}
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <span
                                    className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeTone}`}
                                  >
                                    {desc.badge}
                                  </span>
                                  <p className="text-xs font-semibold text-zinc-100 leading-snug break-words">
                                    {desc.title}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 leading-snug break-words">
                                    {desc.subtitle}
                                  </p>
                                </div>

                                {item.error && (
                                  <p className="text-[11px] text-rose-300">
                                    {item.error}
                                  </p>
                                )}

                                <div className="flex items-center gap-2 pt-0.5">
                                  {item.status === 'applied' ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                                      <Check className="h-3.5 w-3.5" />
                                      Applied
                                    </span>
                                  ) : item.status === 'dismissed' ? (
                                    <span className="text-[11px] text-zinc-500">
                                      Cancelled
                                    </span>
                                  ) : item.status === 'applying' ? (
                                    <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300">
                                      <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                                      Applying…
                                    </span>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        disabled={desc.missingTarget}
                                        onClick={() =>
                                          void handleApplyAction(
                                            msg.id,
                                            item.key,
                                          )
                                        }
                                        className="am-glow-btn am-glow-emerald inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                                      >
                                        <Check className="h-3 w-3" />
                                        {item.status === 'error'
                                          ? 'Retry'
                                          : 'Apply'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleDismissAction(msg.id, item.key)
                                        }
                                        className="am-glow-btn am-glow-neutral rounded-xl px-2.5 py-1 text-xs font-medium cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                  </div>
                ))
              )}

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300 space-y-2">
                  <p className="leading-relaxed">{error}</p>
                  {usingOnline && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {effectiveModel !== 'gemini-3.5-flash-lite' &&
                        isOnline &&
                        geminiAvailable && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectModel('gemini-3.5-flash-lite')
                            }
                            className="rounded-lg bg-sky-500/20 border border-sky-500/40 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/30 transition cursor-pointer"
                          >
                            Switch to 3.5 Flash-Lite
                          </button>
                        )}
                      {cachedOfflineFallback ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleSelectModel(cachedOfflineFallback)
                          }
                          className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                        >
                          Use Offline
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={openOfflineModelsMenu}
                          className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-[11px] font-semibold text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                        >
                          Offline Models
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Claude-Style Bottom Composer + Minimal Floating Model Popover */}
            <form
              onSubmit={handleSubmit}
              className="relative shrink-0 border-t border-zinc-800/75 p-3 sm:px-4 sm:py-3 bg-zinc-950"
            >
              <div className="relative am-glow-card focus-within:border-emerald-500/50 transition px-3.5 pt-2.5 pb-2 space-y-2">
                {/* Floating Model Picker Popover (No Descriptions) */}
                {modelPopoverOpen && (
                  <div
                    ref={popoverRef}
                    role="menu"
                    aria-label="Select model"
                    className="animate-panel-in absolute bottom-full right-0 mb-2 w-[min(100%,300px)] max-h-[60dvh] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900/98 p-1.5 shadow-2xl shadow-black/70 backdrop-blur-md z-30"
                  >
                    {popoverPage === 'main' ? (
                      <>
                        {!geminiManaged && (
                          <div className="flex items-center gap-1.5 px-1 pb-1.5 mb-1 border-b border-zinc-800/80">
                            <div className="flex-1 min-w-0 flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
                              <KeyRound className="h-3 w-3 text-zinc-500 shrink-0" />
                              <input
                                type="password"
                                value={byokGeminiInput}
                                onChange={(e) =>
                                  setByokGeminiInput(e.target.value)
                                }
                                placeholder="Personal Gemini API key…"
                                aria-label="Personal Gemini API Key"
                                className="w-full min-w-0 bg-transparent text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={handleSaveByokGeminiKey}
                              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-2 py-1 text-[11px] font-semibold transition cursor-pointer shrink-0"
                            >
                              Save
                            </button>
                          </div>
                        )}

                        <div className="space-y-0.5">
                          {CLOUD_GEMINI_MODELS.map((spec) => {
                            const isActive = effectiveModel === spec.id
                            const badgeStyle =
                              spec.badgeTone === 'amber'
                                ? 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                                : spec.badgeTone === 'emerald'
                                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                                  : 'border-zinc-700 bg-zinc-800/90 text-zinc-300'
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isActive}
                                disabled={!geminiAvailable}
                                onClick={() => handleSelectModel(spec.id)}
                                className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                  isActive
                                    ? 'bg-zinc-800/85'
                                    : 'hover:bg-zinc-800/55'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[13px] font-medium text-zinc-100 truncate">
                                    {spec.name}
                                  </span>
                                  <span
                                    className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none shrink-0 ${badgeStyle}`}
                                  >
                                    {spec.badge}
                                  </span>
                                </div>
                                {isActive && (
                                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                                )}
                              </button>
                            )
                          })}
                        </div>

                        <div className="my-1.5 border-t border-zinc-800/90" />

                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('tap')
                              setPopoverPage('openrouter')
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-800/60 transition cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Globe className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                              <span className="text-[13px] font-medium text-zinc-200 truncate">
                                OpenRouter
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-zinc-400 shrink-0">
                              <span>
                                {openRouterKeySaved ? '5 free' : 'Add key'}
                              </span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('tap')
                              setPopoverPage('offline')
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-800/60 transition cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <WifiOff className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              <span className="text-[13px] font-medium text-zinc-200 truncate">
                                Offline models
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-zinc-400 shrink-0">
                              <span>
                                {cachedOfflineCount > 0
                                  ? `${cachedOfflineCount} ready`
                                  : '6 models'}
                              </span>
                              <ChevronRight className="h-3.5 w-3.5" />
                            </div>
                          </button>
                        </div>
                      </>
                    ) : popoverPage === 'openrouter' ? (
                      <div className="space-y-1.5 p-0.5">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('tap')
                              setPopoverPage('main')
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition cursor-pointer"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                            OpenRouter
                          </button>
                          {!openRouterBakedIn && (
                            <a
                              href="https://openrouter.ai/keys"
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10.5px] font-medium text-sky-400 hover:text-sky-300 px-1.5"
                            >
                              Get free key
                            </a>
                          )}
                        </div>

                        {/* Compact inline OpenRouter key bar (only shown if no key is baked into env) */}
                        {!openRouterBakedIn && (
                          <div className="flex items-center gap-1.5 px-1 py-0.5">
                            <div className="flex-1 min-w-0 flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
                              <KeyRound className="h-3 w-3 text-zinc-500 shrink-0" />
                              <input
                                type="password"
                                value={openRouterKeyInput}
                                onChange={(e) =>
                                  setOpenRouterKeyInput(e.target.value)
                                }
                                placeholder="sk-or-v1-..."
                                aria-label="OpenRouter API Key"
                                className="w-full min-w-0 bg-transparent text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={handleSaveOpenRouterKey}
                              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-2 py-1 text-[11px] font-semibold transition cursor-pointer shrink-0"
                            >
                              Save
                            </button>
                          </div>
                        )}

                        <div className="space-y-0.5 pt-0.5">
                          {OPENROUTER_MODELS.map((spec) => {
                            const isActive = effectiveModel === spec.id
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                disabled={!openRouterKeySaved}
                                onClick={() => handleSelectModel(spec.id)}
                                className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                  isActive
                                    ? 'bg-zinc-800/85'
                                    : 'hover:bg-zinc-800/55'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[13px] font-medium text-zinc-100 truncate">
                                    {spec.name}
                                  </span>
                                  <span className="rounded-md border border-sky-500/30 bg-sky-500/12 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-sky-300 shrink-0">
                                    {spec.badge}
                                  </span>
                                </div>
                                {isActive && (
                                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                                )}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1 p-0.5">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80">
                          <button
                            type="button"
                            disabled={Boolean(downloadingTier)}
                            onClick={() => {
                              triggerHaptic('tap')
                              setPopoverPage('main')
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                            Offline models
                          </button>

                          {hasWebGpu !== null && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                                hasWebGpu
                                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                                  : 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                              }`}
                            >
                              {hasWebGpu ? (
                                <>
                                  <Zap className="h-2.5 w-2.5" />
                                  WebGPU
                                </>
                              ) : (
                                <>
                                  <Cpu className="h-2.5 w-2.5" />
                                  CPU
                                </>
                              )}
                            </span>
                          )}
                        </div>

                        {LOCAL_LLM_MODELS.map((spec) => {
                          const isCached = cachedByTier[spec.id]
                          const isActive = effectiveModel === spec.id
                          const isDownloadingThis = downloadingTier === spec.id
                          const needsWebGpu =
                            Boolean(spec.webgpuOnly) && hasWebGpu === false

                          return (
                            <div
                              key={spec.id}
                              className={`rounded-xl px-2.5 py-2 space-y-1.5 transition ${
                                isActive && isCached
                                  ? 'bg-zinc-800/85'
                                  : 'hover:bg-zinc-800/45'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[13px] font-medium text-zinc-100 truncate">
                                    {spec.name}
                                  </span>
                                  <span className="rounded-md border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[9.5px] font-medium text-zinc-300 shrink-0">
                                    {spec.sizeLabel}
                                  </span>
                                </div>

                                {isDownloadingThis ? (
                                  <span className="text-[11px] font-semibold text-emerald-400 tabular-nums shrink-0">
                                    {downloadPhase === 'initializing'
                                      ? 'Init…'
                                      : `${downloadProgress}%`}
                                  </span>
                                ) : isCached ? (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      disabled={Boolean(downloadingTier)}
                                      onClick={() => handleSelectModel(spec.id)}
                                      className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                                        isActive
                                          ? 'bg-emerald-500 text-zinc-950'
                                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                                      }`}
                                    >
                                      {isActive ? 'Active' : 'Use'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(downloadingTier)}
                                      onClick={() =>
                                        void handleDeleteModel(spec.id)
                                      }
                                      aria-label={`Delete ${spec.name}`}
                                      className="p-1 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/12 transition cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={
                                      Boolean(downloadingTier) || needsWebGpu
                                    }
                                    onClick={() =>
                                      void handleDownloadModel(spec.id)
                                    }
                                    title={
                                      needsWebGpu
                                        ? 'Requires WebGPU'
                                        : `Download ${spec.name}`
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                                  >
                                    <Download className="h-3 w-3" />
                                    {needsWebGpu ? 'WebGPU' : 'Get'}
                                  </button>
                                )}
                              </div>

                              {isDownloadingThis && (
                                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full bg-emerald-500 transition-all duration-300 ${
                                      downloadPhase === 'initializing'
                                        ? 'animate-pulse'
                                        : ''
                                    }`}
                                    style={{ width: `${downloadProgress}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Row 1: Text Input */}
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={generating || speech.transcribing}
                  placeholder={
                    generating
                      ? 'Replying…'
                      : speech.listening
                        ? 'Listening…'
                        : 'Ask FritzGPT…'
                  }
                  aria-label="Ask FritzGPT"
                  autoComplete="off"
                  className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
                />

                {/* Row 2: Status (left) + Model Pill, Mic & Send (right) */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="min-w-0 flex-1 text-[11px]">
                    {speech.error ? (
                      <span className="text-rose-300 truncate block">
                        {speech.error}
                      </span>
                    ) : speech.transcribing ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-300">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Transcribing…
                      </span>
                    ) : speech.listening ? (
                      <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                        {speech.activeEngine === 'offline'
                          ? `Recording (${speech.recordingSeconds}s)`
                          : 'Listening…'}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Model Picker Pill */}
                    <button
                      type="button"
                      disabled={generating || Boolean(downloadingTier)}
                      onClick={() => {
                        triggerHaptic('tap')
                        setPopoverPage('main')
                        setModelPopoverOpen((v) => !v)
                      }}
                      aria-haspopup="menu"
                      aria-expanded={modelPopoverOpen}
                      title="Switch model"
                      className="am-glow-btn am-glow-neutral inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span className="max-w-[136px] truncate">
                        {activePillShortLabel}
                      </span>
                      <ChevronDown className="h-3 w-3 text-zinc-400 shrink-0" />
                    </button>

                    {!generating && speech.supported && (
                      <button
                        type="button"
                        disabled={speech.transcribing}
                        onClick={handleToggleVoice}
                        title={
                          speech.listening
                            ? 'Stop voice input'
                            : speech.activeEngine === 'offline'
                              ? 'Speak (Offline Whisper)'
                              : 'Speak to FritzGPT'
                        }
                        aria-label={
                          speech.listening
                            ? 'Stop voice input'
                            : 'Start voice input'
                        }
                        aria-pressed={speech.listening}
                        className={`am-glow-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl cursor-pointer disabled:cursor-not-allowed ${
                          speech.listening
                            ? 'am-glow-rose animate-pulse'
                            : 'am-glow-neutral'
                        }`}
                      >
                        {speech.transcribing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                        ) : speech.listening ? (
                          <MicOff className="h-3.5 w-3.5" />
                        ) : (
                          <Mic className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}

                    {generating ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          stopActiveGeneration()
                        }}
                        title="Stop generating"
                        aria-label="Stop generating"
                        className="am-glow-btn am-glow-rose flex h-8 w-8 shrink-0 items-center justify-center rounded-xl cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={
                          !input.trim() ||
                          speech.transcribing ||
                          !isSelectedReady
                        }
                        title="Send"
                        aria-label="Send"
                        className="am-glow-btn am-glow-emerald flex h-8 w-8 shrink-0 items-center justify-center rounded-xl active:scale-95 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </ModalPortal>
  )
}

export function LocalAiModal({ open, ...rest }: LocalAiModalProps) {
  if (!open) return null
  return <LocalAiAssistantSheet {...rest} />
}
