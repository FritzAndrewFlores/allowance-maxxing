import type { ResolvedThemeId, ThemeId } from '../utils/themes'

export type { ResolvedThemeId, ThemeId }

export type TransactionType = 'income' | 'expense' | 'transfer'

export type WalletType = 'cash' | 'ewallet'

export type TransactionSource =
  | 'manual'
  | 'subscription'
  | 'allowance'
  | 'transfer'
  | 'loan'

export interface AllowanceConfig {
  dailyAmount: number
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
  weekdays: number[]
  customSchedule?: boolean
}

export interface UserProfile {
  uid: string
  displayName: string
  email: string
  photoURL: string | null
  isFritz?: boolean
  /** Total starting balance (Cash + E-Wallet combined) */
  startingBalance: number
  /** Portion of startingBalance held in E-Wallet (GCash/Maya); remainder is Cash */
  startingEwalletBalance?: number
  /** YYYY-MM-DD in Asia/Manila */
  startingBalanceDate: string
  /** Optional daily manual expense target in PHP (0 or undefined = disabled) */
  dailySpendLimit?: number
  /** Optional legacy allowance config retained for existing Firestore profile docs */
  allowanceConfig?: AllowanceConfig
  fritzSeeded?: boolean
  notificationsEnabled?: boolean
  fcmTokens?: string[]
  theme?: ThemeId
  onboardingCompleted: boolean
  createdAt: string
  updatedAt: string
}

export interface Transaction {
  id: string
  type: TransactionType
  amount: number
  category: string
  note: string
  /** YYYY-MM-DD in Asia/Manila */
  date: string
  /** Defaults to 'cash' for existing/untagged entries */
  wallet?: WalletType
  /** Destination wallet when type === 'transfer' */
  toWallet?: WalletType
  source?: TransactionSource
  sourceId?: string
  createdAt: string
  updatedAt: string
}

export type NewTransactionInput = Omit<
  Transaction,
  'id' | 'createdAt' | 'updatedAt'
>

export type LoanStatus = 'unpaid' | 'partial' | 'paid'

export interface LoanPayment {
  id: string
  amount: number
  date: string
  wallet: WalletType
  transactionId: string
  note?: string
  paidAt: string
}

export interface Loan {
  id: string
  borrower: string
  amount: number
  paidAmount: number
  /** YYYY-MM-DD in Asia/Manila */
  date: string
  /** Optional YYYY-MM-DD expected repayment date */
  dueDate?: string
  /** Wallet the money was lent from */
  wallet: WalletType
  note: string
  status: LoanStatus
  lendingTransactionId: string
  payments: LoanPayment[]
  createdAt: string
  updatedAt: string
}

export interface NewLoanInput {
  borrower: string
  amount: number
  date: string
  dueDate?: string
  wallet: WalletType
  note: string
}

export type SubscriptionType = 'recurring' | 'one-time' | 'flexible'

export interface SubscriptionPaymentRecord {
  paidAt: string
  transactionId: string
  amount: number
  wallet?: WalletType
}

export interface SubscriptionInstallment {
  id: string
  amount: number
  date: string
  wallet: WalletType
  transactionId: string
  note?: string
  paidAt: string
}

export interface Subscription {
  id: string
  name: string
  amount: number
  type: SubscriptionType
  /** Day of month 1-31 (used for recurring) */
  dueDay: number
  /** YYYY-MM-DD (used for one-time) */
  dueDate?: string
  /** 1-12 */
  activeMonths: number[]
  startDate?: string
  endDate?: string
  /** Preferred wallet when paying this due */
  wallet?: WalletType
  notes: string
  reminderEnabled: boolean
  /** Keyed by YYYY-MM (used for recurring & one-time) */
  paidMonths: Record<string, SubscriptionPaymentRecord>
  /** Running total paid so far (used for type === 'flexible') */
  paidAmount?: number
  /** Partial/full installment records (used for type === 'flexible') */
  payments?: SubscriptionInstallment[]
  createdAt: string
  updatedAt: string
}

export type NewSubscriptionInput = Omit<
  Subscription,
  'id' | 'paidMonths' | 'paidAmount' | 'payments' | 'createdAt' | 'updatedAt'
>

export type NavTab =
  | 'dashboard'
  | 'transactions'
  | 'subscriptions'
  | 'lent'
  | 'analytics'
  | 'settings'

export const EXPENSE_CATEGORIES = [
  'Food & Drinks',
  'Transport',
  'Subscriptions',
  'School / Supplies',
  'Shopping',
  'Bills & Load',
  'Health & Fitness',
  'Entertainment',
  'Other',
] as const

export const INCOME_CATEGORIES = [
  'Cash / Baon',
  'Freelance / Gig',
  'Gift',
  'Refund',
  'Savings Transfer',
  'Other',
] as const

export const ALL_CATEGORIES = Array.from(
  new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]),
)
