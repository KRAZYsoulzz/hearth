self.addEventListener('push', (event) => {
  let payload = { title: 'Hearth', body: 'Something new at home.', url: '/' }
  try {
    if (event.data) payload = { ...payload, ...event.data.json() }
  } catch {
    payload = { ...payload, body: event.data ? event.data.text() : payload.body }
  }
  const url = payload.url || '/'
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: payload.tag || url,
    renotify: true,
    requireInteraction: false,
    data: { url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  let target = `${self.location.origin}/`
  try {
    const parsed = new URL(event.notification.data?.url || '/', self.location.origin)
    if (parsed.origin === self.location.origin) target = parsed.href
  } catch {
    // Fallback to app root on malformed URL
  }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    for (const windowClient of windows) {
      if ('focus' in windowClient) {
        windowClient.postMessage({ type: 'hearth-navigate', url: target })
        if ('navigate' in windowClient) windowClient.navigate(target)
        return windowClient.focus()
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(target)
    return undefined
  }))
})
