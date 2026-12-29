import { describe, expect, it } from 'vitest'
import {
  isDynamicChunkLoadError,
  shouldAutoReloadOnChunkError,
} from '../lazyWithRetry'

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
}

describe('lazyWithRetry chunk recovery', () => {
  it('detects dynamic import errors across Chromium, Safari, and Firefox', () => {
    expect(
      isDynamicChunkLoadError(
        new TypeError(
          'Failed to fetch dynamically imported module: https://allowancemaxxing.web.app/assets/TransactionsPage-abc.js',
        ),
      ),
    ).toBe(true)
    expect(
      isDynamicChunkLoadError(new TypeError('Importing a module script failed.')),
    ).toBe(true)
    expect(
      isDynamicChunkLoadError(
        new TypeError('error loading dynamically imported module'),
      ),
    ).toBe(true)
    expect(isDynamicChunkLoadError(new Error('Normal application bug'))).toBe(
      false,
    )
  })

  it('auto-reloads at most once within the 15s cooldown window when online', () => {
    const storage = createMemoryStorage()
    const chunkErr = new TypeError(
      'Failed to fetch dynamically imported module',
    )

    // First failure online -> triggers reload
    expect(
      shouldAutoReloadOnChunkError(chunkErr, {
        isOnline: true,
        now: 100_000,
        storage,
      }),
    ).toBe(true)

    // Immediate second failure 2s later -> blocked by cooldown (no infinite reload loop)
    expect(
      shouldAutoReloadOnChunkError(chunkErr, {
        isOnline: true,
        now: 102_000,
        storage,
      }),
    ).toBe(false)

    // Failure 20s later -> allowed again
    expect(
      shouldAutoReloadOnChunkError(chunkErr, {
        isOnline: true,
        now: 120_000,
        storage,
      }),
    ).toBe(true)
  })

  it('does not reload when offline so the ErrorBoundary can explain offline state', () => {
    const storage = createMemoryStorage()
    const chunkErr = new TypeError(
      'Failed to fetch dynamically imported module',
    )
    expect(
      shouldAutoReloadOnChunkError(chunkErr, {
        isOnline: false,
        now: 100_000,
        storage,
      }),
    ).toBe(false)
  })
})
