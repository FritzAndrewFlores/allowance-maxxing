import { ShieldCheck, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/auth'
import { BrandLogo } from './BrandLogo'

export function LoginScreen() {
  const { signInWithGoogle, error } = useAuth()
  const [signingIn, setSigningIn] = useState(false)

  useEffect(() => {
    if (!signingIn) return
    const resetIfReturned = () => {
      if (document.visibilityState === 'visible') {
        setSigningIn(false)
      }
    }
    const handlePageShow = () => setSigningIn(false)
    document.addEventListener('visibilitychange', resetIfReturned)
    window.addEventListener('pageshow', handlePageShow)
    return () => {
      document.removeEventListener('visibilitychange', resetIfReturned)
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [signingIn])

  const handleSignIn = async () => {
    setSigningIn(true)
    try {
      await signInWithGoogle()
    } finally {
      setSigningIn(false)
    }
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 backdrop-blur p-7 sm:p-9 shadow-2xl">
          <div className="flex items-center gap-3 mb-7">
            <BrandLogo size="md" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-zinc-50">
                Allowance Maxxing
              </h1>
              <p className="text-xs text-zinc-400">
                Personal peso tracker &middot; Asia/Manila
              </p>
            </div>
          </div>

          <div className="space-y-2 mb-7">
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-50">
              Track every peso, stay ahead of dues.
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Manage your daily allowance, upcoming subscriptions, and real-time
              balance with offline-first sync.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="w-full flex items-center justify-center gap-3 rounded-xl bg-zinc-100 hover:bg-zinc-50 active:scale-[0.99] text-zinc-950 font-semibold py-3 px-4 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="mt-7 pt-5 border-t border-zinc-800/80 grid grid-cols-2 gap-3 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Private per-user data</span>
            </div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Offline-ready sync</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
