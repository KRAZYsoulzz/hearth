import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { checkForUpdate, downloadAndApplyUpdate, isOtaSupportedPlatform } from './updater.ts'

const ATTEMPT_KEY = 'hearth.autoUpdate.attempt'
const DEBOUNCE_MS = 60_000
const RETRY_SAME_VERSION_MS = 6 * 60 * 60 * 1000

type Attempt = { version: string; at: number }

/** Pure gate: should we try to install `version` now? Prevents reload loops. */
export function shouldAttempt(version: string, last: Attempt | null, now: number): boolean {
  if (!last) return true
  if (last.version !== version) return true
  return now - last.at > RETRY_SAME_VERSION_MS
}

function readAttempt(): Attempt | null {
  try {
    const raw = localStorage.getItem(ATTEMPT_KEY)
    return raw ? (JSON.parse(raw) as Attempt) : null
  } catch {
    return null
  }
}

let lastRun = 0
let running = false

function toast(text: string): () => void {
  const el = document.createElement('div')
  el.textContent = text
  el.setAttribute('role', 'status')
  el.style.cssText =
    'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);transform:translateX(-50%);z-index:9999;' +
    'background:rgba(40,30,25,.92);color:#fff;padding:8px 14px;border-radius:999px;font:600 14px system-ui,sans-serif;pointer-events:none'
  document.body.appendChild(el)
  return () => el.remove()
}

export async function runAutoUpdate(now = Date.now()): Promise<void> {
  if (!Capacitor.isNativePlatform() || !isOtaSupportedPlatform() || running) return
  if (now - lastRun < DEBOUNCE_MS) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  lastRun = now
  running = true
  let hide: (() => void) | null = null
  try {
    const result = await checkForUpdate()
    if (result.state !== 'available') return
    const version = result.manifest.version
    if (!shouldAttempt(version, readAttempt(), now)) return
    localStorage.setItem(ATTEMPT_KEY, JSON.stringify({ version, at: now }))
    hide = toast('Updating Hearth…')
    await downloadAndApplyUpdate(result.manifest) // set() reloads into the new bundle
  } catch {
    // silent: offline or server hiccup; manual button in Settings still works
  } finally {
    hide?.()
    running = false
  }
}

let started = false
export function startAutoUpdate(): void {
  if (started || !Capacitor.isNativePlatform() || !isOtaSupportedPlatform()) return
  started = true
  setTimeout(() => void runAutoUpdate(), 3000)
  void CapApp.addListener('appStateChange', (state) => {
    if (state.isActive) void runAutoUpdate()
  })
}
