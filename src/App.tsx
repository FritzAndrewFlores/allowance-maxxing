import { AlertTriangle, Check, X } from 'lucide-react'
import { Suspense, startTransition, useEffect, useRef, useState } from 'react'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { AppShell } from './components/AppShell'
import type { CalcHistoryItem } from './components/CalculatorModal'
import { FirebaseSetupScreen } from './components/FirebaseSetupScreen'
import type { LoanModalMode } from './components/LoanModal'
import { LoginScreen } from './components/LoginScreen'
import { MobileProfileButton } from './components/MobileProfileButton'
import {
  AppShellSkeleton,
  PageContentSkeleton,
} from './components/SkeletonLoaders'
import type { SubscriptionModalPreset } from './components/SubscriptionModal'
import { UndoToast } from './components/UndoToast'
import { useAuth } from './contexts/auth'
import { AuthProvider } from './contexts/AuthContext'
import { useLedgerData } from './hooks/useLedgerData'
import { useNotificationCenter } from './hooks/useNotificationCenter'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { usePrivacyMode } from './hooks/usePrivacyMode'
import { usePwaInstall } from './hooks/usePwaInstall'
import { useThemeSync } from './hooks/useThemeSync'
import { isFirebaseConfigured } from './lib/firebase'
import { DashboardPage } from './pages/DashboardPage'
import { updateUserProfile } from './services/firestore'
import type {
  Loan,
  NavTab,
  NewTransactionInput,
  Subscription,
  Transaction,
  WalletType,
} from './types'
import type { AiAction } from './utils/aiActions'
import { getManilaToday } from './utils/format'
import { lazyWithRetry } from './utils/lazyWithRetry'
import { computeAdjustedStartingBalances } from './utils/ledger'
import {
  loadAdjustBalanceModal,
  loadAnalyticsPage,
  loadCalculatorModal,
  loadCashScannerModal,
  loadLentPage,
  loadLoanModal,
  loadLocalAiModal,
  loadOnboardingFlow,
  loadProfileNotificationsSheet,
  loadSettingsPage,
  loadSmartQuickLogModal,
  loadSubscriptionModal,
  loadSubscriptionsPage,
  loadTransactionModal,
  loadTransactionsPage,
  loadWalletTransferModal,
  prefetchPrimaryModal,
  schedulePostMountPrefetch,
} from './utils/prefetch'
import { Z_INDEX } from './utils/zIndex'

const OnboardingFlow = lazyWithRetry(() =>
  loadOnboardingFlow().then((m) => ({ default: m.OnboardingFlow })),
)
const TransactionsPage = lazyWithRetry(() =>
  loadTransactionsPage().then((m) => ({ default: m.TransactionsPage })),
)
const SubscriptionsPage = lazyWithRetry(() =>
  loadSubscriptionsPage().then((m) => ({ default: m.SubscriptionsPage })),
)
const LentPage = lazyWithRetry(() =>
  loadLentPage().then((m) => ({ default: m.LentPage })),
)
const AnalyticsPage = lazyWithRetry(() =>
  loadAnalyticsPage().then((m) => ({ default: m.AnalyticsPage })),
)
const SettingsPage = lazyWithRetry(() =>
  loadSettingsPage().then((m) => ({ default: m.SettingsPage })),
)

const TransactionModal = lazyWithRetry(() =>
  loadTransactionModal().then((m) => ({ default: m.TransactionModal })),
)
const CalculatorModal = lazyWithRetry(() =>
  loadCalculatorModal().then((m) => ({ default: m.CalculatorModal })),
)
const CashScannerModal = lazyWithRetry(() =>
  loadCashScannerModal().then((m) => ({ default: m.CashScannerModal })),
)
const SmartQuickLogModal = lazyWithRetry(() =>
  loadSmartQuickLogModal().then((m) => ({ default: m.SmartQuickLogModal })),
)
const WalletTransferModal = lazyWithRetry(() =>
  loadWalletTransferModal().then((m) => ({ default: m.WalletTransferModal })),
)
const LoanModal = lazyWithRetry(() =>
  loadLoanModal().then((m) => ({ default: m.LoanModal })),
)
const SubscriptionModal = lazyWithRetry(() =>
  loadSubscriptionModal().then((m) => ({ default: m.SubscriptionModal })),
)
const ProfileNotificationsSheet = lazyWithRetry(() =>
  loadProfileNotificationsSheet().then((m) => ({
    default: m.ProfileNotificationsSheet,
  })),
)
const LocalAiModal = lazyWithRetry(() =>
  loadLocalAiModal().then((m) => ({ default: m.LocalAiModal })),
)
const AdjustBalanceModal = lazyWithRetry(() =>
  loadAdjustBalanceModal().then((m) => ({
    default: m.AdjustBalanceModal,
  })),
)

const VALID_TABS = new Set<NavTab>([
  'dashboard',
  'transactions',
  'subscriptions',
  'lent',
  'analytics',
  'settings',
])

function readInitialShortcut(): {
  tab: NavTab
  action: 'income' | 'expense' | 'scan' | null
} {
  if (typeof window === 'undefined') {
    return { tab: 'dashboard', action: null }
  }
  const params = new URLSearchParams(window.location.search)
  const rawTab = params.get('tab') as NavTab | null
  const rawAction = params.get('action')
  return {
    tab: rawTab && VALID_TABS.has(rawTab) ? rawTab : 'dashboard',
    action:
      rawAction === 'income' || rawAction === 'expense' || rawAction === 'scan'
        ? rawAction
        : null,
  }
}

/**
 * Mounts as soon as `user.uid` resolves so all 4 Firestore subcollection
 * listeners start in parallel with `subscribeUserProfile` instead of waiting
 * sequentially behind `profileLoading`.
 */
function SignedInWorkspace({ uid }: { uid: string }) {
  const { user, profile, profileLoading, profileError, retryProfile, signOut } =
    useAuth()
  const [initialShortcut] = useState(readInitialShortcut)
  const [activeTab, setActiveTab] = useState<NavTab>(initialShortcut.tab)
  const [ledgerInitialCategory, setLedgerInitialCategory] = useState<
    string | null
  >(null)

  const handleSelectTab = (tab: NavTab) => {
    startTransition(() => {
      if (tab !== 'transactions') {
        setLedgerInitialCategory(null)
      }
      setActiveTab(tab)
    })
  }

  // Focused domain & platform hooks (#8) — run in parallel with profile fetch
  const { isOnline, justReconnected } = useOnlineStatus()
  const { activeTheme, isDarkTheme, handleSelectTheme, handleToggleTheme } =
    useThemeSync(uid, profile?.theme)
  const ledger = useLedgerData(uid, profile)
  const notifications = useNotificationCenter(
    uid,
    profile,
    ledger.subscriptions,
  )
  const { canInstall, isInstalled, promptInstall } = usePwaInstall()
  const { privacyMode, togglePrivacyMode, setPrivacyModeValue } =
    usePrivacyMode()

  // Modal UI state
  const [txModalOpen, setTxModalOpen] = useState(
    () =>
      initialShortcut.action === 'income' ||
      initialShortcut.action === 'expense',
  )
  const [txModalType, setTxModalType] = useState<'income' | 'expense'>(() =>
    initialShortcut.action === 'income' ? 'income' : 'expense',
  )
  const [txInitialAmount, setTxInitialAmount] = useState<string | undefined>(
    undefined,
  )
  const [txInitialDraft, setTxInitialDraft] =
    useState<Partial<NewTransactionInput> | null>(null)
  const [txAllowTypeSwitch, setTxAllowTypeSwitch] = useState(false)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)

  const [scannerModalOpen, setScannerModalOpen] = useState(
    () => initialShortcut.action === 'scan',
  )
  const [smartLogModalOpen, setSmartLogModalOpen] = useState(false)
  const [adjustBalanceOpen, setAdjustBalanceOpen] = useState(false)
  const [adjustBalanceWallet, setAdjustBalanceWallet] =
    useState<WalletType>('cash')
  const [smartLogAutoVoice, setSmartLogAutoVoice] = useState(false)
  const [calcModalOpen, setCalcModalOpen] = useState(false)
  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiOrigin, setAiOrigin] = useState<{ x: number; y: number } | null>(
    null,
  )
  const [calcHistory, setCalcHistory] = useState<CalcHistoryItem[]>([])
  const calcHistoryIdRef = useRef(0)

  const [transferModalOpen, setTransferModalOpen] = useState(false)

  const [loanModalOpen, setLoanModalOpen] = useState(false)
  const [loanModalMode, setLoanModalMode] = useState<LoanModalMode>('create')
  const [activeLoan, setActiveLoan] = useState<Loan | null>(null)

  const [subModalOpen, setSubModalOpen] = useState(false)
  const [subModalPreset, setSubModalPreset] =
    useState<SubscriptionModalPreset>('default')
  const [editingSub, setEditingSub] = useState<Subscription | null>(null)

  const [profileSheetOpen, setProfileSheetOpen] = useState(false)

  // Clean consumed PWA shortcut query params so refreshing doesn't re-trigger
  useEffect(() => {
    if (profileLoading || !profile?.onboardingCompleted) return
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.has('action') || params.has('tab')) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [profileLoading, profile?.onboardingCompleted])

  // Warm Quick Add modal immediately + lightweight tab chunks during browser idle time
  useEffect(() => {
    if (profileLoading || !profile?.onboardingCompleted) return
    return schedulePostMountPrefetch()
  }, [profileLoading, profile?.onboardingCompleted])

  // Global Alt+C (Calculator) & Alt+S (AI Cash Scanner) desktop shortcuts (never stack over open dialogs)
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return
      const key = e.key.toLowerCase()
      if (key === 'c') {
        setCalcModalOpen((prev) => {
          if (!prev && document.querySelector('[role="dialog"]')) {
            return false
          }
          e.preventDefault()
          return !prev
        })
      } else if (key === 's') {
        setScannerModalOpen((prev) => {
          if (!prev && document.querySelector('[role="dialog"]')) {
            return false
          }
          e.preventDefault()
          return !prev
        })
      } else if (key === 'k') {
        setSmartLogModalOpen((prev) => {
          if (!prev && document.querySelector('[role="dialog"]')) {
            return false
          }
          e.preventDefault()
          if (!prev) setSmartLogAutoVoice(false)
          return !prev
        })
      } else if (key === 'a') {
        setAiModalOpen((prev) => {
          if (!prev && document.querySelector('[role="dialog"]')) {
            return false
          }
          e.preventDefault()
          return !prev
        })
      }
    }
    window.addEventListener('keydown', handleGlobalKey)
    return () => window.removeEventListener('keydown', handleGlobalKey)
  }, [])

  if (!user || profileLoading) {
    return <AppShellSkeleton />
  }

  if (profileError && !profile) {
    return (
      <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-zinc-50">
              Could not load your cloud profile
            </h1>
            <p className="text-xs text-zinc-400">
              {user.email} &middot; ID {user.uid.slice(0, 6)}
            </p>
          </div>
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 break-words">
            {profileError}
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Your data is safe in the cloud. Check your connection (or disable
            any ad/DNS blocker for Firestore) and tap Retry.
          </p>
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={retryProfile}
              className="flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm py-2.5 transition cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={signOut}
              className="rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-sm px-4 py-2.5 transition cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!profile || !profile.onboardingCompleted) {
    return (
      <Suspense fallback={<AppShellSkeleton />}>
        <OnboardingFlow />
      </Suspense>
    )
  }

  const openNewTransaction = (
    type: 'income' | 'expense',
    allowTypeSwitch = false,
    prefillAmount?: string,
  ) => {
    prefetchPrimaryModal()
    setEditingTx(null)
    setTxInitialDraft(null)
    setTxModalType(type)
    setTxInitialAmount(prefillAmount)
    setTxAllowTypeSwitch(allowTypeSwitch)
    setTxModalOpen(true)
  }

  const openDraftTransaction = (draft: NewTransactionInput) => {
    prefetchPrimaryModal()
    setEditingTx(null)
    setTxInitialAmount(undefined)
    setTxInitialDraft(draft)
    setTxModalType(draft.type === 'income' ? 'income' : 'expense')
    setTxAllowTypeSwitch(true)
    setTxModalOpen(true)
  }

  const openLoanModal = (mode: LoanModalMode, loan?: Loan) => {
    setLoanModalMode(mode)
    setActiveLoan(loan ?? null)
    setLoanModalOpen(true)
  }

  const openEditTransaction = (tx: Transaction) => {
    if (tx.source === 'loan' && tx.sourceId) {
      const linkedLoan = ledger.loans.find((l) => l.id === tx.sourceId)
      if (linkedLoan) {
        const mode: LoanModalMode =
          tx.id === linkedLoan.lendingTransactionId ||
          linkedLoan.status === 'paid'
            ? 'edit'
            : 'collect'
        openLoanModal(mode, linkedLoan)
        return
      }
    }
    prefetchPrimaryModal()
    setEditingTx(tx)
    setTxInitialAmount(undefined)
    setTxInitialDraft(null)
    setTxModalType(tx.type === 'income' ? 'income' : 'expense')
    setTxAllowTypeSwitch(true)
    setTxModalOpen(true)
  }

  const handleAddCalcHistory = (expression: string, result: number) => {
    calcHistoryIdRef.current += 1
    const id = calcHistoryIdRef.current
    setCalcHistory((prev) => [{ id, expression, result }, ...prev].slice(0, 10))
  }

  const handleUseCalcAmount = (
    type: 'expense' | 'income',
    formattedAmount: string,
  ) => {
    setCalcModalOpen(false)
    openNewTransaction(type, false, formattedAmount)
  }

  const openNewSubscription = (preset: SubscriptionModalPreset = 'default') => {
    setEditingSub(null)
    setSubModalPreset(preset)
    setSubModalOpen(true)
  }

  const openEditSubscription = (sub: Subscription) => {
    setEditingSub(sub)
    setSubModalPreset('default')
    setSubModalOpen(true)
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        unreadCount={notifications.unreadCount}
        isOnline={isOnline}
        justReconnected={justReconnected}
        isDarkTheme={isDarkTheme}
        onToggleTheme={handleToggleTheme}
        onOpenScanner={() => setScannerModalOpen(true)}
        onOpenSmartLog={(autoVoice = false) => {
          setSmartLogAutoVoice(autoVoice)
          setSmartLogModalOpen(true)
        }}
        onOpenCalculator={() => setCalcModalOpen(true)}
        aiModalOpen={aiModalOpen}
        onOpenLocalAi={(origin) => {
          setAiOrigin(origin ?? null)
          setAiModalOpen(true)
        }}
        onOpenProfileSheet={() => setProfileSheetOpen(true)}
      >
        {ledger.initialDataLoading ? (
          <PageContentSkeleton tab={activeTab} />
        ) : (
          <div className="relative flex-1 min-h-0 flex flex-col">
            {/* Persistent top-right Mobile Profile button (hidden on Dashboard which renders Avatar+Name & Bell inline) */}
            {activeTab !== 'dashboard' && (
              <div
                style={{ zIndex: Z_INDEX.stickyHeader + 2 }}
                className="md:hidden pointer-events-none absolute inset-x-0 top-0 pt-3.5 sm:pt-5"
              >
                <div className="w-full flex items-center justify-end h-8 px-4 sm:px-6">
                  <div className="pointer-events-auto shrink-0">
                    <MobileProfileButton
                      isSettingsActive={activeTab === 'settings'}
                      unreadCount={notifications.unreadCount}
                      onClick={() => setProfileSheetOpen(true)}
                    />
                  </div>
                </div>
              </div>
            )}

            <div
              key={activeTab}
              className="animate-page-in flex-1 min-h-0 flex flex-col"
            >
              <AppErrorBoundary variant="panel" resetKey={activeTab}>
                <Suspense
                  fallback={
                    <PageContentSkeleton tab={activeTab} hideTopRightControls />
                  }
                >
                  {activeTab === 'dashboard' && (
                    <DashboardPage
                      displayName={profile.displayName}
                      email={user.email}
                      photoURL={user.photoURL}
                      unreadCount={notifications.unreadCount}
                      transactions={ledger.transactions}
                      loans={ledger.loans}
                      walletBalances={ledger.walletBalances}
                      privacyMode={privacyMode}
                      isDarkTheme={isDarkTheme}
                      onToggleTheme={handleToggleTheme}
                      onTogglePrivacy={togglePrivacyMode}
                      onAddTransaction={() => openNewTransaction('expense', true)}
                      onOpenTransfer={() => setTransferModalOpen(true)}
                      onOpenAdjustBalance={(wallet = 'cash') => {
                        setAdjustBalanceWallet(wallet)
                        setAdjustBalanceOpen(true)
                      }}
                      onOpenNotifications={() => setProfileSheetOpen(true)}
                      onEditTransaction={openEditTransaction}
                      onNavigate={(tab) => {
                        handleSelectTab(tab)
                      }}
                      onOpenLentTab={() => {
                        handleSelectTab('lent')
                      }}
                      onOpenCategoryInLedger={(cat) => {
                        setLedgerInitialCategory(cat)
                        setActiveTab('transactions')
                      }}
                    />
                  )}

                  {activeTab === 'transactions' && (
                    <TransactionsPage
                      transactions={ledger.transactions}
                      initialCategory={ledgerInitialCategory}
                      onEdit={openEditTransaction}
                      onDelete={ledger.handleDeleteTransaction}
                    />
                  )}

                  {activeTab === 'subscriptions' && (
                    <SubscriptionsPage
                      subscriptions={ledger.subscriptions}
                      onAdd={openNewSubscription}
                      onEdit={openEditSubscription}
                      onDelete={ledger.handleDeleteSubscription}
                      onMarkPaid={ledger.handleMarkSubscriptionPaid}
                      onMarkUnpaid={ledger.handleMarkSubscriptionUnpaid}
                      onPayFlexible={ledger.handlePayFlexibleSubscription}
                      onRevertFlexibleInstallment={
                        ledger.handleRevertFlexiblePayment
                      }
                      onToggleReminder={ledger.handleToggleSubscriptionReminder}
                    />
                  )}

                  {activeTab === 'lent' && (
                    <LentPage
                      loans={ledger.loans}
                      currentBalance={ledger.walletBalances.total}
                      privacyMode={privacyMode}
                      onOpenLoanModal={openLoanModal}
                      onDeleteLoan={ledger.handleDeleteLoan}
                      onBackHome={() => handleSelectTab('dashboard')}
                    />
                  )}

                  {activeTab === 'analytics' && (
                    <AnalyticsPage
                      profile={profile}
                      transactions={ledger.transactions}
                      subscriptions={ledger.subscriptions}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <SettingsPage
                      profile={profile}
                      transactions={ledger.transactions}
                      subscriptions={ledger.subscriptions}
                      loans={ledger.loans}
                      activeTheme={activeTheme}
                      onSelectTheme={handleSelectTheme}
                      canInstallPwa={canInstall}
                      isPwaInstalled={isInstalled}
                      onInstallPwa={promptInstall}
                    />
                  )}
                </Suspense>
              </AppErrorBoundary>
            </div>
          </div>
        )}
      </AppShell>

      {/* Checkmark Pop Success Pill */}
      {ledger.successPopLabel && (
        <div
          key={ledger.successPopLabel}
          style={{ zIndex: Z_INDEX.toast }}
          className="animate-check-pop fixed top-4 left-1/2 -translate-x-1/2 pointer-events-none inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-zinc-900/95 backdrop-blur px-3.5 py-1.5 text-xs font-semibold text-emerald-300 shadow-2xl"
        >
          <span className="h-4 w-4 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center">
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
          <span>{ledger.successPopLabel}</span>
        </div>
      )}

      {/* Background Sync / Undo Error Alert */}
      {ledger.syncError && (
        <div
          role="alert"
          style={{ zIndex: Z_INDEX.toast }}
          className="animate-check-pop fixed top-14 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-zinc-900/95 backdrop-blur px-3.5 py-2.5 text-xs text-rose-200 shadow-2xl"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span className="flex-1 leading-snug">{ledger.syncError}</span>
          <button
            type="button"
            onClick={ledger.dismissSyncError}
            aria-label="Dismiss sync error"
            className="h-6 w-6 shrink-0 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 flex items-center justify-center transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <UndoToast
        toast={ledger.undoToast}
        busy={ledger.undoBusy}
        onUndo={ledger.handleTriggerUndo}
        onDismiss={ledger.dismissUndoToast}
      />

      {txModalOpen && (
        <Suspense fallback={null}>
          <TransactionModal
            open={txModalOpen}
            initialType={txModalType}
            initialAmount={txInitialAmount}
            initialDraft={txInitialDraft}
            allowTypeSwitch={txAllowTypeSwitch}
            editingTransaction={editingTx}
            transactions={ledger.transactions}
            onClose={() => {
              setTxModalOpen(false)
              setEditingTx(null)
              setTxInitialAmount(undefined)
              setTxInitialDraft(null)
            }}
            onSubmit={(data, editingId) =>
              ledger.handleSaveTransaction(
                data,
                editingId,
                editingTx ?? undefined,
              )
            }
          />
        </Suspense>
      )}

      {scannerModalOpen && (
        <Suspense fallback={null}>
          <CashScannerModal
            open={scannerModalOpen}
            onClose={() => setScannerModalOpen(false)}
            onLogTransaction={(type, amount) => {
              setScannerModalOpen(false)
              openNewTransaction(type, false, String(amount))
            }}
            onQuickSaveReceipt={async (draft) => {
              if (draft.type === 'transfer') {
                await ledger.handleWalletTransfer(
                  draft.wallet ?? 'cash',
                  draft.amount,
                  draft.date,
                  draft.note,
                )
              } else {
                await ledger.handleSaveTransaction(draft)
              }
            }}
            onEditReceiptDraft={(draft) => {
              setScannerModalOpen(false)
              openDraftTransaction(draft)
            }}
          />
        </Suspense>
      )}

      {smartLogModalOpen && (
        <Suspense fallback={null}>
          <SmartQuickLogModal
            open={smartLogModalOpen}
            autoStartVoice={smartLogAutoVoice}
            transactions={ledger.transactions}
            onClose={() => {
              setSmartLogModalOpen(false)
              setSmartLogAutoVoice(false)
            }}
            onQuickSave={(data) => ledger.handleSaveTransaction(data)}
            onEditDraft={(draft) => {
              setSmartLogModalOpen(false)
              setSmartLogAutoVoice(false)
              openDraftTransaction(draft)
            }}
          />
        </Suspense>
      )}

      {calcModalOpen && (
        <Suspense fallback={null}>
          <CalculatorModal
            open={calcModalOpen}
            walletBalances={ledger.walletBalances}
            loans={ledger.loans}
            subscriptions={ledger.subscriptions}
            privacyMode={privacyMode}
            history={calcHistory}
            onAddHistory={handleAddCalcHistory}
            onClearHistory={() => setCalcHistory([])}
            onUseAmount={handleUseCalcAmount}
            onClose={() => setCalcModalOpen(false)}
          />
        </Suspense>
      )}

      {aiModalOpen && (
        <Suspense fallback={null}>
          <LocalAiModal
            open={aiModalOpen}
            origin={aiOrigin}
            displayName={profile.displayName}
            walletBalances={ledger.walletBalances}
            transactions={ledger.transactions}
            subscriptions={ledger.subscriptions}
            loans={ledger.loans}
            onExecuteAction={async (action: AiAction) => {
              const today = getManilaToday()
              switch (action.type) {
                case 'add_transaction':
                  await ledger.handleSaveTransaction({
                    type: action.txType,
                    amount: action.amount,
                    category: action.category,
                    note: action.note,
                    date: action.date,
                    wallet: action.wallet,
                    source: 'manual',
                  })
                  return

                case 'edit_transaction': {
                  const existing = ledger.transactions.find(
                    (t) => t.id === action.id,
                  )
                  if (!existing) throw new Error('Transaction no longer exists.')
                  await ledger.handleSaveTransaction(
                    {
                      type:
                        action.txType ??
                        (existing.type === 'transfer'
                          ? 'expense'
                          : existing.type),
                      amount: action.amount ?? existing.amount,
                      category: action.category ?? existing.category,
                      note: action.note ?? existing.note,
                      date: action.date ?? existing.date,
                      wallet: action.wallet ?? existing.wallet ?? 'cash',
                      source: existing.source ?? 'manual',
                      sourceId: existing.sourceId,
                    },
                    existing.id,
                    existing,
                  )
                  return
                }

                case 'delete_transaction': {
                  const existing = ledger.transactions.find(
                    (t) => t.id === action.id,
                  )
                  if (!existing) throw new Error('Transaction no longer exists.')
                  await ledger.handleDeleteTransaction(existing)
                  return
                }

                case 'transfer_wallet':
                  await ledger.handleWalletTransfer(
                    action.fromWallet,
                    action.amount,
                    action.date,
                    action.note,
                  )
                  return

                case 'adjust_balance': {
                  const adjusted = computeAdjustedStartingBalances(
                    profile,
                    ledger.walletBalances,
                    {
                      cash: action.cash ?? ledger.walletBalances.cash,
                      ewallet: action.ewallet ?? ledger.walletBalances.ewallet,
                    },
                  )
                  await updateUserProfile(uid, adjusted)
                  return
                }

                case 'add_subscription': {
                  const defaultMonth = Number(today.slice(5, 7))
                  const defaultDay = Number(today.slice(8, 10))
                  await ledger.handleSaveSubscription({
                    name: action.name,
                    amount: action.amount,
                    type: action.subType,
                    dueDay:
                      action.subType === 'recurring'
                        ? (action.dueDay ?? defaultDay)
                        : action.subType === 'one-time' && action.dueDate
                          ? Number(action.dueDate.slice(8, 10))
                          : defaultDay,
                    dueDate:
                      action.subType === 'one-time'
                        ? (action.dueDate ?? today)
                        : undefined,
                    activeMonths:
                      action.subType === 'recurring'
                        ? (action.activeMonths ?? [
                            1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
                          ])
                        : action.subType === 'one-time'
                          ? [
                              Number(
                                (action.dueDate ?? today).slice(5, 7),
                              ) || defaultMonth,
                            ]
                          : [],
                    wallet: action.wallet,
                    notes: action.notes ?? '',
                    reminderEnabled: action.reminderEnabled ?? true,
                  })
                  return
                }

                case 'edit_subscription': {
                  const existing = ledger.subscriptions.find(
                    (s) => s.id === action.id,
                  )
                  if (!existing) throw new Error('Subscription no longer exists.')
                  await ledger.handleSaveSubscription(
                    {
                      name: action.name ?? existing.name,
                      amount: action.amount ?? existing.amount,
                      type: existing.type,
                      dueDay: action.dueDay ?? existing.dueDay,
                      dueDate: action.dueDate ?? existing.dueDate,
                      activeMonths:
                        action.activeMonths ?? existing.activeMonths,
                      startDate: existing.startDate,
                      endDate: existing.endDate,
                      wallet: action.wallet ?? existing.wallet,
                      notes: action.notes ?? existing.notes,
                      reminderEnabled:
                        action.reminderEnabled ?? existing.reminderEnabled,
                    },
                    existing.id,
                  )
                  return
                }

                case 'delete_subscription': {
                  const existing = ledger.subscriptions.find(
                    (s) => s.id === action.id,
                  )
                  if (!existing) throw new Error('Subscription no longer exists.')
                  await ledger.handleDeleteSubscription(existing)
                  return
                }

                case 'mark_subscription_paid': {
                  const existing = ledger.subscriptions.find(
                    (s) => s.id === action.id,
                  )
                  if (!existing) throw new Error('Subscription no longer exists.')
                  await ledger.handleMarkSubscriptionPaid(
                    existing,
                    action.monthKey,
                    action.wallet,
                  )
                  return
                }

                case 'pay_flexible_subscription': {
                  const existing = ledger.subscriptions.find(
                    (s) => s.id === action.id,
                  )
                  if (!existing) throw new Error('Payable no longer exists.')
                  await ledger.handlePayFlexibleSubscription(existing, {
                    amount: action.amount,
                    date: action.date,
                    wallet: action.wallet,
                    note: action.note,
                  })
                  return
                }

                case 'add_loan':
                  await ledger.handleSaveLoan({
                    borrower: action.borrower,
                    amount: action.amount,
                    wallet: action.wallet,
                    date: action.date,
                    dueDate: action.dueDate,
                    note: action.note,
                  })
                  return

                case 'collect_loan': {
                  const existing = ledger.loans.find((l) => l.id === action.id)
                  if (!existing) throw new Error('Loan record no longer exists.')
                  await ledger.handleCollectLoan(existing, {
                    amount: action.amount,
                    date: action.date,
                    wallet: action.wallet,
                    note: action.note,
                  })
                  return
                }

                case 'delete_loan': {
                  const existing = ledger.loans.find((l) => l.id === action.id)
                  if (!existing) throw new Error('Loan record no longer exists.')
                  await ledger.handleDeleteLoan(existing)
                  return
                }

                case 'set_theme':
                  handleSelectTheme(action.theme)
                  return

                case 'set_privacy_mode':
                  setPrivacyModeValue(action.enabled)
                  return

                case 'navigate_tab':
                  setActiveTab(action.tab)
                  setAiModalOpen(false)
                  return

                case 'update_profile':
                  await updateUserProfile(uid, {
                    ...(action.displayName
                      ? { displayName: action.displayName }
                      : {}),
                    ...(action.notificationsEnabled !== undefined
                      ? { notificationsEnabled: action.notificationsEnabled }
                      : {}),
                  })
                  return
              }
            }}
            onClose={() => setAiModalOpen(false)}
          />
        </Suspense>
      )}

      {transferModalOpen && (
        <Suspense fallback={null}>
          <WalletTransferModal
            open={transferModalOpen}
            walletBalances={ledger.walletBalances}
            onClose={() => setTransferModalOpen(false)}
            onTransfer={ledger.handleWalletTransfer}
          />
        </Suspense>
      )}

      {adjustBalanceOpen && (
        <Suspense fallback={null}>
          <AdjustBalanceModal
            open={adjustBalanceOpen}
            walletBalances={ledger.walletBalances}
            initialWallet={adjustBalanceWallet}
            onClose={() => setAdjustBalanceOpen(false)}
            onSave={async (target) => {
              const adjusted = computeAdjustedStartingBalances(
                profile,
                ledger.walletBalances,
                target,
              )
              await updateUserProfile(uid, adjusted)
            }}
          />
        </Suspense>
      )}

      {loanModalOpen && (
        <Suspense fallback={null}>
          <LoanModal
            open={loanModalOpen}
            mode={loanModalMode}
            loan={activeLoan}
            onClose={() => {
              setLoanModalOpen(false)
              setActiveLoan(null)
            }}
            onSaveLoan={ledger.handleSaveLoan}
            onCollectLoan={ledger.handleCollectLoan}
            onDeleteLoan={ledger.handleDeleteLoan}
          />
        </Suspense>
      )}

      {subModalOpen && (
        <Suspense fallback={null}>
          <SubscriptionModal
            open={subModalOpen}
            editingSubscription={editingSub}
            preset={subModalPreset}
            onClose={() => {
              setSubModalOpen(false)
              setEditingSub(null)
            }}
            onSubmit={ledger.handleSaveSubscription}
          />
        </Suspense>
      )}

      {profileSheetOpen && (
        <Suspense fallback={null}>
          <ProfileNotificationsSheet
            open={profileSheetOpen}
            profile={profile}
            photoURL={user.photoURL}
            isOnline={isOnline}
            isDarkTheme={isDarkTheme}
            onToggleTheme={handleToggleTheme}
            items={notifications.notificationItems}
            readIds={notifications.readNotifIds}
            canInstallPwa={canInstall}
            onClose={() => setProfileSheetOpen(false)}
            onMarkRead={notifications.handleMarkNotifRead}
            onMarkAllRead={notifications.handleMarkAllNotifsRead}
            onMarkSubPaid={ledger.handleMarkSubscriptionPaid}
            onOpenSettings={() => setActiveTab('settings')}
            onOpenSubscriptions={() => setActiveTab('subscriptions')}
            onInstallPwa={promptInstall}
          />
        </Suspense>
      )}
    </>
  )
}

function AppGate() {
  const { user, authLoading } = useAuth()

  if (!isFirebaseConfigured) {
    return <FirebaseSetupScreen />
  }

  if (authLoading) {
    return <AppShellSkeleton />
  }

  if (!user) {
    return <LoginScreen />
  }

  return <SignedInWorkspace key={user.uid} uid={user.uid} />
}

export default function App() {
  return (
    <AuthProvider>
      <AppGate />
    </AuthProvider>
  )
}
