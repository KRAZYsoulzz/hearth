import { Capacitor } from '@capacitor/core'
import { CapacitorUpdater } from '@capgo/capacitor-updater'

declare const __APP_VERSION__: string | undefined

const BAKED_VERSION = typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '1.4.4'

export const NATIVE_VERSION = BAKED_VERSION
export const DEFAULT_BUNDLE_VERSION = BAKED_VERSION
export const DEFAULT_MANIFEST_URL = 'https://esptevwgjgfvwdxwesgs.supabase.co/storage/v1/object/public/app-updates/version.json'

/** iOS App Store builds update via the App Store (Guideline 2.5.2), not in-app OTA bundles. */
export function isOtaSupportedPlatform(): boolean {
  return Capacitor.getPlatform() !== 'ios'
}

export type UpdateManifest = {
  version: string
  bundleUrl: string
  checksum?: string
  releaseNotes?: string
  minNativeVersion?: string
  releasedAt?: string
}

export type VersionStatus = {
  isNative: boolean
  nativeVersion: string
  bundleVersion: string
  bundleId?: string
}

export type CheckResult =
  | { state: 'up_to_date'; current: string }
  | { state: 'available'; current: string; manifest: UpdateManifest }
  | { state: 'native_required'; current: string; requiredNative: string; manifest: UpdateManifest }
  | { state: 'error'; message: string }

export function isNewerVersion(remote: string, local: string): boolean {
  if (!remote || !local || remote === local) return false
  const rParts = remote.replace(/^v/, '').split('.').map((p) => parseInt(p, 10) || 0)
  const lParts = local.replace(/^v/, '').split('.').map((p) => parseInt(p, 10) || 0)
  const len = Math.max(rParts.length, lParts.length)
  for (let i = 0; i < len; i++) {
    const r = rParts[i] ?? 0
    const l = lParts[i] ?? 0
    if (r > l) return true
    if (r < l) return false
  }
  return false
}

export async function notifyReady(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  // Unregister any PWA service workers inside the native mobile WebView so they never intercept
  // OTA bundle assets or serve a stale precached index.html.
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      for (const reg of regs) {
        await reg.unregister()
      }
      if ('caches' in window) {
        const keys = await caches.keys()
        for (const key of keys) {
          await caches.delete(key)
        }
      }
    } catch {}
  }
  try {
    await CapacitorUpdater.notifyAppReady()
  } catch (err) {
    console.warn('CapacitorUpdater.notifyAppReady failed:', err)
  }
}

export async function getCurrentBundleInfo(): Promise<VersionStatus> {
  const isNative = Capacitor.isNativePlatform()
  if (!isNative) {
    return {
      isNative: false,
      nativeVersion: 'Web / PWA',
      bundleVersion: DEFAULT_BUNDLE_VERSION,
    }
  }
  try {
    const res = await CapacitorUpdater.current()
    const bundleVersion = res.bundle?.version || DEFAULT_BUNDLE_VERSION
    const bundleId = res.bundle?.id
    return {
      isNative: true,
      nativeVersion: NATIVE_VERSION,
      bundleVersion,
      bundleId,
    }
  } catch {
    return {
      isNative: true,
      nativeVersion: NATIVE_VERSION,
      bundleVersion: DEFAULT_BUNDLE_VERSION,
    }
  }
}

export async function checkForUpdate(manifestUrl = DEFAULT_MANIFEST_URL): Promise<CheckResult> {
  try {
    const info = await getCurrentBundleInfo()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const response = await fetch(manifestUrl, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (!response.ok) {
      return { state: 'error', message: `Could not reach update server (HTTP ${response.status})` }
    }
    const manifest = (await response.json()) as UpdateManifest
    if (!manifest.version || !manifest.bundleUrl) {
      return { state: 'error', message: 'Update manifest file is invalid.' }
    }
    if (manifest.minNativeVersion && isNewerVersion(manifest.minNativeVersion, info.nativeVersion)) {
      return {
        state: 'native_required',
        current: info.bundleVersion,
        requiredNative: manifest.minNativeVersion,
        manifest,
      }
    }
    if (isNewerVersion(manifest.version, info.bundleVersion)) {
      return { state: 'available', current: info.bundleVersion, manifest }
    }
    return { state: 'up_to_date', current: info.bundleVersion }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { state: 'error', message: msg.includes('abort') ? 'Connection timed out' : msg }
  }
}

export async function downloadAndApplyUpdate(manifest: UpdateManifest): Promise<void> {
  if (!Capacitor.isNativePlatform() || !isOtaSupportedPlatform()) {
    throw new Error('Updates for this platform are delivered through the app store.')
  }
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      for (const reg of regs) {
        await reg.unregister()
      }
      if ('caches' in window) {
        const keys = await caches.keys()
        for (const key of keys) {
          await caches.delete(key)
        }
      }
    } catch {}
  }
  const bundle = await CapacitorUpdater.download({
    url: `${manifest.bundleUrl}${manifest.bundleUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(manifest.version)}`,
    version: manifest.version,
    checksum: manifest.checksum || '',
  })
  await CapacitorUpdater.set({ id: bundle.id })
}

export async function rollbackToBuiltin(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await CapacitorUpdater.reset()
  await CapacitorUpdater.reload()
}
