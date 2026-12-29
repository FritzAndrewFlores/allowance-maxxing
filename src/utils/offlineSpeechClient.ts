import { cleanWhisperTranscript } from './audioCapture'

const MODEL_READY_STORAGE_KEY = 'am_offline_whisper_tiny_ready_v1'
const TRANSFORMERS_CACHE_NAME = 'transformers-cache'
const MODEL_KEY_FRAGMENT = 'whisper-tiny'

interface WorkerOutboundMessage {
  type: 'progress' | 'loaded' | 'result' | 'error'
  id: number
  progress?: number
  file?: string
  status?: string
  text?: string
  message?: string
}

interface PendingRequest {
  resolve: (value: string) => void
  reject: (err: Error) => void
  onProgress?: (pct: number) => void
}

let workerInstance: Worker | null = null
let idleDisposeTimer: ReturnType<typeof setTimeout> | null = null
let requestSeq = 0
const pending = new Map<number, PendingRequest>()

function cancelIdleDispose(): void {
  if (idleDisposeTimer !== null) {
    clearTimeout(idleDisposeTimer)
    idleDisposeTimer = null
  }
}

function getOrCreateWorker(): Worker {
  cancelIdleDispose()
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('../workers/offlineSpeechWorker.ts', import.meta.url),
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
          req.onProgress?.(msg.progress ?? 0)
          return
        }

        pending.delete(msg.id)
        if (msg.type === 'loaded') {
          markOfflineModelReady(true)
          req.resolve('')
        } else if (msg.type === 'result') {
          markOfflineModelReady(true)
          req.resolve(cleanWhisperTranscript(msg.text ?? ''))
        } else if (msg.type === 'error') {
          req.reject(new Error(msg.message || 'Offline voice failed.'))
        }
      },
    )
    workerInstance.addEventListener('error', (event) => {
      const err = new Error(event.message || 'Offline voice worker crashed.')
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

function markOfflineModelReady(ready: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (ready) {
      window.localStorage.setItem(MODEL_READY_STORAGE_KEY, '1')
    } else {
      window.localStorage.removeItem(MODEL_READY_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

export function readCachedOfflineModelFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(MODEL_READY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Verifies whether Whisper Tiny ONNX files actually exist in CacheStorage
 * (handles cases where the user cleared browser site data).
 */
export async function checkOfflineModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return readCachedOfflineModelFlag()
  try {
    const hasCache = await caches.has(TRANSFORMERS_CACHE_NAME)
    if (!hasCache) {
      markOfflineModelReady(false)
      return false
    }
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME)
    const keys = await cache.keys()
    const hasOnnx = keys.some(
      (req) =>
        req.url.includes(MODEL_KEY_FRAGMENT) && req.url.endsWith('.onnx'),
    )
    markOfflineModelReady(hasOnnx)
    return hasOnnx
  } catch {
    return readCachedOfflineModelFlag()
  }
}

export function downloadOfflineVoiceModel(
  onProgress?: (pct: number) => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const worker = getOrCreateWorker()
    const id = ++requestSeq
    pending.set(id, {
      resolve: () => resolve(),
      reject,
      onProgress,
    })
    worker.postMessage({ type: 'load', id })
  })
}

export function transcribeOfflineAudio(
  pcm16kMono: Float32Array,
  onProgress?: (pct: number) => void,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const worker = getOrCreateWorker()
    const id = ++requestSeq
    pending.set(id, { resolve, reject, onProgress })
    worker.postMessage({ type: 'transcribe', id, audio: pcm16kMono }, [
      pcm16kMono.buffer,
    ])
  })
}

export async function clearOfflineVoiceModelCache(): Promise<void> {
  disposeOfflineSpeechWorker()
  markOfflineModelReady(false)
  if (typeof caches === 'undefined') return
  try {
    const hasCache = await caches.has(TRANSFORMERS_CACHE_NAME)
    if (!hasCache) return
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME)
    const keys = await cache.keys()
    await Promise.all(
      keys
        .filter((req) => req.url.includes(MODEL_KEY_FRAGMENT))
        .map((req) => cache.delete(req)),
    )
  } catch {
    // Ignore cache deletion errors
  }
}

export function disposeOfflineSpeechWorker(): void {
  cancelIdleDispose()
  if (workerInstance) {
    workerInstance.terminate()
    workerInstance = null
  }
  for (const req of pending.values()) {
    req.reject(new Error('Offline voice stopped.'))
  }
  pending.clear()
}

/**
 * Releases ~150–250 MB of idle ONNX/WASM memory after voice modals close,
 * without interrupting any in-flight download or transcription.
 */
export function scheduleOfflineSpeechIdleDispose(delayMs = 5000): void {
  cancelIdleDispose()
  if (!workerInstance) return
  idleDisposeTimer = setTimeout(() => {
    idleDisposeTimer = null
    if (workerInstance && pending.size === 0) {
      workerInstance.terminate()
      workerInstance = null
    }
  }, delayMs)
}
