import {
  getVaultGeminiKey,
  hasVaultGeminiKey,
  loadVaultAiKeys,
  readByokGeminiKey,
} from './aiKeyVault'

export type CloudGeminiModelId =
  | 'gemma-4-31b-it'
  | 'gemma-4-26b-a4b-it'
  | 'gemini-3.5-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-hydrogen'

export interface CloudGeminiModelSpec {
  id: CloudGeminiModelId
  name: string
  badge: string
  badgeTone?: 'emerald' | 'sky' | 'amber'
  description: string
}

export const DEFAULT_CLOUD_MODEL: CloudGeminiModelId = 'gemma-4-31b-it'

export const CLOUD_GEMINI_MODELS: readonly CloudGeminiModelSpec[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    badge: 'Limited',
    badgeTone: 'amber',
    description: 'For complex financial audits & multi-entry fixes',
  },
  {
    id: 'gemini-3.5-flash',
    name: 'Gemini 3.5 Flash',
    badge: 'Smart',
    badgeTone: 'sky',
    description: 'For smart advice & full-app actions',
  },
  {
    id: 'gemma-4-31b-it',
    name: 'Gemma 4 31B',
    badge: 'Default',
    badgeTone: 'emerald',
    description: 'Everyday assistant with generous quota',
  },
  {
    id: 'gemma-4-26b-a4b-it',
    name: 'Gemma 4 26B A4B',
    badge: 'MoE',
    badgeTone: 'emerald',
    description: 'Fast mixture-of-experts open model',
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    badge: 'Fast',
    badgeTone: 'sky',
    description: 'Fastest for quick answers & high quota',
  },
] as const

const CLOUD_MODEL_ID_SET = new Set<string>(
  CLOUD_GEMINI_MODELS.map((m) => m.id),
)

export function isCloudGeminiModelId(
  value: unknown,
): value is CloudGeminiModelId {
  return typeof value === 'string' && CLOUD_MODEL_ID_SET.has(value)
}

export interface GeminiChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface StreamGeminiChatOptions {
  modelId: CloudGeminiModelId
  systemPrompt: string
  messages: GeminiChatMessage[]
  signal?: AbortSignal
  onToken?: (token: string) => void
}

export interface StreamGeminiChatResult {
  text: string
  aborted: boolean
}

function getGeminiApiKey(): string {
  const vaultKey = getVaultGeminiKey()
  if (vaultKey) return vaultKey
  const byok = readByokGeminiKey()
  if (byok) return byok
  // Local dev fallback only (production builds keep VITE_GEMINI_API_KEY unset)
  return (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() ?? ''
}

export function hasManagedGeminiKey(): boolean {
  return (
    hasVaultGeminiKey() ||
    ((import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim()?.length ??
      0) > 0
  )
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey().length > 0
}

export function getCloudGeminiModelSpec(
  id: CloudGeminiModelId,
): CloudGeminiModelSpec {
  return (
    CLOUD_GEMINI_MODELS.find((m) => m.id === id) ?? CLOUD_GEMINI_MODELS[0]
  )
}

interface GeminiSseCandidatePart {
  text?: string
  thought?: boolean
}

interface GeminiSseChunk {
  candidates?: Array<{
    content?: {
      parts?: GeminiSseCandidatePart[]
    }
  }>
  error?: {
    message?: string
    code?: number
  }
}

function extractTextFromSseData(jsonStr: string): string {
  try {
    const parsed = JSON.parse(jsonStr) as GeminiSseChunk
    const parts = parsed.candidates?.[0]?.content?.parts
    if (!Array.isArray(parts)) return ''
    let out = ''
    for (const part of parts) {
      if (part.thought) continue
      if (typeof part.text === 'string') {
        out += part.text
      }
    }
    return out
  } catch {
    return ''
  }
}

export async function streamGeminiChat({
  modelId,
  systemPrompt,
  messages,
  signal,
  onToken,
}: StreamGeminiChatOptions): Promise<StreamGeminiChatResult> {
  let apiKey = getGeminiApiKey()
  if (!apiKey) {
    await loadVaultAiKeys()
    apiKey = getGeminiApiKey()
  }
  if (!apiKey) {
    throw new Error(
      'Add a personal Gemini API key in the model menu, or switch to a 100% Offline model.',
    )
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'You are offline. Switch to an On-Device Qwen model to chat without internet.',
    )
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelId,
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))

  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents,
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 2048,
        },
      }),
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { text: '', aborted: true }
    }
    throw new Error(
      'Could not reach cloud AI. Check your internet connection or switch to an On-Device Qwen model.',
    )
  }

  if (!response.ok) {
    let apiMessage = ''
    try {
      const errBody = (await response.json()) as { error?: { message?: string } }
      apiMessage = errBody.error?.message ?? ''
    } catch {
      // ignore parse errors
    }
    if (response.status === 429) {
      throw new Error(
        'Cloud quota limit reached for this model right now. Try Gemini 3.5 Flash-Lite or switch to an On-Device Qwen model.',
      )
    }
    if (response.status === 503) {
      throw new Error(
        'This cloud model is temporarily busy (HTTP 503). Retry in a moment, or switch to Gemini 3.5 Flash-Lite or Offline AI.',
      )
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        apiMessage || 'Gemini API key was rejected or restricted for this domain.',
      )
    }
    throw new Error(apiMessage || `Cloud AI request failed (HTTP ${response.status}).`)
  }

  if (!response.body) {
    throw new Error('Cloud AI returned an empty stream.')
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
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        const chunkText = extractTextFromSseData(payload)
        if (chunkText) {
          fullText += chunkText
          onToken?.(chunkText)
        }
      }
    }

    // Flush any remaining buffered SSE line
    const remaining = buffer.trim()
    if (remaining.startsWith('data:')) {
      const payload = remaining.slice(5).trim()
      if (payload && payload !== '[DONE]') {
        const chunkText = extractTextFromSseData(payload)
        if (chunkText) {
          fullText += chunkText
          onToken?.(chunkText)
        }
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
