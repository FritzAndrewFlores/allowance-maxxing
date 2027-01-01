import {
  ArrowLeftRight,
  BarChart3,
  Calculator,
  Camera,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  LayoutDashboard,
  Mic,
  Moon,
  Repeat,
  Settings,
  Sparkles,
  Sun,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '../contexts/auth'
import type { NavTab } from '../types'
import { triggerHaptic } from '../utils/haptics'
import {
  loadCalculatorModal,
  loadCashScannerModal,
  loadLocalAiModal,
  loadProfileNotificationsSheet,
  loadSmartQuickLogModal,
  prefetchTabChunk,
} from '../utils/prefetch'
import { Z_INDEX } from '../utils/zIndex'
import { BrandLogo } from './BrandLogo'
import { FloatingAiButton } from './FloatingAiButton'
import { UserAvatar } from './UserAvatar'

interface AppShellProps {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  unreadCount: number
  isOnline: boolean
  justReconnected: boolean
  isDarkTheme: boolean
  onToggleTheme: () => void
  onOpenScanner: () => void
  onOpenSmartLog: (autoStartVoice?: boolean) => void
  onOpenCalculator: () => void
  onOpenLocalAi: (origin?: { x: number; y: number }) => void
  aiModalOpen?: boolean
  onOpenProfileSheet: () => void
  children: ReactNode
}

const NAV_ITEMS: {
  id: NavTab
  label: string
  shortLabel: string
  icon: typeof LayoutDashboard
}[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Home',
    icon: LayoutDashboard,
  },
  {
    id: 'transactions',
    label: 'Transactions',
    shortLabel: 'Ledger',
    icon: ArrowLeftRight,
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    shortLabel: 'Dues',
    icon: Repeat,
  },
  {
    id: 'lent',
    label: 'Lent Money',
    shortLabel: 'Lent',
    icon: HandCoins,
  },
  {
    id: 'analytics',
    label: 'Charts',
    shortLabel: 'Charts',
    icon: BarChart3,
  },
  {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Settings',
    icon: Settings,
  },
]

const LEFT_MOBILE_NAV = NAV_ITEMS.slice(0, 2) // Home, Ledger
const RIGHT_MOBILE_NAV = [NAV_ITEMS[2], NAV_ITEMS[4]] // Dues, Charts

export function AppShell({
  activeTab,
  onSelectTab,
  unreadCount,
  isOnline,
  justReconnected,
  isDarkTheme,
  onToggleTheme,
  onOpenScanner,
  onOpenSmartLog,
  onOpenCalculator,
  onOpenLocalAi,
  aiModalOpen = false,
  onOpenProfileSheet,
  children,
}: AppShellProps) {
  const { user, profile } = useAuth()
  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount)

  const [fabMenuOpen, setFabMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('am_sidebar_collapsed_v1')
      return saved === null ? true : saved === '1'
    } catch {
      return true
    }
  })

  const toggleSidebar = () => {
    triggerHaptic('tap')
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('am_sidebar_collapsed_v1', next ? '1' : '0')
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  useEffect(() => {
    if (!fabMenuOpen) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFabMenuOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [fabMenuOpen])

  const prefetchQuickTools = () => {
    void loadCashScannerModal()
    void loadSmartQuickLogModal()
    void loadCalculatorModal()
    void loadLocalAiModal()
  }

  const handleFabClick = () => {
    prefetchQuickTools()
    triggerHaptic('tap')
    setFabMenuOpen((prev) => !prev)
  }

  const renderMobileTab = (item: (typeof NAV_ITEMS)[number]) => {
    const Icon = item.icon
    const isActive = activeTab === item.id
    return (
      <button
        key={item.id}
        type="button"
        onTouchStart={() => prefetchTabChunk(item.id)}
        onPointerEnter={() => prefetchTabChunk(item.id)}
        onClick={() => onSelectTab(item.id)}
        className={`flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer ${
          isActive ? 'text-emerald-400' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        <span
          className={`flex items-center justify-center h-8 w-12 rounded-xl transition ${
            isActive
              ? 'am-hw-key text-emerald-300'
              : 'bg-transparent text-zinc-500'
          }`}
        >
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <span className="text-[10px] font-medium tracking-[0.01em] leading-none">
          {item.shortLabel}
        </span>
      </button>
    )
  }

  return (
    <div className="h-dvh overflow-hidden bg-zinc-950 text-zinc-100 flex">
      {/* Desktop Collapsible Icon Rail / Sidebar */}
      <aside
        style={{ zIndex: Z_INDEX.stickyHeader + 1 }}
        className={`hidden md:flex md:flex-col shrink-0 border-r border-zinc-800/65 bg-zinc-950/95 sticky top-0 h-dvh relative transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'md:w-[74px]' : 'md:w-60'
        }`}
      >
        {/* Edge-mounted collapse/expand handle — stays locked at the exact same height in both states */}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="am-hw-icon-btn absolute top-[21px] -right-3.5 z-20 h-7 w-7 !rounded-full cursor-pointer"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Top Brand Row — fixed height & left offset so logo never shifts */}
        <div className="h-[68px] px-[15px] flex items-center overflow-hidden shrink-0">
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <span className="w-11 flex items-center justify-center shrink-0">
              <BrandLogo size="sm" />
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0 pr-2">
                <h1 className="text-[14px] font-bold tracking-[-0.02em] text-zinc-50 whitespace-nowrap">
                  Allowance Maxxing
                </h1>
                <p className="text-[10.5px] text-zinc-500 whitespace-nowrap mt-0.5">
                  PHP (₱) &middot; Asia/Manila
                </p>
              </div>
            )}
          </button>
        </div>

        {/* Navigation Links — icons stay locked on the exact same X & Y coordinates */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2 px-[15px] space-y-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = activeTab === item.id
            const displayLabel =
              item.id === 'subscriptions'
                ? 'Dues'
                : item.id === 'lent'
                  ? 'Lent'
                  : item.label
            return (
              <button
                key={item.id}
                type="button"
                onPointerEnter={() => prefetchTabChunk(item.id)}
                onFocus={() => prefetchTabChunk(item.id)}
                onClick={() => {
                  triggerHaptic('tap')
                  onSelectTab(item.id)
                }}
                title={sidebarCollapsed ? displayLabel : undefined}
                aria-label={displayLabel}
                aria-current={isActive ? 'page' : undefined}
                className={`h-11 rounded-2xl flex items-center transition cursor-pointer overflow-hidden ${
                  sidebarCollapsed ? 'w-11' : 'w-full pr-3.5 text-sm font-semibold'
                } ${
                  isActive
                    ? 'am-nav-tile-active'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/35'
                }`}
              >
                <span className="w-11 h-11 flex items-center justify-center shrink-0">
                  <Icon
                    className={`h-[19px] w-[19px] shrink-0 ${
                      isActive ? 'stroke-[2.2]' : 'stroke-[1.85]'
                    }`}
                  />
                </span>
                {!sidebarCollapsed && (
                  <span className="truncate">{displayLabel}</span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Bottom Tools + Profile */}
        <div
          className={`border-t border-zinc-800/55 ${
            sidebarCollapsed
              ? 'py-3 px-2 flex flex-col items-center gap-2.5'
              : 'p-3.5 space-y-3'
          }`}
        >
          {sidebarCollapsed ? (
            /* Compact vertical tactile tool rail when collapsed */
            <div className="am-hw-bezel rounded-2xl p-1 flex flex-col items-center gap-1">
              <button
                type="button"
                onPointerEnter={() => void loadCashScannerModal()}
                onFocus={() => void loadCashScannerModal()}
                onClick={() => {
                  triggerHaptic('tap')
                  onOpenScanner()
                }}
                className="am-hw-key h-9 w-9 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer"
                title="AI Receipt & Cash Scanner (Alt+S)"
                aria-label="Scan Receipt or Cash (Alt+S)"
              >
                <span className="am-hw-led am-hw-led-emerald !w-2.5 !h-[2.5px]" />
                <Camera className="h-3.5 w-3.5 text-zinc-100" />
              </button>
              <button
                type="button"
                onPointerEnter={() => void loadSmartQuickLogModal()}
                onFocus={() => void loadSmartQuickLogModal()}
                onClick={() => {
                  triggerHaptic('tap')
                  onOpenSmartLog(false)
                }}
                className="am-hw-key h-9 w-9 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer"
                title="Smart Voice & Text Log (Alt+K)"
                aria-label="Smart Log (Alt+K)"
              >
                <span className="am-hw-led am-hw-led-sky !w-2.5 !h-[2.5px]" />
                <Sparkles className="h-3.5 w-3.5 text-zinc-100" />
              </button>
              <button
                type="button"
                onPointerEnter={() => void loadCalculatorModal()}
                onFocus={() => void loadCalculatorModal()}
                onClick={onOpenCalculator}
                className="am-hw-key h-9 w-9 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer"
                title="Calculator (Alt+C)"
                aria-label="Calculator (Alt+C)"
              >
                <span className="am-hw-led am-hw-led-amber !w-2.5 !h-[2.5px]" />
                <Calculator className="h-3.5 w-3.5 text-zinc-100" />
              </button>
            </div>
          ) : (
            /* Expanded 3-key tactile utility deck */
            <div className="am-hw-bezel rounded-2xl p-1.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onPointerEnter={() => void loadCashScannerModal()}
                onFocus={() => void loadCashScannerModal()}
                onClick={() => {
                  triggerHaptic('tap')
                  onOpenScanner()
                }}
                className="am-hw-key flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-xl cursor-pointer"
                title="AI Receipt & Cash Scanner (Alt+S)"
                aria-label="Scan Receipt or Cash (Alt+S)"
              >
                <span className="am-hw-led am-hw-led-emerald" />
                <Camera className="h-4 w-4 text-zinc-100" />
                <span className="text-[10px] font-semibold leading-none text-zinc-300">
                  Scan
                </span>
              </button>

              <button
                type="button"
                onPointerEnter={() => void loadSmartQuickLogModal()}
                onFocus={() => void loadSmartQuickLogModal()}
                onClick={() => {
                  triggerHaptic('tap')
                  onOpenSmartLog(false)
                }}
                className="am-hw-key flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-xl cursor-pointer"
                title="Smart Voice & Text Log (Alt+K)"
                aria-label="Smart Log (Alt+K)"
              >
                <span className="am-hw-led am-hw-led-sky" />
                <Sparkles className="h-4 w-4 text-zinc-100" />
                <span className="text-[10px] font-semibold leading-none text-zinc-300">
                  Log
                </span>
              </button>

              <button
                type="button"
                onPointerEnter={() => void loadCalculatorModal()}
                onFocus={() => void loadCalculatorModal()}
                onClick={onOpenCalculator}
                className="am-hw-key flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-xl cursor-pointer"
                title="Calculator (Alt+C)"
                aria-label="Calculator (Alt+C)"
              >
                <span className="am-hw-led am-hw-led-amber" />
                <Calculator className="h-4 w-4 text-zinc-100" />
                <span className="text-[10px] font-semibold leading-none text-zinc-300">
                  Calc
                </span>
              </button>
            </div>
          )}

          <div
            className={
              sidebarCollapsed
                ? 'flex flex-col items-center gap-2'
                : 'flex items-center gap-1.5 w-full'
            }
          >
            <button
              type="button"
              onPointerEnter={() => void loadProfileNotificationsSheet()}
              onFocus={() => void loadProfileNotificationsSheet()}
              onClick={onOpenProfileSheet}
              className={`transition cursor-pointer ${
                sidebarCollapsed
                  ? 'p-1 rounded-2xl hover:bg-zinc-800/35'
                  : 'flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-2xl border border-zinc-800/75 bg-zinc-900/50 hover:bg-zinc-800/35 text-left'
              }`}
              title={
                !isOnline
                  ? 'Offline · Saving locally'
                  : unreadCount > 0
                    ? `${profile?.displayName || 'Account'} · ${unreadCount} unread`
                    : `${profile?.displayName || 'Account'} · Online`
              }
            >
              <div className="relative shrink-0">
                <UserAvatar
                  photoURL={user?.photoURL}
                  name={profile?.displayName}
                  email={user?.email}
                  size="sm"
                />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-[var(--badge-fg)] text-[10px] font-bold flex items-center justify-center ring-2 ring-zinc-950 tabular-nums">
                    {badgeText}
                  </span>
                )}
                {sidebarCollapsed && unreadCount === 0 && (
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-zinc-950 ${
                      !isOnline ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  />
                )}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-xs font-semibold text-zinc-100 truncate">
                      {profile?.displayName || user?.displayName || 'Account'}
                    </p>
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        !isOnline ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {!isOnline
                      ? 'Offline · Local'
                      : unreadCount > 0
                        ? `${unreadCount} unread`
                        : user?.email}
                  </p>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap')
                onToggleTheme()
              }}
              aria-label={
                isDarkTheme ? 'Switch to light theme' : 'Switch to dark theme'
              }
              title={
                isDarkTheme ? 'Switch to light theme' : 'Switch to dark theme'
              }
              className="am-hw-icon-btn h-9 w-9 shrink-0 cursor-pointer"
            >
              {isDarkTheme ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-zinc-200" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        <main className="flex-1 min-h-0 flex flex-col w-full overflow-hidden">
          {!isOnline && (
            <div className="hidden md:flex shrink-0 mx-4 sm:mx-6 lg:mx-10 mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200 items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>
                Offline mode &mdash; changes save locally right away and sync
                automatically once you&apos;re back online.
              </span>
            </div>
          )}
          {isOnline && justReconnected && (
            <div className="hidden md:flex shrink-0 mx-4 sm:mx-6 lg:mx-10 mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200 items-center gap-2">
              <Wifi className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>
                Back online &mdash; your changes are syncing to the cloud.
              </span>
            </div>
          )}

          {children}
        </main>
      </div>

      {/* Draggable Floating AI Assistant Orb */}
      <FloatingAiButton onOpen={onOpenLocalAi} isOpen={aiModalOpen} />

      {/* Backdrop to dismiss Tools FAB popover */}
      {fabMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => setFabMenuOpen(false)}
          className="md:hidden fixed inset-0 bg-zinc-950/55 backdrop-blur-[2px]"
          style={{ zIndex: Z_INDEX.nav }}
        />
      )}

      {/* Sleek floating mobile connectivity pill (zero layout shift) */}
      {(!isOnline || justReconnected) && (
        <div
          role="status"
          aria-live="polite"
          style={{ zIndex: Z_INDEX.nav }}
          className="md:hidden fixed bottom-[76px] left-4 pointer-events-none animate-panel-in"
        >
          {!isOnline ? (
            <span className="am-status-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium tracking-[-0.01em]">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
              <WifiOff className="h-3 w-3 text-amber-300" />
              <span>Offline</span>
            </span>
          ) : (
            <span className="am-status-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium tracking-[-0.01em]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <Wifi className="h-3 w-3 text-emerald-300" />
              <span>Back online</span>
            </span>
          )}
        </div>
      )}

      {/* Symmetrical Mobile 5-Slot Bottom Navigation: [Home] [Ledger] [📷/🎙️] [Dues] [Charts] */}
      <nav
        className="am-mobile-nav md:hidden fixed bottom-0 inset-x-0 border-t border-zinc-800/75 bg-zinc-950/94 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        style={{ zIndex: Z_INDEX.nav + 1 }}
      >
        <div className="grid grid-cols-5 h-16 px-1.5 items-center">
          {LEFT_MOBILE_NAV.map(renderMobileTab)}

          {/* Center Slot 3: Diagonal Split Camera / Voice FAB (Tap = Camera, Hold = Choose) */}
          <div className="relative flex flex-col items-center justify-center">
            {fabMenuOpen && (
              <div
                role="menu"
                aria-label="Choose Camera, Voice, or Calculator"
                className="animate-panel-in am-hw-bezel absolute -top-[84px] left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-2xl p-1.5 shadow-2xl shadow-black/80"
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-label="Scan Receipt or Cash"
                  title="Scan"
                  onClick={() => {
                    triggerHaptic('tap')
                    setFabMenuOpen(false)
                    onOpenScanner()
                  }}
                  className="am-hw-key h-12 w-12 rounded-xl flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="am-hw-led am-hw-led-emerald" />
                  <Camera className="h-[18px] w-[18px] stroke-[2.1] text-zinc-100" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  aria-label="Voice Quick Log"
                  title="Voice"
                  onClick={() => {
                    triggerHaptic('tap')
                    setFabMenuOpen(false)
                    onOpenSmartLog(true)
                  }}
                  className="am-hw-key h-12 w-12 rounded-xl flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="am-hw-led am-hw-led-sky" />
                  <Mic className="h-[18px] w-[18px] stroke-[2.1] text-zinc-100" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  aria-label="Calculator"
                  title="Calculator"
                  onClick={() => {
                    triggerHaptic('tap')
                    setFabMenuOpen(false)
                    onOpenCalculator()
                  }}
                  className="am-hw-key h-12 w-12 rounded-xl flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="am-hw-led am-hw-led-amber" />
                  <Calculator className="h-[18px] w-[18px] stroke-[2.1] text-zinc-100" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  aria-label="Lent Money"
                  title="Lent Money"
                  onClick={() => {
                    triggerHaptic('tap')
                    setFabMenuOpen(false)
                    onSelectTab('lent')
                  }}
                  className="am-hw-key h-12 w-12 rounded-xl flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="am-hw-led am-hw-led-rose" />
                  <HandCoins className="h-[18px] w-[18px] stroke-[2.1] text-zinc-100" />
                </button>
              </div>
            )}

            <button
              type="button"
              onPointerDown={prefetchQuickTools}
              onClick={handleFabClick}
              aria-label="Open Quick Tools (Camera, Voice, Calculator, AI)"
              aria-expanded={fabMenuOpen}
              className="group flex flex-col items-center justify-center focus:outline-none select-none touch-manipulation cursor-pointer"
            >
              <span
                className={`am-hw-key relative -mt-6 h-12 w-12 rounded-2xl ring-4 ring-zinc-950 flex items-center justify-center group-active:scale-95 ${
                  fabMenuOpen ? 'scale-95 ring-emerald-400/50' : ''
                }`}
              >
                {fabMenuOpen ? (
                  <X className="h-5 w-5 stroke-[2.5] text-zinc-100" />
                ) : (
                  <Wrench className="h-5 w-5 stroke-[2.2] text-emerald-300" />
                )}
              </span>
              <span className="mt-1 text-[10px] font-semibold tracking-[0.01em] leading-none text-emerald-400">
                Tools
              </span>
            </button>
          </div>

          {RIGHT_MOBILE_NAV.map(renderMobileTab)}
        </div>
      </nav>
    </div>
  )
}
