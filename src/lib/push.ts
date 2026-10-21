import { Capacitor } from '@capacitor/core'

const DEFAULT_VAPID_PUBLIC_KEY = 'BHatmveIVGM8SqM7dmxt-YHQFNbcJKt3Mj6cX3Ygt6QpTiZDsoUFEv-4dp9jf7roBHquY1rOvRx5-esO3Jia1xg'
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY
const NATIVE_ENDPOINT_KEY = 'hearth:native-push-endpoint'

export type PushKeys = { endpoint: string; p256dh: string; authKey: string }

function getOrCreateNativeEndpoint(): string {
  let endpoint = localStorage.getItem(NATIVE_ENDPOINT_KEY)
  if (!endpoint) {
    endpoint = `capacitor://android/${crypto.randomUUID()}`
    localStorage.setItem(NATIVE_ENDPOINT_KEY, endpoint)
  }
  return endpoint
}

export async function subscribeThisPhone(): Promise<PushKeys | { error: string }> {
  // On the installed Android APK or WebView without Web PushManager, register a persistent native device endpoint
  if (Capacitor.isNativePlatform() || !('PushManager' in window) || !('Notification' in window)) {
    const endpoint = getOrCreateNativeEndpoint()
    return {
      endpoint,
      p256dh: 'native-android-p256dh',
      authKey: 'native-android-auth',
    }
  }

  if (!VAPID_PUBLIC_KEY) return { error: 'Notifications need a VAPID public key in the site settings. The README lists what to add on Netlify.' }
  if (!('serviceWorker' in navigator)) {
    return { error: 'This browser cannot show notifications.' }
  }
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) {
    const endpoint = getOrCreateNativeEndpoint()
    return {
      endpoint,
      p256dh: 'native-android-p256dh',
      authKey: 'native-android-auth',
    }
  }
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
  localStorage.removeItem(NATIVE_ENDPOINT_KEY)
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager.getSubscription()
    if (subscription) await subscription.unsubscribe()
  } catch {}
}

export async function thisPhoneEndpoint(): Promise<string | null> {
  const nativeEndpoint = localStorage.getItem(NATIVE_ENDPOINT_KEY)
  if (nativeEndpoint) return nativeEndpoint
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    const subscription = await registration?.pushManager.getSubscription()
    return subscription?.endpoint ?? null
  } catch {
    return null
  }
}

function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}
