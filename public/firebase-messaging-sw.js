// Service worker for Firebase Cloud Messaging background push notifications.
// Registered under /firebase-cloud-messaging-push-scope so it never conflicts
// with the main vite-plugin-pwa Workbox service worker at /.

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = { notification: { title: 'Allowance Maxxing', body: event.data.text() } }
  }

  const notification = payload.notification || {}
  const data = payload.data || {}
  const title = notification.title || data.title || 'Allowance Maxxing Reminder'
  const options = {
    body: notification.body || data.body || 'You have an upcoming subscription due.',
    icon: notification.icon || '/pwa-icon.svg',
    badge: '/pwa-icon.svg',
    tag: data.tag || 'allowance-maxxing-due',
    data: { url: data.url || '/' },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || '/'

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus()
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl)
        }
        return undefined
      }),
  )
})
