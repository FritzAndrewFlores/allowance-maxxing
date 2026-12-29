import { describe, expect, it } from 'vitest'
import {
  getOpenRouterModelSpec,
  isOpenRouterModelId,
  parseOpenRouterSseBuffer,
} from '../openRouterClient'

describe('openRouterClient SSE parsing & model helpers', () => {
  it('extracts tokens across chunked SSE buffers and ignores keepalives', () => {
    const chunk1 = [
      ': OPENROUTER PROCESSING',
      'data: {"choices":[{"delta":{"content":"Hello"}}]}',
      'data: {"choices":[{"delta":{"content":null}}]}',
      'data: {"choices":[{"delta":{"content":" Fritz',
    ].join('\n')

    const res1 = parseOpenRouterSseBuffer(chunk1)
    expect(res1.tokens).toEqual(['Hello'])
    expect(res1.done).toBe(false)
    expect(res1.remainder).toBe('data: {"choices":[{"delta":{"content":" Fritz')

    const chunk2 = `${res1.remainder}"}}]}\r\ndata: [DONE]\r\n`
    const res2 = parseOpenRouterSseBuffer(chunk2)
    expect(res2.tokens).toEqual([' Fritz'])
    expect(res2.done).toBe(true)
    expect(res2.remainder).toBe('')
  })

  it('ignores malformed JSON data lines safely', () => {
    const res = parseOpenRouterSseBuffer(
      'data: {broken json\ndata: {"choices":[{"delta":{"content":"OK"}}]}\n',
    )
    expect(res.tokens).toEqual(['OK'])
    expect(res.done).toBe(false)
  })

  it('validates known OpenRouter model IDs and resolves specs', () => {
    expect(isOpenRouterModelId('or:openrouter/free')).toBe(true)
    expect(isOpenRouterModelId('or:deepseek/deepseek-r1:free')).toBe(true)
    expect(isOpenRouterModelId('unknown-model')).toBe(false)
    expect(getOpenRouterModelSpec('or:qwen/qwen3-32b:free').apiModel).toBe(
      'qwen/qwen3-32b:free',
    )
  })
})
