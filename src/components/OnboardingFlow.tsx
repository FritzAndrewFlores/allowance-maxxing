import {
  ArrowLeft,
  ArrowRight,
  Check,
  LogOut,
  Plus,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../contexts/auth'
import { BrandLogo } from './BrandLogo'
import {
  addSubscription,
  getExistingServerProfile,
  saveUserProfile,
} from '../services/firestore'
import type { UserProfile } from '../types'
import {
  formatPeso,
  getManilaNowISO,
  getManilaToday,
} from '../utils/format'

interface DraftSubscription {
  name: string
  amount: string
  dueDay: string
}

export function OnboardingFlow() {
  const { user, signOut } = useAuth()
  const [step, setStep] = useState<1 | 2>(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [startingBalance, setStartingBalance] = useState('0')
  const [startingDate, setStartingDate] = useState(getManilaToday())
  const [draftSubs, setDraftSubs] = useState<DraftSubscription[]>([])
  const [newSubName, setNewSubName] = useState('')
  const [newSubAmount, setNewSubAmount] = useState('')
  const [newSubDueDay, setNewSubDueDay] = useState('15')

  if (!user) return null

  const handleAddDraftSub = () => {
    const trimmed = newSubName.trim()
    const amt = parseFloat(newSubAmount)
    const due = Math.min(31, Math.max(1, parseInt(newSubDueDay, 10) || 1))
    if (!trimmed || !Number.isFinite(amt) || !amt || amt <= 0) return

    setDraftSubs((prev) => [
      ...prev,
      { name: trimmed, amount: String(amt), dueDay: String(due) },
    ])
    setNewSubName('')
    setNewSubAmount('')
    setNewSubDueDay('15')
  }

  const handleRemoveDraftSub = (idx: number) => {
    setDraftSubs((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleFinishWizard = async () => {
    setSaving(true)
    setError(null)
    try {
      // Final server guard: never overwrite an existing cloud profile
      const existing = await getExistingServerProfile(user.uid)
      if (existing) {
        return
      }

      const now = getManilaNowISO()
      const parsedBalance = parseFloat(startingBalance)

      const profile: UserProfile = {
        uid: user.uid,
        displayName: user.displayName || 'User',
        email: user.email || '',
        photoURL: user.photoURL,
        startingBalance: Number.isFinite(parsedBalance) ? parsedBalance : 0,
        startingBalanceDate: startingDate || getManilaToday(),
        theme: 'neobank-obsidian',
        onboardingCompleted: true,
        createdAt: now,
        updatedAt: now,
      }

      for (const sub of draftSubs) {
        const amt = parseFloat(sub.amount)
        const dueDay = Math.min(31, Math.max(1, parseInt(sub.dueDay, 10) || 1))
        if (sub.name && amt > 0) {
          await addSubscription(user.uid, {
            name: sub.name,
            amount: amt,
            type: 'recurring',
            dueDay,
            activeMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            notes: '',
            reminderEnabled: true,
          })
        }
      }

      await saveUserProfile(user.uid, profile)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to complete setup.',
      )
      setSaving(false)
    }
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" />
            <div>
              <p className="text-sm font-semibold text-zinc-100">
                Allowance Maxxing
              </p>
              <p className="text-xs text-zinc-400">
                {user.email} &middot; ID {user.uid.slice(0, 6)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-6">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    n <= step ? 'bg-emerald-500' : 'bg-zinc-800'
                  }`}
                />
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-emerald-400 mb-1">
                    Step 1 of 2
                  </p>
                  <h2 className="text-xl font-bold text-zinc-50">
                    Starting Balance
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1">
                    How much money do you currently have on hand?
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Starting Balance (₱)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={startingBalance}
                      onChange={(e) => setStartingBalance(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-base font-medium text-zinc-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      As of Date
                    </label>
                    <input
                      type="date"
                      value={startingDate}
                      onChange={(e) => setStartingDate(e.target.value)}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-emerald-400 mb-1">
                    Step 2 of 2 &middot; Optional
                  </p>
                  <h2 className="text-xl font-bold text-zinc-50">
                    First Subscriptions / Dues
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1">
                    Add any recurring monthly dues now, or skip and add them
                    later.
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      placeholder="Name (e.g. Gym)"
                      className="sm:col-span-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      value={newSubAmount}
                      onChange={(e) => setNewSubAmount(e.target.value)}
                      placeholder="Amount (₱)"
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={newSubDueDay}
                        onChange={(e) => setNewSubDueDay(e.target.value)}
                        placeholder="Due day"
                        title="Day of month (1-31)"
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddDraftSub}
                        className="shrink-0 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 px-3 py-2 transition cursor-pointer"
                        title="Add subscription"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {draftSubs.length > 0 ? (
                    <ul className="divide-y divide-zinc-800/80">
                      {draftSubs.map((sub, idx) => (
                        <li
                          key={`${sub.name}-${idx}`}
                          className="flex items-center justify-between py-2 text-sm"
                        >
                          <div>
                            <span className="font-medium text-zinc-100">
                              {sub.name}
                            </span>
                            <span className="text-xs text-zinc-400 ml-2">
                              Due day {sub.dueDay}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-medium text-zinc-200">
                              {formatPeso(parseFloat(sub.amount))}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveDraftSub(idx)}
                              className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-zinc-500 text-center py-2">
                      No subscriptions added yet (optional).
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between mt-7 pt-5 border-t border-zinc-800">
              {step === 2 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep(1)}
                  className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-100 px-3 py-2 rounded-lg hover:bg-zinc-800 transition cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
              ) : (
                <span />
              )}

              {step === 1 ? (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm px-5 py-2.5 transition cursor-pointer"
                >
                  Next
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleFinishWizard}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm px-5 py-2.5 transition cursor-pointer disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  {saving ? 'Finishing...' : 'Go to Dashboard'}
                </button>
              )}
            </div>
          </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>
    </div>
  )
}
