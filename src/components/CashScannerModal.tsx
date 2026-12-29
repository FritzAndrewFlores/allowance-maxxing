import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type NewTransactionInput,
  type TransactionType,
  type WalletType,
} from '../types'
import {
  formatForeignAmount,
} from '../utils/currencyConverter'
import { formatPeso } from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import {
  detectPesoFromSource,
  PESO_CLASSES,
  preloadPesoModel,
  type PesoDetection,
} from '../utils/pesoDetector'
import {
  scanReceiptImageWithAi,
  type ReceiptScanResult,
} from '../utils/receiptScanner'
import { ModalPortal } from './ModalPortal'

export type ScannerMode = 'receipt' | 'cash'

interface CashScannerModalProps {
  open: boolean
  onClose: () => void
  /** Initial tab; defaults to 'receipt' when quick-save/edit handlers exist, else 'cash' */
  initialMode?: ScannerMode
  /** Used when opened inside an already-open TransactionModal */
  onUseAmount?: (amount: number) => void
  /** Used when opened from the Center Camera Nav FAB / Desktop Sidebar for Cash Bills */
  onLogTransaction?: (type: 'expense' | 'income', amount: number) => void
  /** Used when saving a scanned GCash/Maya/Bank/Receipt entry directly */
  onQuickSaveReceipt?: (draft: NewTransactionInput) => Promise<void>
  /** Used to open the scanned receipt draft in TransactionModal for full editing */
  onEditReceiptDraft?: (draft: NewTransactionInput) => void
}

function drawDetectionsOnCanvas(
  canvas: HTMLCanvasElement,
  detections: PesoDetection[],
  width: number,
  height: number,
) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, width, height)

  for (const det of detections) {
    const x = det.x1 * width
    const y = det.y1 * height
    const w = (det.x2 - det.x1) * width
    const h = (det.y2 - det.y1) * height

    ctx.strokeStyle = det.color
    ctx.lineWidth = Math.max(2, Math.round(width / 180))
    ctx.strokeRect(x, y, w, h)

    const tag = `${det.shortLabel} ${Math.round(det.confidence * 100)}%`
    const fontSize = Math.max(11, Math.round(width / 32))
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`
    const textW = ctx.measureText(tag).width
    const padX = 6
    const boxH = fontSize + 8
    const labelY = y > boxH + 4 ? y - boxH : y

    ctx.fillStyle = det.color
    ctx.fillRect(x, labelY, textW + padX * 2, boxH)
    ctx.fillStyle = '#09090b'
    ctx.fillText(tag, x + padX, labelY + fontSize + 1)
  }
}

function CashScannerSheet({
  onClose,
  initialMode,
  onUseAmount,
  onLogTransaction,
  onQuickSaveReceipt,
  onEditReceiptDraft,
}: Omit<CashScannerModalProps, 'open'>) {
  const defaultMode: ScannerMode =
    initialMode ??
    (onQuickSaveReceipt || onEditReceiptDraft ? 'receipt' : 'cash')
  const [mode, setMode] = useState<ScannerMode>(defaultMode)

  // --- Cash Bills (offline YOLO11n) state ---
  const [modelReady, setModelReady] = useState(false)
  const [modelError, setModelError] = useState<string | null>(null)
  const [cameraReady, setCameraReady] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(() =>
    typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia
      ? 'Live camera is not supported in this browser. Use Photo below.'
      : null,
  )
  const [scanning, setScanning] = useState(false)
  const [liveMode, setLiveMode] = useState(false)
  const [frozenUrl, setFrozenUrl] = useState<string | null>(null)
  const [inferenceMs, setInferenceMs] = useState<number | null>(null)
  const [counts, setCounts] = useState<Record<number, number>>({})
  const [hasScanned, setHasScanned] = useState(false)

  // --- Receipt / Screenshot (Gemini Vision AI) state ---
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(
    null,
  )
  const [receiptScanning, setReceiptScanning] = useState(false)
  const [receiptError, setReceiptError] = useState<string | null>(null)
  const [receiptResult, setReceiptResult] = useState<ReceiptScanResult | null>(
    null,
  )
  const [isDragging, setIsDragging] = useState(false)
  const [savingReceipt, setSavingReceipt] = useState(false)

  // Editable draft fields once receipt is parsed
  const [draftType, setDraftType] = useState<TransactionType>('expense')
  const [draftAmount, setDraftAmount] = useState('')
  const [draftWallet, setDraftWallet] = useState<WalletType>('ewallet')
  const [draftCategory, setDraftCategory] = useState<string>('Other')
  const [draftDate, setDraftDate] = useState('')
  const [draftNote, setDraftNote] = useState('')
  const [editingRate, setEditingRate] = useState(false)
  const [customRateInput, setCustomRateInput] = useState('')

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const receiptUploadRef = useRef<HTMLInputElement | null>(null)
  const receiptCameraRef = useRef<HTMLInputElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const liveTimerRef = useRef<number | null>(null)
  const busyRef = useRef(false)
  const receiptAbortRef = useRef<AbortController | null>(null)
  const receiptPreviewRef = useRef<string | null>(null)

  const { sheetRef, dragHandleProps } = useSheetDragClose({ onClose })

  const stopCamera = useCallback(() => {
    if (liveTimerRef.current) {
      window.clearTimeout(liveTimerRef.current)
      liveTimerRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    setCameraReady(false)
  }, [])

  // Cleanup receipt blob URL & in-flight request on unmount
  useEffect(() => {
    return () => {
      receiptAbortRef.current?.abort()
      if (receiptPreviewRef.current) {
        URL.revokeObjectURL(receiptPreviewRef.current)
        receiptPreviewRef.current = null
      }
    }
  }, [])

  // Preload ONNX model + open camera ONLY when in 'cash' mode
  useEffect(() => {
    if (mode !== 'cash') return

    let cancelled = false
    preloadPesoModel()
      .then(() => {
        if (!cancelled) setModelReady(true)
      })
      .catch((err) => {
        if (!cancelled) {
          setModelError(
            err instanceof Error
              ? err.message
              : 'Failed to load offline Peso AI model.',
          )
        }
      })

    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        })
        .then(async (stream) => {
          if (cancelled) {
            for (const track of stream.getTracks()) track.stop()
            return
          }
          streamRef.current = stream
          if (videoRef.current) {
            videoRef.current.srcObject = stream
            await videoRef.current.play()
            if (!cancelled) setCameraReady(true)
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCameraError(
              'Camera access was denied or unavailable. You can still use Photo below.',
            )
          }
        })
    }

    return () => {
      cancelled = true
      stopCamera()
    }
  }, [mode, stopCamera])

  // --- Receipt AI scan logic ---
  const resetReceiptState = useCallback(() => {
    receiptAbortRef.current?.abort()
    receiptAbortRef.current = null
    if (receiptPreviewRef.current) {
      URL.revokeObjectURL(receiptPreviewRef.current)
      receiptPreviewRef.current = null
    }
    setReceiptPreviewUrl(null)
    setReceiptResult(null)
    setReceiptError(null)
    setReceiptScanning(false)
    setEditingRate(false)
    setCustomRateInput('')
  }, [])

  const processReceiptFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setReceiptError('Please select a valid image file (PNG, JPG, WebP).')
      return
    }

    receiptAbortRef.current?.abort()
    const controller = new AbortController()
    receiptAbortRef.current = controller

    if (receiptPreviewRef.current) {
      URL.revokeObjectURL(receiptPreviewRef.current)
    }
    const previewUrl = URL.createObjectURL(file)
    receiptPreviewRef.current = previewUrl

    triggerHaptic('tap')
    setReceiptPreviewUrl(previewUrl)
    setReceiptResult(null)
    setReceiptError(null)
    setReceiptScanning(true)

    try {
      const result = await scanReceiptImageWithAi(file, {
        signal: controller.signal,
      })
      if (controller.signal.aborted) return

      setReceiptResult(result)
      setDraftType(result.draft.type)
      setDraftAmount(String(result.draft.amount))
      setDraftWallet(result.draft.wallet ?? 'ewallet')
      setDraftCategory(result.draft.category)
      setDraftDate(result.draft.date)
      setDraftNote(result.draft.note)
      setEditingRate(false)
      setCustomRateInput(
        result.conversion ? result.conversion.rateToPhp.toFixed(2) : '',
      )
      triggerHaptic('success')
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setReceiptError(
        err instanceof Error
          ? err.message
          : 'Failed to analyze this screenshot. Try again.',
      )
    } finally {
      if (!controller.signal.aborted) {
        setReceiptScanning(false)
      }
    }
  }, [])

  // Support Ctrl+V / clipboard paste of GCash/Maya screenshots on desktop
  useEffect(() => {
    if (mode !== 'receipt') return
    const handlePaste = (e: ClipboardEvent) => {
      if (receiptScanning || savingReceipt) return
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile()
          if (blob) {
            e.preventDefault()
            void processReceiptFile(blob)
            return
          }
        }
      }
    }
    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [mode, receiptScanning, savingReceipt, processReceiptFile])

  const handleReceiptInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) {
      void processReceiptFile(file)
    }
  }

  const handleReceiptDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    if (receiptScanning || savingReceipt) return
    const file = e.dataTransfer.files?.[0]
    if (file) {
      void processReceiptFile(file)
    }
  }

  const handleDraftTypeChange = (nextType: TransactionType) => {
    triggerHaptic('tap')
    setDraftType(nextType)
    if (nextType === 'transfer') {
      setDraftCategory('Wallet Transfer')
    } else if (nextType === 'income') {
      if (!(INCOME_CATEGORIES as readonly string[]).includes(draftCategory)) {
        setDraftCategory('Cash / Baon')
      }
    } else if (
      !(EXPENSE_CATEGORIES as readonly string[]).includes(draftCategory)
    ) {
      setDraftCategory('Other')
    }
  }

  const parsedDraftAmount = Number(draftAmount)
  const isDraftValid =
    Number.isFinite(parsedDraftAmount) && parsedDraftAmount > 0

  const buildCurrentDraft = (): NewTransactionInput => {
    const roundedAmount = Math.round(parsedDraftAmount * 100) / 100
    const toWallet: WalletType | undefined =
      draftType === 'transfer'
        ? draftWallet === 'cash'
          ? 'ewallet'
          : 'cash'
        : undefined
    return {
      type: draftType,
      amount: roundedAmount,
      category: draftType === 'transfer' ? 'Wallet Transfer' : draftCategory,
      note: draftNote.trim() || `${receiptResult?.sourceApp ?? 'Receipt'} entry`,
      date: draftDate || receiptResult?.draft.date || '',
      wallet: draftWallet,
      ...(toWallet ? { toWallet } : {}),
      source: draftType === 'transfer' ? 'transfer' : 'manual',
    }
  }

  const handleQuickSave = async () => {
    if (!onQuickSaveReceipt || !isDraftValid || savingReceipt) return
    setSavingReceipt(true)
    setReceiptError(null)
    try {
      await onQuickSaveReceipt(buildCurrentDraft())
      triggerHaptic('success')
      onClose()
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'Could not save entry.',
      )
    } finally {
      setSavingReceipt(false)
    }
  }

  // --- Cash Bills YOLO logic ---
  const applyCountsFromDetections = useCallback((detections: PesoDetection[]) => {
    const next: Record<number, number> = {}
    for (const d of detections) {
      next[d.classId] = (next[d.classId] ?? 0) + 1
    }
    setCounts(next)
    setHasScanned(true)
  }, [])

  const runLiveTick = useCallback(async () => {
    if (!liveMode || !videoRef.current || !cameraReady || !modelReady) return
    if (busyRef.current) return
    const video = videoRef.current
    if (video.videoWidth === 0 || video.videoHeight === 0) return

    busyRef.current = true
    try {
      const res = await detectPesoFromSource(video)
      setInferenceMs(res.inferenceMs)
      applyCountsFromDetections(res.detections)
      if (overlayRef.current) {
        drawDetectionsOnCanvas(
          overlayRef.current,
          res.detections,
          video.videoWidth,
          video.videoHeight,
        )
      }
    } catch {
      // Ignore transient frame errors in live loop
    } finally {
      busyRef.current = false
    }
  }, [liveMode, cameraReady, modelReady, applyCountsFromDetections])

  useEffect(() => {
    if (mode !== 'cash' || !liveMode || !cameraReady || !modelReady || frozenUrl)
      return
    let active = true
    const loop = async () => {
      if (!active) return
      await runLiveTick()
      if (active) {
        liveTimerRef.current = window.setTimeout(() => {
          void loop()
        }, 380)
      }
    }
    void loop()
    return () => {
      active = false
      if (liveTimerRef.current) {
        window.clearTimeout(liveTimerRef.current)
        liveTimerRef.current = null
      }
    }
  }, [mode, liveMode, cameraReady, modelReady, frozenUrl, runLiveTick])

  const handleSnap = async () => {
    const video = videoRef.current
    if (!video || !cameraReady || !modelReady || busyRef.current) return
    if (video.videoWidth === 0 || video.videoHeight === 0) return

    triggerHaptic('tap')
    setLiveMode(false)
    setScanning(true)
    busyRef.current = true

    try {
      const snapCanvas = document.createElement('canvas')
      snapCanvas.width = video.videoWidth
      snapCanvas.height = video.videoHeight
      const ctx = snapCanvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(video, 0, 0)
        setFrozenUrl(snapCanvas.toDataURL('image/jpeg', 0.85))
      }

      const res = await detectPesoFromSource(snapCanvas)
      setInferenceMs(res.inferenceMs)
      applyCountsFromDetections(res.detections)
      if (overlayRef.current) {
        drawDetectionsOnCanvas(
          overlayRef.current,
          res.detections,
          snapCanvas.width,
          snapCanvas.height,
        )
      }
      if (res.total > 0) triggerHaptic('success')
    } catch (err) {
      setModelError(
        err instanceof Error ? err.message : 'Failed to scan cash image.',
      )
    } finally {
      busyRef.current = false
      setScanning(false)
    }
  }

  const handleUploadPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !modelReady) return

    setLiveMode(false)
    setScanning(true)
    setModelError(null)
    busyRef.current = true

    try {
      const url = URL.createObjectURL(file)
      const img = new Image()
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('Could not decode image file.'))
        img.src = url
      })
      setFrozenUrl(url)

      const res = await detectPesoFromSource(img)
      setInferenceMs(res.inferenceMs)
      applyCountsFromDetections(res.detections)
      if (overlayRef.current) {
        drawDetectionsOnCanvas(
          overlayRef.current,
          res.detections,
          img.naturalWidth,
          img.naturalHeight,
        )
      }
      if (res.total > 0) triggerHaptic('success')
    } catch (err) {
      setModelError(
        err instanceof Error ? err.message : 'Failed to analyze photo.',
      )
    } finally {
      busyRef.current = false
      setScanning(false)
    }
  }

  const handleRetake = () => {
    triggerHaptic('tap')
    if (frozenUrl && frozenUrl.startsWith('blob:')) {
      URL.revokeObjectURL(frozenUrl)
    }
    setFrozenUrl(null)
    setCounts({})
    setHasScanned(false)
    setInferenceMs(null)
    if (overlayRef.current) {
      const ctx = overlayRef.current.getContext('2d')
      ctx?.clearRect(0, 0, overlayRef.current.width, overlayRef.current.height)
    }
  }

  const adjustCount = (classId: number, delta: number) => {
    triggerHaptic('tap')
    setCounts((prev) => {
      const nextVal = Math.max(0, (prev[classId] ?? 0) + delta)
      const next = { ...prev }
      if (nextVal === 0) {
        delete next[classId]
      } else {
        next[classId] = nextVal
      }
      return next
    })
  }

  const detectedEntries = Object.entries(counts)
    .map(([idStr, count]) => ({
      meta: PESO_CLASSES[Number(idStr)],
      count,
    }))
    .filter((entry) => entry.meta && entry.count > 0)
    .sort((a, b) => b.meta.value - a.meta.value || a.meta.id - b.meta.id)

  const totalAmount = detectedEntries.reduce(
    (sum, item) => sum + item.meta.value * item.count,
    0,
  )

  const activeCategoryList =
    draftType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES

  return (
    <ModalPortal onBackdropClick={onClose}>
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Smart Receipt and Cash Scanner"
        className="animate-sheet-in w-full sm:max-w-md max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          <div className="sm:hidden flex justify-center pb-2.5">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
                {mode === 'receipt' ? (
                  <Receipt className="h-3.5 w-3.5" />
                ) : (
                  <ScanLine className="h-3.5 w-3.5" />
                )}
              </span>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  {mode === 'receipt' ? 'AI Receipt Scanner' : 'Scan Peso Cash'}
                </h2>
                <p className="text-[11px] text-zinc-500">
                  {mode === 'receipt'
                    ? 'GCash, Maya, Bank screenshots & paper receipts'
                    : '100% Offline AI · Spread bills & coins flat'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {mode === 'cash' && cameraReady && !frozenUrl && modelReady && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap')
                    setLiveMode((prev) => !prev)
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition cursor-pointer ${
                    liveMode
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {liveMode ? 'Live ON' : 'Live'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close scanner"
                className="am-hw-icon-btn h-8 w-8 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 2-Mode Segmented Switcher */}
        <div className="am-hw-bezel grid grid-cols-2 gap-1.5 p-1 rounded-xl mb-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap')
              setMode('receipt')
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              mode === 'receipt'
                ? 'am-glow-btn am-glow-emerald'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            Receipt / Screenshot
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap')
              setMode('cash')
            }}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              mode === 'cash'
                ? 'am-glow-btn am-glow-emerald'
                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <Banknote className="h-3.5 w-3.5" />
            Cash Bills
          </button>
        </div>

        {mode === 'receipt' ? (
          /* ================= RECEIPT / SCREENSHOT AI MODE ================= */
          <div className="space-y-3">
            <input
              ref={receiptUploadRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptInput}
              className="hidden"
            />
            <input
              ref={receiptCameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptInput}
              className="hidden"
            />

            {/* Upload / Paste Dropzone (shown when no preview yet) */}
            {!receiptPreviewUrl && (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleReceiptDrop}
                className={`am-glow-card rounded-2xl border-2 border-dashed p-5 text-center transition ${
                  isDragging
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-zinc-800/90 bg-zinc-950/80'
                }`}
              >
                <div className="mx-auto mb-3 h-12 w-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-zinc-100">
                  Drop, upload, or paste a receipt
                </p>
                <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                  Reads GCash, Maya, SeaBank, GoTyme, BPI, BDO &amp; paper
                  receipts &middot; Auto-converts USD, JPY, EUR &amp; more to ₱
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => receiptUploadRef.current?.click()}
                    className="am-glow-btn am-glow-emerald inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs font-semibold cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" />
                    Upload Image
                  </button>
                  <button
                    type="button"
                    onClick={() => receiptCameraRef.current?.click()}
                    className="am-glow-btn am-glow-neutral inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs font-semibold cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    Take Photo
                  </button>
                </div>

                <p className="mt-3 text-[11px] text-zinc-500">
                  Tip: On desktop, copy a screenshot and press{' '}
                  <kbd className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-300">
                    Ctrl+V
                  </kbd>
                </p>
              </div>
            )}

            {/* Scanning State with Preview */}
            {receiptPreviewUrl && receiptScanning && (
              <div className="relative rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950">
                <img
                  src={receiptPreviewUrl}
                  alt="Receipt being scanned"
                  className="w-full max-h-64 object-contain opacity-65"
                />
                <div className="absolute inset-0 bg-zinc-950/55 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5 px-4 text-center">
                  <div className="h-10 w-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shadow-lg">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-zinc-100">
                      Reading receipt with Gemini Vision…
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Extracting amount, wallet, category &amp; date
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Error State */}
            {receiptError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300 space-y-2">
                <p>{receiptError}</p>
                {receiptPreviewUrl && !receiptScanning && (
                  <button
                    type="button"
                    onClick={resetReceiptState}
                    className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Try another image
                  </button>
                )}
              </div>
            )}

            {/* Parsed Review & Quick-Edit Card */}
            {receiptResult && !receiptScanning && (
              <div className="space-y-3">
                {/* Summary Header with Thumbnail & Detected Source */}
                <div className="am-glow-card rounded-2xl p-3 flex items-center gap-3">
                  {receiptPreviewUrl && (
                    <img
                      src={receiptPreviewUrl}
                      alt="Scanned receipt"
                      className="h-14 w-14 rounded-xl object-cover border border-zinc-800 shrink-0 bg-zinc-950"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                        <Sparkles className="h-2.5 w-2.5" />
                        {receiptResult.sourceApp}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                          receiptResult.confidence === 'high'
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                            : receiptResult.confidence === 'medium'
                              ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                              : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                        }`}
                      >
                        {receiptResult.confidence === 'high'
                          ? 'High match'
                          : receiptResult.confidence === 'medium'
                            ? 'Check details'
                            : 'Low match'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-400 truncate">
                      {receiptResult.feeIncluded
                        ? `Includes ${formatPeso(receiptResult.feeIncluded)} fee`
                        : receiptResult.merchant || 'Review & tap Save Entry'}
                      {receiptResult.referenceNo
                        ? ` · Ref ${receiptResult.referenceNo}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetReceiptState}
                    title="Scan another image"
                    className="am-glow-btn am-glow-neutral p-2 rounded-xl shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Auto-Converted Foreign Currency Banner */}
                {receiptResult.conversion && (
                  <div className="rounded-xl border border-sky-400/25 bg-sky-400/8 px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-sky-300 truncate">
                          Auto-converted:{' '}
                          {formatForeignAmount(
                            receiptResult.conversion.originalAmount,
                            receiptResult.conversion.currency,
                          )}{' '}
                          → {formatPeso(parsedDraftAmount || receiptResult.conversion.phpAmount)}
                        </p>
                        <p className="text-[10px] text-zinc-400 tabular-nums">
                          1 {receiptResult.conversion.currency} = ₱
                          {(
                            Number(customRateInput) ||
                            receiptResult.conversion.rateToPhp
                          ).toFixed(
                            receiptResult.conversion.rateToPhp < 1 ? 4 : 2,
                          )}{' '}
                          &middot;{' '}
                          {receiptResult.conversion.source === 'live'
                            ? 'Live FX rate'
                            : receiptResult.conversion.source === 'cached'
                              ? 'Cached FX rate'
                              : 'Estimated FX rate'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setEditingRate((prev) => !prev)
                        }}
                        className="shrink-0 rounded-lg border border-sky-400/30 bg-sky-400/12 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-400/20 transition cursor-pointer"
                      >
                        {editingRate ? 'Done' : 'Edit rate'}
                      </button>
                    </div>

                    {editingRate && (
                      <div className="flex items-center gap-2 pt-1 border-t border-sky-400/15">
                        <span className="text-[11px] text-zinc-400 shrink-0">
                          1 {receiptResult.conversion.currency} = ₱
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          value={customRateInput}
                          onChange={(e) => {
                            const val = e.target.value
                            setCustomRateInput(val)
                            const rate = Number(val)
                            if (
                              Number.isFinite(rate) &&
                              rate > 0 &&
                              receiptResult.conversion
                            ) {
                              const nextPhp =
                                Math.round(
                                  receiptResult.conversion.originalAmount *
                                    rate *
                                    100,
                                ) / 100
                              setDraftAmount(String(nextPhp))
                            }
                          }}
                          className="w-24 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-semibold text-zinc-100 tabular-nums focus:outline-none focus:border-sky-400/60"
                        />
                        <span className="text-[10px] text-zinc-500">
                          Recalculates ₱ live
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Type Selector */}
                <div className="am-hw-bezel grid grid-cols-3 gap-1 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => handleDraftTypeChange('expense')}
                    className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      draftType === 'expense'
                        ? 'am-glow-btn am-glow-rose'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    Expense
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDraftTypeChange('income')}
                    className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      draftType === 'income'
                        ? 'am-glow-btn am-glow-emerald'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                    Income
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDraftTypeChange('transfer')}
                    className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      draftType === 'transfer'
                        ? 'am-glow-btn am-glow-sky'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Transfer
                  </button>
                </div>

                {/* Amount + Date Row */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Amount (₱)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={draftAmount}
                      onChange={(e) => setDraftAmount(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm font-bold text-zinc-100 tabular-nums focus:outline-none focus:border-emerald-500/60"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      value={draftDate}
                      onChange={(e) => setDraftDate(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-100 focus:outline-none focus:border-emerald-500/60"
                    />
                  </div>
                </div>

                {/* Wallet + Category Row */}
                <div
                  className={`grid gap-2.5 ${
                    draftType === 'transfer' ? 'grid-cols-1' : 'grid-cols-2'
                  }`}
                >
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      {draftType === 'transfer' ? 'Direction' : 'Wallet'}
                    </label>
                    <div className="am-hw-bezel grid grid-cols-2 gap-1 p-0.5 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setDraftWallet('cash')
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          draftWallet === 'cash'
                            ? 'am-glow-btn am-glow-emerald'
                            : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                        }`}
                      >
                        {draftType === 'transfer' ? 'Cash → E-Wallet' : 'Cash'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap')
                          setDraftWallet('ewallet')
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          draftWallet === 'ewallet'
                            ? 'am-glow-btn am-glow-sky'
                            : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                        }`}
                      >
                        {draftType === 'transfer'
                          ? 'E-Wallet → Cash'
                          : 'E-Wallet'}
                      </button>
                    </div>
                  </div>

                  {draftType !== 'transfer' && (
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                        Category
                      </label>
                      <select
                        value={draftCategory}
                        onChange={(e) => setDraftCategory(e.target.value)}
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs font-medium text-zinc-100 focus:outline-none focus:border-emerald-500/60"
                      >
                        {activeCategoryList.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Note Input */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Note
                  </label>
                  <input
                    type="text"
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="Add a short note..."
                    maxLength={140}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500/60"
                  />
                </div>

                {/* Action Footer */}
                <div className="flex items-center gap-2 pt-1">
                  {onUseAmount && !onQuickSaveReceipt && (
                    <button
                      type="button"
                      disabled={!isDraftValid}
                      onClick={() => {
                        triggerHaptic('success')
                        onUseAmount(parsedDraftAmount)
                        onClose()
                      }}
                      className="am-glow-btn am-glow-emerald flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-semibold cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Check className="h-4 w-4" />
                      Use{' '}
                      {isDraftValid
                        ? formatPeso(parsedDraftAmount, true)
                        : 'Amount'}
                    </button>
                  )}

                  {onEditReceiptDraft && draftType !== 'transfer' && (
                    <button
                      type="button"
                      disabled={!isDraftValid || savingReceipt}
                      onClick={() => {
                        triggerHaptic('tap')
                        onEditReceiptDraft(buildCurrentDraft())
                      }}
                      className="am-glow-btn am-glow-neutral inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3.5 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}

                  {onQuickSaveReceipt && (
                    <button
                      type="button"
                      disabled={!isDraftValid || savingReceipt}
                      onClick={() => void handleQuickSave()}
                      className={`am-glow-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-semibold cursor-pointer disabled:cursor-not-allowed ${
                        draftType === 'expense'
                          ? 'am-glow-rose'
                          : draftType === 'transfer'
                            ? 'am-glow-sky'
                            : 'am-glow-emerald'
                      }`}
                    >
                      {savingReceipt ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      {savingReceipt
                        ? 'Saving...'
                        : draftType === 'transfer'
                          ? 'Save Transfer'
                          : draftType === 'income'
                            ? 'Save Income'
                            : 'Save Expense'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ================= CASH BILLS (OFFLINE YOLO) MODE ================= */
          <>
            {/* Camera / Frozen Preview Viewport */}
            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950 mb-3">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-contain ${
                  frozenUrl ? 'hidden' : 'block'
                }`}
              />
              {frozenUrl && (
                <img
                  src={frozenUrl}
                  alt="Captured cash"
                  className="w-full h-full object-contain"
                />
              )}
              <canvas
                ref={overlayRef}
                className="pointer-events-none absolute inset-0 w-full h-full object-contain"
              />

              {!modelReady && !modelError && (
                <div className="absolute inset-0 bg-zinc-950/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 px-4 text-center">
                  <Loader2 className="h-6 w-6 text-emerald-400 animate-spin" />
                  <p className="text-xs font-medium text-zinc-200">
                    Loading offline Peso AI...
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Cached on your device after the first load
                  </p>
                </div>
              )}

              {scanning && (
                <div className="absolute inset-0 bg-zinc-950/45 flex items-center justify-center">
                  <div className="inline-flex items-center gap-2 rounded-full bg-zinc-900/95 border border-zinc-700 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 shadow-lg">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Counting bills &amp; coins...
                  </div>
                </div>
              )}

              {!cameraReady && !frozenUrl && cameraError && modelReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-5 text-center">
                  <Camera className="h-7 w-7 text-zinc-600" />
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {cameraError}
                  </p>
                </div>
              )}

              {inferenceMs !== null && (
                <span className="absolute bottom-2 right-2 rounded-md bg-zinc-950/80 border border-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400 tabular-nums">
                  {inferenceMs} ms
                </span>
              )}
            </div>

            {modelError && (
              <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {modelError}
              </div>
            )}

            {/* Detected Breakdown + Adjustable Counts */}
            <div className="am-well p-3 mb-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Detected Total
                </span>
                <span className="text-xl font-bold text-emerald-400 tabular-nums">
                  {formatPeso(totalAmount)}
                </span>
              </div>

              {detectedEntries.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {detectedEntries.map(({ meta, count }) => (
                    <div
                      key={meta.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs"
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="font-semibold text-zinc-200 tabular-nums">
                        {count}&times; {meta.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustCount(meta.id, -1)}
                        aria-label={`Remove one ${meta.label}`}
                        className="p-0.5 rounded-full text-zinc-400 hover:text-rose-300 hover:bg-zinc-800 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustCount(meta.id, 1)}
                        aria-label={`Add one ${meta.label}`}
                        className="p-0.5 rounded-full text-zinc-400 hover:text-emerald-300 hover:bg-zinc-800 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">
                  {hasScanned
                    ? 'No bills or coins detected. Try brighter lighting and spread them flat.'
                    : 'Point at Peso bills or coins and tap Snap & Count, or upload a photo.'}
                </p>
              )}
            </div>

            {/* Action Controls */}
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleUploadPhoto}
                className="hidden"
              />

              <div className="flex items-center gap-2">
                {frozenUrl ? (
                  <button
                    type="button"
                    onClick={handleRetake}
                    className={`${onLogTransaction ? 'flex-1' : ''} am-glow-btn am-glow-neutral inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold px-3.5 py-2.5 cursor-pointer`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retake
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!modelReady || scanning}
                    onClick={() => fileInputRef.current?.click()}
                    className={`${!cameraReady && onLogTransaction ? 'flex-1' : ''} am-glow-btn am-glow-neutral inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold px-3.5 py-2.5 cursor-pointer`}
                    title="Upload or take a photo"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Photo
                  </button>
                )}

                {!frozenUrl && cameraReady && (
                  <button
                    type="button"
                    disabled={!modelReady || scanning}
                    onClick={handleSnap}
                    className="am-glow-btn am-glow-emerald flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm font-semibold px-3.5 py-2.5 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    Snap &amp; Count
                  </button>
                )}

                {onUseAmount && !onLogTransaction && (
                  <button
                    type="button"
                    disabled={totalAmount <= 0}
                    onClick={() => {
                      triggerHaptic('success')
                      onUseAmount(totalAmount)
                      onClose()
                    }}
                    className="am-glow-btn am-glow-emerald flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm font-semibold px-3.5 py-2.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Check className="h-4 w-4" />
                    Use{' '}
                    {totalAmount > 0 ? formatPeso(totalAmount, true) : 'Amount'}
                  </button>
                )}
              </div>

              {/* 1-Tap Log Expense / Log Income Hand-Off (when opened from Center Nav / Sidebar) */}
              {onLogTransaction && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/65">
                  <button
                    type="button"
                    disabled={totalAmount <= 0}
                    onClick={() => {
                      triggerHaptic('success')
                      onLogTransaction('expense', totalAmount)
                    }}
                    className="am-glow-btn am-glow-rose inline-flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm font-semibold py-2.5 px-3 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    Log Expense
                  </button>
                  <button
                    type="button"
                    disabled={totalAmount <= 0}
                    onClick={() => {
                      triggerHaptic('success')
                      onLogTransaction('income', totalAmount)
                    }}
                    className="am-glow-btn am-glow-emerald inline-flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm font-semibold py-2.5 px-3 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowDownLeft className="h-4 w-4" />
                    Log Income
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </ModalPortal>
  )
}

export function CashScannerModal(props: CashScannerModalProps) {
  if (!props.open) return null
  return <CashScannerSheet {...props} />
}
