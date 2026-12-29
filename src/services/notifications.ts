import type { MessagePayload } from 'firebase/messaging'
import { firebaseApp } from '../lib/firebase'
import { getManilaToday } from '../utils/format'
import {
  formatReminderNotificationText,
  type DueReminder,
} from '../utils/reminders'

export type PermissionState = NotificationPermission | 'unsupported'

const VAPID_KEY = (
  import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined
)?.trim()

export function isVapidKeyConfigured(): boolean {
  return Boolean(VAPID_KEY && VAPID_KEY !== 'your_web_push_vapid_key')
}

export function getNotificationPermission(): PermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

export interface EnablePushResult {
  permission: PermissionState
  fcmToken: string | null
  mode: 'fcm' | 'local-only' | 'denied' | 'unsupported'
  message: string
}

/**
 * Requests browser notification permission and, when FCM + VAPID key are available,
 * lazily loads firebase/messaging, registers /firebase-messaging-sw.js, and retrieves an FCM Web Push token.
 */
export async function requestPushPermissionAndToken(): Promise<EnablePushResult> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      permission: 'unsupported',
      fcmToken: null,
      mode: 'unsupported',
      message:
        'This browser does not support desktop/push notifications. In-app reminder banners will still work.',
    }
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return {
      permission,
      fcmToken: null,
      mode: 'denied',
      message:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings. In-app reminder banners remain active as fallback.'
          : 'Notification permission was dismissed. In-app reminder banners remain active.',
    }
  }

  if (firebaseApp && isVapidKeyConfigured() && 'serviceWorker' in navigator) {
    try {
      const {
        getMessaging,
        getToken,
        isSupported: isMessagingSupported,
      } = await import('firebase/messaging')
      const supported = await isMessagingSupported()
      if (supported) {
        const swReg = await navigator.serviceWorker.register(
          '/firebase-messaging-sw.js',
          { scope: '/firebase-cloud-messaging-push-scope' },
        )
        const messaging = getMessaging(firebaseApp)
        const token = await getToken(messaging, {
          vapidKey: VAPID_KEY,
          serviceWorkerRegistration: swReg,
        })
        if (token) {
          return {
            permission: 'granted',
            fcmToken: token,
            mode: 'fcm',
            message:
              'FCM push notifications enabled! You will be reminded 3 days before, 1 day before, and on due dates.',
          }
        }
      }
    } catch (err) {
      console.warn(
        'FCM registration fell back to local browser notifications:',
        err,
      )
    }
  }

  return {
    permission: 'granted',
    fcmToken: null,
    mode: 'local-only',
    message: isVapidKeyConfigured()
      ? 'Browser notifications enabled (local alerts + in-app banners active).'
      : 'Browser notifications enabled! Add VITE_FIREBASE_VAPID_KEY in .env.local to also enable background FCM push.',
  }
}

export async function subscribeForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void,
): Promise<() => void> {
  if (!firebaseApp || !isVapidKeyConfigured()) return () => {}
  try {
    const {
      getMessaging,
      isSupported: isMessagingSupported,
      onMessage,
    } = await import('firebase/messaging')
    const supported = await isMessagingSupported()
    if (!supported) return () => {}
    const messaging = getMessaging(firebaseApp)
    return onMessage(messaging, (payload) => {
      onPayload(payload)
      if (getNotificationPermission() === 'granted' && payload.notification) {
        showLocalNotification(
          payload.notification.title || 'Allowance Maxxing Reminder',
          payload.notification.body || '',
        )
      }
    })
  } catch {
    return () => {}
  }
}

export function showLocalNotification(
  title: string,
  body: string,
  tag?: string,
) {
  if (getNotificationPermission() !== 'granted') return
  try {
    new Notification(title, {
      body,
      icon: '/pwa-icon.svg',
      badge: '/pwa-icon.svg',
      tag: tag || 'allowance-maxxing',
    })
  } catch {
    // Some mobile browsers require SW showNotification; fail silently since in-app notifications are always shown
  }
}

/**
 * Fires deduplicated browser notifications once per day for subscriptions hitting
 * the 3-days-before, 1-day-before, or due-date (or overdue) milestones.
 */
export function dispatchDailyLocalDueNotifications(
  uid: string,
  reminders: DueReminder[],
  notificationsEnabled: boolean,
) {
  if (!notificationsEnabled || getNotificationPermission() !== 'granted') return
  const today = getManilaToday()

  for (const reminder of reminders) {
    if (!reminder.isPushMilestone) continue
    const storageKey = `am_notified:${uid}:${reminder.id}:${today}`
    try {
      if (window.localStorage.getItem(storageKey)) continue
      const { title, body } = formatReminderNotificationText(reminder)
      showLocalNotification(title, body, `due-${reminder.id}`)
      window.localStorage.setItem(storageKey, '1')
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}
