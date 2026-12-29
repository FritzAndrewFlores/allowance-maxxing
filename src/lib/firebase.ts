import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

const rawProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as
  | string
  | undefined
const rawAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as
  | string
  | undefined

/**
 * Detects iOS "Add to Home Screen" standalone WebApp mode.
 */
export function isIosStandalonePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false
  }
  const ua = navigator.userAgent || ''
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const nav = navigator as Navigator & { standalone?: boolean }
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  return isIos && isStandalone
}

/**
 * On iOS standalone PWA ("Add to Home Screen"), `signInWithRedirect` requires
 * `authDomain` to match the current Hosting origin (`<project>.web.app`) so
 * Safari ITP does not block cross-origin storage and OAuth returns inside the
 * PWA scope. All other browsers keep `<project>.firebaseapp.com` with
 * `signInWithPopup`.
 */
const runtimeHostname =
  typeof window !== 'undefined' ? window.location.hostname : ''
const resolvedAuthDomain =
  rawProjectId &&
  (runtimeHostname === `${rawProjectId}.firebaseapp.com` ||
    (isIosStandalonePwa() && runtimeHostname === `${rawProjectId}.web.app`))
    ? runtimeHostname
    : rawAuthDomain

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: resolvedAuthDomain,
  projectId: rawProjectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
)

interface FirebaseGlobalCache {
  __amApp?: FirebaseApp
  __amAuth?: Auth
  __amDb?: Firestore
}

const globalCache = globalThis as unknown as FirebaseGlobalCache

let app: FirebaseApp | null = null
let authInstance: Auth | null = null
let dbInstance: Firestore | null = null

if (isFirebaseConfigured) {
  app = globalCache.__amApp ?? initializeApp(firebaseConfig)
  // Include browserPopupRedirectResolver in browser runtimes so iOS standalone PWA redirect sign-in resolves cleanly on return
  authInstance =
    globalCache.__amAuth ??
    initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      ...(typeof window !== 'undefined' && browserPopupRedirectResolver
        ? { popupRedirectResolver: browserPopupRedirectResolver }
        : {}),
    })
  // Firestore with multi-tab IndexedDB offline persistence + mobile long-polling auto-detection
  dbInstance =
    globalCache.__amDb ??
    initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })

  globalCache.__amApp = app
  globalCache.__amAuth = authInstance
  globalCache.__amDb = dbInstance
}

export const firebaseApp = app
export const auth = authInstance
export const db = dbInstance
