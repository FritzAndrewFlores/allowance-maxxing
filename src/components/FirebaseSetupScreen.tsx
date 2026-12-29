import { Flame, KeyRound } from 'lucide-react'

export function FirebaseSetupScreen() {
  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div className="h-11 w-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              Firebase Configuration Needed
            </h1>
            <p className="text-sm text-zinc-400">
              Allowance Maxxing needs your Firebase web config to run.
            </p>
          </div>
        </div>

        <ol className="space-y-3 text-sm text-zinc-300 list-decimal list-inside mb-6">
          <li>
            Copy <code className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-100">.env.example</code> to{' '}
            <code className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-100">.env.local</code> in{' '}
            <code className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-100">allowance-maxxing/</code>.
          </li>
          <li>
            Fill in your Firebase project keys from{' '}
            <span className="text-zinc-100 font-medium">
              Firebase Console &rarr; Project Settings &rarr; Your apps
            </span>
            .
          </li>
          <li>
            Enable <span className="text-zinc-100 font-medium">Google Sign-In</span> in Authentication and create a{' '}
            <span className="text-zinc-100 font-medium">Firestore Database</span>.
          </li>
          <li>
            Restart the Vite dev server (<code className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-100">npm run dev</code>).
          </li>
        </ol>

        <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-4 text-xs text-zinc-400 flex items-start gap-2.5">
          <Flame className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Full step-by-step instructions and Firestore security rules are in{' '}
            <code className="text-zinc-200">README.md</code> and{' '}
            <code className="text-zinc-200">firestore.rules</code>.
          </span>
        </div>
      </div>
    </div>
  )
}
