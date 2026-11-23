import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error .mjs lives in netlify/
import { sendDevicePush, sendFcmMessage } from '../../netlify/functions/notify.mjs'

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => true),
  getPlatform: vi.fn(() => 'ios'),
  createChannel: vi.fn(async () => {}),
  addListener: vi.fn(),
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  register: vi.fn(async () => {}),
  unregister: vi.fn(async () => {}),
  requestFullCalendarAccess: vi.fn(async () => ({ result: 'granted' })),
  requestReadOnlyCalendarAccess: vi.fn(async () => ({ result: 'granted' })),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mocks.isNativePlatform,
    getPlatform: mocks.getPlatform,
  },
}))

vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    createChannel: mocks.createChannel,
    addListener: mocks.addListener,
    checkPermissions: mocks.checkPermissions,
    requestPermissions: mocks.requestPermissions,
    register: mocks.register,
    unregister: mocks.unregister,
  },
}))

vi.mock('@ebarooni/capacitor-calendar', () => ({
  CapacitorCalendar: {
    requestFullCalendarAccess: mocks.requestFullCalendarAccess,
    requestReadOnlyCalendarAccess: mocks.requestReadOnlyCalendarAccess,
  },
}))

vi.mock('./supabase.ts', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: null } })) },
  },
}))

describe('FCM v1 iOS + Android payload', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sendFcmMessage sends both android and apns blocks', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ name: 'ok' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await sendFcmMessage(
      null,
      { accessToken: 'tok-123', projectId: 'hearth-e2913' },
      'dev-1',
      'ios-fcm-token',
      { title: 'House Pip', body: 'Dinner is planned', url: '/#inbox/9', messageId: 9 },
    )

    expect(result).toBe('sent')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/hearth-e2913/messages:send')

    const parsed = JSON.parse(String(init.body))
    expect(parsed.message.token).toBe('ios-fcm-token')
    expect(parsed.message.data).toMatchObject({ url: '/#inbox/9', messageId: '9' })
    expect(parsed.message.android).toEqual({
      priority: 'HIGH',
      notification: {
        channel_id: 'hearth_default',
        sound: 'default',
        default_vibrate_timings: true,
      },
    })
    expect(parsed.message.apns).toEqual({
      headers: { 'apns-priority': '10' },
      payload: {
        aps: {
          sound: 'default',
          'mutable-content': 1,
        },
      },
    })
  })

  it('sendDevicePush delivers identically for fcm-ios and fcm-android subscriptions', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ name: 'ok' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const fcmAuth = { accessToken: 'tok-123', projectId: 'hearth-e2913' }
    const iosStatus = await sendDevicePush(
      null,
      fcmAuth,
      false,
      { id: 'd-ios', endpoint: 'fcm:ios-tok', p256dh: 'fcm-ios', auth_key: 'fcm-ios' },
      { title: 'Hearth', body: 'Hi iOS', url: '/#today' },
    )
    const androidStatus = await sendDevicePush(
      null,
      fcmAuth,
      false,
      { id: 'd-and', endpoint: 'fcm:and-tok', p256dh: 'fcm-android', auth_key: 'fcm-android' },
      { title: 'Hearth', body: 'Hi Android', url: '/#today' },
    )

    expect(iosStatus).toBe('sent')
    expect(androidStatus).toBe('sent')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('iOS & Android push client behavior', () => {
  const storage = new Map<string, string>()

  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    storage.clear()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, val: string) => {
        storage.set(key, val)
      },
      removeItem: (key: string) => {
        storage.delete(key)
      },
    })
    mocks.isNativePlatform.mockReturnValue(true)
    mocks.createChannel.mockResolvedValue(undefined)
    mocks.register.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('skips createChannel on iOS and navigates on push tap', async () => {
    mocks.getPlatform.mockReturnValue('ios')
    let actionCb: ((n: { notification: { data?: Record<string, unknown> } }) => void) | undefined
    mocks.addListener.mockImplementation(async (event: string, cb: (payload: unknown) => void) => {
      if (event === 'pushNotificationActionPerformed') {
        actionCb = cb as typeof actionCb
      }
      return { remove: vi.fn(async () => {}) }
    })

    const { setupNativePushListeners } = await import('./push.ts')
    const onNavigate = vi.fn()
    setupNativePushListeners(onNavigate)

    expect(mocks.createChannel).not.toHaveBeenCalled()
    expect(actionCb).toBeDefined()
    actionCb?.({ notification: { data: { url: '/#inbox/42' } } })
    expect(onNavigate).toHaveBeenCalledWith('inbox/42')
  })

  it('calls createChannel on Android in setupNativePushListeners', async () => {
    mocks.getPlatform.mockReturnValue('android')
    mocks.addListener.mockResolvedValue({ remove: vi.fn(async () => {}) })

    const { setupNativePushListeners } = await import('./push.ts')
    setupNativePushListeners()

    expect(mocks.createChannel).toHaveBeenCalledTimes(1)
  })

  it('returns iPhone Settings copy when permission is denied on iOS', async () => {
    mocks.getPlatform.mockReturnValue('ios')
    mocks.checkPermissions.mockResolvedValue({ receive: 'denied' })

    const { subscribeThisPhone } = await import('./push.ts')
    const result = await subscribeThisPhone()

    expect('error' in result).toBe(true)
    if ('error' in result) {
      expect(result.error).toContain('Settings -> Hearth -> Notifications')
      expect(result.error).not.toContain('Android')
    }
    expect(mocks.createChannel).not.toHaveBeenCalled()
  })

  it('returns Android Settings copy when permission is denied on Android', async () => {
    mocks.getPlatform.mockReturnValue('android')
    mocks.checkPermissions.mockResolvedValue({ receive: 'denied' })

    const { subscribeThisPhone } = await import('./push.ts')
    const result = await subscribeThisPhone()

    expect('error' in result).toBe(true)
    if ('error' in result) {
      expect(result.error).toContain('Android Settings')
    }
  })

  it('stores fcm-ios placeholder keys and skips createChannel on iOS subscribe', async () => {
    mocks.getPlatform.mockReturnValue('ios')
    mocks.checkPermissions.mockResolvedValue({ receive: 'granted' })
    mocks.addListener.mockImplementation(async (event: string, cb: (payload: unknown) => void) => {
      if (event === 'registration') {
        queueMicrotask(() => cb({ value: 'fcm-token-ios-abc' }))
      }
      return { remove: vi.fn(async () => {}) }
    })

    const { subscribeThisPhone } = await import('./push.ts')
    const result = await subscribeThisPhone()

    expect(mocks.createChannel).not.toHaveBeenCalled()
    expect(result).toEqual({
      endpoint: 'fcm:fcm-token-ios-abc',
      p256dh: 'fcm-ios',
      authKey: 'fcm-ios',
    })
  })

  it('stores fcm-android placeholder keys and calls createChannel on Android subscribe', async () => {
    mocks.getPlatform.mockReturnValue('android')
    mocks.checkPermissions.mockResolvedValue({ receive: 'granted' })
    mocks.addListener.mockImplementation(async (event: string, cb: (payload: unknown) => void) => {
      if (event === 'registration') {
        queueMicrotask(() => cb({ value: 'fcm-token-and-xyz' }))
      }
      return { remove: vi.fn(async () => {}) }
    })

    const { subscribeThisPhone } = await import('./push.ts')
    const result = await subscribeThisPhone()

    expect(mocks.createChannel).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      endpoint: 'fcm:fcm-token-and-xyz',
      p256dh: 'fcm-android',
      authKey: 'fcm-android',
    })
  })

  it('uses requestFullCalendarAccess on iOS and requestReadOnlyCalendarAccess on Android', async () => {
    const { checkOrRequestCalendarPermission } = await import('./calendarSync.ts')

    mocks.getPlatform.mockReturnValue('ios')
    expect(await checkOrRequestCalendarPermission()).toBe(true)
    expect(mocks.requestFullCalendarAccess).toHaveBeenCalledTimes(1)
    expect(mocks.requestReadOnlyCalendarAccess).not.toHaveBeenCalled()

    mocks.getPlatform.mockReturnValue('android')
    expect(await checkOrRequestCalendarPermission()).toBe(true)
    expect(mocks.requestReadOnlyCalendarAccess).toHaveBeenCalledTimes(1)
  })
})
