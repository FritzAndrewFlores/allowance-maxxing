import {
  getVaultOpenRouterKey,
  hasVaultOpenRouterKey,
  loadVaultAiKeys,
} from './aiKeyVault'

export type OpenRouterModelId =
  | 'or:openrouter/free'
  | 'or:deepseek/deepseek-r1:free'
  | 'or:qwen/qwen3-32b:free'
  | 'or:meta-llama/llama-3.3-70b-instruct:free'
  | 'or:mistralai/mistral-small-3.1-24b-instruct:free'

export interface OpenRouterModelSpec {
  readonly id: OpenRouterModelId
  readonly apiModel: string
  readonly name: string
  readonly badge: string
}

export const OPENROUTER_MODELS: readonly OpenRouterModelSpec[] = [
  {
    id: 'or:openrouter/free',
    apiModel: 'openrouter/free',
    name: 'OpenRouter Auto',
    badge: 'Free',
  },
  {
    id: 'or:deepseek/deepseek-r1:free',
    apiModel: 'deepseek/deepseek-r1:free',
    name: 'DeepSeek R1',
    badge: 'Free',
  },
  {
    id: 'or:qwen/qwen3-32b:free',
    apiModel: 'qwen/qwen3-32b:free',
    name: 'Qwen 3 32B',
    badge: 'Free',
  },
  {
    id: 'or:meta-llama/llama-3.3-70b-instruct:free',
    apiModel: 'meta-llama/llama-3.3-70b-instruct:free',
    name: 'Llama 3.3 70B',
    badge: 'Free',
  },
  {
    id: 'or:mistralai/mistral-small-3.1-24b-instruct:free',
    apiModel: 'mistralai/mistral-small-3.1-24b-instruct:free',
    name: 'Mistral Small 3.1',
    badge: 'Free',
  },
] as const

const OPENROUTER_ID_SET = new Set<string>(OPENROUTER_MODELS.map((m) => m.id))
const OPENROUTER_KEY_STORAGE = 'am_openrouter_api_key_v1'

export function isOpenRouterModelId(value: unknown): value is OpenRouterModelId {
  return typeof value === 'string' && OPENROUTER_ID_SET.has(value)
}

export function getOpenRouterModelSpec(
  id: OpenRouterModelId,
): OpenRouterModelSpec {
  return OPENROUTER_MODELS.find((m) => m.id === id) ?? OPENROUTER_MODELS[0]
}

export function hasEnvOpenRouterKey(): boolean {
  return (
    hasVaultOpenRouterKey() ||
    ((import.meta.env.VITE_OPENROUTER_API_KEY as string | undefined)?.trim()
      ?.length ?? 0) > 0
  )
}

export function readOpenRouterApiKey(): string {
  const vaultKey = getVaultOpenRouterKey()
  if (vaultKey) return vaultKey
  const envKey =
    (import.meta.env.VITE_OPENROUTER_API_KEY as string | undefined)?.trim() ??
    ''
  if (envKey) return envKey
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(OPENROUTER_KEY_STORAGE)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function readByokOpenRouterKey(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(OPENROUTER_KEY_STORAGE)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function saveOpenRouterApiKey(key: string): void {
  if (typeof window === 'undefined') return
  try {
    const trimmed = key.trim()
    if (trimmed) {
      window.localStorage.setItem(OPENROUTER_KEY_STORAGE, trimmed)
    } else {
      window.localStorage.removeItem(OPENROUTER_KEY_STORAGE)
    }
  } catch {
    // Ignore storage errors
  }
}

export function isOpenRouterConfigured(): boolean {
  return readOpenRouterApiKey().length > 0
}

export interface OpenRouterChatMessage {
  role: 'user' | 'assistant'
  content: string
}

interface OpenRouterSseChunk {
  choices?: Array<{
    delta?: {
      content?: string | null
    }
  }>
}

/**
 * Parses an incoming SSE text buffer from OpenRouter's `/chat/completions`
 * stream, returning extracted text deltas and any incomplete trailing line.
 */
export function parseOpenRouterSseBuffer(buffer: string): {
  tokens: string[]
  remainder: string
  done: boolean
} {
  const lines = buffer.split(/\r?\n/)
  const remainder = lines.pop() ?? ''
  const tokens: string[] = []
  let done = false

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) continue
    const payload = trimmed.slice(5).trim()
    if (!payload) continue
    if (payload === '[DONE]') {
      done = true
      continue
    }
    try {
      const parsed = JSON.parse(payload) as OpenRouterSseChunk
      const delta = parsed.choices?.[0]?.delta?.content
      if (typeof delta === 'string' && delta.length > 0) {
        tokens.push(delta)
      }
    } catch {
      // ignore non-JSON keepalive lines
    }
  }

  return { tokens, remainder, done }
}

export async function streamOpenRouterChat({
  modelId,
  systemPrompt,
  messages,
  signal,
  onToken,
}: {
  modelId: OpenRouterModelId
  systemPrompt: string
  messages: OpenRouterChatMessage[]
  signal?: AbortSignal
  onToken?: (token: string) => void
}): Promise<{ text: string; aborted: boolean }> {
  let apiKey = readOpenRouterApiKey()
  if (!apiKey) {
    await loadVaultAiKeys()
    apiKey = readOpenRouterApiKey()
  }
  if (!apiKey) {
    throw new Error(
      'Add a free OpenRouter API key inside OpenRouter models, or switch to an Offline model.',
    )
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'You are offline. Switch to an Offline model to chat without internet.',
    )
  }

  const spec = getOpenRouterModelSpec(modelId)

  let response: Response
  try {
    response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer':
          typeof window !== 'undefined'
            ? window.location.origin
            : 'https://allowancemaxxing.web.app',
        'X-Title': 'FritzGPT - Allowance Maxxing',
      },
      body: JSON.stringify({
        model: spec.apiModel,
        stream: true,
        temperature: 0.25,
        max_tokens: 2048,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
      }),
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { text: '', aborted: true }
    }
    throw new Error(
      'Could not reach OpenRouter. Check your internet connection or switch models.',
    )
  }

  if (!response.ok) {
    let apiMessage = ''
    try {
      const errBody = (await response.json()) as {
        error?: { message?: string }
      }
      apiMessage = errBody.error?.message ?? ''
    } catch {
      // ignore
    }
    if (response.status === 429) {
      throw new Error(
        'This free OpenRouter model is rate-limited right now. Try OpenRouter Auto or Gemini 3.5 Flash-Lite.',
      )
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        apiMessage || 'OpenRouter API key was rejected. Check your key.',
      )
    }
    throw new Error(
      apiMessage || `OpenRouter request failed (HTTP ${response.status}).`,
    )
  }

  if (!response.body) {
    throw new Error('OpenRouter returned an empty stream.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''
  let aborted = false

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parsed = parseOpenRouterSseBuffer(buffer)
      buffer = parsed.remainder

      for (const delta of parsed.tokens) {
        fullText += delta
        onToken?.(delta)
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      aborted = true
    } else {
      throw err
    }
  } finally {
    reader.releaseLock()
  }

  return { text: fullText.trim(), aborted }
}
