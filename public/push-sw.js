self.addEventListener('push', (event) => {
  let payload = { title: 'Hearth', body: 'Something new at home.', url: '/' }
  try {
    if (event.data) payload = { ...payload, ...event.data.json() }
  } catch {
    payload = { ...payload, body: event.data ? event.data.text() : payload.body }
  }
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: payload.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    for (const windowClient of windows) {
      if ('focus' in windowClient) {
        if ('navigate' in windowClient) windowClient.navigate(target)
        return windowClient.focus()
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(target)
    return undefined
  }))
})
