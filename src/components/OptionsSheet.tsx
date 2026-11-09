import { useEffect, useState } from 'react'
import {
  checkOrRequestCalendarPermission,
  fetchDeviceCalendars,
  getCalendarSettings,
  isNativeCalendarSupported,
  saveCalendarSettings,
  syncDeviceCalendar,
  type CalendarSyncSettings,
  type SyncResult,
} from '../lib/calendarSync.ts'
import { checkPushPermission, sendTestPushNotification, thisPhoneEndpoint } from '../lib/push.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Calendar } from '@ebarooni/capacitor-calendar'
import {
  checkForUpdate,
  downloadAndApplyUpdate,
  getCurrentBundleInfo,
  type UpdateManifest,
  type VersionStatus,
} from '../lib/updater.ts'
import { PersonChips, Sheet } from './bits.tsx'
import { repairHouseholdBot } from '../lib/botRepair.ts'

export function OptionsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useHousehold()
  const data = api.data
  const people = data?.people ?? []
  const household = data?.household

  // Identity & Debriefs
  const [householdName, setHouseholdName] = useState(household?.name ?? 'Our Hearth')
  const [assistantName, setAssistantName] = useState(household?.assistantName ?? 'House Pip')
  const [debriefStyle, setDebriefStyle] = useState<'detailed' | 'brief'>(household?.debriefStyle ?? 'detailed')
  const [includeTomorrow, setIncludeTomorrow] = useState<boolean>(household?.debriefIncludeTomorrow !== false)
  const [showNutrition, setShowNutrition] = useState<boolean>(household?.showNutrition !== false)

  // Bot repair state
  const [repairPasscode, setRepairPasscode] = useState('')
  const [repairBusy, setRepairBusy] = useState(false)
  const [repairError, setRepairError] = useState<string | null>(null)
  const [repairToken, setRepairToken] = useState<string | null>(null)
  const [tokenCopied, setTokenCopied] = useState(false)

  // Push Notifications State
  const [endpoint, setEndpoint] = useState<string | null>(null)
  const [pushPersonId, setPushPersonId] = useState<string | null>(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null)
  const [notificationPerm, setNotificationPerm] = useState<NotificationPermission | 'unsupported'>('default')

  // Calendar Sync State
  const [settings, setSettings] = useState<CalendarSyncSettings>(getCalendarSettings)
  const [calendars, setCalendars] = useState<Calendar[]>([])
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const isNative = isNativeCalendarSupported()

  // OTA Updates State
  const [updateInfo, setUpdateInfo] = useState<VersionStatus | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [updateState, setUpdateState] = useState<'idle' | 'up_to_date' | 'available' | 'native_required' | 'error'>('idle')
  const [pendingManifest, setPendingManifest] = useState<UpdateManifest | null>(null)
  const [updateStatusText, setUpdateStatusText] = useState<string | null>(null)

  // Load state when sheet opens
  useEffect(() => {
    if (!open) return
    const current = getCalendarSettings()
    setSettings(current)
    setSyncMessage(null)
    setPushStatusMsg(null)

    void getCurrentBundleInfo().then(setUpdateInfo)

    if (household) {
      setHouseholdName(household.name)
      setAssistantName(household.assistantName ?? 'House Pip')
      setDebriefStyle(household.debriefStyle ?? 'detailed')
      setIncludeTomorrow(household.debriefIncludeTomorrow !== false)
      setShowNutrition(household.showNutrition !== false)
    }

    void checkPushPermission().then(setNotificationPerm)

    void thisPhoneEndpoint().then((ep) => {
      setEndpoint(ep)
      void checkPushPermission().then(setNotificationPerm)
    })

    if (isNative) {
      void fetchDeviceCalendars().then((list) => {
        setCalendars(list)
        setHasPermission(list.length > 0)
      })
    }
  }, [open, isNative, household, data?.pushDevices])

  // Notifications logic
  const pushDevice = data?.pushDevices.find((item) => item.endpoint === endpoint)
  const registeredPerson = people.find((p) => p.id === pushDevice?.personId)
  const chosenPushPersonId = pushPersonId || pushDevice?.personId || people[0]?.id || null
  const selectedPushPerson = people.find((p) => p.id === chosenPushPersonId)

  async function handleEnablePush() {
    if (!chosenPushPersonId) return
    setPushBusy(true)
    setPushStatusMsg(null)
    try {
      const err = await api.enablePush(chosenPushPersonId)
      if (err) {
        setPushStatusMsg(`Could not enable: ${err}`)
      } else {
        const ep = await thisPhoneEndpoint()
        setEndpoint(ep)
        setPushStatusMsg('✓ Notifications enabled on this device!')
        void checkPushPermission().then(setNotificationPerm)
      }
    } finally {
      setPushBusy(false)
    }
  }

  async function handleSendTestPush() {
    if (!endpoint) return
    setPushBusy(true)
    setPushStatusMsg(null)
    try {
      const res = await sendTestPushNotification(endpoint, registeredPerson?.name)
      if (res.ok) {
        setPushStatusMsg('✓ Test notification sent! Check your phone banner.')
      } else {
        setPushStatusMsg(`Test failed: ${res.error}`)
      }
    } finally {
      setPushBusy(false)
    }
  }

  async function handleDisablePush() {
    setPushBusy(true)
    setPushStatusMsg(null)
    try {
      await api.disablePush()
      setEndpoint(null)
      setPushStatusMsg('Notifications turned off for this device.')
    } finally {
      setPushBusy(false)
    }
  }

  // Seamless Calendar Sync logic
  async function handleConnectCalendar() {
    setSyncing(true)
    setSyncMessage(null)
    const granted = await checkOrRequestCalendarPermission()
    setHasPermission(granted)
    if (!granted) {
      setSyncing(false)
      setSyncMessage('Calendar access was not granted in Android settings.')
      return
    }
    const list = await fetchDeviceCalendars()
    setCalendars(list)
    const next: CalendarSyncSettings = {
      ...settings,
      enabled: true,
      preventDuplicates: true,
      autoMatchPerson: true,
      syncOnLaunch: true,
    }
    setSettings(next)
    saveCalendarSettings(next)

    if (data) {
      const result = await syncDeviceCalendar(data, api.saveEvent, next)
      if (result.error) {
        setSyncMessage(`Connected, but sync noted: ${result.error}`)
      } else {
        const parts = [`✓ Connected! Synced ${result.syncedCount} event${result.syncedCount === 1 ? '' : 's'}`]
        if (result.duplicateCount > 0) parts.push(`(${result.duplicateCount} duplicate${result.duplicateCount === 1 ? '' : 's'} skipped)`)
        setSyncMessage(parts.join(' '))
      }
    }
    setSyncing(false)
  }

  async function handleDisconnectCalendar() {
    updateSettings({ enabled: false })
    setSyncMessage('Calendar sync disconnected.')
  }

  function updateSettings(patch: Partial<CalendarSyncSettings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveCalendarSettings(next)
  }

  async function handleSyncNow() {
    if (!data) return
    setSyncing(true)
    setSyncMessage(null)
    const result: SyncResult = await syncDeviceCalendar(data, api.saveEvent, settings)
    setSyncing(false)
    if (result.error) {
      setSyncMessage(`Error: ${result.error}`)
    } else if (result.syncedCount === 0 && result.duplicateCount === 0) {
      setSyncMessage('Up to date. No new calendar events found.')
    } else {
      const parts: string[] = []
      if (result.syncedCount > 0) parts.push(`✓ Synced ${result.syncedCount} new event${result.syncedCount === 1 ? '' : 's'}`)
      if (result.duplicateCount > 0) parts.push(`${result.duplicateCount} duplicate${result.duplicateCount === 1 ? '' : 's'} skipped`)
      setSyncMessage(parts.join(' · '))
    }
    setSettings(getCalendarSettings())
  }

  // Update logic
  async function handleCheckUpdate() {
    setCheckingUpdate(true)
    setUpdateStatusText(null)
    const result = await checkForUpdate()
    setCheckingUpdate(false)
    if (result.state === 'up_to_date') {
      setUpdateState('up_to_date')
      setUpdateStatusText(`You're on the latest version (v${result.current}).`)
    } else if (result.state === 'available') {
      setUpdateState('available')
      setPendingManifest(result.manifest)
      setUpdateStatusText(`Update v${result.manifest.version} available! ${result.manifest.releaseNotes ?? ''}`)
    } else if (result.state === 'native_required') {
      setUpdateState('native_required')
      setUpdateStatusText(`Update v${result.manifest.version} requires a new APK install (native version ${result.requiredNative}+).`)
    } else {
      setUpdateState('error')
      setUpdateStatusText(`Update check: ${result.message}`)
    }
  }

  async function handleInstallUpdate() {
    if (!pendingManifest) return
    setUpdating(true)
    setUpdateStatusText('Downloading update bundle...')
    try {
      await downloadAndApplyUpdate(pendingManifest)
      setUpdateStatusText('Update installed! Reloading Hearth...')
    } catch (err) {
      setUpdating(false)
      setUpdateStatusText(`Failed to install update: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  function handleSaveAssistant() {
    api.updateHouseholdSettings({
      name: householdName,
      assistantName,
      debriefStyle,
      debriefIncludeTomorrow: includeTomorrow,
    })
  }

  function handleDebriefStyleChange(style: 'detailed' | 'brief') {
    setDebriefStyle(style)
    api.updateHouseholdSettings({ debriefStyle: style })
  }

  function handleIncludeTomorrowChange(val: boolean) {
    setIncludeTomorrow(val)
    api.updateHouseholdSettings({ debriefIncludeTomorrow: val })
  }

  function handleShowNutritionChange(val: boolean) {
    setShowNutrition(val)
    api.updateHouseholdSettings({ showNutrition: val })
  }

  async function handleRepairBot(e: React.FormEvent) {
    e.preventDefault()
    setRepairBusy(true)
    setRepairError(null)
    setRepairToken(null)
    try {
      const res = await repairHouseholdBot(repairPasscode, household?.id)
      if (!res.ok) {
        setRepairError(res.error)
      } else {
        setRepairToken(res.refreshToken)
        setRepairPasscode('')
      }
    } finally {
      setRepairBusy(false)
    }
  }

  return (
    <Sheet open={open} title="Options & Settings" onClose={onClose}>
      <div className="stack" style={{ gap: '18px' }}>
        
        {/* 1. Push Notifications Section */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h3>Push Notifications</h3>
            <p className="meta">Device alerts for morning debriefs, reminders, and bot messages</p>
          </div>

          {pushDevice ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: '12px', background: '#eaf4ee', border: '1px solid #b7dfca' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.2rem' }}>🔔</span>
                  <div>
                    <strong style={{ color: '#1b4d32' }}>Notifications Active</strong>
                    <p className="meta" style={{ color: '#2f6f62' }}>
                      Alerts sent to this phone for <strong>{registeredPerson?.name ?? 'your family'}</strong>
                    </p>
                  </div>
                </div>
                <button
                  className="text-btn danger"
                  type="button"
                  disabled={pushBusy}
                  onClick={handleDisablePush}
                  style={{ color: '#a85a52', fontSize: '0.85rem' }}
                >
                  {pushBusy ? 'Turning off...' : 'Turn Off'}
                </button>
              </div>

              {registeredPerson && (
                <div className="stack" style={{ gap: '6px', marginTop: '4px' }}>
                  <p className="kicker">Alerts enabled for {registeredPerson.name}:</p>
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={registeredPerson.notify.reminders}
                      onChange={(e) => api.saveNotifyPrefs(registeredPerson.id, { ...registeredPerson.notify, reminders: e.target.checked })}
                    />
                    <span>Reminders when due</span>
                  </label>
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={registeredPerson.notify.notes}
                      onChange={(e) => api.saveNotifyPrefs(registeredPerson.id, { ...registeredPerson.notify, notes: e.target.checked })}
                    />
                    <span>Morning debriefs & conflict warnings</span>
                  </label>
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={registeredPerson.notify.inbox}
                      onChange={(e) => api.saveNotifyPrefs(registeredPerson.id, { ...registeredPerson.notify, inbox: e.target.checked })}
                    />
                    <span>Assistant / Pip replies in inbox</span>
                  </label>
                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={registeredPerson.notify.chores}
                      onChange={(e) => api.saveNotifyPrefs(registeredPerson.id, { ...registeredPerson.notify, chores: e.target.checked })}
                    />
                    <span>Chores assigned to {registeredPerson.name}</span>
                  </label>
                  <button
                    className="btn ghost"
                    type="button"
                    disabled={pushBusy}
                    onClick={handleSendTestPush}
                    style={{ alignSelf: 'flex-start', marginTop: '6px' }}
                  >
                    {pushBusy ? 'Sending...' : '🔔 Send Test Notification'}
                  </button>
                </div>
              )}
            </div>
          ) : notificationPerm === 'denied' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '12px', background: '#fdf2f2', border: '1px solid #f2b8b8' }}>
              <span style={{ fontSize: '1.2rem' }}>🔕</span>
              <div>
                <strong style={{ color: '#8a2b2b' }}>Notifications Blocked</strong>
                <p className="meta" style={{ color: '#683333' }}>
                  Notifications are blocked in your device settings. Allow notifications in Android Settings ➔ Apps ➔ Hearth ➔ Notifications.
                </p>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '12px', background: '#f8f8f8', border: '1px solid var(--line)' }}>
                <span style={{ fontSize: '1.2rem' }}>🔕</span>
                <div style={{ flex: 1 }}>
                  <strong>Notifications Not Enabled</strong>
                  <p className="meta">Receive morning notes, reminders, and bot messages on this phone.</p>
                </div>
              </div>

              <div>
                <p className="kicker" style={{ marginBottom: '6px' }}>Who uses this phone?</p>
                <PersonChips people={people} value={chosenPushPersonId} onChange={setPushPersonId} />
              </div>

              <button
                className="btn"
                type="button"
                disabled={!chosenPushPersonId || pushBusy}
                onClick={handleEnablePush}
                style={{ alignSelf: 'flex-start', minWidth: '170px' }}
              >
                {pushBusy ? 'Requesting Permission...' : `Turn On Alerts${selectedPushPerson ? ` for ${selectedPushPerson.name}` : ''}`}
              </button>
            </div>
          )}

          {pushStatusMsg && (
            <p className="hint" style={{ fontWeight: 'bold', color: pushStatusMsg.startsWith('Could not') ? '#a85a52' : '#2f6f62' }}>
              {pushStatusMsg}
            </p>
          )}
        </section>

        {/* 2. Device Calendar Sync Section */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <h3>Device Calendar Sync</h3>
            <p className="meta">Seamlessly import upcoming events from Google & phone calendars</p>
          </div>

          {!isNative ? (
            <p className="hint" style={{ fontSize: '0.85rem' }}>
              ℹ️ Direct device calendar sync is available in the installed native Android app.
            </p>
          ) : settings.enabled && hasPermission ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: '12px', background: '#eaf4ee', border: '1px solid #b7dfca' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.2rem' }}>📅</span>
                  <div>
                    <strong style={{ color: '#1b4d32' }}>Calendars Connected</strong>
                    <p className="meta" style={{ color: '#2f6f62' }}>
                      Reading{' '}
                      {settings.selectedCalendarIds.length > 0
                        ? `${settings.selectedCalendarIds.length} ${settings.selectedCalendarIds.length === 1 ? 'calendar' : 'calendars'}${calendars.length > 0 ? ` (of ${calendars.length})` : ''}`
                        : calendars.length > 0
                          ? `all ${calendars.length} calendars`
                          : 'device calendars'}{' '}
                      · Read-only
                    </p>
                  </div>
                </div>
                <button
                  className="text-btn"
                  type="button"
                  onClick={handleDisconnectCalendar}
                  style={{ color: '#777', fontSize: '0.85rem' }}
                >
                  Disconnect
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  className="btn"
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncNow}
                  style={{ minWidth: '130px' }}
                >
                  {syncing ? 'Syncing...' : 'Sync Now'}
                </button>
                {settings.lastSyncAt && (
                  <span className="meta" style={{ fontSize: '0.82rem' }}>
                    Last synced: {new Date(settings.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>

              {syncMessage && (
                <p className="hint" style={{ fontWeight: 'bold', color: syncMessage.startsWith('Error') ? '#a85a52' : '#2f6f62' }}>
                  {syncMessage}
                </p>
              )}

              {/* Optional Collapsible for Advanced Tweaks */}
              <details style={{ fontSize: '0.85rem', color: '#666', marginTop: '4px' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Customize calendar options & avatars</summary>
                <div className="stack" style={{ gap: '10px', marginTop: '8px', paddingLeft: '8px' }}>
                  {calendars.length > 0 && (
                    <div>
                      <p className="kicker" style={{ marginBottom: '6px' }}>Filter Calendars</p>
                      <div className="chips" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        <button
                          type="button"
                          className="chip"
                          aria-pressed={settings.selectedCalendarIds.length === 0}
                          onClick={() => updateSettings({ selectedCalendarIds: [] })}
                        >
                          All ({calendars.length})
                        </button>
                        {calendars.map((cal) => {
                          const isSelected = settings.selectedCalendarIds.includes(cal.id)
                          return (
                            <button
                              key={cal.id}
                              type="button"
                              className="chip"
                              aria-pressed={isSelected}
                              onClick={() => {
                                const next = isSelected
                                  ? settings.selectedCalendarIds.filter((id) => id !== cal.id)
                                  : [...settings.selectedCalendarIds, cal.id]
                                updateSettings({ selectedCalendarIds: next })
                              }}
                            >
                              <span
                                style={{
                                  width: '8px',
                                  height: '8px',
                                  borderRadius: '50%',
                                  backgroundColor: cal.color ?? '#e07a4c',
                                  display: 'inline-block',
                                }}
                              />
                              {cal.title || cal.accountName || 'Calendar'}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={settings.autoMatchPerson}
                      onChange={(e) => updateSettings({ autoMatchPerson: e.target.checked })}
                    />
                    <span>Auto-assign avatar by matching family names</span>
                  </label>

                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={settings.preventDuplicates}
                      onChange={(e) => updateSettings({ preventDuplicates: e.target.checked })}
                    />
                    <span>Prevent duplicate events</span>
                  </label>

                  <label className="checkline">
                    <input
                      type="checkbox"
                      checked={settings.syncOnLaunch}
                      onChange={(e) => updateSettings({ syncOnLaunch: e.target.checked })}
                    />
                    <span>Auto-sync when app opens</span>
                  </label>
                </div>
              </details>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 14px', borderRadius: '12px', background: '#f8f8f8', border: '1px solid var(--line)' }}>
                <span style={{ fontSize: '1.4rem' }}>📅</span>
                <div style={{ flex: 1 }}>
                  <strong>Connect Google & Phone Calendars</strong>
                  <p className="meta" style={{ marginTop: '2px' }}>
                    Hearth will read your upcoming events and copy them into your family schedule. It never edits or writes to your device calendars.
                  </p>
                </div>
              </div>

              <button
                className="btn"
                type="button"
                disabled={syncing}
                onClick={handleConnectCalendar}
                style={{ alignSelf: 'flex-start', minWidth: '190px' }}
              >
                {syncing ? 'Requesting Permission...' : 'Connect & Sync Calendars'}
              </button>

              {syncMessage && (
                <p className="hint" style={{ fontWeight: 'bold', color: syncMessage.startsWith('Error') ? '#a85a52' : '#2f6f62' }}>
                  {syncMessage}
                </p>
              )}
            </div>
          )}
        </section>

        {/* 3. Household & Bot Identity Section */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div>
            <h3>Household & Bot Identity</h3>
            <p className="meta">Configure your home and AI assistant's name</p>
          </div>
          <label>
            <span className="kicker" style={{ display: 'block', marginBottom: '4px' }}>Hearth Name</span>
            <input
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              onBlur={handleSaveAssistant}
              placeholder="Our Hearth"
            />
          </label>
          <label>
            <span className="kicker" style={{ display: 'block', marginBottom: '4px' }}>Assistant Name</span>
            <input
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              onBlur={handleSaveAssistant}
              placeholder="House Pip"
            />
          </label>
          <p className="hint" style={{ fontSize: '0.82rem' }}>
            Your Grok Bot / assistant signs morning debriefs and recipe cards with this name.
          </p>

          <div
            style={{
              marginTop: '10px',
              padding: '12px',
              borderRadius: '8px',
              background: 'var(--card-subtle, rgba(0,0,0,0.03))',
              border: '1px solid var(--line, #eee)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div>
              <strong style={{ fontSize: '0.9rem' }}>Reconnect household assistant</strong>
              <p className="meta" style={{ margin: '2px 0 0' }}>
                Lost connection or invalidated refresh token? Re-pair your Grok Bot with the hearth passcode.
              </p>
            </div>
            {!repairToken ? (
              <form
                onSubmit={handleRepairBot}
                style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
              >
                <label>
                  <span className="kicker" style={{ display: 'block', marginBottom: '4px' }}>Household Passcode</span>
                  <input
                    type="password"
                    value={repairPasscode}
                    onChange={(e) => setRepairPasscode(e.target.value)}
                    placeholder="Enter hearth passcode"
                    autoComplete="off"
                  />
                </label>
                {repairError && <p className="error" style={{ margin: 0, fontSize: '0.85rem' }}>{repairError}</p>}
                <button
                  className="btn secondary"
                  type="submit"
                  disabled={repairBusy || repairPasscode.trim().length < 8}
                  style={{ alignSelf: 'flex-start' }}
                >
                  {repairBusy ? 'Reconnecting...' : 'Reconnect assistant'}
                </button>
              </form>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <p style={{ margin: 0, color: 'var(--success, #2e7d32)', fontWeight: 600, fontSize: '0.9rem' }}>
                  ✓ Assistant reconnected!
                </p>
                <p className="hint" style={{ margin: 0, fontSize: '0.82rem' }}>
                  Put this token straight into {household?.assistantName || 'your assistant'}'s secret store. It is shown once. Never paste it into chat or logs.
                </p>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    readOnly
                    value={repairToken}
                    style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                  />
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(repairToken)
                      setTokenCopied(true)
                      setTimeout(() => setTokenCopied(false), 2000)
                    }}
                    style={{ flex: 'none', padding: '6px 14px' }}
                  >
                    {tokenCopied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                <button
                  className="text-btn"
                  type="button"
                  onClick={() => {
                    setRepairToken(null)
                    setRepairPasscode('')
                  }}
                  style={{ alignSelf: 'flex-start', fontSize: '0.82rem' }}
                >
                  Done (clear token from screen)
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 4. Morning Debriefs Section */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div>
            <h3>Morning Debriefs</h3>
            <p className="meta">Preferences for your household's daily morning briefing</p>
          </div>
          <div>
            <p className="kicker" style={{ marginBottom: '6px' }}>Debrief Style</p>
            <div className="chips" role="group" aria-label="Debrief style">
              <button
                type="button"
                className="chip"
                aria-pressed={debriefStyle === 'detailed'}
                onClick={() => handleDebriefStyleChange('detailed')}
              >
                Detailed (full breakdown & tips)
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={debriefStyle === 'brief'}
                onClick={() => handleDebriefStyleChange('brief')}
              >
                Brief (quick glance)
              </button>
            </div>
          </div>
          <label className="checkline">
            <input
              type="checkbox"
              checked={includeTomorrow}
              onChange={(e) => handleIncludeTomorrowChange(e.target.checked)}
            />
            <span>Include tomorrow's heads-up in debrief</span>
          </label>
        </section>

        {/* 5. Family Recipe Sharing Section */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <h3>Family Recipe Sharing</h3>
            <p className="meta">
              {data?.recipes.filter((r) => r.isShared).length ?? 0} recipe{(data?.recipes.filter((r) => r.isShared).length ?? 0) === 1 ? '' : 's'} shared with family hearths
            </p>
          </div>
          <p className="hint" style={{ fontSize: '0.85rem' }}>
            Share recipes across family hearths! Tap <strong>"🌐 Share with family"</strong> right on any recipe card, or tap <strong>"Shared Recipes"</strong> in the recipe book to copy recipes from other hearths into yours.
          </p>
          <label className="checkline" style={{ marginTop: '6px' }}>
            <input
              type="checkbox"
              checked={showNutrition}
              onChange={(e) => handleShowNutritionChange(e.target.checked)}
            />
            <span>Show per-serving nutrition on recipe cards</span>
          </label>
        </section>

        {/* 6. Over-The-Air (OTA) Updates Section */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div>
            <h3>Over-The-Air (OTA) Updates</h3>
            <p className="meta">Receive immediate UI and feature updates without downloading an APK</p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '0.85rem' }}>
            <span className="meta">
              Current Bundle: <strong>v{updateInfo?.bundleVersion ?? '1.0.5'}</strong> · Native Engine: <strong>v{updateInfo?.nativeVersion ?? '1.0.5'}</strong>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
            {updateState === 'available' && pendingManifest ? (
              <button
                className="btn"
                type="button"
                disabled={updating}
                onClick={handleInstallUpdate}
                style={{ backgroundColor: '#2f6f62' }}
              >
                {updating ? 'Downloading update...' : `Install Update v${pendingManifest.version}`}
              </button>
            ) : (
              <button
                className="btn"
                type="button"
                disabled={checkingUpdate || updating}
                onClick={handleCheckUpdate}
              >
                {checkingUpdate ? 'Checking for updates...' : 'Check for Updates'}
              </button>
            )}
          </div>

          {updateStatusText && (
            <p className="hint" style={{ fontWeight: 'bold', color: updateStatusText.startsWith('Error') || updateState === 'error' ? '#a85a52' : '#2f6f62' }}>
              {updateStatusText}
            </p>
          )}

          <p className="hint" style={{ fontSize: '0.82rem', marginTop: '2px' }}>
            ℹ️ Over-the-air updates instantly update recipes, debriefs, styles, and household screens. Any future additions requiring new Android hardware permissions or native plugins will notify you when a fresh APK is needed.
          </p>
        </section>

        {/* 7. Household Info & Passcode */}
        <section className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h3>About Hearth</h3>
          <p className="meta">
            Household: <strong>{data?.household.name ?? 'Our Hearth'}</strong> · {api.mode === 'local' ? 'On this phone' : 'Synced with Cloud'}
          </p>
          <p className="meta" style={{ fontSize: '0.82rem' }}>
            Household ID: <code>{data?.household.id}</code>
          </p>
        </section>

        <div className="row-actions">
          <button className="btn" type="button" onClick={onClose}>Done</button>
        </div>
      </div>
    </Sheet>
  )
}
