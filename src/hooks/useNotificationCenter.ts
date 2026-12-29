import { useEffect, useMemo, useState } from 'react'
import {
  dispatchDailyLocalDueNotifications,
  subscribeForegroundFcmMessages,
} from '../services/notifications'
import type { Subscription, UserProfile } from '../types'
import {
  buildNotificationItems,
  getActiveDueReminders,
} from '../utils/reminders'

export function useNotificationCenter(
  uid: string | undefined,
  profile: UserProfile | null,
  subscriptions: Subscription[],
) {
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => {
    if (!uid || typeof window === 'undefined') return []
    try {
      const raw = window.localStorage.getItem(`am_read_notifs:${uid}`)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  const dueReminders = useMemo(
    () => getActiveDueReminders(subscriptions),
    [subscriptions],
  )

  const notificationItems = useMemo(() => {
    if (!profile) return []
    return buildNotificationItems(dueReminders)
  }, [profile, dueReminders])

  const readNotifSet = useMemo(() => new Set(readNotifIds), [readNotifIds])

  const unreadCount = useMemo(
    () =>
      notificationItems.reduce(
        (acc, item) => acc + (readNotifSet.has(item.id) ? 0 : 1),
        0,
      ),
    [notificationItems, readNotifSet],
  )

  const persistReadIds = (nextIds: string[]) => {
    setReadNotifIds(nextIds)
    if (!uid) return
    try {
      window.localStorage.setItem(
        `am_read_notifs:${uid}`,
        JSON.stringify(nextIds.slice(-100)),
      )
    } catch {
      // Ignore storage errors
    }
  }

  const handleMarkNotifRead = (id: string) => {
    if (readNotifSet.has(id)) return
    persistReadIds([...readNotifIds, id])
  }

  const handleMarkAllNotifsRead = () => {
    const merged = Array.from(
      new Set([...readNotifIds, ...notificationItems.map((i) => i.id)]),
    )
    persistReadIds(merged)
  }

  // Dispatch daily browser notifications for 3d / 1d / due-date reminders
  useEffect(() => {
    if (!uid || !profile) return
    dispatchDailyLocalDueNotifications(
      uid,
      dueReminders,
      Boolean(profile.notificationsEnabled),
    )
  }, [uid, profile, dueReminders])

  // Subscribe to foreground FCM push messages when VAPID push is configured
  useEffect(() => {
    let cleanup = () => {}
    let active = true
    subscribeForegroundFcmMessages(() => {}).then((unsub) => {
      if (active) {
        cleanup = unsub
      } else {
        unsub()
      }
    })
    return () => {
      active = false
      cleanup()
    }
  }, [])

  return {
    notificationItems,
    readNotifIds,
    unreadCount,
    handleMarkNotifRead,
    handleMarkAllNotifsRead,
  }
}
