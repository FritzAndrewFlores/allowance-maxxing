import { lazy } from 'react'

const RELOAD_TS_KEY = 'am_chunk_reload_ts'
const RELOAD_COOLDOWN_MS = 15_000

export function isDynamicChunkLoadError(err: unknown): boolean {
  if (!err) return false
  const name =
    typeof err === 'object' && 'name' in err && typeof err.name === 'string'
      ? err.name
      : ''
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' &&
          'message' in err &&
          typeof err.message === 'string'
        ? err.message
        : typeof err === 'string'
          ? err
          : ''

  if (name === 'ChunkLoadError') return true

  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading chunk [\w-]+ failed/i.test(
    message,
  )
}

export function shouldAutoReloadOnChunkError(
  err: unknown,
  options?: {
    isOnline?: boolean
    now?: number
    storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  },
): boolean {
  if (!isDynamicChunkLoadError(err)) return false

  const online =
    options?.isOnline ??
    (typeof navigator !== 'undefined' ? navigator.onLine !== false : true)
  if (!online) return false

  const now = options?.now ?? Date.now()
  const storage =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null

  if (!storage) return false

  try {
    const prevRaw = storage.getItem(RELOAD_TS_KEY)
    const prevTs = prevRaw ? Number(prevRaw) : 0
    if (Number.isFinite(prevTs) && prevTs > 0 && now - prevTs < RELOAD_COOLDOWN_MS) {
      return false
    }
    storage.setItem(RELOAD_TS_KEY, String(now))
    return true
  } catch {
    return false
  }
}

/**
 * Wraps `React.lazy` so that if a new Firebase Hosting deploy invalidated an old
 * content-hashed JS/CSS chunk while a tab was open, the browser performs at most
 * one clean reload into the fresh bundle instead of crashing to a blank screen.
 */
export const lazyWithRetry: typeof lazy = (importer) =>
  lazy(async () => {
    try {
      return await importer()
    } catch (err) {
      if (
        typeof window !== 'undefined' &&
        shouldAutoReloadOnChunkError(err)
      ) {
        window.location.reload()
        // Keep Suspense suspended while the page reloads
        return await new Promise<Awaited<ReturnType<typeof importer>>>(() => {})
      }
      throw err
    }
  })
