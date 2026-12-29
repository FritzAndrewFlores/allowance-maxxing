import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromServer,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import type {
  Loan,
  LoanPayment,
  LoanStatus,
  NewLoanInput,
  NewSubscriptionInput,
  NewTransactionInput,
  Subscription,
  SubscriptionInstallment,
  SubscriptionPaymentRecord,
  Transaction,
  UserProfile,
  WalletType,
} from '../types'
import { getManilaNowISO, getManilaToday } from '../utils/format'
import {
  computeLinkedDeleteForTransaction,
  computeLinkedUpdateForTransaction,
} from '../utils/linkedLedgerSync'
import {
  formatShortMonthYear,
  getFlexiblePaidAmount,
  getFlexibleRemaining,
} from '../utils/subscriptions'

export function requireDb() {
  if (!db) {
    throw new Error('Firebase is not configured. Check your .env.local file.')
  }
  return db
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v
    }
  }
  return clean as T
}

type SyncErrorListener = (message: string) => void
const syncErrorListeners = new Set<SyncErrorListener>()

export function subscribeSyncErrors(listener: SyncErrorListener): () => void {
  syncErrorListeners.add(listener)
  return () => {
    syncErrorListeners.delete(listener)
  }
}

function formatSyncErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : ''
  if (code.includes('permission-denied')) {
    return 'Cloud sync blocked (permission denied). Please sign in again if this persists.'
  }
  if (code.includes('resource-exhausted')) {
    return 'Cloud quota temporarily reached. Changes remain saved on this device.'
  }
  return 'A background cloud save failed. Check your connection and verify your latest entry.'
}

function emitSyncError(err: unknown): void {
  const message = formatSyncErrorMessage(err)
  for (const listener of syncErrorListeners) {
    listener(message)
  }
}

/**
 * Firestore offline persistence writes to the local cache immediately and
 * triggers onSnapshot listeners right away, but the returned Promise only
 * resolves after server acknowledgement. Resolving immediately when offline
 * (or after a short grace window on flaky connections) keeps the UI instant
 * while Firestore finishes syncing in the background — while still surfacing
 * any late server rejection via `subscribeSyncErrors`.
 */
export function commitWrite(writePromise: Promise<unknown>): Promise<void> {
  const guarded = writePromise.then(
    () => undefined,
    (err) => {
      console.error('Firestore write error:', err)
      throw err
    },
  )

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    guarded.catch((err) => {
      emitSyncError(err)
    })
    return Promise.resolve()
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        guarded.catch((err) => {
          emitSyncError(err)
        })
        resolve()
      }
    }, 450)

    guarded.then(
      () => {
        window.clearTimeout(timer)
        if (!settled) {
          settled = true
          resolve()
        }
      },
      (err) => {
        window.clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(err)
        }
      },
    )
  })
}

function sanitizeSubscriptionCore(input: NewSubscriptionInput) {
  return {
    name: input.name.trim(),
    amount: Math.abs(Number(input.amount) || 0),
    type: input.type,
    dueDay: Math.min(31, Math.max(1, Math.round(Number(input.dueDay) || 1))),
    activeMonths:
      input.type === 'recurring'
        ? Array.from(new Set(input.activeMonths))
            .filter((m) => m >= 1 && m <= 12)
            .sort((a, b) => a - b)
        : [],
    ...(input.wallet === 'cash' || input.wallet === 'ewallet'
      ? { wallet: input.wallet }
      : {}),
    notes: input.notes.trim(),
    reminderEnabled:
      input.type === 'flexible' ? false : Boolean(input.reminderEnabled),
  }
}

export function profileDocRef(uid: string) {
  return doc(requireDb(), 'users', uid, 'settings', 'profile')
}

export function transactionsColRef(uid: string) {
  return collection(requireDb(), 'users', uid, 'transactions')
}

export function subscriptionsColRef(uid: string) {
  return collection(requireDb(), 'users', uid, 'subscriptions')
}

export function allowanceDaysColRef(uid: string) {
  return collection(requireDb(), 'users', uid, 'allowanceDays')
}

export function loansColRef(uid: string) {
  return collection(requireDb(), 'users', uid, 'loans')
}

async function fetchServerProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDocFromServer(profileDocRef(uid))
  if (snap.exists()) {
    return snap.data() as UserProfile
  }
  return null
}

export async function getExistingServerProfile(
  uid: string,
): Promise<UserProfile | null> {
  return fetchServerProfile(uid)
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  let cancelled = false
  let resolved = false
  let verifyingServer = false

  const verifyOnServer = () => {
    if (verifyingServer || cancelled) return
    verifyingServer = true
    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(() => {
        reject(
          new Error(
            'Timed out connecting to cloud profile. Check your internet connection and tap Retry.',
          ),
        )
      }, 9000)
    })

    Promise.race([fetchServerProfile(uid), timeoutPromise])
      .then((serverProfile) => {
        if (cancelled) return
        resolved = true
        onData(serverProfile)
      })
      .catch((err) => {
        if (cancelled || resolved) return
        onError?.(
          err instanceof Error
            ? err
            : new Error('Failed to verify profile with cloud server.'),
        )
      })
      .finally(() => {
        verifyingServer = false
      })
  }

  const unsub = onSnapshot(
    profileDocRef(uid),
    { includeMetadataChanges: true },
    (snap) => {
      if (cancelled) return
      if (snap.exists()) {
        resolved = true
        onData(snap.data() as UserProfile)
      } else if (!snap.metadata.fromCache) {
        // Double-check directly against the server (& existing ledger collections)
        // before ever treating an account as brand new.
        verifyOnServer()
      } else if (!resolved) {
        // Cold local cache after reinstall: query the server directly in parallel
        // so stalled WebChannels don't leave an infinite skeleton or flash onboarding.
        verifyOnServer()
      }
    },
    (err) => {
      if (cancelled) return
      onError?.(err)
    },
  )

  return () => {
    cancelled = true
    unsub()
  }
}

export async function saveUserProfile(
  uid: string,
  profile: UserProfile,
): Promise<void> {
  await commitWrite(
    setDoc(
      profileDocRef(uid),
      stripUndefined(profile as unknown as Record<string, unknown>),
    ),
  )
}

export async function updateUserProfile(
  uid: string,
  partial: Partial<UserProfile>,
): Promise<void> {
  await commitWrite(
    updateDoc(
      profileDocRef(uid),
      stripUndefined({
        ...partial,
        updatedAt: getManilaNowISO(),
      }),
    ),
  )
}

export function subscribeTransactions(
  uid: string,
  onData: (transactions: Transaction[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(transactionsColRef(uid), orderBy('date', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      const items: Transaction[] = snap.docs
        .map((d) => ({
          ...(d.data() as Omit<Transaction, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date)
          return (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
        })
      onData(items)
    },
    (err) => {
      onError?.(err)
    },
  )
}

export async function addTransaction(
  uid: string,
  input: NewTransactionInput,
): Promise<string> {
  const now = getManilaNowISO()
  const ref = doc(transactionsColRef(uid))
  await commitWrite(
    setDoc(
      ref,
      stripUndefined({
        ...input,
        amount: Math.abs(Number(input.amount) || 0),
        wallet: input.wallet ?? 'cash',
        source: input.source ?? 'manual',
        createdAt: now,
        updatedAt: now,
      }),
    ),
  )
  return ref.id
}

export async function addWalletTransfer(
  uid: string,
  fromWallet: WalletType,
  amount: number,
  date: string,
  note?: string,
): Promise<string> {
  const toWallet: WalletType = fromWallet === 'cash' ? 'ewallet' : 'cash'
  const defaultNote =
    fromWallet === 'cash' ? 'Cash → E-Wallet' : 'E-Wallet → Cash'
  return addTransaction(uid, {
    type: 'transfer',
    amount: Math.abs(Number(amount) || 0),
    category: 'Wallet Transfer',
    note: note?.trim() || defaultNote,
    date,
    wallet: fromWallet,
    toWallet,
    source: 'transfer',
  })
}

export async function updateTransaction(
  uid: string,
  transactionId: string,
  updates: Partial<NewTransactionInput>,
  linkedContext?: {
    existingTx?: Transaction
    subscriptions?: Subscription[]
    loans?: Loan[]
  },
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const txRef = doc(firestore, 'users', uid, 'transactions', transactionId)
  const safeAmount =
    updates.amount !== undefined
      ? Math.abs(Number(updates.amount) || 0)
      : undefined

  const linked = computeLinkedUpdateForTransaction({
    transactionId,
    updates,
    existingTx: linkedContext?.existingTx,
    subscriptions: linkedContext?.subscriptions,
    loans: linkedContext?.loans,
  })

  const payload: Record<string, unknown> = stripUndefined({
    ...updates,
    updatedAt: now,
  })
  if (linked.txAmountOverride !== undefined) {
    payload.amount = linked.txAmountOverride
  } else if (safeAmount !== undefined) {
    payload.amount = safeAmount
  }

  const batch = writeBatch(firestore)
  batch.update(txRef, payload)

  if (linked.subscriptionPatch) {
    const subRef = doc(
      firestore,
      'users',
      uid,
      'subscriptions',
      linked.subscriptionPatch.subId,
    )
    if (linked.subscriptionPatch.paidMonthPatch) {
      const { monthKey, amount, wallet } =
        linked.subscriptionPatch.paidMonthPatch
      const subUpdates: Record<string, unknown> = { updatedAt: now }
      if (amount !== undefined) {
        subUpdates[`paidMonths.${monthKey}.amount`] = amount
      }
      if (wallet) {
        subUpdates[`paidMonths.${monthKey}.wallet`] = wallet
      }
      batch.update(subRef, subUpdates)
    } else if (linked.subscriptionPatch.flexiblePatch) {
      batch.update(subRef, {
        ...linked.subscriptionPatch.flexiblePatch,
        updatedAt: now,
      })
    }
  }

  if (linked.loanPatch) {
    const loanRef = doc(
      firestore,
      'users',
      uid,
      'loans',
      linked.loanPatch.loanId,
    )
    batch.update(
      loanRef,
      stripUndefined({
        ...linked.loanPatch.data,
        updatedAt: now,
      }),
    )
  }

  await commitWrite(batch.commit())
}

export async function deleteTransaction(
  uid: string,
  transactionId: string,
  linkedContext?: {
    subscription?: Subscription
    loan?: Loan
  },
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const txRef = doc(firestore, 'users', uid, 'transactions', transactionId)
  const linked = computeLinkedDeleteForTransaction({
    transactionId,
    subscription: linkedContext?.subscription,
    loan: linkedContext?.loan,
  })

  if (!linked.subscriptionRollback && !linked.loanRollback) {
    await commitWrite(deleteDoc(txRef))
    return
  }

  const batch = writeBatch(firestore)
  batch.delete(txRef)

  if (linked.subscriptionRollback) {
    const subRef = doc(
      firestore,
      'users',
      uid,
      'subscriptions',
      linked.subscriptionRollback.subId,
    )
    if (linked.subscriptionRollback.flexiblePatch) {
      batch.update(subRef, {
        ...linked.subscriptionRollback.flexiblePatch,
        updatedAt: now,
      })
    } else if (linked.subscriptionRollback.clearMonthKey) {
      batch.update(subRef, {
        [`paidMonths.${linked.subscriptionRollback.clearMonthKey}`]:
          deleteField(),
        updatedAt: now,
      })
    }
  }

  if (linked.loanRollback) {
    const loanRef = doc(
      firestore,
      'users',
      uid,
      'loans',
      linked.loanRollback.loanId,
    )
    batch.update(loanRef, {
      ...linked.loanRollback.data,
      updatedAt: now,
    })
  }

  await commitWrite(batch.commit())
}

export function subscribeSubscriptions(
  uid: string,
  onData: (subscriptions: Subscription[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    subscriptionsColRef(uid),
    (snap) => {
      const items: Subscription[] = snap.docs
        .map((d) => {
          const data = d.data() as Omit<Subscription, 'id'>
          const wallet =
            data.wallet === 'cash' || data.wallet === 'ewallet'
              ? data.wallet
              : undefined
          return {
            ...data,
            id: d.id,
            activeMonths: Array.isArray(data.activeMonths)
              ? data.activeMonths
              : [],
            paidMonths: data.paidMonths ?? {},
            ...(wallet ? { wallet } : {}),
            ...(data.type === 'flexible'
              ? {
                  paidAmount:
                    typeof data.paidAmount === 'number' ? data.paidAmount : 0,
                  payments: Array.isArray(data.payments) ? data.payments : [],
                }
              : {}),
            notes: data.notes ?? '',
            reminderEnabled:
              data.type === 'flexible' ? false : (data.reminderEnabled ?? true),
          }
        })
        .sort((a, b) => a.name.localeCompare(b.name))
      onData(items)
    },
    (err) => {
      onError?.(err)
    },
  )
}

export async function addSubscription(
  uid: string,
  input: NewSubscriptionInput,
): Promise<string> {
  const now = getManilaNowISO()
  const payload: Record<string, unknown> = {
    ...sanitizeSubscriptionCore(input),
    paidMonths: {},
    createdAt: now,
    updatedAt: now,
  }

  if (input.type === 'one-time' && input.dueDate) {
    payload.dueDate = input.dueDate
  }
  if (input.type === 'recurring' && input.startDate) {
    payload.startDate = input.startDate
  }
  if (input.type === 'recurring' && input.endDate) {
    payload.endDate = input.endDate
  }
  if (input.type === 'flexible') {
    payload.paidAmount = 0
    payload.payments = []
  }

  const ref = doc(subscriptionsColRef(uid))
  await commitWrite(setDoc(ref, payload))
  return ref.id
}

export async function updateSubscription(
  uid: string,
  subscriptionId: string,
  input: NewSubscriptionInput,
): Promise<void> {
  const ref = doc(requireDb(), 'users', uid, 'subscriptions', subscriptionId)
  const payload: Record<string, unknown> = {
    ...sanitizeSubscriptionCore(input),
    wallet:
      input.wallet === 'cash' || input.wallet === 'ewallet'
        ? input.wallet
        : deleteField(),
    dueDate:
      input.type === 'one-time' && input.dueDate
        ? input.dueDate
        : deleteField(),
    startDate:
      input.type === 'recurring' && input.startDate
        ? input.startDate
        : deleteField(),
    endDate:
      input.type === 'recurring' && input.endDate
        ? input.endDate
        : deleteField(),
    updatedAt: getManilaNowISO(),
  }

  await commitWrite(updateDoc(ref, payload))
}

export async function deleteSubscription(
  uid: string,
  subscriptionId: string,
): Promise<void> {
  const ref = doc(requireDb(), 'users', uid, 'subscriptions', subscriptionId)
  await commitWrite(deleteDoc(ref))
}

export async function toggleSubscriptionReminder(
  uid: string,
  subscriptionId: string,
  enabled: boolean,
): Promise<void> {
  const ref = doc(requireDb(), 'users', uid, 'subscriptions', subscriptionId)
  await commitWrite(
    updateDoc(ref, {
      reminderEnabled: enabled,
      updatedAt: getManilaNowISO(),
    }),
  )
}

export async function saveNotificationPreference(
  uid: string,
  enabled: boolean,
  fcmToken?: string | null,
): Promise<void> {
  const payload: Record<string, unknown> = {
    notificationsEnabled: enabled,
    updatedAt: getManilaNowISO(),
  }
  if (fcmToken) {
    payload.fcmTokens = arrayUnion(fcmToken)
  }
  await commitWrite(updateDoc(profileDocRef(uid), payload))
}

export async function recordFlexibleSubscriptionPayment(
  uid: string,
  subscription: Subscription,
  payment: {
    amount: number
    date: string
    wallet: WalletType
    note?: string
  },
): Promise<string> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const currentPaid = getFlexiblePaidAmount(subscription)
  const remaining = getFlexibleRemaining(subscription)
  if (remaining <= 0) return ''

  const safePay = Math.min(
    remaining,
    Math.max(0.01, Number(Math.abs(Number(payment.amount) || 0).toFixed(2))),
  )
  const nextPaid = Math.min(
    subscription.amount,
    Number((currentPaid + safePay).toFixed(2)),
  )
  const trimmedNote = payment.note?.trim() ?? ''

  const txRef = doc(transactionsColRef(uid))
  const subRef = doc(firestore, 'users', uid, 'subscriptions', subscription.id)

  const newInstallment: SubscriptionInstallment = stripUndefined({
    id: txRef.id,
    amount: safePay,
    date: payment.date,
    wallet: payment.wallet,
    transactionId: txRef.id,
    ...(trimmedNote ? { note: trimmedNote } : {}),
    paidAt: now,
  } as unknown as Record<string, unknown>) as unknown as SubscriptionInstallment

  const txNote = trimmedNote
    ? `${subscription.name} (${trimmedNote})`
    : safePay < subscription.amount
      ? `${subscription.name} (Partial payment)`
      : subscription.name

  const batch = writeBatch(firestore)
  batch.set(txRef, {
    type: 'expense',
    amount: safePay,
    category: 'Subscriptions',
    note: txNote,
    date: payment.date,
    wallet: payment.wallet,
    source: 'subscription',
    sourceId: subscription.id,
    createdAt: now,
    updatedAt: now,
  })
  batch.update(subRef, {
    paidAmount: nextPaid,
    payments: [...(subscription.payments ?? []), newInstallment],
    wallet: payment.wallet,
    updatedAt: now,
  })

  await commitWrite(batch.commit())
  return txRef.id
}

export async function revertFlexibleSubscriptionPayment(
  uid: string,
  subscription: Subscription,
  installmentId?: string,
): Promise<void> {
  const payments = Array.isArray(subscription.payments)
    ? subscription.payments
    : []
  const target = installmentId
    ? payments.find((p) => p.id === installmentId)
    : payments[payments.length - 1]
  if (!target) return

  const remainingPayments = payments.filter((p) => p.id !== target.id)
  const nextPaid = Math.min(
    subscription.amount,
    Math.max(
      0,
      Number(
        remainingPayments
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          .toFixed(2),
      ),
    ),
  )

  const firestore = requireDb()
  const now = getManilaNowISO()
  const batch = writeBatch(firestore)
  batch.update(doc(firestore, 'users', uid, 'subscriptions', subscription.id), {
    paidAmount: nextPaid,
    payments: remainingPayments,
    updatedAt: now,
  })
  if (target.transactionId) {
    batch.delete(
      doc(firestore, 'users', uid, 'transactions', target.transactionId),
    )
  }

  await commitWrite(batch.commit())
}

export async function markSubscriptionPaid(
  uid: string,
  subscription: Subscription,
  monthKey: string,
  wallet?: WalletType,
): Promise<string> {
  if (subscription.type === 'flexible') {
    const remaining = getFlexibleRemaining(subscription)
    if (remaining <= 0) return ''
    return recordFlexibleSubscriptionPayment(uid, subscription, {
      amount: remaining,
      date: getManilaToday(),
      wallet: wallet ?? subscription.wallet ?? 'cash',
    })
  }

  if (subscription.paidMonths?.[monthKey]) {
    return subscription.paidMonths[monthKey].transactionId
  }

  const firestore = requireDb()
  const now = getManilaNowISO()
  const today = getManilaToday()
  const amount = Math.abs(Number(subscription.amount) || 0)
  const resolvedWallet: WalletType = wallet ?? subscription.wallet ?? 'ewallet'

  const txId = `sub-${subscription.id}-${monthKey}`
  const txRef = doc(firestore, 'users', uid, 'transactions', txId)
  const subRef = doc(firestore, 'users', uid, 'subscriptions', subscription.id)

  const batch = writeBatch(firestore)
  batch.set(txRef, {
    type: 'expense',
    amount,
    category: 'Subscriptions',
    note: `${subscription.name} (${formatShortMonthYear(monthKey)})`,
    date: today,
    wallet: resolvedWallet,
    source: 'subscription',
    sourceId: subscription.id,
    createdAt: now,
    updatedAt: now,
  })
  batch.update(subRef, {
    [`paidMonths.${monthKey}`]: {
      paidAt: now,
      transactionId: txRef.id,
      amount,
      wallet: resolvedWallet,
    },
    wallet: resolvedWallet,
    updatedAt: now,
  })

  await commitWrite(batch.commit())
  return txRef.id
}

export async function markSubscriptionUnpaid(
  uid: string,
  subscription: Subscription,
  monthKey: string,
): Promise<void> {
  if (subscription.type === 'flexible') {
    await revertFlexibleSubscriptionPayment(uid, subscription)
    return
  }

  const payment = subscription.paidMonths?.[monthKey]
  if (!payment) return

  const firestore = requireDb()
  const now = getManilaNowISO()
  const subRef = doc(firestore, 'users', uid, 'subscriptions', subscription.id)

  const batch = writeBatch(firestore)
  batch.update(subRef, {
    [`paidMonths.${monthKey}`]: deleteField(),
    updatedAt: now,
  })
  if (payment.transactionId) {
    const txRef = doc(
      firestore,
      'users',
      uid,
      'transactions',
      payment.transactionId,
    )
    batch.delete(txRef)
  }

  await commitWrite(batch.commit())
}

export async function clearSubscriptionPaymentByTransaction(
  uid: string,
  subscription: Subscription,
  transactionId: string,
): Promise<void> {
  const { subscriptionRollback } = computeLinkedDeleteForTransaction({
    transactionId,
    subscription,
  })
  if (!subscriptionRollback) return

  const subRef = doc(
    requireDb(),
    'users',
    uid,
    'subscriptions',
    subscriptionRollback.subId,
  )
  const now = getManilaNowISO()
  if (subscriptionRollback.flexiblePatch) {
    await commitWrite(
      updateDoc(subRef, {
        ...subscriptionRollback.flexiblePatch,
        updatedAt: now,
      }),
    )
    return
  }
  if (subscriptionRollback.clearMonthKey) {
    await commitWrite(
      updateDoc(subRef, {
        [`paidMonths.${subscriptionRollback.clearMonthKey}`]: deleteField(),
        updatedAt: now,
      }),
    )
  }
}

/* =========================================================
   Lent Money / Loans (Real Wallet Flow + Partial Repayments)
   ========================================================= */

export function subscribeLoans(
  uid: string,
  onData: (loans: Loan[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    loansColRef(uid),
    (snap) => {
      const items: Loan[] = snap.docs
        .map((d) => {
          const data = d.data() as Omit<Loan, 'id'>
          const amount = Math.max(0.01, Number(data.amount) || 0.01)
          const paidAmount = Math.min(
            amount,
            Math.max(0, Number(data.paidAmount) || 0),
          )
          const status: LoanStatus =
            data.status ??
            (paidAmount >= amount
              ? 'paid'
              : paidAmount > 0
                ? 'partial'
                : 'unpaid')
          const wallet: WalletType =
            data.wallet === 'ewallet' ? 'ewallet' : 'cash'
          return {
            ...data,
            id: d.id,
            borrower: data.borrower || 'Borrower',
            amount,
            paidAmount,
            wallet,
            note: data.note ?? '',
            status,
            lendingTransactionId: data.lendingTransactionId ?? '',
            payments: Array.isArray(data.payments) ? data.payments : [],
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          }
        })
        .sort((a, b) => {
          const aPaid = a.status === 'paid' ? 1 : 0
          const bPaid = b.status === 'paid' ? 1 : 0
          if (aPaid !== bPaid) return aPaid - bPaid
          if (a.date !== b.date) return b.date.localeCompare(a.date)
          return b.createdAt.localeCompare(a.createdAt)
        })
      onData(items)
    },
    (err) => {
      onError?.(err)
    },
  )
}

export async function addLoan(
  uid: string,
  input: NewLoanInput,
): Promise<string> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const safeAmount = Math.max(0.01, Number(Math.abs(Number(input.amount) || 0).toFixed(2)))
  const borrower = input.borrower.trim()
  const trimmedNote = input.note.trim()

  const loanRef = doc(loansColRef(uid))
  const txRef = doc(transactionsColRef(uid))

  const batch = writeBatch(firestore)
  batch.set(
    txRef,
    stripUndefined({
      type: 'expense',
      amount: safeAmount,
      category: 'Lent Money',
      note: trimmedNote ? `Lent to ${borrower} (${trimmedNote})` : `Lent to ${borrower}`,
      date: input.date,
      wallet: input.wallet,
      source: 'loan',
      sourceId: loanRef.id,
      createdAt: now,
      updatedAt: now,
    }),
  )
  batch.set(
    loanRef,
    stripUndefined({
      borrower,
      amount: safeAmount,
      paidAmount: 0,
      date: input.date,
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      wallet: input.wallet,
      note: trimmedNote,
      status: 'unpaid',
      lendingTransactionId: txRef.id,
      payments: [],
      createdAt: now,
      updatedAt: now,
    }),
  )

  await commitWrite(batch.commit())
  return loanRef.id
}

export async function updateLoan(
  uid: string,
  existing: Loan,
  input: NewLoanInput,
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const borrower = input.borrower.trim()
  const trimmedNote = input.note.trim()
  const safeAmount = Math.max(
    existing.paidAmount,
    0.01,
    Number(Math.abs(Number(input.amount) || 0).toFixed(2)),
  )
  const nextStatus: LoanStatus =
    existing.paidAmount >= safeAmount
      ? 'paid'
      : existing.paidAmount > 0
        ? 'partial'
        : 'unpaid'

  const loanRef = doc(firestore, 'users', uid, 'loans', existing.id)
  const batch = writeBatch(firestore)
  batch.update(loanRef, {
    borrower,
    amount: safeAmount,
    date: input.date,
    dueDate: input.dueDate ? input.dueDate : deleteField(),
    wallet: input.wallet,
    note: trimmedNote,
    status: nextStatus,
    updatedAt: now,
  })

  if (existing.lendingTransactionId) {
    const txRef = doc(
      firestore,
      'users',
      uid,
      'transactions',
      existing.lendingTransactionId,
    )
    batch.set(
      txRef,
      {
        type: 'expense',
        amount: safeAmount,
        category: 'Lent Money',
        note: trimmedNote
          ? `Lent to ${borrower} (${trimmedNote})`
          : `Lent to ${borrower}`,
        date: input.date,
        wallet: input.wallet,
        source: 'loan',
        sourceId: existing.id,
        updatedAt: now,
      },
      { merge: true },
    )
  }

  await commitWrite(batch.commit())
}

export async function recordLoanRepayment(
  uid: string,
  loan: Loan,
  payment: {
    amount: number
    date: string
    wallet: WalletType
    note?: string
  },
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const remaining = Math.max(
    0,
    Number((loan.amount - loan.paidAmount).toFixed(2)),
  )
  if (remaining <= 0) return

  const safePay = Math.min(
    remaining,
    Math.max(0.01, Number(Math.abs(Number(payment.amount) || 0).toFixed(2))),
  )
  const nextPaid = Math.min(
    loan.amount,
    Number((loan.paidAmount + safePay).toFixed(2)),
  )
  const nextStatus: LoanStatus = nextPaid >= loan.amount ? 'paid' : 'partial'
  const trimmedNote = payment.note?.trim() ?? ''

  const txRef = doc(transactionsColRef(uid))
  const loanRef = doc(firestore, 'users', uid, 'loans', loan.id)

  const newPayment: LoanPayment = stripUndefined({
    id: txRef.id,
    amount: safePay,
    date: payment.date,
    wallet: payment.wallet,
    transactionId: txRef.id,
    ...(trimmedNote ? { note: trimmedNote } : {}),
    paidAt: now,
  } as unknown as Record<string, unknown>) as unknown as LoanPayment

  const batch = writeBatch(firestore)
  batch.set(txRef, {
    type: 'income',
    amount: safePay,
    category: 'Loan Repayment',
    note: trimmedNote
      ? `Repayment from ${loan.borrower} (${trimmedNote})`
      : `Repayment from ${loan.borrower}`,
    date: payment.date,
    wallet: payment.wallet,
    source: 'loan',
    sourceId: loan.id,
    createdAt: now,
    updatedAt: now,
  })
  batch.update(loanRef, {
    paidAmount: nextPaid,
    status: nextStatus,
    payments: [...loan.payments, newPayment],
    updatedAt: now,
  })

  await commitWrite(batch.commit())
}

export async function revertLoanRepaymentByTransaction(
  uid: string,
  loan: Loan,
  transactionId: string,
): Promise<void> {
  const { loanRollback } = computeLinkedDeleteForTransaction({
    transactionId,
    loan,
  })
  if (!loanRollback) return

  const loanRef = doc(requireDb(), 'users', uid, 'loans', loanRollback.loanId)
  await commitWrite(
    updateDoc(loanRef, {
      ...loanRollback.data,
      updatedAt: getManilaNowISO(),
    }),
  )
}

export async function deleteLoan(uid: string, loan: Loan): Promise<void> {
  const firestore = requireDb()
  const batch = writeBatch(firestore)
  batch.delete(doc(firestore, 'users', uid, 'loans', loan.id))

  if (loan.lendingTransactionId) {
    batch.delete(
      doc(firestore, 'users', uid, 'transactions', loan.lendingTransactionId),
    )
  }
  for (const p of loan.payments) {
    if (p.transactionId) {
      batch.delete(
        doc(firestore, 'users', uid, 'transactions', p.transactionId),
      )
    }
  }

  await commitWrite(batch.commit())
}

export async function restoreLoan(
  uid: string,
  loan: Loan,
  linkedTxs: Transaction[],
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const { id, ...rest } = loan
  const batch = writeBatch(firestore)

  batch.set(
    doc(firestore, 'users', uid, 'loans', id),
    stripUndefined({
      ...rest,
      updatedAt: now,
    } as unknown as Record<string, unknown>),
  )

  for (const tx of linkedTxs) {
    const { id: txId, ...txRest } = tx
    batch.set(
      doc(firestore, 'users', uid, 'transactions', txId),
      stripUndefined({
        ...txRest,
        updatedAt: now,
      } as Record<string, unknown>),
    )
  }

  await commitWrite(batch.commit())
}

/* =========================================================
   Reversible Undo Restore Helpers
   ========================================================= */

export async function restoreDeletedTransaction(
  uid: string,
  tx: Transaction,
  linkedState?: {
    subscriptionPayment?: {
      subId: string
      monthKey: string
      record: SubscriptionPaymentRecord
    }
    flexibleSubscription?: Subscription
    loan?: Loan
  },
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const { id, ...rest } = tx
  const batch = writeBatch(firestore)

  batch.set(
    doc(firestore, 'users', uid, 'transactions', id),
    stripUndefined({
      ...rest,
      updatedAt: now,
    } as Record<string, unknown>),
  )

  if (linkedState?.subscriptionPayment) {
    const { subId, monthKey, record } = linkedState.subscriptionPayment
    batch.update(doc(firestore, 'users', uid, 'subscriptions', subId), {
      [`paidMonths.${monthKey}`]: record,
      updatedAt: now,
    })
  }

  if (linkedState?.flexibleSubscription) {
    const { id: subId, ...subRest } = linkedState.flexibleSubscription
    batch.set(
      doc(firestore, 'users', uid, 'subscriptions', subId),
      stripUndefined({
        ...subRest,
        updatedAt: now,
      } as unknown as Record<string, unknown>),
    )
  }

  if (linkedState?.loan) {
    const { id: loanId, ...loanRest } = linkedState.loan
    batch.set(
      doc(firestore, 'users', uid, 'loans', loanId),
      stripUndefined({
        ...loanRest,
        updatedAt: now,
      } as unknown as Record<string, unknown>),
    )
  }

  await commitWrite(batch.commit())
}

export async function restoreSubscription(
  uid: string,
  sub: Subscription,
): Promise<void> {
  const { id, ...rest } = sub
  const ref = doc(requireDb(), 'users', uid, 'subscriptions', id)
  await commitWrite(
    setDoc(
      ref,
      stripUndefined({
        ...rest,
        updatedAt: getManilaNowISO(),
      } as unknown as Record<string, unknown>),
    ),
  )
}

export async function restoreFlexibleSubscriptionSnapshot(
  uid: string,
  subSnapshot: Subscription,
  tx?: Transaction,
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const { id: subId, ...subRest } = subSnapshot
  const batch = writeBatch(firestore)

  batch.set(
    doc(firestore, 'users', uid, 'subscriptions', subId),
    stripUndefined({
      ...subRest,
      updatedAt: now,
    } as unknown as Record<string, unknown>),
  )

  if (tx) {
    const { id: txId, ...txRest } = tx
    batch.set(
      doc(firestore, 'users', uid, 'transactions', txId),
      stripUndefined({
        ...txRest,
        updatedAt: now,
      } as Record<string, unknown>),
    )
  }

  await commitWrite(batch.commit())
}

export async function restoreSubscriptionPayment(
  uid: string,
  subId: string,
  monthKey: string,
  record: SubscriptionPaymentRecord,
  tx?: Transaction,
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const batch = writeBatch(firestore)

  batch.update(doc(firestore, 'users', uid, 'subscriptions', subId), {
    [`paidMonths.${monthKey}`]: record,
    updatedAt: now,
  })

  if (tx) {
    const { id, ...rest } = tx
    batch.set(
      doc(firestore, 'users', uid, 'transactions', id),
      stripUndefined({
        ...rest,
        updatedAt: now,
      } as Record<string, unknown>),
    )
  }

  await commitWrite(batch.commit())
}
