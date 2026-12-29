import type {
  Loan,
  LoanPayment,
  LoanStatus,
  Subscription,
  SubscriptionInstallment,
  SubscriptionType,
  Transaction,
  TransactionSource,
  TransactionType,
  UserProfile,
  WalletType,
} from '../types'
import { getManilaNowISO, getManilaToday } from './format'
import { normalizeThemeId } from './themes'

export interface AllowanceMaxxingBackupV1 {
  app: 'allowance-maxxing'
  version: 1
  exportedAt: string
  profile: Omit<UserProfile, 'uid' | 'fcmTokens'>
  transactions: Transaction[]
  subscriptions: Subscription[]
  loans: Loan[]
}

const VALID_TX_TYPES = new Set<TransactionType>([
  'income',
  'expense',
  'transfer',
])
const VALID_WALLETS = new Set<WalletType>(['cash', 'ewallet'])
const VALID_SOURCES = new Set<TransactionSource>([
  'manual',
  'subscription',
  'allowance',
  'transfer',
  'loan',
])
const VALID_LOAN_STATUS = new Set<LoanStatus>(['unpaid', 'partial', 'paid'])
const VALID_SUB_TYPES = new Set<SubscriptionType>([
  'recurring',
  'one-time',
  'flexible',
])

const MAX_BALANCE_ABS = 100_000_000
const MAX_DAILY_LIMIT = 10_000_000

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val)
}

function isYMD(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const num = Number(val)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback
  return val.slice(0, maxLen)
}

function sanitizeDocId(
  rawId: unknown,
  fallbackPrefix: string,
  index: number,
  seen: Set<string>,
): string {
  const cleaned =
    typeof rawId === 'string'
      ? rawId.trim().replace(/\//g, '_').replace(/^\.+$/, '')
      : ''
  const base = (cleaned || `${fallbackPrefix}-${index}`).slice(0, 120)
  let candidate = base
  let suffix = 2
  while (seen.has(candidate)) {
    candidate = `${base.slice(0, 112)}-${suffix}`
    suffix += 1
  }
  seen.add(candidate)
  return candidate
}

export function createBackupPayload(data: {
  profile: UserProfile
  transactions: Transaction[]
  subscriptions: Subscription[]
  loans?: Loan[]
}): AllowanceMaxxingBackupV1 {
  const profileCopy: Partial<UserProfile> = { ...data.profile }
  delete profileCopy.uid
  delete profileCopy.fcmTokens
  const restProfile = profileCopy as Omit<UserProfile, 'uid' | 'fcmTokens'>
  return {
    app: 'allowance-maxxing',
    version: 1,
    exportedAt: getManilaNowISO(),
    profile: restProfile,
    transactions: data.transactions,
    subscriptions: data.subscriptions,
    loans: data.loans ?? [],
  }
}

/**
 * Normalizes and clamps every field of a backup object so every resulting
 * Firestore document strictly satisfies `firestore.rules` (`hasOnly` keys,
 * string max lengths, numeric bounds, array/map caps, and safe unique IDs).
 */
export function sanitizeBackupForFirestore(
  raw: {
    exportedAt?: unknown
    profile: Record<string, unknown>
    transactions: unknown[]
    subscriptions: unknown[]
    loans?: unknown[]
  },
  options?: { now?: string; today?: string },
): AllowanceMaxxingBackupV1 {
  const now = (options?.now ?? getManilaNowISO()).slice(0, 64)
  const today = options?.today ?? getManilaToday()
  const p = raw.profile

  const rawDisplayName =
    typeof p.displayName === 'string' ? p.displayName.trim() : ''
  const rawPhoto = typeof p.photoURL === 'string' ? p.photoURL : null
  const rawLimit = Number(p.dailySpendLimit)

  const profile: AllowanceMaxxingBackupV1['profile'] = {
    displayName: (rawDisplayName || 'User').slice(0, 120),
    email: clampStr(p.email, 254, ''),
    photoURL: rawPhoto && rawPhoto.length <= 2048 ? rawPhoto : null,
    isFritz: Boolean(p.isFritz),
    startingBalance: clampNumber(
      p.startingBalance,
      -MAX_BALANCE_ABS,
      MAX_BALANCE_ABS,
      0,
    ),
    ...(Number.isFinite(Number(p.startingEwalletBalance))
      ? {
          startingEwalletBalance: clampNumber(
            p.startingEwalletBalance,
            -MAX_BALANCE_ABS,
            MAX_BALANCE_ABS,
            0,
          ),
        }
      : {}),
    startingBalanceDate: isYMD(p.startingBalanceDate)
      ? p.startingBalanceDate
      : today,
    ...(Number.isFinite(rawLimit) && rawLimit > 0
      ? { dailySpendLimit: clampNumber(rawLimit, 0, MAX_DAILY_LIMIT, 0) }
      : {}),
    ...(p.fritzSeeded !== undefined
      ? { fritzSeeded: Boolean(p.fritzSeeded) }
      : {}),
    ...(p.notificationsEnabled !== undefined
      ? { notificationsEnabled: Boolean(p.notificationsEnabled) }
      : {}),
    ...(p.theme ? { theme: normalizeThemeId(p.theme) } : {}),
    onboardingCompleted: true,
    createdAt: clampStr(p.createdAt, 64, now) || now,
    updatedAt: now,
  }

  const seenTxIds = new Set<string>()
  const transactions: Transaction[] = raw.transactions.map((item, idx) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid transaction at index ${idx}.`)
    }
    const id = sanitizeDocId(item.id, 'restored-tx', idx, seenTxIds)
    const type: TransactionType = VALID_TX_TYPES.has(
      item.type as TransactionType,
    )
      ? (item.type as TransactionType)
      : 'expense'
    const amount = clampNumber(
      Math.abs(Number(item.amount) || 0),
      0,
      MAX_BALANCE_ABS,
      0,
    )
    const date = isYMD(item.date) ? item.date : today
    const wallet: WalletType | undefined = VALID_WALLETS.has(
      item.wallet as WalletType,
    )
      ? (item.wallet as WalletType)
      : undefined
    const toWallet: WalletType | undefined = VALID_WALLETS.has(
      item.toWallet as WalletType,
    )
      ? (item.toWallet as WalletType)
      : undefined
    const source: TransactionSource = VALID_SOURCES.has(
      item.source as TransactionSource,
    )
      ? (item.source as TransactionSource)
      : 'manual'
    const rawCat =
      typeof item.category === 'string' ? item.category.trim() : ''
    const rawSourceId =
      typeof item.sourceId === 'string' ? item.sourceId.trim() : ''

    return {
      id,
      type,
      amount,
      category: (rawCat || 'Other').slice(0, 80),
      note: clampStr(item.note, 500, ''),
      date,
      ...(wallet ? { wallet } : {}),
      ...(toWallet ? { toWallet } : {}),
      source,
      ...(rawSourceId ? { sourceId: rawSourceId.slice(0, 128) } : {}),
      createdAt: clampStr(item.createdAt, 64, now) || now,
      updatedAt: clampStr(item.updatedAt, 64, now) || now,
    }
  })

  const seenSubIds = new Set<string>()
  const subscriptions: Subscription[] = raw.subscriptions.map((item, idx) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid subscription at index ${idx}.`)
    }
    const id = sanitizeDocId(item.id, 'restored-sub', idx, seenSubIds)
    const subType: SubscriptionType = VALID_SUB_TYPES.has(
      item.type as SubscriptionType,
    )
      ? (item.type as SubscriptionType)
      : 'recurring'
    const amount = clampNumber(
      Math.abs(Number(item.amount) || 0),
      0,
      MAX_BALANCE_ABS,
      0,
    )
    const subWallet = VALID_WALLETS.has(item.wallet as WalletType)
      ? (item.wallet as WalletType)
      : undefined
    const activeMonths = Array.isArray(item.activeMonths)
      ? Array.from(
          new Set(
            item.activeMonths
              .map(Number)
              .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12),
          ),
        )
          .sort((a, b) => a - b)
          .slice(0, 12)
      : []

    const paidMonths: Subscription['paidMonths'] = {}
    if (isRecord(item.paidMonths)) {
      const entries = Object.entries(item.paidMonths)
        .filter(
          ([, rec]) =>
            isRecord(rec) && typeof rec.transactionId === 'string',
        )
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-240)

      for (const [k, rec] of entries) {
        if (!isRecord(rec) || typeof rec.transactionId !== 'string') continue
        const recWallet = VALID_WALLETS.has(rec.wallet as WalletType)
          ? (rec.wallet as WalletType)
          : undefined
        paidMonths[k.slice(0, 16)] = {
          paidAt: clampStr(rec.paidAt, 64, now) || now,
          transactionId: rec.transactionId.slice(0, 128),
          amount: clampNumber(
            Math.abs(Number(rec.amount) || 0),
            0,
            MAX_BALANCE_ABS,
            0,
          ),
          ...(recWallet ? { wallet: recWallet } : {}),
        }
      }
    }

    const rawPayments = Array.isArray(item.payments) ? item.payments : []
    const payments: SubscriptionInstallment[] = rawPayments
      .filter((pay): pay is Record<string, unknown> => isRecord(pay))
      .slice(-200)
      .map((pay, pIdx) => ({
        id:
          typeof pay.id === 'string' && pay.id.trim()
            ? pay.id.trim().slice(0, 128)
            : `restored-sub-pay-${idx}-${pIdx}`,
        amount: clampNumber(
          Math.abs(Number(pay.amount) || 0),
          0,
          MAX_BALANCE_ABS,
          0,
        ),
        date: isYMD(pay.date) ? pay.date : today,
        wallet: VALID_WALLETS.has(pay.wallet as WalletType)
          ? (pay.wallet as WalletType)
          : 'cash',
        transactionId: clampStr(pay.transactionId, 128, ''),
        ...(typeof pay.note === 'string' && pay.note.trim()
          ? { note: pay.note.trim().slice(0, 500) }
          : {}),
        paidAt: clampStr(pay.paidAt, 64, now) || now,
      }))

    const rawPaidAmount =
      typeof item.paidAmount === 'number' && Number.isFinite(item.paidAmount)
        ? item.paidAmount
        : payments.reduce((sum, pay) => sum + pay.amount, 0)
    const paidAmount = Math.min(
      amount,
      Math.max(0, Number(rawPaidAmount.toFixed(2))),
    )
    const rawName = typeof item.name === 'string' ? item.name.trim() : ''

    return {
      id,
      name: (rawName || 'Subscription').slice(0, 120),
      amount,
      type: subType,
      dueDay: Math.min(31, Math.max(1, Math.round(Number(item.dueDay) || 1))),
      ...(subType === 'one-time' && isYMD(item.dueDate)
        ? { dueDate: item.dueDate }
        : {}),
      activeMonths,
      ...(subType === 'recurring' && isYMD(item.startDate)
        ? { startDate: item.startDate }
        : {}),
      ...(subType === 'recurring' && isYMD(item.endDate)
        ? { endDate: item.endDate }
        : {}),
      ...(subWallet ? { wallet: subWallet } : {}),
      notes: clampStr(item.notes, 500, ''),
      reminderEnabled:
        subType === 'flexible' ? false : item.reminderEnabled !== false,
      paidMonths,
      ...(subType === 'flexible' ? { paidAmount, payments } : {}),
      createdAt: clampStr(item.createdAt, 64, now) || now,
      updatedAt: clampStr(item.updatedAt, 64, now) || now,
    }
  })

  const seenLoanIds = new Set<string>()
  const rawLoans = Array.isArray(raw.loans) ? raw.loans : []
  const loans: Loan[] = rawLoans.map((item, idx) => {
    if (!isRecord(item)) {
      throw new Error(`Invalid loan at index ${idx}.`)
    }
    const id = sanitizeDocId(item.id, 'restored-loan', idx, seenLoanIds)
    const amount = clampNumber(
      Math.abs(Number(item.amount) || 1),
      0.01,
      MAX_BALANCE_ABS,
      1,
    )
    const paidAmount = Math.min(
      amount,
      Math.max(0, Number((Number(item.paidAmount) || 0).toFixed(2))),
    )
    const status: LoanStatus = VALID_LOAN_STATUS.has(item.status as LoanStatus)
      ? (item.status as LoanStatus)
      : paidAmount >= amount
        ? 'paid'
        : paidAmount > 0
          ? 'partial'
          : 'unpaid'
    const wallet: WalletType = VALID_WALLETS.has(item.wallet as WalletType)
      ? (item.wallet as WalletType)
      : 'cash'
    const rawPayments = Array.isArray(item.payments) ? item.payments : []
    const payments: LoanPayment[] = rawPayments
      .filter((pay): pay is Record<string, unknown> => isRecord(pay))
      .slice(-100)
      .map((pay, pIdx) => ({
        id:
          typeof pay.id === 'string' && pay.id.trim()
            ? pay.id.trim().slice(0, 128)
            : `restored-pay-${idx}-${pIdx}`,
        amount: clampNumber(
          Math.abs(Number(pay.amount) || 0),
          0,
          MAX_BALANCE_ABS,
          0,
        ),
        date: isYMD(pay.date) ? pay.date : today,
        wallet: VALID_WALLETS.has(pay.wallet as WalletType)
          ? (pay.wallet as WalletType)
          : 'cash',
        transactionId: clampStr(pay.transactionId, 128, ''),
        ...(typeof pay.note === 'string' && pay.note.trim()
          ? { note: pay.note.trim().slice(0, 500) }
          : {}),
        paidAt: clampStr(pay.paidAt, 64, now) || now,
      }))
    const rawBorrower =
      typeof item.borrower === 'string' ? item.borrower.trim() : ''

    return {
      id,
      borrower: (rawBorrower || 'Borrower').slice(0, 120),
      amount,
      paidAmount,
      date: isYMD(item.date) ? item.date : today,
      ...(isYMD(item.dueDate) ? { dueDate: item.dueDate } : {}),
      wallet,
      note: clampStr(item.note, 500, ''),
      status,
      lendingTransactionId: clampStr(item.lendingTransactionId, 128, ''),
      payments,
      createdAt: clampStr(item.createdAt, 64, now) || now,
      updatedAt: clampStr(item.updatedAt, 64, now) || now,
    }
  })

  return {
    app: 'allowance-maxxing',
    version: 1,
    exportedAt: clampStr(raw.exportedAt, 64, now) || now,
    profile,
    transactions,
    subscriptions,
    loans,
  }
}

export function parseAndValidateBackup(
  rawJson: string,
): AllowanceMaxxingBackupV1 {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new Error('Invalid JSON file. Please select a valid backup file.')
  }

  if (!isRecord(parsed) || parsed.app !== 'allowance-maxxing') {
    throw new Error('This file is not an Allowance Maxxing backup.')
  }
  if (parsed.version !== 1) {
    throw new Error(`Unsupported backup version: ${String(parsed.version)}.`)
  }
  if (!isRecord(parsed.profile)) {
    throw new Error('Backup file is missing profile settings.')
  }
  if (
    !Array.isArray(parsed.transactions) ||
    !Array.isArray(parsed.subscriptions)
  ) {
    throw new Error('Backup file is missing required data collections.')
  }

  return sanitizeBackupForFirestore({
    exportedAt: parsed.exportedAt,
    profile: parsed.profile,
    transactions: parsed.transactions,
    subscriptions: parsed.subscriptions,
    loans: Array.isArray(parsed.loans) ? parsed.loans : [],
  })
}
