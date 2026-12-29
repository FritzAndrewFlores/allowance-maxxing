import type {
  Loan,
  Transaction,
  UserProfile,
  WalletType,
} from '../types'

export interface WalletBalances {
  total: number
  cash: number
  ewallet: number
}

export function getWalletLabel(wallet?: WalletType): string {
  return wallet === 'ewallet' ? 'E-Wallet' : 'Cash'
}

/**
 * Computes exact total, Cash, and E-Wallet balances.
 * - Legacy/untagged transactions default to 'cash'.
 * - Wallet-to-wallet transfers move funds between Cash and E-Wallet with zero
 *   change to `total` (`cash + ewallet === total` always holds).
 */
export function calculateWalletBalances(
  profile: Pick<UserProfile, 'startingBalance' | 'startingEwalletBalance'> | null,
  transactions: Transaction[],
): WalletBalances {
  const startTotal = profile?.startingBalance ?? 0
  const startEwallet = profile?.startingEwalletBalance ?? 0
  const startCash = startTotal - startEwallet

  let total = startTotal
  let cash = startCash
  let ewallet = startEwallet

  for (const tx of transactions) {
    const amt = Number.isFinite(tx.amount) ? tx.amount : 0
    const fromWallet: WalletType = tx.wallet === 'ewallet' ? 'ewallet' : 'cash'

    if (tx.type === 'income') {
      total += amt
      if (fromWallet === 'ewallet') ewallet += amt
      else cash += amt
    } else if (tx.type === 'expense') {
      total -= amt
      if (fromWallet === 'ewallet') ewallet -= amt
      else cash -= amt
    } else if (tx.type === 'transfer') {
      const toWallet: WalletType =
        tx.toWallet ?? (fromWallet === 'cash' ? 'ewallet' : 'cash')
      if (fromWallet !== toWallet) {
        if (fromWallet === 'cash') {
          cash -= amt
          ewallet += amt
        } else {
          ewallet -= amt
          cash += amt
        }
      }
    }
  }

  return {
    total: Number(total.toFixed(2)),
    cash: Number(cash.toFixed(2)),
    ewallet: Number(ewallet.toFixed(2)),
  }
}

/**
 * Computes the updated `startingBalance` and `startingEwalletBalance` needed
 * to reconcile Cash and/or E-Wallet to exact target balances without creating
 * fake income or expense transactions.
 */
export function computeAdjustedStartingBalances(
  profile: Pick<UserProfile, 'startingBalance' | 'startingEwalletBalance'> | null,
  currentBalances: WalletBalances,
  targetBalances: { cash: number; ewallet: number },
): { startingBalance: number; startingEwalletBalance: number } {
  const startTotal = profile?.startingBalance ?? 0
  const startEwallet = profile?.startingEwalletBalance ?? 0
  const cashDelta = targetBalances.cash - currentBalances.cash
  const ewalletDelta = targetBalances.ewallet - currentBalances.ewallet

  return {
    startingBalance: Number((startTotal + cashDelta + ewalletDelta).toFixed(2)),
    startingEwalletBalance: Number((startEwallet + ewalletDelta).toFixed(2)),
  }
}

export function getLoanRemaining(
  loan: Pick<Loan, 'amount' | 'paidAmount'>,
): number {
  const rem = (Number(loan.amount) || 0) - (Number(loan.paidAmount) || 0)
  return Math.max(0, Number(rem.toFixed(2)))
}

export function calculateLoansSummary(loans: Loan[]): {
  totalOutstanding: number
  activeCount: number
  settledCount: number
} {
  let totalOutstanding = 0
  let activeCount = 0
  let settledCount = 0

  for (const loan of loans) {
    const remaining = getLoanRemaining(loan)
    if (remaining > 0 && loan.status !== 'paid') {
      totalOutstanding += remaining
      activeCount += 1
    } else {
      settledCount += 1
    }
  }

  return {
    totalOutstanding: Number(totalOutstanding.toFixed(2)),
    activeCount,
    settledCount,
  }
}
