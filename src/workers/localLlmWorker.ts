import {
  env,
  InterruptableStoppingCriteria,
  pipeline,
  StoppingCriteriaList,
  TextStreamer,
  type TextGenerationPipeline,
} from '@huggingface/transformers'

// Force remote fetch once + permanent CacheStorage caching for 100% offline reuse
env.allowLocalModels = false
env.useBrowserCache = true

export interface WorkerChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type WorkerInboundMessage =
  | {
      type: 'load'
      id: number
      repoId: string
      webgpuOnly?: boolean
      webgpuDtype?: 'q4f16' | 'q4'
      wasmDtype?: 'q4' | 'q8'
    }
  | {
      type: 'generate'
      id: number
      repoId: string
      webgpuOnly?: boolean
      webgpuDtype?: 'q4f16' | 'q4'
      wasmDtype?: 'q4' | 'q8'
      messages: WorkerChatMessage[]
    }
  | { type: 'abort' }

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
      phase: 'downloading' | 'initializing'
      file?: string
    }
  | { type: 'loaded'; id: number; device: 'webgpu' | 'wasm' }
  | { type: 'token'; id: number; token: string }
  | {
      type: 'done'
      id: number
      text: string
      device: 'webgpu' | 'wasm'
      aborted?: boolean
    }
  | { type: 'error'; id: number; message: string }

let activeRepoId: string | null = null
let activeDevice: 'webgpu' | 'wasm' = 'wasm'
let webGpuFailedOnDevice = false
let generatorPromise: Promise<TextGenerationPipeline> | null = null
const stoppingCriteria = new InterruptableStoppingCriteria()

function post(msg: WorkerOutboundMessage) {
  self.postMessage(msg)
}

function isWeightFile(file?: string): boolean {
  if (!file) return false
  return /\.onnx(?:_data(?:_\d+)?)?$/i.test(file)
}

async function detectWorkerWebGpu(): Promise<boolean> {
  if (webGpuFailedOnDevice) return false
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown> }
    }
    if (!nav.gpu) return false
    const adapter = await nav.gpu.requestAdapter()
    return Boolean(adapter)
  } catch {
    return false
  }
}

async function createPipelineForDevice(
  repoId: string,
  device: 'webgpu' | 'wasm',
  dtype: 'q4f16' | 'q4' | 'q8',
  requestId: number,
  progressState: {
    files: Map<string, { loaded: number; total: number }>
    highWater: number
    notifiedInit: boolean
  },
): Promise<TextGenerationPipeline> {
  const gen = (await pipeline('text-generation', repoId, {
    dtype,
    device,
    progress_callback: (info: ProgressPayload) => {
      // Only track real ONNX weight files so tiny config/tokenizer JSON files
      // never spike the progress bar to 100% and reset back to 1%.
      if (!isWeightFile(info.file)) return

      if (
        info.file &&
        typeof info.loaded === 'number' &&
        typeof info.total === 'number' &&
        info.total > 0
      ) {
        progressState.files.set(info.file, {
          loaded: Math.min(info.loaded, info.total),
          total: info.total,
        })
        let loaded = 0
        let total = 0
        for (const entry of progressState.files.values()) {
          loaded += entry.loaded
          total += entry.total
        }
        const rawPct = total > 0 ? Math.round((loaded / total) * 100) : 0
        if (rawPct >= 100) {
          progressState.highWater = 99
          if (!progressState.notifiedInit) {
            progressState.notifiedInit = true
            post({
              type: 'progress',
              id: requestId,
              progress: 99,
              phase: 'initializing',
              file: info.file,
            })
          }
        } else {
          const monotonicPct = Math.max(
            progressState.highWater,
            Math.min(98, rawPct),
          )
          if (monotonicPct > progressState.highWater || progressState.highWater === 0) {
            progressState.highWater = Math.max(1, monotonicPct)
            post({
              type: 'progress',
              id: requestId,
              progress: progressState.highWater,
              phase: 'downloading',
              file: info.file,
            })
          }
        }
      } else if (info.status === 'done' && !progressState.notifiedInit) {
        progressState.highWater = 99
        progressState.notifiedInit = true
        post({
          type: 'progress',
          id: requestId,
          progress: 99,
          phase: 'initializing',
          file: info.file,
        })
      }
    },
  })) as TextGenerationPipeline
  activeDevice = device
  return gen
}

async function getGenerator(
  opts: {
    repoId: string
    webgpuOnly?: boolean
    webgpuDtype?: 'q4f16' | 'q4'
    wasmDtype?: 'q4' | 'q8'
  },
  requestId: number,
): Promise<TextGenerationPipeline> {
  if (generatorPromise && activeRepoId === opts.repoId) {
    return generatorPromise
  }

  // Dispose previous pipeline if user switched offline models
  if (generatorPromise) {
    const prev = await generatorPromise.catch(() => null)
    if (prev && typeof prev.dispose === 'function') {
      await prev.dispose().catch(() => {})
    }
    generatorPromise = null
  }

  activeRepoId = opts.repoId
  const progressState = {
    files: new Map<string, { loaded: number; total: number }>(),
    highWater: 0,
    notifiedInit: false,
  }

  generatorPromise = (async () => {
    const canUseWebGpu = await detectWorkerWebGpu()
    if (canUseWebGpu) {
      try {
        return await createPipelineForDevice(
          opts.repoId,
          'webgpu',
          opts.webgpuDtype ?? 'q4f16',
          requestId,
          progressState,
        )
      } catch (err) {
        if (opts.webgpuOnly) {
          throw new Error(
            err instanceof Error
              ? `WebGPU required for this model: ${err.message}`
              : 'This large model requires WebGPU support on your device.',
          )
        }
        // Mark WebGPU failed for this session so subsequent calls go straight to WASM
        webGpuFailedOnDevice = true
        progressState.notifiedInit = true
        post({
          type: 'progress',
          id: requestId,
          progress: Math.max(progressState.highWater, 50),
          phase: 'initializing',
        })
        return await createPipelineForDevice(
          opts.repoId,
          'wasm',
          opts.wasmDtype ?? 'q4',
          requestId,
          progressState,
        )
      }
    }

    if (opts.webgpuOnly) {
      throw new Error(
        'This model requires WebGPU (available on Chrome/Edge desktop or newer Android phones). Pick a smaller offline model for CPU mode.',
      )
    }

    return await createPipelineForDevice(
      opts.repoId,
      'wasm',
      opts.wasmDtype ?? 'q4',
      requestId,
      progressState,
    )
  })().catch((err) => {
    generatorPromise = null
    activeRepoId = null
    throw err
  })

  return generatorPromise
}

/**
 * Strips `<think>...</think>` reasoning tags emitted by Qwen3 / SmolLM3
 * models so users only see clean final answers.
 */
function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
}

self.addEventListener(
  'message',
  async (event: MessageEvent<WorkerInboundMessage>) => {
    const msg = event.data
    if (!msg) return

    if (msg.type === 'abort') {
      stoppingCriteria.interrupt()
      return
    }

    try {
      if (msg.type === 'load') {
        await getGenerator(msg, msg.id)
        post({ type: 'loaded', id: msg.id, device: activeDevice })
        return
      }

      if (msg.type === 'generate') {
        stoppingCriteria.reset()
        const generator = await getGenerator(msg, msg.id)
        let rawText = ''
        let insideThink = false
        let pendingTagBuf = ''

        const streamer = new TextStreamer(generator.tokenizer, {
          skip_prompt: true,
          skip_special_tokens: true,
          callback_function: (token: string) => {
            if (!token) return
            rawText += token
            pendingTagBuf += token

            // Filter out <think>...</think> tokens cleanly during streaming
            while (pendingTagBuf.length > 0) {
              if (insideThink) {
                const closeIdx = pendingTagBuf.toLowerCase().indexOf('</think>')
                if (closeIdx === -1) {
                  // Keep only last 8 chars in case </think> splits across chunks
                  if (pendingTagBuf.length > 8) {
                    pendingTagBuf = pendingTagBuf.slice(-8)
                  }
                  break
                }
                pendingTagBuf = pendingTagBuf.slice(closeIdx + 8)
                insideThink = false
              } else {
                const openIdx = pendingTagBuf.toLowerCase().indexOf('<think>')
                if (openIdx !== -1) {
                  const before = pendingTagBuf.slice(0, openIdx)
                  if (before) post({ type: 'token', id: msg.id, token: before })
                  pendingTagBuf = pendingTagBuf.slice(openIdx + 7)
                  insideThink = true
                } else if (pendingTagBuf.includes('<')) {
                  // Possible partial `<think>` tag at end — hold back from `<`
                  const ltIdx = pendingTagBuf.lastIndexOf('<')
                  if (ltIdx > 0) {
                    post({
                      type: 'token',
                      id: msg.id,
                      token: pendingTagBuf.slice(0, ltIdx),
                    })
                    pendingTagBuf = pendingTagBuf.slice(ltIdx)
                  }
                  break
                } else {
                  post({ type: 'token', id: msg.id, token: pendingTagBuf })
                  pendingTagBuf = ''
                }
              }
            }
          },
        })

        const criteriaList = new StoppingCriteriaList()
        criteriaList.push(stoppingCriteria)

        // Append /no_think to system message so Qwen3/SmolLM3 answer directly
        const preparedMessages = msg.messages.map((m, i) =>
          i === 0 && m.role === 'system'
            ? { ...m, content: `${m.content}\n/no_think` }
            : m,
        )

        await generator(preparedMessages, {
          max_new_tokens: 220,
          do_sample: false,
          repetition_penalty: 1.08,
          streamer,
          stopping_criteria: criteriaList,
        })

        // Flush any non-think tail
        if (!insideThink && pendingTagBuf) {
          post({ type: 'token', id: msg.id, token: pendingTagBuf })
        }

        post({
          type: 'done',
          id: msg.id,
          text: stripThinkBlocks(rawText),
          device: activeDevice,
          aborted: stoppingCriteria.interrupted,
        })
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Local AI generation failed on this device.'
      post({ type: 'error', id: msg.id, message })
    }
  },
)
