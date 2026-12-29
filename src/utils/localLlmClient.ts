import type { WorkerChatMessage } from '../workers/localLlmWorker'

export type LocalLlmTier =
  | 'qwen3-0.6b'
  | 'gemma3-1b'
  | 'llama3.2-1b'
  | 'qwen3-1.7b'
  | 'smollm3-3b'
  | 'qwen3-4b'

export interface LocalLlmModelSpec {
  readonly id: LocalLlmTier
  readonly name: string
  readonly shortName: string
  readonly sizeLabel: string
  readonly repoId: string
  readonly cacheMatchFragment: string
  readonly webgpuOnly?: boolean
  readonly webgpuDtype?: 'q4f16' | 'q4'
  readonly wasmDtype?: 'q4' | 'q8'
}

export const LOCAL_LLM_MODELS: readonly LocalLlmModelSpec[] = [
  {
    id: 'qwen3-0.6b',
    name: 'Qwen 3 0.6B',
    shortName: 'Qwen 3 0.6B',
    sizeLabel: '~450 MB',
    repoId: 'onnx-community/Qwen3-0.6B-ONNX',
    cacheMatchFragment: 'Qwen3-0.6B-ONNX',
    webgpuDtype: 'q4f16',
    wasmDtype: 'q4',
  },
  {
    id: 'gemma3-1b',
    name: 'Gemma 3 1B',
    shortName: 'Gemma 3 1B',
    sizeLabel: '~700 MB',
    repoId: 'onnx-community/gemma-3-1b-it-ONNX-GQA',
    cacheMatchFragment: 'gemma-3-1b-it-ONNX-GQA',
    webgpuDtype: 'q4f16',
    wasmDtype: 'q4',
  },
  {
    id: 'llama3.2-1b',
    name: 'Llama 3.2 1B',
    shortName: 'Llama 3.2 1B',
    sizeLabel: '~750 MB',
    repoId: 'onnx-community/Llama-3.2-1B-Instruct-ONNX',
    cacheMatchFragment: 'Llama-3.2-1B-Instruct-ONNX',
    webgpuDtype: 'q4f16',
    wasmDtype: 'q4',
  },
  {
    id: 'qwen3-1.7b',
    name: 'Qwen 3 1.7B',
    shortName: 'Qwen 3 1.7B',
    sizeLabel: '~1.1 GB',
    repoId: 'onnx-community/Qwen3-1.7B-ONNX',
    cacheMatchFragment: 'Qwen3-1.7B-ONNX',
    webgpuDtype: 'q4f16',
    wasmDtype: 'q4',
  },
  {
    id: 'smollm3-3b',
    name: 'SmolLM3 3B',
    shortName: 'SmolLM3 3B',
    sizeLabel: '~1.8 GB',
    repoId: 'HuggingFaceTB/SmolLM3-3B-ONNX',
    cacheMatchFragment: 'SmolLM3-3B-ONNX',
    webgpuDtype: 'q4f16',
    wasmDtype: 'q4',
  },
  {
    id: 'qwen3-4b',
    name: 'Qwen 3 4B',
    shortName: 'Qwen 3 4B',
    sizeLabel: '~2.4 GB',
    repoId: 'onnx-community/Qwen3-4B-ONNX',
    cacheMatchFragment: 'Qwen3-4B-ONNX',
    webgpuOnly: true,
    webgpuDtype: 'q4f16',
  },
] as const

const LOCAL_MODEL_ID_SET = new Set<string>(LOCAL_LLM_MODELS.map((m) => m.id))
const SELECTED_TIER_KEY = 'am_local_llm_tier_v2'
const READY_MODELS_KEY = 'am_local_llm_ready_v2'
const TRANSFORMERS_CACHE_NAME = 'transformers-cache'

export function isLocalLlmTier(value: unknown): value is LocalLlmTier {
  return typeof value === 'string' && LOCAL_MODEL_ID_SET.has(value)
}

export function getLlmModelSpec(tier: LocalLlmTier): LocalLlmModelSpec {
  return LOCAL_LLM_MODELS.find((m) => m.id === tier) ?? LOCAL_LLM_MODELS[0]
}

export function readSavedLlmTier(): LocalLlmTier {
  if (typeof window === 'undefined') return 'qwen3-0.6b'
  try {
    const raw = window.localStorage.getItem(SELECTED_TIER_KEY)
    return isLocalLlmTier(raw) ? raw : 'qwen3-0.6b'
  } catch {
    return 'qwen3-0.6b'
  }
}

export function saveLlmTier(tier: LocalLlmTier): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SELECTED_TIER_KEY, tier)
  } catch {
    // Ignore storage errors
  }
}

function readVerifiedReadySet(): Set<LocalLlmTier> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = window.localStorage.getItem(READY_MODELS_KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw) as unknown
    if (!Array.isArray(arr)) return new Set()
    return new Set(arr.filter((v): v is LocalLlmTier => isLocalLlmTier(v)))
  } catch {
    return new Set()
  }
}

function setVerifiedReady(tier: LocalLlmTier, ready: boolean): void {
  if (typeof window === 'undefined') return
  try {
    const set = readVerifiedReadySet()
    if (ready) set.add(tier)
    else set.delete(tier)
    window.localStorage.setItem(READY_MODELS_KEY, JSON.stringify(Array.from(set)))
  } catch {
    // Ignore storage errors
  }
}

export async function detectBrowserWebGpu(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false
  try {
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown> }
    }
    if (!nav.gpu) return false
    const adapter = await nav.gpu.requestAdapter()
    return Boolean(adapter)
  } catch {
    return false
  }
}

export async function checkLlmModelCached(
  tier: LocalLlmTier,
): Promise<boolean> {
  if (typeof caches === 'undefined') return false
  const verified = readVerifiedReadySet()
  if (!verified.has(tier)) return false
  const spec = getLlmModelSpec(tier)
  try {
    const hasCache = await caches.has(TRANSFORMERS_CACHE_NAME)
    if (!hasCache) return false
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME)
    const keys = await cache.keys()
    const hasWeights = keys.some(
      (req) =>
        req.url.includes(spec.cacheMatchFragment) &&
        /\.onnx(?:_data(?:_\d+)?)?$/i.test(req.url),
    )
    if (!hasWeights) {
      setVerifiedReady(tier, false)
    }
    return hasWeights
  } catch {
    return false
  }
}

interface WorkerOutboundMessage {
  type: 'progress' | 'loaded' | 'token' | 'done' | 'error'
  id: number
  progress?: number
  phase?: 'downloading' | 'initializing'
  file?: string
  token?: string
  text?: string
  device?: 'webgpu' | 'wasm'
  aborted?: boolean
  message?: string
}

interface PendingLlmRequest {
  resolve: (res: { text: string; device: 'webgpu' | 'wasm'; aborted?: boolean }) => void
  reject: (err: Error) => void
  onProgress?: (pct: number, phase: 'downloading' | 'initializing') => void
  onToken?: (token: string) => void
}

let workerInstance: Worker | null = null
let requestSeq = 0
const pending = new Map<number, PendingLlmRequest>()

function getOrCreateLlmWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('../workers/localLlmWorker.ts', import.meta.url),
      { type: 'module' },
    )
    workerInstance.addEventListener(
      'message',
      (event: MessageEvent<WorkerOutboundMessage>) => {
        const msg = event.data
        if (!msg) return
        const req = pending.get(msg.id)
        if (!req) return

        if (msg.type === 'progress') {
          req.onProgress?.(msg.progress ?? 0, msg.phase ?? 'downloading')
          return
        }

        if (msg.type === 'token') {
          if (msg.token) req.onToken?.(msg.token)
          return
        }

        pending.delete(msg.id)
        if (msg.type === 'loaded') {
          req.resolve({ text: '', device: msg.device ?? 'wasm' })
        } else if (msg.type === 'done') {
          req.resolve({
            text: msg.text ?? '',
            device: msg.device ?? 'wasm',
            aborted: msg.aborted,
          })
        } else if (msg.type === 'error') {
          req.reject(new Error(msg.message || 'Local AI failed.'))
        }
      },
    )
    workerInstance.addEventListener('error', (event) => {
      const err = new Error(
        event.message || 'Local AI worker ran out of memory or crashed.',
      )
      for (const req of pending.values()) {
        req.reject(err)
      }
      pending.clear()
      workerInstance?.terminate()
      workerInstance = null
    })
  }
  return workerInstance
}

export function downloadLocalLlmModel(
  tier: LocalLlmTier,
  onProgress?: (pct: number, phase: 'downloading' | 'initializing') => void,
): Promise<'webgpu' | 'wasm'> {
  const spec = getLlmModelSpec(tier)
  return new Promise<'webgpu' | 'wasm'>((resolve, reject) => {
    const worker = getOrCreateLlmWorker()
    const id = ++requestSeq
    pending.set(id, {
      resolve: (res) => {
        setVerifiedReady(tier, true)
        resolve(res.device)
      },
      reject,
      onProgress,
    })
    worker.postMessage({
      type: 'load',
      id,
      repoId: spec.repoId,
      webgpuOnly: spec.webgpuOnly,
      webgpuDtype: spec.webgpuDtype,
      wasmDtype: spec.wasmDtype,
    })
  })
}

export function streamLocalLlmChat(options: {
  tier: LocalLlmTier
  messages: WorkerChatMessage[]
  onToken: (token: string) => void
  onProgress?: (pct: number, phase: 'downloading' | 'initializing') => void
}): Promise<{ text: string; device: 'webgpu' | 'wasm'; aborted?: boolean }> {
  const spec = getLlmModelSpec(options.tier)
  return new Promise((resolve, reject) => {
    const worker = getOrCreateLlmWorker()
    const id = ++requestSeq
    pending.set(id, {
      resolve,
      reject,
      onToken: options.onToken,
      onProgress: options.onProgress,
    })
    worker.postMessage({
      type: 'generate',
      id,
      repoId: spec.repoId,
      webgpuOnly: spec.webgpuOnly,
      webgpuDtype: spec.webgpuDtype,
      wasmDtype: spec.wasmDtype,
      messages: options.messages,
    })
  })
}

export function abortLocalLlmGeneration(): void {
  workerInstance?.postMessage({ type: 'abort' })
}

export function disposeLocalLlmWorker(): void {
  if (workerInstance) {
    workerInstance.terminate()
    workerInstance = null
  }
  for (const req of pending.values()) {
    req.reject(new Error('Local AI session closed.'))
  }
  pending.clear()
}

export async function clearLocalLlmCache(tier: LocalLlmTier): Promise<void> {
  disposeLocalLlmWorker()
  setVerifiedReady(tier, false)
  if (typeof caches === 'undefined') return
  const spec = getLlmModelSpec(tier)
  try {
    const hasCache = await caches.has(TRANSFORMERS_CACHE_NAME)
    if (!hasCache) return
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME)
    const keys = await cache.keys()
    await Promise.all(
      keys
        .filter((req) => req.url.includes(spec.cacheMatchFragment))
        .map((req) => cache.delete(req)),
    )
  } catch {
    // Ignore cache deletion errors
  }
}
