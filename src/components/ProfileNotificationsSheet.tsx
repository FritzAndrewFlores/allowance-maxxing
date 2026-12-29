import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Download,
  Moon,
  Settings,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSheetDragClose } from '../hooks/useSheetDragClose'
import type { Subscription, UserProfile } from '../types'
import { formatPeso } from '../utils/format'
import type { NotificationItem } from '../utils/reminders'
import { ModalPortal } from './ModalPortal'
import { UserAvatar } from './UserAvatar'

interface ProfileNotificationsSheetProps {
  open: boolean
  profile: UserProfile
  photoURL: string | null
  isOnline: boolean
  isDarkTheme?: boolean
  onToggleTheme?: () => void
  items: NotificationItem[]
  readIds: string[]
  canInstallPwa: boolean
  onClose: () => void
  onMarkRead: (id: string) => void
  onMarkAllRead: () => void
  onMarkSubPaid: (sub: Subscription, monthKey: string) => Promise<void>
  onOpenSettings: () => void
  onOpenSubscriptions: () => void
  onInstallPwa: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
}

export function ProfileNotificationsSheet({
  open,
  profile,
  photoURL,
  isOnline,
  isDarkTheme = true,
  onToggleTheme,
  items,
  readIds,
  canInstallPwa,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onMarkSubPaid,
  onOpenSettings,
  onOpenSubscriptions,
  onInstallPwa,
}: ProfileNotificationsSheetProps) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const readSet = useMemo(() => new Set(readIds), [readIds])

  const { sheetRef, dragHandleProps } = useSheetDragClose({
    onClose,
    disabled: Boolean(busyId),
    handleEscape: open,
  })

  if (!open) return null

  const unreadCount = items.reduce(
    (acc, item) => acc + (readSet.has(item.id) ? 0 : 1),
    0,
  )

  const handleAction = async (item: NotificationItem) => {
    setBusyId(item.id)
    try {
      await onMarkSubPaid(
        item.dueReminder.subscription,
        item.dueReminder.monthKey,
      )
      onMarkRead(item.id)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <ModalPortal
      onBackdropClick={() => {
        if (!busyId) onClose()
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        className="animate-sheet-in w-full sm:max-w-md max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div {...dragHandleProps} className="touch-none">
          {/* Drag handle on mobile */}
          <div className="sm:hidden flex justify-center pt-2.5 pb-1">
            <div className="h-1 w-10 rounded-full bg-zinc-700" />
          </div>

          {/* Profile Header */}
          <div className="px-5 py-4 border-b border-zinc-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                photoURL={photoURL}
                name={profile.displayName}
                email={profile.email}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-100 truncate">
                  {profile.displayName}
                </p>
                <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                  <span className="truncate">{profile.email}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer shrink-0 disabled:opacity-50"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Connection status + 1-tap Light/Dark theme switch strip */}
        <div className="px-5 py-2 bg-zinc-950/60 border-b border-zinc-800/70 flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {isOnline ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-zinc-400 truncate">
                  Online · Cloud sync
                </span>
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span className="text-amber-300 truncate">
                  Offline · Local only
                </span>
              </>
            )}
          </span>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition cursor-pointer shrink-0"
            >
              {isDarkTheme ? (
                <>
                  <Sun className="h-3 w-3 text-amber-400" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3 w-3 text-sky-400" />
                  <span>Dark</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-zinc-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500 text-[var(--badge-fg)] tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/50 px-4 py-8 text-center">
              <p className="text-sm font-medium text-zinc-300">
                You&apos;re all caught up!
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Upcoming subscription and fee due reminders will appear here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const isUnread = !readSet.has(item.id)
                const isBusy = busyId === item.id

                return (
                  <li
                    key={item.id}
                    onClick={() => {
                      if (isUnread) onMarkRead(item.id)
                    }}
                    className={`rounded-2xl border p-3.5 transition ${
                      isUnread
                        ? item.urgency === 'overdue'
                          ? 'border-rose-500/40 bg-rose-500/10'
                          : item.urgency === 'due-today'
                            ? 'border-amber-500/35 bg-amber-500/10'
                            : 'border-emerald-500/30 bg-emerald-500/8'
                        : 'border-zinc-800 bg-zinc-950'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            item.urgency === 'overdue'
                              ? 'bg-rose-500/20 text-rose-400'
                              : item.urgency === 'due-today'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-emerald-500/20 text-emerald-400'
                          }`}
                        >
                          {item.urgency === 'overdue' ? (
                            <AlertTriangle className="h-4 w-4" />
                          ) : (
                            <Bell className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {isUnread && (
                              <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
                            )}
                            <p className="text-sm font-semibold text-zinc-100 truncate">
                              {item.title}
                            </p>
                          </div>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <span className="text-xs font-bold text-zinc-100 tabular-nums shrink-0">
                        {formatPeso(item.amount, true)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onMarkRead(item.id)
                          onClose()
                          onOpenSubscriptions()
                        }}
                        className="text-xs text-zinc-400 hover:text-zinc-200 px-2 py-1 cursor-pointer"
                      >
                        View dues
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleAction(item)
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {isBusy ? 'Saving...' : 'Mark Paid'}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* Quick Account Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-800/80 bg-zinc-950/60 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose()
              onOpenSettings()
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 text-xs font-semibold py-2.5 px-3 transition cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5 text-zinc-400" />
            Settings
          </button>

          {canInstallPwa && (
            <button
              type="button"
              onClick={async () => {
                await onInstallPwa()
                onClose()
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold py-2.5 px-3 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Install App
            </button>
          )}
        </div>
      </div>
    </ModalPortal>
  )
}
