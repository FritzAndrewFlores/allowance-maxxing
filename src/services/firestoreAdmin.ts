import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore'
import type { UserProfile } from '../types'
import {
  sanitizeBackupForFirestore,
  type AllowanceMaxxingBackupV1,
} from '../utils/backup'
import { getManilaNowISO } from '../utils/format'
import {
  allowanceDaysColRef,
  commitWrite,
  loansColRef,
  profileDocRef,
  requireDb,
  stripUndefined,
  subscriptionsColRef,
  transactionsColRef,
} from './firestore'

/**
 * Admin operations (full backup restore / full account reset) run behind an
 * explicit modal spinner in Settings. When online, await actual Firestore
 * server acknowledgement so any security-rule or network error surfaces cleanly
 * to the caller instead of resolving optimistically after 450ms.
 */
async function commitAdminWrite(writePromise: Promise<unknown>): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    await commitWrite(writePromise)
    return
  }
  await writePromise
}

async function deleteDocRefsInBatches(refs: DocumentReference[]): Promise<void> {
  if (refs.length === 0) return
  const firestore = requireDb()
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(firestore)
    for (const ref of refs.slice(i, i + 450)) {
      batch.delete(ref)
    }
    await commitAdminWrite(batch.commit())
  }
}

async function deleteCollectionDocs(
  colRef: ReturnType<typeof collection>,
): Promise<void> {
  const snap = await getDocs(colRef)
  if (snap.empty) return
  await deleteDocRefsInBatches(snap.docs.map((d) => d.ref))
}

export function clearLocalUserStorage(uid: string): void {
  if (typeof window === 'undefined') return
  try {
    const readKey = `am_read_notifs:${uid}`
    const notifiedPrefix = `am_notified:${uid}:`
    const toRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k === readKey || (k && k.startsWith(notifiedPrefix))) {
        toRemove.push(k)
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k)
    }
  } catch {
    // Ignore storage errors
  }
}

export async function resetUserData(uid: string): Promise<void> {
  await deleteCollectionDocs(transactionsColRef(uid))
  await deleteCollectionDocs(subscriptionsColRef(uid))
  await deleteCollectionDocs(allowanceDaysColRef(uid))
  await deleteCollectionDocs(loansColRef(uid))
  await commitAdminWrite(deleteDoc(profileDocRef(uid)))
  clearLocalUserStorage(uid)
}

/**
 * Crash-safe backup restore:
 * 1. Sanitizes every record against `firestore.rules` schemas & bounds.
 * 2. Snapshots pre-existing collection document references.
 * 3. Writes all restored transactions, subscriptions, loans, and profile FIRST.
 * 4. Deletes ONLY stale pre-existing IDs not present in the restored backup
 *    after all writes succeed — eliminating any partial-wipe data-loss window.
 */
export async function restoreUserBackup(
  uid: string,
  authMeta: { email: string; photoURL: string | null },
  backup: AllowanceMaxxingBackupV1,
): Promise<void> {
  const firestore = requireDb()
  const now = getManilaNowISO()
  const clean = sanitizeBackupForFirestore(
    {
      exportedAt: backup.exportedAt,
      profile: backup.profile as unknown as Record<string, unknown>,
      transactions: backup.transactions,
      subscriptions: backup.subscriptions,
      loans: backup.loans ?? [],
    },
    { now },
  )

  const [existingTxSnap, existingSubSnap, existingLoanSnap, existingAllowSnap] =
    await Promise.all([
      getDocs(transactionsColRef(uid)),
      getDocs(subscriptionsColRef(uid)),
      getDocs(loansColRef(uid)),
      getDocs(allowanceDaysColRef(uid)),
    ])

  const restoredTxIds = new Set<string>()
  const restoredSubIds = new Set<string>()
  const restoredLoanIds = new Set<string>()

  const writes: Array<{
    ref: DocumentReference
    data: Record<string, unknown>
  }> = []

  for (const tx of clean.transactions) {
    const { id, ...rest } = tx
    restoredTxIds.add(id)
    writes.push({
      ref: doc(firestore, 'users', uid, 'transactions', id),
      data: stripUndefined(rest as unknown as Record<string, unknown>),
    })
  }

  for (const sub of clean.subscriptions) {
    const { id, ...rest } = sub
    restoredSubIds.add(id)
    writes.push({
      ref: doc(firestore, 'users', uid, 'subscriptions', id),
      data: stripUndefined(rest as unknown as Record<string, unknown>),
    })
  }

  for (const loan of clean.loans) {
    const { id, ...rest } = loan
    restoredLoanIds.add(id)
    writes.push({
      ref: doc(firestore, 'users', uid, 'loans', id),
      data: stripUndefined(rest as unknown as Record<string, unknown>),
    })
  }

  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(firestore)
    for (const item of writes.slice(i, i + 400)) {
      batch.set(item.ref, item.data)
    }
    await commitAdminWrite(batch.commit())
  }

  const rawPhoto = clean.profile.photoURL ?? authMeta.photoURL
  const restoredProfile: UserProfile = {
    ...clean.profile,
    uid,
    email: (clean.profile.email || authMeta.email || '').slice(0, 254),
    photoURL: rawPhoto && rawPhoto.length <= 2048 ? rawPhoto : null,
    onboardingCompleted: true,
    updatedAt: now,
  }
  await commitAdminWrite(
    setDoc(
      profileDocRef(uid),
      stripUndefined(restoredProfile as unknown as Record<string, unknown>),
    ),
  )

  const staleRefs: DocumentReference[] = [
    ...existingTxSnap.docs
      .filter((d) => !restoredTxIds.has(d.id))
      .map((d) => d.ref),
    ...existingSubSnap.docs
      .filter((d) => !restoredSubIds.has(d.id))
      .map((d) => d.ref),
    ...existingLoanSnap.docs
      .filter((d) => !restoredLoanIds.has(d.id))
      .map((d) => d.ref),
    ...existingAllowSnap.docs.map((d) => d.ref),
  ]

  await deleteDocRefsInBatches(staleRefs)
  clearLocalUserStorage(uid)
}
