import {
  browserPopupRedirectResolver,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { auth, isIosStandalonePwa } from '../lib/firebase'
import { subscribeUserProfile } from '../services/firestore'
import type { UserProfile } from '../types'
import { clearVaultAiKeys, loadVaultAiKeys } from '../utils/aiKeyVault'
import { AuthContext } from './auth'

const REDIRECT_PENDING_KEY = 'am_auth_redirect_ts'
const REDIRECT_PENDING_TTL_MS = 2 * 60 * 1000

function hasRecentPendingRedirect(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_PENDING_KEY)
    if (!raw) return false
    const ts = Number(raw)
    if (!Number.isFinite(ts) || Date.now() - ts > REDIRECT_PENDING_TTL_MS) {
      window.sessionStorage.removeItem(REDIRECT_PENDING_KEY)
      return false
    }
    return true
  } catch {
    return false
  }
}

function markPendingRedirect(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(REDIRECT_PENDING_KEY, String(Date.now()))
  } catch {
    // Ignore storage errors
  }
}

function clearPendingRedirect(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(REDIRECT_PENDING_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profileState, setProfileState] = useState<{
    uid: string
    data: UserProfile | null
  } | null>(null)
  const [authStateResolved, setAuthStateResolved] = useState(!auth)
  const [redirectPending, setRedirectPending] = useState(() =>
    Boolean(auth && hasRecentPendingRedirect()),
  )
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileRetryKey, setProfileRetryKey] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!auth) return
    let active = true

    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return
      setUser(nextUser)
      setAuthStateResolved(true)
      if (!nextUser) {
        clearVaultAiKeys()
        setProfileState(null)
        setProfileError(null)
      } else {
        clearPendingRedirect()
        setRedirectPending(false)
        void loadVaultAiKeys()
      }
    })

    // Resolve any pending OAuth redirect (used on iOS standalone PWA or popup-blocked fallback)
    getRedirectResult(auth, browserPopupRedirectResolver)
      .then((result) => {
        if (!active) return
        if (result?.user) {
          setUser(result.user)
          void loadVaultAiKeys()
        }
      })
      .catch((err) => {
        if (!active) return
        const msg =
          err instanceof Error ? err.message : 'Failed to complete Google sign-in.'
        if (!msg.includes('popup-closed-by-user')) {
          setError(msg)
        }
      })
      .finally(() => {
        if (!active) return
        clearPendingRedirect()
        setRedirectPending(false)
      })

    return () => {
      active = false
      unsub()
    }
  }, [])

  useEffect(() => {
    if (!user) return
    const uid = user.uid
    const unsub = subscribeUserProfile(
      uid,
      (nextProfile) => {
        setProfileError(null)
        setProfileState({ uid, data: nextProfile })
      },
      (err) => {
        console.error('Failed to load user profile:', err)
        setProfileError(err.message || 'Failed to load profile from cloud.')
      },
    )
    return unsub
  }, [user, profileRetryKey])

  const retryProfile = useCallback(() => {
    setProfileError(null)
    setProfileState(null)
    setProfileRetryKey((k) => k + 1)
  }, [])

  const signInWithGoogle = useCallback(async () => {
    if (!auth) return
    setError(null)
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })

    if (isIosStandalonePwa()) {
      markPendingRedirect()
      try {
        await signInWithRedirect(auth, provider, browserPopupRedirectResolver)
      } catch (err) {
        clearPendingRedirect()
        const msg =
          err instanceof Error ? err.message : 'Failed to sign in with Google.'
        setError(msg)
      }
      return
    }

    try {
      await signInWithPopup(auth, provider, browserPopupRedirectResolver)
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : ''
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        markPendingRedirect()
        try {
          await signInWithRedirect(auth, provider, browserPopupRedirectResolver)
        } catch (redirectErr) {
          clearPendingRedirect()
          const rMsg =
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Failed to sign in with Google.'
          setError(rMsg)
        }
        return
      }
      const msg =
        err instanceof Error ? err.message : 'Failed to sign in with Google.'
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg)
      }
    }
  }, [])

  const signOut = useCallback(async () => {
    if (!auth) return
    setError(null)
    setProfileError(null)
    clearPendingRedirect()
    clearVaultAiKeys()
    await firebaseSignOut(auth)
  }, [])

  const authLoading = !authStateResolved || (redirectPending && !user)

  const profile =
    user && profileState?.uid === user.uid ? profileState.data : null
  const profileLoading = Boolean(
    user && !profileError && profileState?.uid !== user.uid,
  )

  const value = useMemo(
    () => ({
      user,
      profile,
      authLoading,
      profileLoading,
      profileError,
      error,
      retryProfile,
      signInWithGoogle,
      signOut,
    }),
    [
      user,
      profile,
      authLoading,
      profileLoading,
      profileError,
      error,
      retryProfile,
      signInWithGoogle,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
