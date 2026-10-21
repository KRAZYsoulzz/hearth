const DEFAULT_VAPID_PUBLIC_KEY = 'BHatmveIVGM8SqM7dmxt-YHQFNbcJKt3Mj6cX3Ygt6QpTiZDsoUFEv-4dp9jf7roBHquY1rOvRx5-esO3Jia1xg'
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY

export type PushKeys = { endpoint: string; p256dh: string; authKey: string }

export async function subscribeThisPhone(): Promise<PushKeys | { error: string }> {
  if (!VAPID_PUBLIC_KEY) return { error: 'Notifications need a VAPID public key in the site settings. The README lists what to add on Netlify.' }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { error: 'This browser cannot show notifications.' }
  }
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) return { error: 'Open the installed Hearth app to turn notifications on. The dev preview does not install the service worker.' }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return { error: 'Notifications are blocked for Hearth in the browser settings.' }
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(VAPID_PUBLIC_KEY),
    })
  }
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { error: 'The browser did not return a subscription.' }
  return { endpoint: json.endpoint, p256dh: json.keys.p256dh, authKey: json.keys.auth }
}

export async function unsubscribeThisPhone() {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription) await subscription.unsubscribe()
}

export async function thisPhoneEndpoint(): Promise<string | null> {
  if (!('serviceWorker' in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  return subscription?.endpoint ?? null
}

function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}
