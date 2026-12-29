import { doc, getDocFromServer } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'

interface VaultKeys {
  uid: string
  geminiApiKey: string
  openRouterApiKey: string
  fromVault: boolean
}

const BYOK_GEMINI_STORAGE = 'am_byok_gemini_key_v1'

let memoryVault: VaultKeys | null = null
let inflightUid: string | null = null
let inflightPromise: Promise<VaultKeys | null> | null = null
const listeners = new Set<() => void>()

function notifyListeners(): void {
  for (const fn of listeners) {
    fn()
  }
}

export function subscribeAiKeyVault(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function clearVaultAiKeys(): void {
  memoryVault = null
  inflightUid = null
  inflightPromise = null
  notifyListeners()
}

/**
 * Fetches `/appSecrets/aiKeys` strictly over authenticated TLS into memory
 * (never stored in localStorage or bundled into static JS assets).
 * Only accounts allowlisted in `firestore.rules` receive keys; all other
 * visitors/accounts receive `fromVault: false` silently.
 */
export async function loadVaultAiKeys(): Promise<VaultKeys | null> {
  const currentUser = auth?.currentUser
  if (!db || !currentUser) {
    return null
  }
  const uid = currentUser.uid

  if (memoryVault && memoryVault.uid === uid) {
    return memoryVault
  }
  if (inflightPromise && inflightUid === uid) {
    return inflightPromise
  }

  inflightUid = uid
  inflightPromise = (async () => {
    try {
      const snap = await getDocFromServer(doc(db, 'appSecrets', 'aiKeys'))
      if (auth?.currentUser?.uid !== uid) return null
      if (!snap.exists()) {
        memoryVault = {
          uid,
          geminiApiKey: '',
          openRouterApiKey: '',
          fromVault: false,
        }
        notifyListeners()
        return memoryVault
      }
      const data = snap.data() as {
        geminiApiKey?: unknown
        openRouterApiKey?: unknown
      }
      const geminiApiKey =
        typeof data.geminiApiKey === 'string' ? data.geminiApiKey.trim() : ''
      const openRouterApiKey =
        typeof data.openRouterApiKey === 'string'
          ? data.openRouterApiKey.trim()
          : ''
      memoryVault = {
        uid,
        geminiApiKey,
        openRouterApiKey,
        fromVault: Boolean(geminiApiKey || openRouterApiKey),
      }
      notifyListeners()
      return memoryVault
    } catch {
      // Non-allowlisted accounts (e.g. recruiters testing the resume demo)
      // receive permission-denied from Firestore rules — fall back silently
      // to Offline AI / optional Bring-Your-Own-Key.
      if (auth?.currentUser?.uid === uid) {
        memoryVault = {
          uid,
          geminiApiKey: '',
          openRouterApiKey: '',
          fromVault: false,
        }
        notifyListeners()
      }
      return memoryVault
    } finally {
      if (inflightUid === uid) {
        inflightUid = null
        inflightPromise = null
      }
    }
  })()

  return inflightPromise
}

export function getVaultGeminiKey(): string {
  const uid = auth?.currentUser?.uid
  if (!uid || memoryVault?.uid !== uid) return ''
  return memoryVault.geminiApiKey
}

export function getVaultOpenRouterKey(): string {
  const uid = auth?.currentUser?.uid
  if (!uid || memoryVault?.uid !== uid) return ''
  return memoryVault.openRouterApiKey
}

export function hasVaultGeminiKey(): boolean {
  return getVaultGeminiKey().length > 0
}

export function hasVaultOpenRouterKey(): boolean {
  return getVaultOpenRouterKey().length > 0
}

export function isVaultLoadedForCurrentUser(): boolean {
  const uid = auth?.currentUser?.uid
  return Boolean(uid && memoryVault?.uid === uid)
}

export function readByokGeminiKey(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(BYOK_GEMINI_STORAGE)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function saveByokGeminiKey(key: string): void {
  if (typeof window === 'undefined') return
  try {
    const trimmed = key.trim()
    if (trimmed) {
      window.localStorage.setItem(BYOK_GEMINI_STORAGE, trimmed)
    } else {
      window.localStorage.removeItem(BYOK_GEMINI_STORAGE)
    }
    notifyListeners()
  } catch {
    // Ignore storage errors
  }
}
