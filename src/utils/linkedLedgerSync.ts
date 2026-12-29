import type {
  Loan,
  LoanPayment,
  LoanStatus,
  NewTransactionInput,
  Subscription,
  SubscriptionInstallment,
  Transaction,
  WalletType,
} from '../types'

export interface LinkedSubscriptionUpdatePatch {
  subId: string
  paidMonthPatch?: {
    monthKey: string
    amount?: number
    wallet?: WalletType
  }
  flexiblePatch?: {
    amount: number
    paidAmount: number
    payments: SubscriptionInstallment[]
  }
}

export interface LinkedLoanUpdatePatch {
  loanId: string
  data: {
    amount?: number
    paidAmount?: number
    wallet?: WalletType
    date?: string
    status?: LoanStatus
    payments?: LoanPayment[]
  }
}

export interface LinkedTransactionUpdateResult {
  txAmountOverride?: number
  subscriptionPatch?: LinkedSubscriptionUpdatePatch
  loanPatch?: LinkedLoanUpdatePatch
}

export interface LinkedSubscriptionDeleteRollback {
  subId: string
  clearMonthKey?: string
  flexiblePatch?: {
    paidAmount: number
    payments: SubscriptionInstallment[]
  }
}

export interface LinkedLoanDeleteRollback {
  loanId: string
  data: {
    paidAmount: number
    status: LoanStatus
    payments: LoanPayment[]
  }
}

export interface LinkedTransactionDeleteResult {
  subscriptionRollback?: LinkedSubscriptionDeleteRollback
  loanRollback?: LinkedLoanDeleteRollback
}

function resolveLoanStatus(paidAmount: number, amount: number): LoanStatus {
  if (paidAmount >= amount) return 'paid'
  if (paidAmount > 0) return 'partial'
  return 'unpaid'
}

/**
 * Computes coordinated Subscription or Loan patches when a linked ledger
 * transaction is edited (either via UI or FritzGPT `edit_transaction`).
 */
export function computeLinkedUpdateForTransaction(params: {
  transactionId: string
  updates: Partial<NewTransactionInput>
  existingTx?: Transaction
  subscriptions?: Subscription[]
  loans?: Loan[]
}): LinkedTransactionUpdateResult {
  const { transactionId, updates, existingTx, subscriptions, loans } = params
  const safeAmount =
    updates.amount !== undefined
      ? Number(Math.abs(Number(updates.amount) || 0).toFixed(2))
      : undefined
  const safeWallet =
    updates.wallet === 'cash' || updates.wallet === 'ewallet'
      ? updates.wallet
      : undefined
  const safeDate =
    typeof updates.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(updates.date)
      ? updates.date
      : undefined

  if (!existingTx?.sourceId) {
    return {}
  }

  if (existingTx.source === 'subscription' && subscriptions) {
    const linkedSub = subscriptions.find((s) => s.id === existingTx.sourceId)
    if (!linkedSub) return {}

    const matchingEntry = Object.entries(linkedSub.paidMonths ?? {}).find(
      ([, record]) => record.transactionId === transactionId,
    )
    if (matchingEntry && (safeAmount !== undefined || safeWallet)) {
      const [monthKey] = matchingEntry
      return {
        subscriptionPatch: {
          subId: linkedSub.id,
          paidMonthPatch: {
            monthKey,
            ...(safeAmount !== undefined ? { amount: safeAmount } : {}),
            ...(safeWallet ? { wallet: safeWallet } : {}),
          },
        },
      }
    }

    if (
      linkedSub.type === 'flexible' &&
      Array.isArray(linkedSub.payments) &&
      linkedSub.payments.some((p) => p.transactionId === transactionId)
    ) {
      const nextPayments = linkedSub.payments.map((p) =>
        p.transactionId === transactionId
          ? {
              ...p,
              ...(safeAmount !== undefined ? { amount: safeAmount } : {}),
              ...(safeWallet ? { wallet: safeWallet } : {}),
              ...(safeDate ? { date: safeDate } : {}),
            }
          : p,
      )
      const nextPaid = Number(
        nextPayments
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          .toFixed(2),
      )
      return {
        subscriptionPatch: {
          subId: linkedSub.id,
          flexiblePatch: {
            amount: Math.max(linkedSub.amount, nextPaid),
            paidAmount: nextPaid,
            payments: nextPayments,
          },
        },
      }
    }

    return {}
  }

  if (existingTx.source === 'loan' && loans) {
    const linkedLoan = loans.find((l) => l.id === existingTx.sourceId)
    if (!linkedLoan) return {}

    // Case 1: Editing the primary lending (principal) expense entry
    if (transactionId === linkedLoan.lendingTransactionId) {
      const nextPrincipal =
        safeAmount !== undefined
          ? Math.max(linkedLoan.paidAmount, 0.01, safeAmount)
          : undefined
      const data: LinkedLoanUpdatePatch['data'] = {}
      if (nextPrincipal !== undefined) {
        data.amount = nextPrincipal
        data.status = resolveLoanStatus(linkedLoan.paidAmount, nextPrincipal)
      }
      if (safeWallet) {
        data.wallet = safeWallet
      }
      if (safeDate) {
        data.date = safeDate
      }

      if (Object.keys(data).length === 0) return {}
      return {
        ...(nextPrincipal !== undefined
          ? { txAmountOverride: nextPrincipal }
          : {}),
        loanPatch: {
          loanId: linkedLoan.id,
          data,
        },
      }
    }

    // Case 2: Editing a partial/full loan repayment income entry
    if (linkedLoan.payments.some((p) => p.transactionId === transactionId)) {
      const clampedRepayAmount =
        safeAmount !== undefined ? Math.max(0.01, safeAmount) : undefined
      const nextPayments = linkedLoan.payments.map((p) =>
        p.transactionId === transactionId
          ? {
              ...p,
              ...(clampedRepayAmount !== undefined
                ? { amount: clampedRepayAmount }
                : {}),
              ...(safeWallet ? { wallet: safeWallet } : {}),
              ...(safeDate ? { date: safeDate } : {}),
            }
          : p,
      )
      const nextPaid = Number(
        nextPayments
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
          .toFixed(2),
      )
      // Enforce firestore.rules invariant `paidAmount <= amount`
      const nextLoanAmount = Math.max(linkedLoan.amount, nextPaid)
      return {
        ...(clampedRepayAmount !== undefined
          ? { txAmountOverride: clampedRepayAmount }
          : {}),
        loanPatch: {
          loanId: linkedLoan.id,
          data: {
            ...(nextLoanAmount !== linkedLoan.amount
              ? { amount: nextLoanAmount }
              : {}),
            paidAmount: nextPaid,
            status: resolveLoanStatus(nextPaid, nextLoanAmount),
            payments: nextPayments,
          },
        },
      }
    }
  }

  return {}
}

/**
 * Computes coordinated Subscription or Loan rollback patches so deleting a
 * linked ledger transaction can execute in a single atomic `writeBatch`.
 */
export function computeLinkedDeleteForTransaction(params: {
  transactionId: string
  subscription?: Subscription
  loan?: Loan
}): LinkedTransactionDeleteResult {
  const { transactionId, subscription, loan } = params

  if (subscription) {
    if (
      subscription.type === 'flexible' &&
      Array.isArray(subscription.payments) &&
      subscription.payments.some((p) => p.transactionId === transactionId)
    ) {
      const remainingPayments = subscription.payments.filter(
        (p) => p.transactionId !== transactionId,
      )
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
      return {
        subscriptionRollback: {
          subId: subscription.id,
          flexiblePatch: {
            paidAmount: nextPaid,
            payments: remainingPayments,
          },
        },
      }
    }

    const matchingEntry = Object.entries(subscription.paidMonths ?? {}).find(
      ([, record]) => record.transactionId === transactionId,
    )
    if (matchingEntry) {
      return {
        subscriptionRollback: {
          subId: subscription.id,
          clearMonthKey: matchingEntry[0],
        },
      }
    }
  }

  if (loan && loan.payments.some((p) => p.transactionId === transactionId)) {
    const remainingPayments = loan.payments.filter(
      (p) => p.transactionId !== transactionId,
    )
    const nextPaid = Math.min(
      loan.amount,
      Math.max(
        0,
        Number(
          remainingPayments
            .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
            .toFixed(2),
        ),
      ),
    )
    return {
      loanRollback: {
        loanId: loan.id,
        data: {
          paidAmount: nextPaid,
          status: resolveLoanStatus(nextPaid, loan.amount),
          payments: remainingPayments,
        },
      },
    }
  }

  return {}
}
