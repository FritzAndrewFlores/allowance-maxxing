import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers'

export const OFFLINE_WHISPER_MODEL_ID = 'onnx-community/whisper-tiny'

// Force remote fetch once + permanent CacheStorage caching for 100% offline reuse
env.allowLocalModels = false
env.useBrowserCache = true

type WorkerInboundMessage =
  | { type: 'load'; id: number }
  | { type: 'transcribe'; id: number; audio: Float32Array }

interface ProgressPayload {
  status?: string
  file?: string
  progress?: number
  loaded?: number
  total?: number
}

type WorkerOutboundMessage =
  | {
      type: 'progress'
      id: number
      progress: number
      file?: string
      status?: string
    }
  | { type: 'loaded'; id: number }
  | { type: 'result'; id: number; text: string }
  | { type: 'error'; id: number; message: string }

let asrPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null
const fileProgressMap = new Map<string, { loaded: number; total: number }>()
let progressHighWater = 0

function post(msg: WorkerOutboundMessage) {
  self.postMessage(msg)
}

function isWeightFile(file?: string): boolean {
  if (!file) return false
  return /\.onnx(?:_data(?:_\d+)?)?$/i.test(file)
}

function computeAggregateProgress(): number {
  let loaded = 0
  let total = 0
  for (const entry of fileProgressMap.values()) {
    if (entry.total > 0) {
      loaded += Math.min(entry.loaded, entry.total)
      total += entry.total
    }
  }
  if (total <= 0) return progressHighWater
  const pct = Math.min(99, Math.round((loaded / total) * 100))
  progressHighWater = Math.max(progressHighWater, pct)
  return progressHighWater
}

async function getTranscriber(
  requestId: number,
): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!asrPromise) {
    fileProgressMap.clear()
    progressHighWater = 0
    asrPromise = (
      pipeline('automatic-speech-recognition', OFFLINE_WHISPER_MODEL_ID, {
        dtype: {
          encoder_model: 'q8',
          decoder_model_merged: 'q4',
        },
        device: 'wasm',
        progress_callback: (info: ProgressPayload) => {
          // Only track real ONNX weight files so tiny config/tokenizer JSON
          // files never spike progress to 100% and reset back to 1%.
          if (!isWeightFile(info.file)) return

          if (
            info.file &&
            typeof info.loaded === 'number' &&
            typeof info.total === 'number' &&
            info.total > 0
          ) {
            fileProgressMap.set(info.file, {
              loaded: info.loaded,
              total: info.total,
            })
            post({
              type: 'progress',
              id: requestId,
              progress: computeAggregateProgress(),
              file: info.file,
              status: info.status,
            })
          } else if (typeof info.progress === 'number') {
            const pct = Math.min(99, Math.round(info.progress))
            if (pct > progressHighWater) {
              progressHighWater = pct
              post({
                type: 'progress',
                id: requestId,
                progress: progressHighWater,
                file: info.file,
                status: info.status,
              })
            }
          }
        },
      }) as Promise<AutomaticSpeechRecognitionPipeline>
    ).catch((err) => {
      asrPromise = null
      throw err
    })
  }
  return asrPromise
}

self.addEventListener('message', async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data
  if (!msg) return

  try {
    if (msg.type === 'load') {
      await getTranscriber(msg.id)
      post({ type: 'loaded', id: msg.id })
      return
    }

    if (msg.type === 'transcribe') {
      const transcriber = await getTranscriber(msg.id)
      const output = await transcriber(msg.audio, {
        task: 'transcribe',
        chunk_length_s: 15,
        stride_length_s: 2,
      })
      const text = Array.isArray(output)
        ? output.map((item) => item.text ?? '').join(' ')
        : (output.text ?? '')
      post({ type: 'result', id: msg.id, text })
    }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Offline voice transcription failed.'
    post({ type: 'error', id: msg.id, message })
  }
})
