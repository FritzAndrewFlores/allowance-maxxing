import type { NavTab } from '../types'
import { Z_INDEX } from '../utils/zIndex'

interface PageContentSkeletonProps {
  /** Which tab layout to mirror so loading states never flash a mismatched layout. */
  tab?: NavTab
  /** When the persistent top-right controls overlay is already mounted (tab Suspense), omit duplicate pill placeholders. */
  hideTopRightControls?: boolean
}

function DashboardSkeleton() {
  return (
    <div
      className="flex-1 min-h-0 overflow-hidden animate-pulse"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-7 lg:px-10 xl:px-12 pt-4 sm:pt-7 pb-28 md:pb-12 space-y-6 lg:space-y-8">
        {/* Mobile Top Row: Avatar + Name (left) & Circular Bell (right) */}
        <div className="flex items-center justify-between gap-3 md:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-full am-skel shrink-0" />
            <div className="h-4 w-36 rounded-full am-skel" />
          </div>
          <div className="h-10 w-10 rounded-full am-skel-soft shrink-0" />
        </div>

        {/* Full-Width Balance Hero + Action Buttons */}
        <div className="flex items-end justify-between gap-3">
          <div className="space-y-2.5 min-w-0">
            <div className="flex items-center gap-2">
              <div className="h-3 w-20 rounded-full am-skel-soft" />
              <div className="h-3.5 w-3.5 rounded-full am-skel-soft" />
            </div>
            <div className="h-9 sm:h-11 w-44 sm:w-56 rounded-2xl am-skel" />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="h-10 w-10 lg:w-28 rounded-xl lg:rounded-full am-skel" />
            <div className="h-10 w-10 lg:w-28 rounded-xl lg:rounded-full am-skel-soft" />
          </div>
        </div>

        {/* Full-Width 3-Card Debit Wallet Strip */}
        <div className="flex lg:grid lg:grid-cols-3 gap-3.5 lg:gap-5 overflow-hidden -mx-5 px-5 lg:mx-0 lg:px-0 pb-1">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className={`${idx === 2 ? 'hidden lg:flex' : 'flex'} shrink-0 w-[78%] sm:w-[280px] lg:w-full rounded-[22px] p-5 lg:p-6 min-h-[150px] lg:min-h-[164px] ${idx === 0 ? 'am-skel' : 'am-skel-soft'} flex-col justify-between`}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <div className="h-2.5 w-20 rounded-full am-skel-soft" />
                  <div className="h-7 w-28 rounded-xl am-skel-soft" />
                </div>
                <div className="h-8 w-8 rounded-full am-skel-soft" />
              </div>
              <div className="flex items-end justify-between pt-5">
                <div className="space-y-1.5">
                  <div className="h-2.5 w-24 rounded-full am-skel-soft" />
                  <div className="h-2.5 w-16 rounded-full am-skel-soft" />
                </div>
                <div className="h-5 w-8 rounded-full am-skel-soft" />
              </div>
            </div>
          ))}
        </div>

        {/* Lower 2-Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10 items-start">
          {/* Recent Transactions */}
          <section className="lg:col-span-7 lg:rounded-3xl lg:p-6 lg:am-skel-soft space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-36 rounded-full am-skel" />
              <div className="h-3.5 w-14 rounded-full am-skel-soft" />
            </div>

            <div className="space-y-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-full am-skel-soft shrink-0" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 rounded-full am-skel" />
                      <div className="h-3 w-24 rounded-full am-skel-soft" />
                    </div>
                  </div>
                  <div className="space-y-1.5 flex flex-col items-end shrink-0">
                    <div className="h-3.5 w-18 rounded-full am-skel" />
                    <div className="h-2.5 w-12 rounded-full am-skel-soft" />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Desktop Right Column: Monthly Overview */}
          <aside className="hidden lg:block lg:col-span-5 space-y-6">
            <div className="rounded-3xl p-6 am-skel-soft space-y-4">
              <div className="flex items-center justify-between">
                <div className="h-4 w-28 rounded-full am-skel" />
                <div className="h-3.5 w-14 rounded-full am-skel" />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-16 rounded-2xl am-skel" />
                ))}
              </div>
              <div className="space-y-3 pt-2">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="space-y-1.5">
                    <div className="flex justify-between">
                      <div className="h-3 w-20 rounded-full am-skel" />
                      <div className="h-3 w-14 rounded-full am-skel" />
                    </div>
                    <div className="h-1.5 w-full rounded-full am-skel" />
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

function TransactionsSkeleton({
  hideTopRightControls,
}: {
  hideTopRightControls: boolean
}) {
  return (
    <div
      className="flex-1 min-h-0 overflow-hidden animate-pulse"
      aria-busy="true"
      aria-label="Loading transactions"
    >
      {/* Seamless Header + Search/Filters */}
      <div className="pt-3.5 sm:pt-5 pb-3 px-4 sm:px-6 lg:px-8 xl:px-10 space-y-3">
        <div className="flex items-center justify-between gap-2 h-9 sm:h-8">
          <div className="h-7 w-36 rounded-xl am-skel" />
          {!hideTopRightControls && (
            <div className="md:hidden h-9 w-9 rounded-full am-skel" />
          )}
        </div>

        <div className="flex items-center gap-2 lg:grid lg:grid-cols-6 lg:gap-2.5">
          <div className="flex-1 lg:col-span-2 h-10 rounded-xl am-skel-soft" />
          <div className="h-10 w-22 lg:w-full rounded-xl am-skel-soft shrink-0" />
          <div className="hidden lg:block h-10 rounded-xl am-skel-soft" />
          <div className="hidden lg:block h-10 rounded-xl am-skel-soft" />
          <div className="hidden lg:block h-10 rounded-xl am-skel-soft" />
        </div>
      </div>

      {/* Borderless Grouped Transactions */}
      <div className="px-4 sm:px-6 lg:px-8 xl:px-10 pt-2 pb-28 md:pb-12 space-y-6">
        {[1, 2].map((group) => (
          <div key={group} className="space-y-1.5">
            <div className="flex items-center justify-between pb-1">
              <div className="h-3 w-28 rounded-full am-skel-soft" />
              <div className="h-3 w-16 rounded-full am-skel-soft" />
            </div>
            {[1, 2, 3].map((n) => (
              <div
                key={`${group}-${n}`}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="h-10 w-10 rounded-full am-skel-soft shrink-0" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-36 rounded-full am-skel" />
                    <div className="h-3 w-28 rounded-full am-skel-soft" />
                  </div>
                </div>
                <div className="h-4 w-18 rounded-full am-skel shrink-0" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function SubscriptionsSkeleton({
  hideTopRightControls,
}: {
  hideTopRightControls: boolean
}) {
  return (
    <div
      className="flex-1 min-h-0 overflow-hidden animate-pulse"
      aria-busy="true"
      aria-label="Loading subscriptions and dues"
    >
      <div className="px-4 sm:px-6 lg:px-8 xl:px-10 pt-3.5 sm:pt-5 pb-28 md:pb-12 space-y-5">
        {/* Title + Add Due Pill */}
        <div className="flex items-center justify-between gap-2 h-9 sm:h-8">
          <div className="h-7 w-24 rounded-xl am-skel" />
          <div
            className={`flex items-center gap-2 ${hideTopRightControls ? 'pr-11 md:pr-0' : ''}`}
          >
            <div className="h-8 w-28 rounded-full am-skel" />
            {!hideTopRightControls && (
              <div className="md:hidden h-9 w-9 rounded-full am-skel-soft" />
            )}
          </div>
        </div>

        {/* 3-Tab Pill Switcher (This Mo · Next Mo · All) */}
        <div className="rounded-2xl am-skel-soft p-1 grid grid-cols-3 gap-1 max-w-xl">
          <div className="h-12 rounded-xl am-skel" />
          <div className="h-12 rounded-xl am-skel-soft" />
          <div className="h-12 rounded-xl am-skel-soft" />
        </div>

        {/* 3-Column Borderless Summary */}
        <div className="grid grid-cols-3 gap-4 py-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="space-y-2">
              <div className="h-2.5 w-10 rounded-full am-skel-soft" />
              <div className="h-6 w-20 rounded-lg am-skel" />
              <div className="h-2.5 w-14 rounded-full am-skel-soft" />
            </div>
          ))}
        </div>

        {/* Borderless Floating Due Rows */}
        <div className="space-y-2">
          <div className="flex items-center justify-between pb-1">
            <div className="h-3 w-28 rounded-full am-skel-soft" />
            <div className="h-3 w-20 rounded-full am-skel-soft" />
          </div>
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-full am-skel-soft shrink-0" />
                <div className="space-y-1.5">
                  <div className="h-4 w-36 rounded-full am-skel" />
                  <div className="h-3 w-28 rounded-full am-skel-soft" />
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="h-4 w-16 rounded-full am-skel" />
                <div className="h-8 w-16 rounded-full am-skel-soft" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function AnalyticsSkeleton({
  hideTopRightControls,
}: {
  hideTopRightControls: boolean
}) {
  return (
    <div
      className="flex-1 min-h-0 overflow-hidden animate-pulse"
      aria-busy="true"
      aria-label="Loading charts and analytics"
    >
      <div className="w-full max-w-6xl mx-auto px-5 sm:px-7 lg:px-10 pt-3.5 sm:pt-5 pb-28 md:pb-12 space-y-6">
        {/* Header + Month Picker */}
        <div className="flex items-center justify-between gap-2 h-9 sm:h-8">
          <div className="h-7 w-24 sm:w-44 rounded-xl am-skel" />
          <div className="flex items-center gap-2">
            <div
              className={`h-9 w-36 rounded-full am-skel-soft ${
                hideTopRightControls ? 'mr-[42px] md:mr-0' : ''
              }`}
            />
            {!hideTopRightControls && (
              <div className="md:hidden h-9 w-9 rounded-full am-skel-soft" />
            )}
          </div>
        </div>

        {/* 3 Pill Tabs: Expenses · Income · Overview */}
        <div className="grid grid-cols-3 gap-2 max-w-md">
          <div className="h-9 rounded-full am-skel" />
          <div className="h-9 rounded-full am-skel-soft" />
          <div className="h-9 rounded-full am-skel-soft" />
        </div>

        <div className="lg:grid lg:grid-cols-12 lg:gap-10 space-y-6 lg:space-y-0 items-start">
          {/* Donut Hero Column */}
          <div className="lg:col-span-6 space-y-5">
            <div className="h-10 w-44 rounded-2xl am-skel" />
            <div className="flex items-center justify-center py-3">
              <div className="h-52 w-52 rounded-full border-[22px] border-current opacity-10" />
            </div>
            <div className="flex items-center gap-3 overflow-hidden">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-4 w-24 rounded-full am-skel-soft shrink-0" />
              ))}
            </div>
          </div>

          {/* Recent Expenses Column */}
          <div className="lg:col-span-6 space-y-3">
            <div className="h-4 w-32 rounded-full am-skel" />
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 rounded-full am-skel-soft shrink-0" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-32 rounded-full am-skel" />
                    <div className="h-3 w-24 rounded-full am-skel-soft" />
                  </div>
                </div>
                <div className="h-4 w-16 rounded-full am-skel shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function SettingsSkeleton({
  hideTopRightControls,
}: {
  hideTopRightControls: boolean
}) {
  return (
    <div
      className="flex-1 min-h-0 overflow-hidden animate-pulse"
      aria-busy="true"
      aria-label="Loading settings"
    >
      <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 pt-3.5 sm:pt-5 pb-28 md:pb-12 space-y-5">
        <div className="flex items-center justify-between gap-3 h-9 sm:h-8">
          <div className="h-7 w-24 rounded-xl am-skel" />
          {!hideTopRightControls && (
            <div className="md:hidden h-9 w-9 rounded-full am-skel-soft" />
          )}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 xl:gap-8 items-start">
          <div className="xl:col-span-6 space-y-5">
            <div className="rounded-3xl p-5 am-skel-soft space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-full am-skel shrink-0" />
                <div className="space-y-1.5">
                  <div className="h-4 w-32 rounded-full am-skel" />
                  <div className="h-3 w-44 rounded-full am-skel" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="h-20 rounded-2xl am-skel" />
                <div className="h-20 rounded-2xl am-skel" />
              </div>
            </div>
            <div className="h-28 rounded-3xl am-skel-soft" />
          </div>

          <div className="xl:col-span-6 space-y-5">
            <div className="h-36 rounded-3xl am-skel-soft" />
            <div className="h-24 rounded-3xl am-skel-soft" />
          </div>
        </div>
      </div>
    </div>
  )
}

function LentSkeleton({
  hideTopRightControls,
}: {
  hideTopRightControls: boolean
}) {
  return (
    <div
      className="flex-1 min-h-0 overflow-hidden animate-pulse"
      aria-busy="true"
      aria-label="Loading lent money"
    >
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 pt-3.5 sm:pt-5 pb-28 md:pb-12 space-y-6">
        <div className="flex items-center justify-between gap-2 h-9 sm:h-8">
          <div className="h-7 w-32 rounded-xl am-skel" />
          <div
            className={`flex items-center gap-2 ${hideTopRightControls ? 'pr-11 md:pr-0' : ''}`}
          >
            <div className="h-8 w-28 rounded-full am-skel" />
            {!hideTopRightControls && (
              <div className="md:hidden h-9 w-9 rounded-full am-skel-soft" />
            )}
          </div>
        </div>

        {/* Hero Receivables Card Skeleton */}
        <div className="rounded-[26px] p-6 am-skel space-y-4 min-h-[180px]">
          <div className="h-3 w-36 rounded-full am-skel-soft" />
          <div className="h-10 w-48 rounded-2xl am-skel-soft" />
          <div className="h-2 w-full rounded-full am-skel-soft" />
          <div className="grid grid-cols-3 gap-3 pt-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-10 rounded-xl am-skel-soft" />
            ))}
          </div>
        </div>

        {/* Borrower Cards Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div key={n} className="rounded-3xl p-5 am-skel-soft space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full am-skel" />
                  <div className="space-y-1.5">
                    <div className="h-4 w-28 rounded-full am-skel" />
                    <div className="h-3 w-20 rounded-full am-skel" />
                  </div>
                </div>
                <div className="h-5 w-20 rounded-full am-skel" />
              </div>
              <div className="h-24 rounded-2xl am-skel" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function PageContentSkeleton({
  tab = 'dashboard',
  hideTopRightControls = false,
}: PageContentSkeletonProps = {}) {
  switch (tab) {
    case 'transactions':
      return <TransactionsSkeleton hideTopRightControls={hideTopRightControls} />
    case 'subscriptions':
      return <SubscriptionsSkeleton hideTopRightControls={hideTopRightControls} />
    case 'lent':
      return <LentSkeleton hideTopRightControls={hideTopRightControls} />
    case 'analytics':
      return <AnalyticsSkeleton hideTopRightControls={hideTopRightControls} />
    case 'settings':
      return <SettingsSkeleton hideTopRightControls={hideTopRightControls} />
    case 'dashboard':
    default:
      return <DashboardSkeleton />
  }
}

export function AppShellSkeleton() {
  return (
    <div className="h-dvh overflow-hidden bg-transparent text-zinc-100 flex">
      {/* Desktop Collapsible Sidebar Skeleton */}
      <aside className="hidden md:flex md:flex-col md:w-60 shrink-0 border-r border-zinc-800/50 bg-zinc-950/75 h-dvh animate-pulse">
        <div className="h-[68px] px-[15px] flex items-center gap-3">
          <div className="h-9 w-9 rounded-[10px] am-skel shrink-0" />
          <div className="space-y-1.5 min-w-0">
            <div className="h-3.5 w-28 rounded-full am-skel" />
            <div className="h-2.5 w-20 rounded-full am-skel-soft" />
          </div>
        </div>

        <div className="flex-1 px-[15px] py-2 space-y-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className={`h-10 w-full rounded-xl ${
                n === 1 ? 'am-skel' : 'am-skel-soft'
              }`}
            />
          ))}
        </div>

        <div className="p-3.5 space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-[52px] rounded-xl am-skel-soft" />
            ))}
          </div>

          <div className="px-2.5 py-2 rounded-2xl am-skel-soft flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full am-skel shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3 w-24 rounded-full am-skel" />
              <div className="h-2.5 w-32 rounded-full am-skel" />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area Skeleton */}
      <main className="flex-1 min-h-0 flex flex-col min-w-0 overflow-hidden">
        <PageContentSkeleton tab="dashboard" />
      </main>

      {/* Mobile 5-Slot Bottom Nav Skeleton */}
      <div
        style={{ zIndex: Z_INDEX.nav + 1 }}
        className="am-mobile-nav md:hidden fixed bottom-0 inset-x-0 border-t border-zinc-800/75 bg-zinc-950/94 pb-[env(safe-area-inset-bottom)] animate-pulse"
      >
        <div className="grid grid-cols-5 h-16 px-1.5 items-center">
          {[1, 2].map((n) => (
            <div
              key={`left-${n}`}
              className="flex flex-col items-center justify-center gap-1.5"
            >
              <div className="h-6 w-10 rounded-full am-skel-soft" />
              <div className="h-2 w-8 rounded-full am-skel-soft" />
            </div>
          ))}

          {/* Center Tools FAB Placeholder */}
          <div className="flex flex-col items-center justify-center">
            <div className="-mt-6 h-12 w-12 rounded-2xl am-skel ring-4 ring-zinc-950" />
            <div className="mt-1.5 h-2 w-7 rounded-full am-skel" />
          </div>

          {[3, 4].map((n) => (
            <div
              key={`right-${n}`}
              className="flex flex-col items-center justify-center gap-1.5"
            >
              <div className="h-6 w-10 rounded-full am-skel-soft" />
              <div className="h-2 w-8 rounded-full am-skel-soft" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
