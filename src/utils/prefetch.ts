import type { NavTab } from '../types'

export const loadOnboardingFlow = () => import('../components/OnboardingFlow')
export const loadTransactionsPage = () => import('../pages/TransactionsPage')
export const loadSubscriptionsPage = () => import('../pages/SubscriptionsPage')
export const loadLentPage = () => import('../pages/LentPage')
export const loadAnalyticsPage = () => import('../pages/AnalyticsPage')
export const loadSettingsPage = () => import('../pages/SettingsPage')

export const loadTransactionModal = () => import('../components/TransactionModal')
export const loadCalculatorModal = () => import('../components/CalculatorModal')
export const loadCashScannerModal = () =>
  import('../components/CashScannerModal')
export const loadSmartQuickLogModal = () =>
  import('../components/SmartQuickLogModal')
export const loadWalletTransferModal = () =>
  import('../components/WalletTransferModal')
export const loadLoanModal = () => import('../components/LoanModal')
export const loadSubscriptionModal = () =>
  import('../components/SubscriptionModal')
export const loadProfileNotificationsSheet = () =>
  import('../components/ProfileNotificationsSheet')
export const loadLocalAiModal = () => import('../components/LocalAiModal')
export const loadAdjustBalanceModal = () =>
  import('../components/AdjustBalanceModal')

const prefetchedTabs = new Set<NavTab>(['dashboard'])
let primaryModalPrefetched = false

export function prefetchTabChunk(tab: NavTab): void {
  if (prefetchedTabs.has(tab)) return
  prefetchedTabs.add(tab)

  switch (tab) {
    case 'transactions':
      void loadTransactionsPage()
      break
    case 'subscriptions':
      void loadSubscriptionsPage()
      break
    case 'lent':
      void loadLentPage()
      break
    case 'analytics':
      void loadAnalyticsPage()
      break
    case 'settings':
      void loadSettingsPage()
      break
    default:
      break
  }
}

export function prefetchPrimaryModal(): void {
  if (primaryModalPrefetched) return
  primaryModalPrefetched = true
  void loadTransactionModal()
}

interface NetworkInformationLike {
  saveData?: boolean
}

function isDataSaverEnabled(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as Navigator & { connection?: NetworkInformationLike }
  return Boolean(nav.connection?.saveData)
}

/**
 * Warms up Quick Add immediately after first paint and prefetches lightweight
 * page chunks during browser idle time (skipping heavy Charts on mobile/Data Saver
 * until the user hovers or touches the Charts tab).
 */
export function schedulePostMountPrefetch(): () => void {
  if (typeof window === 'undefined') return () => {}

  const rafId = window.requestAnimationFrame(() => {
    prefetchPrimaryModal()
  })

  if (isDataSaverEnabled()) {
    return () => window.cancelAnimationFrame(rafId)
  }

  const warmLightweightTabs = () => {
    prefetchTabChunk('transactions')
    prefetchTabChunk('subscriptions')
    prefetchTabChunk('lent')
    prefetchTabChunk('settings')
  }

  if ('requestIdleCallback' in window) {
    const idleId = window.requestIdleCallback(warmLightweightTabs, {
      timeout: 2000,
    })
    return () => {
      window.cancelAnimationFrame(rafId)
      window.cancelIdleCallback(idleId)
    }
  }

  const timerId = globalThis.setTimeout(warmLightweightTabs, 1200)
  return () => {
    window.cancelAnimationFrame(rafId)
    globalThis.clearTimeout(timerId)
  }
}
