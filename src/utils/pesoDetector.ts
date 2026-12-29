import type * as OrtTypes from 'onnxruntime-web/wasm'

export const MODEL_INPUT_SIZE = 512
export const MODEL_URL = '/models/peso-detector.onnx'

export interface PesoClassInfo {
  id: number
  key: string
  label: string
  shortLabel: string
  value: number
  kind: 'coin' | 'bill'
  color: string
}

/**
 * Exact 11-class order from our trained YOLOv11-nano Philippine Peso model.
 */
export const PESO_CLASSES: readonly PesoClassInfo[] = [
  {
    id: 0,
    key: '1_coin',
    label: '₱1 Coin',
    shortLabel: '₱1',
    value: 1,
    kind: 'coin',
    color: '#94a3b8',
  },
  {
    id: 1,
    key: '5_coin',
    label: '₱5 Coin',
    shortLabel: '₱5',
    value: 5,
    kind: 'coin',
    color: '#cbd5e1',
  },
  {
    id: 2,
    key: '10_coin',
    label: '₱10 Coin',
    shortLabel: '₱10',
    value: 10,
    kind: 'coin',
    color: '#e2e8f0',
  },
  {
    id: 3,
    key: '20_coin',
    label: '₱20 Coin',
    shortLabel: '₱20c',
    value: 20,
    kind: 'coin',
    color: '#fbbf24',
  },
  {
    id: 4,
    key: '20_bill',
    label: '₱20 Bill',
    shortLabel: '₱20',
    value: 20,
    kind: 'bill',
    color: '#fb923c',
  },
  {
    id: 5,
    key: '50_bill',
    label: '₱50 Bill',
    shortLabel: '₱50',
    value: 50,
    kind: 'bill',
    color: '#f87171',
  },
  {
    id: 6,
    key: '100_bill',
    label: '₱100 Bill',
    shortLabel: '₱100',
    value: 100,
    kind: 'bill',
    color: '#a78bfa',
  },
  {
    id: 7,
    key: '200_bill',
    label: '₱200 Bill',
    shortLabel: '₱200',
    value: 200,
    kind: 'bill',
    color: '#34d399',
  },
  {
    id: 8,
    key: '500_bill',
    label: '₱500 Bill',
    shortLabel: '₱500',
    value: 500,
    kind: 'bill',
    color: '#facc15',
  },
  {
    id: 9,
    key: '1000_bill',
    label: '₱1,000 Bill',
    shortLabel: '₱1,000',
    value: 1000,
    kind: 'bill',
    color: '#38bdf8',
  },
  {
    id: 10,
    key: '1000_polymer',
    label: '₱1,000 Polymer',
    shortLabel: '₱1,000',
    value: 1000,
    kind: 'bill',
    color: '#22d3ee',
  },
] as const

export interface LetterboxMeta {
  scale: number
  padX: number
  padY: number
  resizedW: number
  resizedH: number
}

export interface PesoDetection {
  classId: number
  key: string
  label: string
  shortLabel: string
  value: number
  kind: 'coin' | 'bill'
  color: string
  confidence: number
  /** Normalized bounding box [0..1] in original source image space */
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface PesoBreakdownItem {
  classId: number
  key: string
  label: string
  value: number
  color: string
  count: number
  subtotal: number
}

export interface PesoScanResult {
  detections: PesoDetection[]
  total: number
  breakdown: PesoBreakdownItem[]
  inferenceMs: number
}

export function computeLetterbox(
  srcW: number,
  srcH: number,
  targetSize = MODEL_INPUT_SIZE,
): LetterboxMeta {
  const safeW = Math.max(1, srcW)
  const safeH = Math.max(1, srcH)
  const scale = Math.min(targetSize / safeW, targetSize / safeH)
  const resizedW = Math.round(safeW * scale)
  const resizedH = Math.round(safeH * scale)
  const padX = Math.floor((targetSize - resizedW) / 2)
  const padY = Math.floor((targetSize - resizedH) / 2)
  return { scale, padX, padY, resizedW, resizedH }
}

function computeIoU(a: PesoDetection, b: PesoDetection): number {
  const interX1 = Math.max(a.x1, b.x1)
  const interY1 = Math.max(a.y1, b.y1)
  const interX2 = Math.min(a.x2, b.x2)
  const interY2 = Math.min(a.y2, b.y2)
  const interArea =
    Math.max(0, interX2 - interX1) * Math.max(0, interY2 - interY1)
  if (interArea <= 0) return 0
  const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1)
  const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1)
  const denom = areaA + areaB - interArea
  return denom > 0 ? interArea / denom : 0
}

/**
 * Decodes raw YOLOv11 ONNX output tensor of shape [1, 4 + numClasses, numAnchors]
 * into deduplicated normalized detections in original source image coordinates.
 */
export function decodeYolo11Output(
  data: Float32Array,
  numAnchors: number,
  srcW: number,
  srcH: number,
  letterbox: LetterboxMeta,
  options?: {
    confThreshold?: number
    iouThreshold?: number
    agnosticIouThreshold?: number
    maxDetections?: number
  },
): PesoDetection[] {
  const confThreshold = options?.confThreshold ?? 0.45
  const iouThreshold = options?.iouThreshold ?? 0.45
  const agnosticIouThreshold = options?.agnosticIouThreshold ?? 0.58
  const maxDetections = options?.maxDetections ?? 40
  const numClasses = PESO_CLASSES.length

  const candidates: PesoDetection[] = []

  for (let i = 0; i < numAnchors; i++) {
    let bestClass = -1
    let bestScore = confThreshold
    for (let c = 0; c < numClasses; c++) {
      const score = data[(4 + c) * numAnchors + i]
      if (score > bestScore) {
        bestScore = score
        bestClass = c
      }
    }
    if (bestClass < 0) continue

    const cx = data[i]
    const cy = data[numAnchors + i]
    const bw = data[2 * numAnchors + i]
    const bh = data[3 * numAnchors + i]

    // Un-letterbox back into original source pixel space, then normalize [0..1]
    const x1Px = (cx - bw / 2 - letterbox.padX) / letterbox.scale
    const y1Px = (cy - bh / 2 - letterbox.padY) / letterbox.scale
    const x2Px = (cx + bw / 2 - letterbox.padX) / letterbox.scale
    const y2Px = (cy + bh / 2 - letterbox.padY) / letterbox.scale

    const x1 = Math.max(0, Math.min(1, x1Px / srcW))
    const y1 = Math.max(0, Math.min(1, y1Px / srcH))
    const x2 = Math.max(0, Math.min(1, x2Px / srcW))
    const y2 = Math.max(0, Math.min(1, y2Px / srcH))
    if (x2 <= x1 || y2 <= y1) continue

    const meta = PESO_CLASSES[bestClass]
    candidates.push({
      classId: meta.id,
      key: meta.key,
      label: meta.label,
      shortLabel: meta.shortLabel,
      value: meta.value,
      kind: meta.kind,
      color: meta.color,
      confidence: bestScore,
      x1,
      y1,
      x2,
      y2,
    })
  }

  // Sort descending by confidence and apply NMS (per-class + class-agnostic to prevent double counting)
  candidates.sort((a, b) => b.confidence - a.confidence)
  const kept: PesoDetection[] = []

  for (const det of candidates) {
    let suppressed = false
    for (const prev of kept) {
      const iou = computeIoU(det, prev)
      if (
        (det.classId === prev.classId && iou > iouThreshold) ||
        iou > agnosticIouThreshold
      ) {
        suppressed = true
        break
      }
    }
    if (!suppressed) {
      kept.push(det)
      if (kept.length >= maxDetections) break
    }
  }

  return kept
}

export function summarizeDetections(detections: PesoDetection[]): {
  total: number
  breakdown: PesoBreakdownItem[]
} {
  const counts = new Map<number, number>()
  for (const d of detections) {
    counts.set(d.classId, (counts.get(d.classId) ?? 0) + 1)
  }

  const breakdown: PesoBreakdownItem[] = []
  let total = 0

  for (const [classId, count] of counts.entries()) {
    const meta = PESO_CLASSES[classId]
    if (!meta || count <= 0) continue
    const subtotal = meta.value * count
    total += subtotal
    breakdown.push({
      classId: meta.id,
      key: meta.key,
      label: meta.label,
      value: meta.value,
      color: meta.color,
      count,
      subtotal,
    })
  }

  breakdown.sort((a, b) => b.value - a.value || a.classId - b.classId)
  return { total, breakdown }
}

// Lazy singleton runtime & session (loaded only when user opens Cash Scanner)
let ortModulePromise: Promise<typeof OrtTypes> | null = null
let sessionPromise: Promise<OrtTypes.InferenceSession> | null = null
let offscreenCanvas: HTMLCanvasElement | null = null
let offscreenCtx: CanvasRenderingContext2D | null = null
let inputBuffer: Float32Array | null = null

async function getOrt(): Promise<typeof OrtTypes> {
  if (!ortModulePromise) {
    ortModulePromise = import('onnxruntime-web/wasm').then((mod) => {
      mod.env.wasm.wasmPaths = '/ort/'
      mod.env.wasm.numThreads = 1
      mod.env.wasm.proxy = false
      return mod
    })
  }
  return ortModulePromise
}

export async function preloadPesoModel(): Promise<OrtTypes.InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const ort = await getOrt()
      return ort.InferenceSession.create(MODEL_URL, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
    })().catch((err) => {
      sessionPromise = null
      throw err
    })
  }
  return sessionPromise
}

function getPreprocessContext() {
  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement('canvas')
    offscreenCanvas.width = MODEL_INPUT_SIZE
    offscreenCanvas.height = MODEL_INPUT_SIZE
    offscreenCtx = offscreenCanvas.getContext('2d', {
      willReadFrequently: true,
    })
  }
  if (!inputBuffer) {
    inputBuffer = new Float32Array(3 * MODEL_INPUT_SIZE * MODEL_INPUT_SIZE)
  }
  return { ctx: offscreenCtx, buffer: inputBuffer }
}

export async function detectPesoFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  options?: { confThreshold?: number },
): Promise<PesoScanResult> {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height

  if (srcW <= 0 || srcH <= 0) {
    return { detections: [], total: 0, breakdown: [], inferenceMs: 0 }
  }

  const [ort, session] = await Promise.all([getOrt(), preloadPesoModel()])
  const { ctx, buffer } = getPreprocessContext()
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for cash scanner.')
  }

  const start = performance.now()
  const lb = computeLetterbox(srcW, srcH, MODEL_INPUT_SIZE)

  // Ultralytics standard 114 gray letterbox background
  ctx.fillStyle = '#727272'
  ctx.fillRect(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE)
  ctx.drawImage(source, lb.padX, lb.padY, lb.resizedW, lb.resizedH)

  const imgData = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE).data
  const planeSize = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE
  for (let i = 0; i < planeSize; i++) {
    const base = i * 4
    buffer[i] = imgData[base] / 255
    buffer[planeSize + i] = imgData[base + 1] / 255
    buffer[2 * planeSize + i] = imgData[base + 2] / 255
  }

  const inputName = session.inputNames[0]
  const outputName = session.outputNames[0]
  const tensor = new ort.Tensor('float32', buffer, [
    1,
    3,
    MODEL_INPUT_SIZE,
    MODEL_INPUT_SIZE,
  ])

  const outputs = await session.run({ [inputName]: tensor })
  const outTensor = outputs[outputName]
  const outData = outTensor.data as Float32Array
  const numAnchors = outTensor.dims[2]

  const detections = decodeYolo11Output(outData, numAnchors, srcW, srcH, lb, {
    confThreshold: options?.confThreshold ?? 0.45,
  })
  const { total, breakdown } = summarizeDetections(detections)
  const inferenceMs = Math.round(performance.now() - start)

  return { detections, total, breakdown, inferenceMs }
}
