import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addLoan,
  addSubscription,
  addTransaction,
  addWalletTransfer,
  deleteLoan,
  deleteSubscription,
  deleteTransaction,
  markSubscriptionPaid,
  markSubscriptionUnpaid,
  recordFlexibleSubscriptionPayment,
  recordLoanRepayment,
  restoreDeletedTransaction,
  restoreFlexibleSubscriptionSnapshot,
  restoreLoan,
  restoreSubscription,
  restoreSubscriptionPayment,
  revertFlexibleSubscriptionPayment,
  subscribeLoans,
  subscribeSubscriptions,
  subscribeSyncErrors,
  subscribeTransactions,
  toggleSubscriptionReminder,
  updateLoan,
  updateSubscription,
  updateTransaction,
} from '../services/firestore'
import type {
  Loan,
  NewLoanInput,
  NewSubscriptionInput,
  NewTransactionInput,
  Subscription,
  Transaction,
  UserProfile,
  WalletType,
} from '../types'
import type { UndoToastState } from '../components/UndoToast'
import { getManilaToday } from '../utils/format'
import { triggerHaptic } from '../utils/haptics'
import { calculateWalletBalances } from '../utils/ledger'
import {
  getCurrentMonthKey,
  getSubscriptionOccurrencesForMonth,
  summarizeOccurrences,
} from '../utils/subscriptions'

export function useLedgerData(
  uid: string | undefined,
  profile: UserProfile | null,
) {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [loans, setLoans] = useState<Loan[]>([])

  const [txLoaded, setTxLoaded] = useState(false)
  const [subsLoaded, setSubsLoaded] = useState(false)
  const [loansLoaded, setLoansLoaded] = useState(false)

  const [successPopLabel, setSuccessPopLabel] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)
  const popTimerRef = useRef<number | null>(null)
  const syncErrorTimerRef = useRef<number | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const undoCounterRef = useRef(0)

  useEffect(() => {
    return () => {
      if (popTimerRef.current) {
        window.clearTimeout(popTimerRef.current)
      }
      if (syncErrorTimerRef.current) {
        window.clearTimeout(syncErrorTimerRef.current)
      }
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current)
      }
    }
  }, [])

  const reportSyncError = useCallback((message: string) => {
    setSyncError(message)
    if (syncErrorTimerRef.current) {
      window.clearTimeout(syncErrorTimerRef.current)
    }
    syncErrorTimerRef.current = window.setTimeout(() => {
      setSyncError(null)
    }, 7000)
  }, [])

  const dismissSyncError = useCallback(() => {
    if (syncErrorTimerRef.current) {
      window.clearTimeout(syncErrorTimerRef.current)
    }
    setSyncError(null)
  }, [])

  useEffect(() => subscribeSyncErrors(reportSyncError), [reportSyncError])

  const showSuccessPop = useCallback((label: string) => {
    setSuccessPopLabel(label)
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current)
    popTimerRef.current = window.setTimeout(() => {
      setSuccessPopLabel(null)
    }, 1500)
  }, [])

  const queueUndo = useCallback(
    (message: string, undo: () => Promise<void>) => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      undoCounterRef.current += 1
      const id = undoCounterRef.current
      setUndoToast({ id, message, undo })
      undoTimerRef.current = window.setTimeout(() => {
        setUndoToast((curr) => (curr?.id === id ? null : curr))
      }, 5000)
    },
    [],
  )

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    setUndoToast(null)
  }, [])

  const handleTriggerUndo = useCallback(async () => {
    if (!undoToast || undoBusy) return
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    setUndoBusy(true)
    try {
      await undoToast.undo()
      triggerHaptic('success')
      showSuccessPop('Restored')
      setUndoToast(null)
    } catch (err) {
      console.error('Failed to undo action:', err)
      reportSyncError('Could not undo action. Please try again.')
    } finally {
      setUndoBusy(false)
    }
  }, [undoToast, undoBusy, showSuccessPop, reportSyncError])

  useEffect(() => {
    if (!uid) return
    const unsubTx = subscribeTransactions(
      uid,
      (items) => {
        setTransactions(items)
        setTxLoaded(true)
      },
      (err) => {
        console.error('Failed to subscribe to transactions:', err)
        setTxLoaded(true)
        reportSyncError(
          'Live transaction sync interrupted. Changes remain saved locally.',
        )
      },
    )
    const unsubSubs = subscribeSubscriptions(
      uid,
      (items) => {
        setSubscriptions(items)
        setSubsLoaded(true)
      },
      (err) => {
        console.error('Failed to subscribe to subscriptions:', err)
        setSubsLoaded(true)
        reportSyncError(
          'Live dues sync interrupted. Changes remain saved locally.',
        )
      },
    )
    const unsubLoans = subscribeLoans(
      uid,
      (items) => {
        setLoans(items)
        setLoansLoaded(true)
      },
      (err) => {
        console.error('Failed to subscribe to loans:', err)
        setLoansLoaded(true)
        reportSyncError(
          'Live lent-money sync interrupted. Changes remain saved locally.',
        )
      },
    )
    return () => {
      unsubTx()
      unsubSubs()
      unsubLoans()
    }
  }, [uid, reportSyncError])

  const walletBalances = useMemo(
    () => calculateWalletBalances(profile, transactions),
    [profile, transactions],
  )

  const currentMonthDues = useMemo(() => {
    const today = getManilaToday()
    const monthKey = getCurrentMonthKey(today)
    const occurrences = getSubscriptionOccurrencesForMonth(
      subscriptions,
      monthKey,
      today,
    )
    const summary = summarizeOccurrences(occurrences)
    return { today, monthKey, occurrences, summary }
  }, [subscriptions])

  const handleSaveTransaction = async (
    data: NewTransactionInput,
    editingId?: string,
    existingTx?: Transaction,
  ) => {
    if (!uid) return
    if (editingId) {
      await updateTransaction(uid, editingId, data, {
        existingTx,
        subscriptions,
        loans,
      })
    } else {
      await addTransaction(uid, data)
    }
  }

  const handleDeleteTransaction = async (tx: Transaction) => {
    if (!uid) return
    let linkedSubForDelete: Subscription | undefined
    let linkedSubPayment:
      | {
          subId: string
          monthKey: string
          record: Subscription['paidMonths'][string]
        }
      | undefined
    let linkedFlexibleSub: Subscription | undefined
    let linkedLoan: Loan | undefined

    if (tx.source === 'subscription' && tx.sourceId) {
      const linkedSub = subscriptions.find((s) => s.id === tx.sourceId)
      linkedSubForDelete = linkedSub
      const match = Object.entries(linkedSub?.paidMonths ?? {}).find(
        ([, rec]) => rec.transactionId === tx.id,
      )
      if (linkedSub && match) {
        linkedSubPayment = {
          subId: linkedSub.id,
          monthKey: match[0],
          record: match[1],
        }
      } else if (
        linkedSub?.type === 'flexible' &&
        linkedSub.payments?.some((p) => p.transactionId === tx.id)
      ) {
        linkedFlexibleSub = linkedSub
      }
    } else if (tx.source === 'loan' && tx.sourceId) {
      const foundLoan = loans.find((l) => l.id === tx.sourceId)
      if (foundLoan) {
        // Deleting the primary lending entry deletes & queues Undo for the whole loan
        if (tx.id === foundLoan.lendingTransactionId) {
          await handleDeleteLoan(foundLoan)
          return
        }
        if (foundLoan.payments.some((p) => p.transactionId === tx.id)) {
          linkedLoan = foundLoan
        }
      }
    }

    await deleteTransaction(uid, tx.id, {
      subscription: linkedSubForDelete,
      loan: linkedLoan,
    })

    queueUndo(`Deleted "${tx.note || tx.category}"`, () =>
      restoreDeletedTransaction(uid, tx, {
        subscriptionPayment: linkedSubPayment,
        flexibleSubscription: linkedFlexibleSub,
        loan: linkedLoan,
      }),
    )
  }

  const handleWalletTransfer = async (
    fromWallet: WalletType,
    amount: number,
    date: string,
    note?: string,
  ) => {
    if (!uid) return
    await addWalletTransfer(uid, fromWallet, amount, date, note)
    triggerHaptic('success')
    showSuccessPop(
      fromWallet === 'cash'
        ? 'Transferred Cash → E-Wallet'
        : 'Transferred E-Wallet → Cash',
    )
  }

  const handleSaveSubscription = async (
    data: NewSubscriptionInput,
    editingId?: string,
  ) => {
    if (!uid) return
    if (editingId) {
      await updateSubscription(uid, editingId, data)
    } else {
      await addSubscription(uid, data)
    }
  }

  const handleDeleteSubscription = async (sub: Subscription) => {
    if (!uid) return
    await deleteSubscription(uid, sub.id)
    queueUndo(`Deleted "${sub.name}"`, () => restoreSubscription(uid, sub))
  }

  const handleMarkSubscriptionPaid = async (
    sub: Subscription,
    monthKey: string,
    wallet?: WalletType,
  ) => {
    if (!uid) return
    await markSubscriptionPaid(uid, sub, monthKey, wallet)
    triggerHaptic('success')
    showSuccessPop(`Paid ${sub.name}`)
  }

  const handlePayFlexibleSubscription = async (
    sub: Subscription,
    payment: {
      amount: number
      date: string
      wallet: WalletType
      note?: string
    },
  ) => {
    if (!uid) return
    await recordFlexibleSubscriptionPayment(uid, sub, payment)
    triggerHaptic('success')
    showSuccessPop(`Paid ${sub.name}`)
  }

  const handleRevertFlexiblePayment = async (
    sub: Subscription,
    installmentId?: string,
  ) => {
    if (!uid) return
    const payments = sub.payments ?? []
    const target = installmentId
      ? payments.find((p) => p.id === installmentId)
      : payments[payments.length - 1]
    const prevTx = target?.transactionId
      ? transactions.find((t) => t.id === target.transactionId)
      : undefined
    await revertFlexibleSubscriptionPayment(uid, sub, installmentId)
    if (target) {
      queueUndo(`Undid payment (${sub.name})`, () =>
        restoreFlexibleSubscriptionSnapshot(uid, sub, prevTx),
      )
    }
  }

  const handleMarkSubscriptionUnpaid = async (
    sub: Subscription,
    monthKey: string,
  ) => {
    if (!uid) return
    if (sub.type === 'flexible') {
      await handleRevertFlexiblePayment(sub)
      return
    }
    const prevPayment = sub.paidMonths?.[monthKey]
    const prevTx = prevPayment?.transactionId
      ? transactions.find((t) => t.id === prevPayment.transactionId)
      : undefined
    await markSubscriptionUnpaid(uid, sub, monthKey)
    if (prevPayment) {
      queueUndo(`Marked "${sub.name}" unpaid`, () =>
        restoreSubscriptionPayment(uid, sub.id, monthKey, prevPayment, prevTx),
      )
    }
  }

  const handleToggleSubscriptionReminder = async (
    sub: Subscription,
    enabled: boolean,
  ) => {
    if (!uid) return
    await toggleSubscriptionReminder(uid, sub.id, enabled)
  }

  const handleSaveLoan = async (input: NewLoanInput, existing?: Loan) => {
    if (!uid) return
    if (existing) {
      await updateLoan(uid, existing, input)
      triggerHaptic('success')
      showSuccessPop(`Updated ${input.borrower}`)
    } else {
      await addLoan(uid, input)
      triggerHaptic('success')
      showSuccessPop(`Lent to ${input.borrower}`)
    }
  }

  const handleCollectLoan = async (
    loan: Loan,
    payment: {
      amount: number
      date: string
      wallet: WalletType
      note?: string
    },
  ) => {
    if (!uid) return
    await recordLoanRepayment(uid, loan, payment)
    triggerHaptic('success')
    const willSettle = loan.paidAmount + payment.amount >= loan.amount
    showSuccessPop(
      willSettle
        ? `${loan.borrower} fully paid!`
        : `Collected from ${loan.borrower}`,
    )
  }

  const handleDeleteLoan = async (loan: Loan) => {
    if (!uid) return
    const linkedIds = new Set<string>([
      loan.lendingTransactionId,
      ...loan.payments.map((p) => p.transactionId),
    ])
    const linkedTxs = transactions.filter((t) => linkedIds.has(t.id))
    await deleteLoan(uid, loan)
    triggerHaptic('delete')
    queueUndo(`Deleted loan (${loan.borrower})`, () =>
      restoreLoan(uid, loan, linkedTxs),
    )
  }

  const initialDataLoading = !txLoaded || !subsLoaded || !loansLoaded

  return {
    transactions,
    subscriptions,
    loans,
    walletBalances,
    currentMonthDues,
    initialDataLoading,
    successPopLabel,
    syncError,
    dismissSyncError,
    undoToast,
    undoBusy,
    dismissUndoToast,
    handleTriggerUndo,
    showSuccessPop,
    handleSaveTransaction,
    handleDeleteTransaction,
    handleWalletTransfer,
    handleSaveSubscription,
    handleDeleteSubscription,
    handleMarkSubscriptionPaid,
    handleMarkSubscriptionUnpaid,
    handlePayFlexibleSubscription,
    handleRevertFlexiblePayment,
    handleToggleSubscriptionReminder,
    handleSaveLoan,
    handleCollectLoan,
    handleDeleteLoan,
  }
}
