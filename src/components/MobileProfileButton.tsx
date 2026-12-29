import { useAuth } from '../contexts/auth'
import { loadProfileNotificationsSheet } from '../utils/prefetch'
import { UserAvatar } from './UserAvatar'

interface MobileProfileButtonProps {
  isSettingsActive?: boolean
  unreadCount: number
  onClick: () => void
}

/**
 * Single source of truth for the mobile-only profile avatar circle rendered
 * inline inside each tab's header row.
 */
export function MobileProfileButton({
  isSettingsActive = false,
  unreadCount,
  onClick,
}: MobileProfileButtonProps) {
  const { user, profile } = useAuth()
  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount)

  return (
    <button
      type="button"
      onTouchStart={() => void loadProfileNotificationsSheet()}
      onPointerEnter={() => void loadProfileNotificationsSheet()}
      onClick={onClick}
      className={`md:hidden relative rounded-full p-0.5 transition active:scale-95 cursor-pointer shrink-0 ${
        isSettingsActive
          ? 'ring-2 ring-emerald-400'
          : 'ring-1 ring-zinc-700 hover:ring-zinc-500'
      }`}
      aria-label={
        unreadCount > 0
          ? `Account & ${unreadCount} unread notifications`
          : 'Account & Notifications'
      }
    >
      <UserAvatar
        photoURL={user?.photoURL}
        name={profile?.displayName}
        email={user?.email}
        size="sm"
        bordered={false}
      />
      {unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-[var(--badge-fg)] text-[10px] font-bold flex items-center justify-center ring-2 ring-zinc-950 tabular-nums shadow-sm">
          {badgeText}
        </span>
      )}
    </button>
  )
}
