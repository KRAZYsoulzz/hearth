import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { supabase } from './supabase.ts'

const PUSH_FUNCTION_URL = 'https://hilltophearth.netlify.app/.netlify/functions/push'

const DEFAULT_VAPID_PUBLIC_KEY = 'BHatmveIVGM8SqM7dmxt-YHQFNbcJKt3Mj6cX3Ygt6QpTiZDsoUFEv-4dp9jf7roBHquY1rOvRx5-esO3Jia1xg'
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY
const NATIVE_ENDPOINT_KEY = 'hearth:native-push-endpoint'

export type PushKeys = { endpoint: string; p256dh: string; authKey: string }

let listenersAttached = false

export function getBlockedNotificationMessage(platform = Capacitor.getPlatform()): string {
  if (platform === 'ios') {
    return 'Notifications are blocked in iPhone Settings. Allow Hearth in Settings -> Hearth -> Notifications.'
  }
  if (platform === 'android') {
    return 'Notifications are blocked in Android Settings. Allow Hearth in Settings ➔ Apps ➔ Hearth ➔ Notifications.'
  }
  return 'Notifications are blocked for Hearth in the browser settings.'
}

async function ensureAndroidNotificationChannel() {
  if (Capacitor.getPlatform() !== 'android') return
  await PushNotifications.createChannel({
    id: 'hearth_default',
    name: 'Hearth Family Alerts',
    description: 'Morning debriefs, reminders, chores, and House Pip messages',
    importance: 5,
    visibility: 1,
    vibration: true,
  }).catch(() => {})
}

export function setupNativePushListeners(onNavigate?: (hash: string) => void) {
  if (!Capacitor.isNativePlatform() || listenersAttached) return
  listenersAttached = true

  void ensureAndroidNotificationChannel()

  void PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
    const data = notification?.notification?.data as Record<string, unknown> | undefined
    const url = typeof data?.url === 'string' ? data.url : undefined
    if (!url) return
    const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : url.replace(/^\//, '')
    if (!hash) return
    if (onNavigate) {
      onNavigate(hash)
    } else if (typeof window !== 'undefined') {
      window.location.hash = hash.startsWith('#') ? hash : `#${hash}`
    }
  })
}

export async function checkPushPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await PushNotifications.checkPermissions()
      if (status.receive === 'granted') return 'granted'
      if (status.receive === 'denied') return 'denied'
      return 'default'
    } catch {
      return 'default'
    }
  }
  if (typeof Notification !== 'undefined') {
    return Notification.permission
  }
  return 'unsupported'
}

export async function subscribeThisPhone(): Promise<PushKeys | { error: string }> {
  if (Capacitor.isNativePlatform()) {
    try {
      let permStatus = await PushNotifications.checkPermissions()
      if (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
        permStatus = await PushNotifications.requestPermissions()
      }
      if (permStatus.receive !== 'granted') {
        return { error: getBlockedNotificationMessage() }
      }

      await ensureAndroidNotificationChannel()

      const token = await new Promise<string>((resolve, reject) => {
        let settled = false
        let regHandle: { remove: () => Promise<void> } | null = null
        let errHandle: { remove: () => Promise<void> } | null = null
        const cleanup = () => {
          clearTimeout(timer)
          void regHandle?.remove().catch(() => {})
          void errHandle?.remove().catch(() => {})
        }
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true
            cleanup()
            reject(new Error('Timed out waiting for Firebase push token.'))
          }
        }, 12000)

        void PushNotifications.addListener('registration', (t) => {
          if (!settled) {
            settled = true
            cleanup()
            resolve(t.value)
          }
        }).then((h) => {
          if (settled) void h.remove().catch(() => {})
          else regHandle = h
        })

        void PushNotifications.addListener('registrationError', (err) => {
          if (!settled) {
            settled = true
            cleanup()
            reject(new Error(err.error || 'Failed to register with Firebase FCM'))
          }
        }).then((h) => {
          if (settled) void h.remove().catch(() => {})
          else errHandle = h
        })

        void PushNotifications.register()
      })

      const endpoint = `fcm:${token}`
      const platformKey = Capacitor.getPlatform() === 'ios' ? 'fcm-ios' : 'fcm-android'
      localStorage.setItem(NATIVE_ENDPOINT_KEY, endpoint)
      return {
        endpoint,
        p256dh: platformKey,
        authKey: platformKey,
      }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Could not register native push notifications.' }
    }
  }

  if (!('PushManager' in window) || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { error: 'This browser cannot show push notifications.' }
  }

  if (!VAPID_PUBLIC_KEY) {
    return { error: 'Notifications need a VAPID public key in the site settings.' }
  }

  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) {
    return { error: 'Service worker is not registered in this browser.' }
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return { error: 'Notifications are blocked for Hearth in the browser settings.' }
  }

  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(VAPID_PUBLIC_KEY),
    })
  }
  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
    return { error: 'The browser did not return a subscription.' }
  }
  return { endpoint: json.endpoint, p256dh: json.keys.p256dh, authKey: json.keys.auth }
}

export async function unsubscribeThisPhone() {
  localStorage.removeItem(NATIVE_ENDPOINT_KEY)
  if (Capacitor.isNativePlatform()) {
    try {
      await PushNotifications.unregister()
    } catch {}
    return
  }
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

export async function sendTestPushNotification(endpoint: string, personName?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const token = session?.access_token
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    const res = await fetch(PUSH_FUNCTION_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        test: true,
        endpoint,
        title: 'Hearth 🧡',
        body: `Push notifications are working${personName ? ` for ${personName}` : ''}!`,
        url: '/#today',
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.ok === false) {
      return { ok: false, error: data.reason || data.error || `HTTP ${res.status}` }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' }
  }
}

function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}
