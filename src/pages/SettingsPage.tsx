import {
  Bell,
  BellOff,
  CheckCircle2,
  Database,
  Download,
  LogOut,
  Palette,
  Pencil,
  RotateCcw,
  Shield,
  Smartphone,
  Upload,
} from 'lucide-react'
import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { ConfirmModal } from '../components/ConfirmModal'
import { ThemePalette } from '../components/ThemePalette'
import { UserAvatar } from '../components/UserAvatar'
import { useAuth } from '../contexts/auth'
import { useIsDesktop } from '../hooks/useIsDesktop'
import {
  saveNotificationPreference,
  updateUserProfile,
} from '../services/firestore'
import {
  resetUserData,
  restoreUserBackup,
} from '../services/firestoreAdmin'
import {
  getNotificationPermission,
  isVapidKeyConfigured,
  requestPushPermissionAndToken,
  showLocalNotification,
  type PermissionState,
} from '../services/notifications'
import type {
  Loan,
  Subscription,
  ThemeId,
  Transaction,
  UserProfile,
} from '../types'
import {
  createBackupPayload,
  parseAndValidateBackup,
  type AllowanceMaxxingBackupV1,
} from '../utils/backup'
import { formatDisplayDate, formatPeso, getManilaToday } from '../utils/format'
import { Z_INDEX } from '../utils/zIndex'

interface SettingsPageProps {
  profile: UserProfile
  transactions: Transaction[]
  subscriptions: Subscription[]
  loans: Loan[]
  activeTheme: ThemeId
  onSelectTheme: (themeId: ThemeId) => void
  canInstallPwa: boolean
  isPwaInstalled: boolean
  onInstallPwa: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
}

function StartingStatsGrid({
  profile,
  desktop = false,
}: {
  profile: UserProfile
  desktop?: boolean
}) {
  const padCls = desktop ? 'p-3.5' : 'p-3'
  const valCls = desktop ? 'text-base' : 'text-sm'
  const startEwallet = profile.startingEwalletBalance ?? 0
  const startCash = profile.startingBalance - startEwallet

  return (
    <div
      className={`grid ${desktop ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'} gap-3 pt-4 border-t border-zinc-800/60 text-xs`}
    >
      <div className={`am-well ${padCls}`}>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Starting Balance
        </p>
        <p className={`${valCls} font-semibold text-zinc-100 mt-1 tabular-nums`}>
          {formatPeso(profile.startingBalance)}
        </p>
        <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
          Cash {formatPeso(startCash, true)} &middot; E-Wallet{' '}
          {formatPeso(startEwallet, true)} &middot;{' '}
          {formatDisplayDate(profile.startingBalanceDate)}
        </p>
      </div>
      <div className={`am-well ${padCls}`}>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Currency &amp; Timezone
        </p>
        <p className={`${valCls} font-semibold text-zinc-100 mt-1`}>
          PHP (₱) &middot; Asia/Manila
        </p>
        <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
          {profile.email || 'Cloud synced'}
        </p>
      </div>
    </div>
  )
}

function NotificationStatusBadge({
  permission,
  profile,
}: {
  permission: PermissionState
  profile: UserProfile
}) {
  if (permission === 'granted' && profile.notificationsEnabled) {
    return (
      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
        {profile.fcmTokens && profile.fcmTokens.length > 0
          ? 'FCM Active'
          : 'Browser Alerts Active'}
      </span>
    )
  }
  if (permission === 'denied') {
    return (
      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/25">
        Blocked in Browser
      </span>
    )
  }
  return (
    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
      In-App Notifications Only
    </span>
  )
}

function NotificationActionButtons({
  permission,
  notificationsEnabled,
  updatingPush,
  onTest,
  onToggle,
  onEnable,
}: {
  permission: PermissionState
  notificationsEnabled: boolean
  updatingPush: boolean
  onTest: () => void
  onToggle: () => void
  onEnable: () => void
}) {
  return (
    <div className="am-hw-bezel rounded-2xl p-1.5 inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center">
      {permission === 'granted' ? (
        <>
          <button
            type="button"
            onClick={onTest}
            className="am-hw-key rounded-xl px-3.5 py-2 flex flex-col items-center justify-center gap-1.5 min-w-[60px] cursor-pointer"
            title="Send test notification"
          >
            <span className="am-hw-led" />
            <span className="text-[11px] font-semibold leading-none">Test</span>
          </button>
          <button
            type="button"
            disabled={updatingPush}
            onClick={onToggle}
            aria-pressed={notificationsEnabled}
            className="am-hw-key rounded-xl px-4 py-2 flex flex-col items-center justify-center gap-1.5 min-w-[76px] cursor-pointer"
            title={
              notificationsEnabled
                ? 'Due reminders are ON — click to pause'
                : 'Due reminders are OFF — click to enable'
            }
          >
            <span
              className={`am-hw-led ${
                notificationsEnabled ? 'am-hw-led-emerald' : ''
              }`}
            />
            <span className="text-[11px] font-semibold leading-none">
              {updatingPush
                ? 'Saving...'
                : notificationsEnabled
                  ? 'Active'
                  : 'Paused'}
            </span>
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={updatingPush || permission === 'unsupported'}
          onClick={onEnable}
          className="am-hw-key rounded-xl px-4 py-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer"
        >
          <span className="am-hw-led" />
          <span className="text-[11px] font-semibold leading-none">
            {updatingPush ? 'Enabling...' : 'Enable Reminders'}
          </span>
        </button>
      )}
    </div>
  )
}

function PwaInstallAction({
  isPwaInstalled,
  canInstallPwa,
  onInstall,
}: {
  isPwaInstalled: boolean
  canInstallPwa: boolean
  onInstall: () => void
}) {
  if (isPwaInstalled) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 self-start sm:self-center">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Installed
      </span>
    )
  }
  if (canInstallPwa) {
    return (
      <button
        type="button"
        onClick={onInstall}
        className="am-glow-btn am-glow-emerald rounded-xl text-xs font-semibold px-4 py-2.5 cursor-pointer shrink-0"
      >
        Install App
      </button>
    )
  }
  return (
    <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700 self-start sm:self-center">
      PWA Ready
    </span>
  )
}

export function SettingsPage({
  profile,
  transactions,
  subscriptions,
  loans,
  activeTheme,
  onSelectTheme,
  canInstallPwa,
  isPwaInstalled,
  onInstallPwa,
}: SettingsPageProps) {
  const { user, signOut } = useAuth()
  const isDesktop = useIsDesktop()
  const [resetting, setResetting] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [updatingPush, setUpdatingPush] = useState(false)
  const [permission, setPermission] = useState<PermissionState>(() =>
    getNotificationPermission(),
  )
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [editingProfile, setEditingProfile] = useState(false)
  const [editName, setEditName] = useState('')
  const [editBalance, setEditBalance] = useState('')
  const [editEwallet, setEditEwallet] = useState('')
  const [editStartDate, setEditStartDate] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [pendingBackup, setPendingBackup] =
    useState<AllowanceMaxxingBackupV1 | null>(null)
  const [restoringBackup, setRestoringBackup] = useState(false)

  const openProfileEditor = () => {
    setEditName(profile.displayName)
    setEditBalance(String(profile.startingBalance))
    setEditEwallet(String(profile.startingEwalletBalance ?? 0))
    setEditStartDate(profile.startingBalanceDate)
    setEditingProfile(true)
    setStatusMsg(null)
    setErrorMsg(null)
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    const parsedBalance = parseFloat(editBalance)
    const parsedEwallet = parseFloat(editEwallet || '0')
    const trimmedName = editName.trim()

    if (!trimmedName) {
      setErrorMsg('Display name cannot be empty.')
      return
    }
    if (!Number.isFinite(parsedBalance)) {
      setErrorMsg('Please enter a valid starting balance.')
      return
    }
    if (!Number.isFinite(parsedEwallet)) {
      setErrorMsg('Please enter a valid starting E-Wallet amount.')
      return
    }
    if (!editStartDate) {
      setErrorMsg('Please pick a starting balance date.')
      return
    }

    setSavingProfile(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await updateUserProfile(user.uid, {
        displayName: trimmedName,
        startingBalance: parsedBalance,
        startingEwalletBalance: parsedEwallet,
        startingBalanceDate: editStartDate,
      })
      setEditingProfile(false)
      setStatusMsg('Account profile and wallet settings updated.')
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update profile.',
      )
    } finally {
      setSavingProfile(false)
    }
  }

  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Type',
      'Category',
      'Amount (PHP)',
      'Wallet',
      'To Wallet',
      'Note',
      'Source',
    ]
    const escapeCell = (val: string | number) => {
      const str = String(val ?? '')
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`
      }
      return str
    }

    const rows = transactions.map((tx) => {
      const fromWallet = tx.wallet ?? 'cash'
      const toWallet =
        tx.type === 'transfer'
          ? (tx.toWallet ?? (fromWallet === 'ewallet' ? 'cash' : 'ewallet'))
          : ''
      return [
        tx.date,
        tx.type,
        tx.category,
        tx.amount.toFixed(2),
        fromWallet,
        toWallet,
        tx.note,
        tx.source ?? 'manual',
      ]
    })

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCell).join(','))
      .join('\n')

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `allowance-maxxing-${getManilaToday()}.csv`
    link.click()
    URL.revokeObjectURL(url)
    setErrorMsg(null)
    setStatusMsg(`Exported ${transactions.length} entries to CSV.`)
  }

  const handleExportJSON = () => {
    const payload = createBackupPayload({
      profile,
      transactions,
      subscriptions,
      loans,
    })
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `allowance-maxxing-backup-${getManilaToday()}.json`
    link.click()
    URL.revokeObjectURL(url)
    setErrorMsg(null)
    setStatusMsg('Full JSON backup downloaded.')
  }

  const handlePickBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const text = await file.text()
      const validated = parseAndValidateBackup(text)
      setPendingBackup(validated)
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to read backup file.',
      )
    }
  }

  const confirmRestoreBackup = async () => {
    if (!user || !pendingBackup) return
    setRestoringBackup(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await restoreUserBackup(
        user.uid,
        { email: user.email || '', photoURL: user.photoURL },
        pendingBackup,
      )
      if (pendingBackup.profile.theme) {
        onSelectTheme(pendingBackup.profile.theme)
      }
      setPendingBackup(null)
      setStatusMsg('Backup restored successfully.')
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to restore backup.',
      )
    } finally {
      setRestoringBackup(false)
    }
  }

  const handleEnableNotifications = async () => {
    if (!user) return
    setUpdatingPush(true)
    setStatusMsg(null)
    setErrorMsg(null)
    try {
      const result = await requestPushPermissionAndToken()
      setPermission(result.permission)
      if (result.permission === 'granted') {
        await saveNotificationPreference(user.uid, true, result.fcmToken)
      }
      setStatusMsg(result.message)
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to update notification settings.',
      )
    } finally {
      setUpdatingPush(false)
    }
  }

  const handleToggleNotifications = async () => {
    if (!user) return
    setUpdatingPush(true)
    setStatusMsg(null)
    setErrorMsg(null)
    try {
      const next = !profile.notificationsEnabled
      await saveNotificationPreference(user.uid, next)
      setStatusMsg(
        next
          ? 'Due notifications resumed.'
          : 'Push & browser alerts paused. In-app due alerts remain active.',
      )
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to update notification preference.',
      )
    } finally {
      setUpdatingPush(false)
    }
  }

  const handleSendTestNotification = () => {
    showLocalNotification(
      'Allowance Maxxing Reminder',
      'Notifications are working! You will be alerted 3 days before, 1 day before, and on due dates.',
      'am-test',
    )
    setErrorMsg(null)
    setStatusMsg('Test notification sent.')
  }

  const handleInstallPwa = async () => {
    const outcome = await onInstallPwa()
    if (outcome === 'accepted') {
      setStatusMsg('Allowance Maxxing is being installed on your device.')
    }
  }

  const handleResetData = () => {
    if (!user) return
    setResetConfirmOpen(true)
  }

  const confirmResetData = async () => {
    if (!user) return
    setResetting(true)
    setStatusMsg(null)
    setErrorMsg(null)
    try {
      await resetUserData(user.uid)
      setResetConfirmOpen(false)
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to reset account data.',
      )
      setResetting(false)
    }
  }

  const vapidHint = !isVapidKeyConfigured() && (
    <p className="text-[11px] text-zinc-500 mt-1">
      Optional: add <code>VITE_FIREBASE_VAPID_KEY</code> in{' '}
      <code>.env.local</code> for background FCM push.
    </p>
  )

  const inlineProfileForm = editingProfile && (
    <form
      onSubmit={handleSaveProfile}
      className="animate-panel-in pt-3 border-t border-zinc-800/80 space-y-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="lg:col-span-1">
          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
            Display Name
          </label>
          <input
            type="text"
            required
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
            Total Start Bal (₱)
          </label>
          <input
            type="number"
            step="0.01"
            required
            value={editBalance}
            onChange={(e) => setEditBalance(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs sm:text-sm font-semibold tabular-nums text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
            Of which E-Wallet (₱)
          </label>
          <input
            type="number"
            step="0.01"
            value={editEwallet}
            onChange={(e) => setEditEwallet(e.target.value)}
            placeholder="0"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs sm:text-sm font-semibold tabular-nums text-sky-300 focus:outline-none focus:border-emerald-500"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
            As of Date
          </label>
          <input
            type="date"
            required
            value={editStartDate}
            onChange={(e) => setEditStartDate(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={savingProfile}
          onClick={() => setEditingProfile(false)}
          className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={savingProfile}
          className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 transition cursor-pointer disabled:opacity-60"
        >
          {savingProfile ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </form>
  )

  const backupControls = (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={handleExportJSON}
        className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-3.5 py-2.5 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5 text-emerald-400" />
        Export JSON
      </button>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-3.5 py-2.5 cursor-pointer"
      >
        <Upload className="h-3.5 w-3.5 text-sky-400" />
        Restore JSON
      </button>
    </div>
  )

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handlePickBackupFile}
        className="hidden"
      />

      {/* Full-Bleed Stationary Settings Header */}
      <div
        style={{ zIndex: Z_INDEX.stickyHeader }}
        className="am-sticky-bar pt-3.5 sm:pt-5 pb-3.5"
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10">
          <div className="flex items-center justify-between gap-3 h-9 sm:h-8 pr-11 md:pr-0">
            <h2 className="am-page-title">Settings</h2>
          </div>
        </div>
      </div>

      {/* Settings Body (seamless with background) */}
      <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 pt-3 pb-28 md:pb-12">
          <div className="space-y-5 sm:space-y-7">

      {!isDesktop ? (
        /* Mobile / Tablet Layout */
        <div className="space-y-5">
          <section className="am-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <UserAvatar
                  photoURL={user?.photoURL}
                  name={profile.displayName}
                  email={profile.email}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="text-base font-semibold text-zinc-100 truncate">
                    {profile.displayName}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {profile.email}
                  </p>
                </div>
              </div>
              {!editingProfile && (
                <button
                  type="button"
                  onClick={openProfileEditor}
                  className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-3 py-2 cursor-pointer shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5 text-zinc-400" />
                  Edit
                </button>
              )}
            </div>

            {editingProfile ? (
              inlineProfileForm
            ) : (
              <StartingStatsGrid profile={profile} />
            )}
          </section>

          <section className="am-card p-5 space-y-3.5">
            <div className="flex items-center gap-2.5">
              <Palette className="h-4 w-4 text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-zinc-100">
                  Appearance &amp; Theme
                </p>
                <p className="text-xs text-zinc-400">
                  Search and preview themes live. Syncs across your devices.
                </p>
              </div>
            </div>
            <ThemePalette
              activeTheme={activeTheme}
              onSelectTheme={onSelectTheme}
            />
          </section>

          <section className="am-card divide-y divide-zinc-800/60">
            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <Database className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    Full Backup &amp; Restore (.json)
                  </p>
                  <p className="text-xs text-zinc-400">
                    Save or restore profile, transactions, dues, and lent money
                    records.
                  </p>
                </div>
              </div>
              {backupControls}
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <Download className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">Export CSV</p>
                  <p className="text-xs text-zinc-400">
                    Download all {transactions.length} ledger entries as a
                    spreadsheet.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportCSV}
                className="am-glow-btn am-glow-neutral rounded-xl text-xs font-semibold px-4 py-2.5 cursor-pointer shrink-0"
              >
                Export CSV
              </button>
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                {permission === 'granted' && profile.notificationsEnabled ? (
                  <Bell className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <BellOff className="h-5 w-5 text-zinc-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-zinc-100">
                      Due Reminders (FCM &amp; Browser)
                    </p>
                    <NotificationStatusBadge
                      permission={permission}
                      profile={profile}
                    />
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Reminds you 3 days before, 1 day before, and on subscription
                    due dates.
                  </p>
                  {vapidHint}
                </div>
              </div>

              <NotificationActionButtons
                permission={permission}
                notificationsEnabled={Boolean(profile.notificationsEnabled)}
                updatingPush={updatingPush}
                onTest={handleSendTestNotification}
                onToggle={handleToggleNotifications}
                onEnable={handleEnableNotifications}
              />
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <Smartphone className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    Install App (PWA)
                  </p>
                  <p className="text-xs text-zinc-400">
                    {isPwaInstalled
                      ? 'Running as an installed app on this device.'
                      : canInstallPwa
                        ? 'Install Allowance Maxxing on your desktop or home screen.'
                        : 'Use your browser menu ("Install App" / "Add to Home Screen") to install.'}
                  </p>
                </div>
              </div>
              <PwaInstallAction
                isPwaInstalled={isPwaInstalled}
                canInstallPwa={canInstallPwa}
                onInstall={handleInstallPwa}
              />
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <RotateCcw className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">Reset Data</p>
                  <p className="text-xs text-zinc-400">
                    Permanently erase your data and restart the first-login
                    setup.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetData}
                className="am-glow-btn am-glow-rose rounded-xl text-xs font-semibold px-4 py-2.5 cursor-pointer shrink-0 disabled:opacity-50"
              >
                {resetting ? 'Resetting...' : 'Reset Data'}
              </button>
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <LogOut className="h-5 w-5 text-zinc-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">Sign Out</p>
                  <p className="text-xs text-zinc-400">
                    Sign out of {user?.email} on this device.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="am-glow-btn am-glow-neutral rounded-xl text-xs font-semibold px-4 py-2.5 cursor-pointer shrink-0"
              >
                Sign Out
              </button>
            </div>
          </section>
        </div>
      ) : (
        /* Desktop 2-Column Grouped Sections (lg+) */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 items-start">
          <div className="xl:col-span-6 space-y-6">
          {/* 1. Account */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 px-1">
              Account
            </h3>
            <div className="am-card p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <UserAvatar
                    photoURL={user?.photoURL}
                    name={profile.displayName}
                    email={profile.email}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-zinc-100 truncate">
                      {profile.displayName}
                    </p>
                    <p className="text-xs text-zinc-400 truncate">
                      {profile.email}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!editingProfile && (
                    <button
                      type="button"
                      onClick={openProfileEditor}
                      className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-3.5 py-2.5 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5 text-zinc-400" />
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={signOut}
                    className="am-glow-btn am-glow-neutral inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold px-4 py-2.5 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5 text-zinc-400" />
                    Sign Out
                  </button>
                </div>
              </div>

              {editingProfile ? (
                inlineProfileForm
              ) : (
                <StartingStatsGrid profile={profile} desktop />
              )}
            </div>
          </section>

          {/* 2. Appearance */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 px-1">
              Appearance
            </h3>
            <div className="am-card p-6 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Palette className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">Theme</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Hover or use arrow keys to preview live. Synced across phone
                    and desktop.
                  </p>
                </div>
              </div>
              <ThemePalette
                activeTheme={activeTheme}
                onSelectTheme={onSelectTheme}
              />
            </div>
          </section>

          {/* 3. Notifications */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 px-1">
              Notifications
            </h3>
            <div className="am-card p-6 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                {permission === 'granted' && profile.notificationsEnabled ? (
                  <Bell className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <BellOff className="h-5 w-5 text-zinc-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-zinc-100">
                      Due Reminders (FCM &amp; Browser)
                    </p>
                    <NotificationStatusBadge
                      permission={permission}
                      profile={profile}
                    />
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Reminds you 3 days before, 1 day before, and on subscription
                    due dates.
                  </p>
                  {vapidHint}
                </div>
              </div>

              <NotificationActionButtons
                permission={permission}
                notificationsEnabled={Boolean(profile.notificationsEnabled)}
                updatingPush={updatingPush}
                onTest={handleSendTestNotification}
                onToggle={handleToggleNotifications}
                onEnable={handleEnableNotifications}
              />
            </div>
          </section>
          </div>

          <div className="xl:col-span-6 space-y-6">
          {/* 4. Data & App */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 px-1">
              Data &amp; App
            </h3>
            <div className="am-card divide-y divide-zinc-800/60">
              <div className="p-5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Database className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-zinc-100">
                      Full Backup &amp; Restore (.json)
                    </p>
                    <p className="text-xs text-zinc-400">
                      Export or restore your complete account state (profile,
                      transactions, dues, and lent money
                      records).
                    </p>
                  </div>
                </div>
                {backupControls}
              </div>

              <div className="p-5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Download className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-zinc-100">
                      Export CSV
                    </p>
                    <p className="text-xs text-zinc-400">
                      Download all {transactions.length} ledger entries as a
                      spreadsheet.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold px-4 py-2.5 transition cursor-pointer shrink-0"
                >
                  Export CSV
                </button>
              </div>

              <div className="p-5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Smartphone className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-zinc-100">
                      Install App (PWA)
                    </p>
                    <p className="text-xs text-zinc-400">
                      {isPwaInstalled
                        ? 'Running as an installed app on this device.'
                        : canInstallPwa
                          ? 'Install Allowance Maxxing on your desktop for offline access.'
                          : 'Use your browser menu ("Install App") to install on desktop.'}
                    </p>
                  </div>
                </div>
                <PwaInstallAction
                  isPwaInstalled={isPwaInstalled}
                  canInstallPwa={canInstallPwa}
                  onInstall={handleInstallPwa}
                />
              </div>
            </div>
          </section>

          {/* 5. Danger Zone */}
          <section className="space-y-2.5 pt-1">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-rose-400 px-1">
              Danger Zone
            </h3>
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/6 p-6 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <RotateCcw className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-rose-200">
                    Reset All Data
                  </p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Permanently erase all transactions, subscriptions, lent
                    money records, and profile settings. Requires typing{' '}
                    <code className="text-rose-300 font-mono">RESET</code> to
                    confirm.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetData}
                className="am-glow-btn am-glow-rose rounded-xl text-xs font-semibold px-4 py-2.5 cursor-pointer shrink-0 disabled:opacity-50"
              >
                {resetting ? 'Resetting...' : 'Reset Data'}
              </button>
            </div>
          </section>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
          <Shield className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingBackup)}
        tone="default"
        title="Restore Full Backup?"
        description={
          pendingBackup
            ? `Replace your current data with this backup (${pendingBackup.transactions.length} transactions, ${pendingBackup.subscriptions.length} subscriptions, ${pendingBackup.loans.length} lent money records)?`
            : ''
        }
        confirmLabel="Restore Backup"
        busy={restoringBackup}
        onCancel={() => setPendingBackup(null)}
        onConfirm={confirmRestoreBackup}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        title="Reset All Data?"
        description="This permanently deletes all your transactions, subscriptions, lent money records, and profile, and returns you to the first-login setup."
        confirmLabel="Reset Everything"
        requireTypedText={isDesktop ? 'RESET' : undefined}
        busy={resetting}
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={confirmResetData}
      />
          </div>
      </div>
    </div>
  )
}
