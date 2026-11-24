import { describe, it, expect, vi, afterEach } from 'vitest'
import { Capacitor } from '@capacitor/core'
import { shouldAttempt } from './autoUpdate.ts'
import { isOtaSupportedPlatform } from './updater.ts'

describe('shouldAttempt', () => {
  it('tries when never attempted', () => expect(shouldAttempt('1.3.0', null, 0)).toBe(true))
  it('tries a different version', () => expect(shouldAttempt('1.3.1', { version: '1.3.0', at: 0 }, 1000)).toBe(true))
  it('does not loop on the same version', () => expect(shouldAttempt('1.3.0', { version: '1.3.0', at: 0 }, 60_000)).toBe(false))
  it('retries the same version after 6h', () => expect(shouldAttempt('1.3.0', { version: '1.3.0', at: 0 }, 6 * 3600_000 + 1)).toBe(true))
})

describe('isOtaSupportedPlatform', () => {
  afterEach(() => vi.restoreAllMocks())

  it('disables in-app OTA on iOS (App Review Guideline 2.5.2) and keeps it on Android/web', () => {
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios')
    expect(isOtaSupportedPlatform()).toBe(false)

    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android')
    expect(isOtaSupportedPlatform()).toBe(true)

    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('web')
    expect(isOtaSupportedPlatform()).toBe(true)
  })
})
