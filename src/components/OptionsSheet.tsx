import { useEffect, useState, type ReactNode } from 'react'
import { Capacitor } from '@capacitor/core'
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
import { checkPushPermission, getBlockedNotificationMessage, sendTestPushNotification, thisPhoneEndpoint } from '../lib/push.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Calendar } from '@ebarooni/capacitor-calendar'
import {
  checkForUpdate,
  downloadAndApplyUpdate,
  getCurrentBundleInfo,
  isOtaSupportedPlatform,
  type UpdateManifest,
  type VersionStatus,
} from '../lib/updater.ts'
import { ChevronIcon, PersonChips, Sheet } from './bits.tsx'
import { ExperienceGrid } from './ExperiencePicker.tsx'
import { HearthGlassLens } from './HearthGlass.tsx'
import { repairHouseholdBot } from '../lib/botRepair.ts'
import { buildBotSetupGuide } from '../lib/botPrompt.ts'
import { COMMON_TIMEZONES, resolveTimeZone } from '../dates.ts'
import { searchLocations, type GeoPlace } from '../lib/geocode.ts'
import { getThemePref, setThemePref, type ThemePref } from '../lib/theme.ts'
import { isFoodProfileComplete } from '../lib/foodProfiles.ts'
import { GroceryCartSheet } from './GroceryCartSheet.tsx'
import { MealOnboardingSheet } from './MealOnboardingSheet.tsx'

export function OptionsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useHousehold()
  const data = api.data
  const people = data?.people ?? []
  const household = data?.household

  // Identity & Debriefs
  const [householdName, setHouseholdName] = useState(household?.name ?? 'Our Hearth')
  const [assistantName, setAssistantName] = useState(household?.assistantName ?? 'House Pip')
  const [builtInAssistant, setBuiltInAssistant] = useState<boolean>(household?.builtInAssistant !== false)
  const [assistantMemory, setAssistantMemory] = useState<string>(household?.assistantMemory ?? '')
  const [mealOnboardOpen, setMealOnboardOpen] = useState(false)
  const [cartSheetOpen, setCartSheetOpen] = useState(false)
  const [honeyDoLabel, setHoneyDoLabel] = useState(household?.honeyDoLabel ?? 'Honey-Do List')
  const [debriefStyle, setDebriefStyle] = useState<'detailed' | 'brief'>(household?.debriefStyle ?? 'detailed')
  const [includeTomorrow, setIncludeTomorrow] = useState<boolean>(household?.debriefIncludeTomorrow !== false)
  const [showNutrition, setShowNutrition] = useState<boolean>(household?.showNutrition !== false)

  // Weather location & timezone state
  const [locationQuery, setLocationQuery] = useState('')
  const [locationSearching, setLocationSearching] = useState(false)
  const [locationResults, setLocationResults] = useState<GeoPlace[]>([])
  const [locationError, setLocationError] = useState<string | null>(null)
  const [locationMessage, setLocationMessage] = useState<string | null>(null)

  // Switch / leave / delete hearth state
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteTyped, setDeleteTyped] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const otaSupported = isOtaSupportedPlatform() && Capacitor.getPlatform() !== 'ios'

  // Bot repair & setup guide state
  const [repairPasscode, setRepairPasscode] = useState('')
  const [repairBusy, setRepairBusy] = useState(false)
  const [repairError, setRepairError] = useState<string | null>(null)
  const [repairToken, setRepairToken] = useState<string | null>(null)
  const [tokenCopied, setTokenCopied] = useState(false)
  const [guideCopied, setGuideCopied] = useState(false)
  const [guidePreviewOpen, setGuidePreviewOpen] = useState(false)

  // Family scene banner upload state
  const [bannerBusy, setBannerBusy] = useState(false)
  const [bannerError, setBannerError] = useState<string | null>(null)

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

  // Collapsible Settings Accordion state & Theme preference
  const [openGroup, setOpenGroup] = useState<'phone' | 'household' | 'briefings' | 'app' | null>('phone')
  const [themePref, setThemePrefState] = useState<ThemePref>(() => getThemePref())

  function handleThemeChange(next: ThemePref) {
    setThemePrefState(next)
    setThemePref(next)
  }

  // Load state when sheet opens
  useEffect(() => {
    if (!open) return
    const current = getCalendarSettings()
    setSettings(current)
    setSyncMessage(null)
    setPushStatusMsg(null)

    if (otaSupported) void getCurrentBundleInfo().then(setUpdateInfo)

    if (household) {
      setHouseholdName(household.name)
      setAssistantName(household.assistantName ?? 'House Pip')
      setBuiltInAssistant(household.builtInAssistant !== false)
      setAssistantMemory(household.assistantMemory ?? '')
      setHoneyDoLabel(household.honeyDoLabel ?? 'Honey-Do List')
      setDebriefStyle(household.debriefStyle ?? 'detailed')
      setIncludeTomorrow(household.debriefIncludeTomorrow !== false)
      setShowNutrition(household.showNutrition !== false)
    }
    setConfirmLeave(false)
    setConfirmDelete(false)
    setDeleteTyped('')
    setDeleteError(null)
    setLocationResults([])
    setLocationError(null)
    setLocationMessage(null)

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
  }, [open, isNative, otaSupported, household, data?.pushDevices])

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
      setSyncMessage('Calendar access was not granted in device settings.')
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
      setUpdateStatusText(`Update v${result.manifest.version} requires a new app install (native version ${result.requiredNative}+).`)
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
      builtInAssistant,
      assistantMemory,
      honeyDoLabel,
      debriefStyle,
      debriefIncludeTomorrow: includeTomorrow,
    })
  }

  function handleBuiltInAssistantChange(enabled: boolean) {
    setBuiltInAssistant(enabled)
    api.updateHouseholdSettings({ builtInAssistant: enabled })
  }

  async function handleSearchLocation(e: React.FormEvent) {
    e.preventDefault()
    if (locationQuery.trim().length < 2) {
      setLocationError('Type a city name or 5-digit ZIP code.')
      return
    }
    setLocationSearching(true)
    setLocationError(null)
    setLocationMessage(null)
    try {
      const places = await searchLocations(locationQuery)
      setLocationResults(places)
      if (places.length === 0) {
        setLocationError('No matching city or ZIP found. Try another spelling.')
      }
    } catch (err: unknown) {
      setLocationError(err instanceof Error ? err.message : 'Could not search right now.')
    } finally {
      setLocationSearching(false)
    }
  }

  function handleSelectPlace(place: GeoPlace) {
    api.updateHouseholdSettings({
      locationName: place.label,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone,
    })
    setLocationQuery('')
    setLocationResults([])
    setLocationError(null)
    setLocationMessage(`Saved ${place.label} (${place.timezone})`)
  }

  function handleClearLocation() {
    api.updateHouseholdSettings({
      locationName: null,
      latitude: null,
      longitude: null,
    })
    setLocationResults([])
    setLocationError(null)
    setLocationMessage('Weather turned off.')
  }

  async function handleLeaveHearth() {
    if (!api.leaveHousehold) return
    setLeaving(true)
    try {
      await api.leaveHousehold()
      onClose()
    } finally {
      setLeaving(false)
      setConfirmLeave(false)
    }
  }

  async function handleDeleteHearth() {
    if (!api.deleteHousehold) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const err = await api.deleteHousehold()
      if (err) {
        setDeleteError(err)
      } else {
        onClose()
      }
    } finally {
      setDeleting(false)
    }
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

  const phoneBadge = pushDevice ? 'Alerts on' : settings.enabled && hasPermission ? 'Cal synced' : 'Setup'
  const householdBadge = household?.locationName || household?.name || 'Custom'
  const briefingsBadge = debriefStyle === 'brief' ? 'Brief' : 'Detailed'
  const appBadge = otaSupported && updateInfo?.bundleVersion
    ? `v${updateInfo.bundleVersion}`
    : api.mode === 'local'
      ? 'Local'
      : 'Synced'

  return (
    <>
    <Sheet open={open} title="Options & Settings" onClose={onClose}>
      <div className="stack settings-stack">

        <SettingsGroup
          title="This Phone"
          subtitle="Theme, alerts & calendar sync"
          badge={phoneBadge}
          badgeTone={pushDevice ? 'good' : 'neutral'}
          open={openGroup === 'phone'}
          onToggle={() => setOpenGroup((cur) => (cur === 'phone' ? null : 'phone'))}
        >
        {/* 0. Appearance Theme Picker */}
        <section className="settings-sub">
          <h3>Appearance</h3>
          <div className="seg" role="radiogroup" data-glass-host aria-label="App theme">
            <HearthGlassLens value={themePref} />
            {([
              { id: 'light', label: '☀️ Light' },
              { id: 'auto', label: 'Auto' },
              { id: 'dark', label: '🌙 Dark' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={themePref === opt.id}
                aria-pressed={themePref === opt.id}
                onClick={() => handleThemeChange(opt.id)}
              >
                {themePref === opt.id && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
                <span className="glass-lens-label">{opt.label}</span>
              </button>
            ))}
          </div>
          <p className="kicker" style={{ marginTop: '6px' }}>App style &amp; layout</p>
          <ExperienceGrid />
        </section>

        {/* 1. Push Notifications Section */}
        <section className="settings-sub settings-sub-divided">
          <h3>Push Notifications</h3>

          {pushDevice ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="settings-status-box is-good">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.2rem' }}>🔔</span>
                  <div>
                    <strong>Notifications Active</strong>
                    <p className="meta">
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
            <div className="settings-status-box is-danger">
              <span style={{ fontSize: '1.2rem' }}>🔕</span>
              <div>
                <strong>Notifications Blocked</strong>
                <p className="meta">
                  {getBlockedNotificationMessage()}
                </p>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="settings-status-box">
                <span style={{ fontSize: '1.2rem' }}>🔕</span>
                <div style={{ flex: 1 }}>
                  <strong>Notifications Not Enabled</strong>
                  <p className="meta">Alerts for notes, reminders, and messages.</p>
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
        <section className="settings-sub settings-sub-divided">
          <h3>Device Calendar Sync</h3>

          {!isNative ? (
            <p className="settings-info-note">
              Available in the installed mobile app.
            </p>
          ) : settings.enabled && hasPermission ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="settings-status-box is-good">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.2rem' }}>📅</span>
                  <div>
                    <strong>Calendars Connected</strong>
                    <p className="meta">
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

        </SettingsGroup>

        <SettingsGroup
          title="Household & Weather"
          subtitle="Name, banner, bot guide & location"
          badge={householdBadge}
          open={openGroup === 'household'}
          onToggle={() => setOpenGroup((cur) => (cur === 'household' ? null : 'household'))}
        >
        {/* 3. Household & Bot Identity Section */}
        <section className="settings-sub">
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
            Your assistant signs morning debriefs, chat replies, and recipe cards with this name.
          </p>

          <div
            style={{
              marginTop: '4px',
              padding: '12px',
              borderRadius: '10px',
              background: 'var(--card-subtle, rgba(0,0,0,0.03))',
              border: '1px solid var(--line, #eee)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <label className="checkline" style={{ alignItems: 'flex-start' }}>
              <input
                type="checkbox"
                checked={builtInAssistant}
                onChange={(e) => handleBuiltInAssistantChange(e.target.checked)}
                style={{ marginTop: '3px' }}
              />
              <span>
                <strong style={{ display: 'block', fontSize: '0.92rem' }}>Built-in Hearth assistant</strong>
                <span className="meta" style={{ fontSize: '0.82rem' }}>
                  On by default. Replies in Messages, reads recipe photos, plans dinners, and adds groceries. Turn this off if you have your own external Grok or Gemini bot connected.
                </span>
              </span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px solid var(--line, #eee)' }}>
              <div>
                <strong style={{ fontSize: '0.88rem', display: 'block' }}>Family Meal Profiles</strong>
                <span className="meta" style={{ fontSize: '0.8rem' }}>
                  {people.filter((p) => isFoodProfileComplete(p.foodProfile)).length} of {people.length} completed
                </span>
              </div>
              <button
                type="button"
                className="btn secondary btn-sm"
                onClick={() => setMealOnboardOpen(true)}
              >
                🍽️ Set up tastes
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px solid var(--line, #eee)' }}>
              <div>
                <strong style={{ fontSize: '0.88rem', display: 'block' }}>Grocery Carts</strong>
                <span className="meta" style={{ fontSize: '0.8rem' }}>
                  Link Kroger Pickup or quick-shop other stores
                </span>
              </div>
              <button
                type="button"
                className="btn secondary btn-sm"
                onClick={() => setCartSheetOpen(true)}
              >
                Kroger &amp; Stores
              </button>
            </div>

            <details style={{ fontSize: '0.84rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Household memory notes</summary>
              <div className="stack" style={{ gap: '6px', marginTop: '8px' }}>
                <textarea
                  rows={4}
                  value={assistantMemory}
                  onChange={(e) => setAssistantMemory(e.target.value)}
                  onBlur={handleSaveAssistant}
                  placeholder="Routines, preferred grocery store, dinner time goals, or house rules for your assistant…"
                  maxLength={8000}
                />
                <span className="meta" style={{ fontSize: '0.78rem' }}>
                  Saves automatically when you leave the box.
                </span>
              </div>
            </details>
          </div>

          <label>
            <span className="kicker" style={{ display: 'block', marginBottom: '4px' }}>Honey-Do List Name</span>
            <input
              value={honeyDoLabel}
              onChange={(e) => setHoneyDoLabel(e.target.value)}
              onBlur={handleSaveAssistant}
              maxLength={40}
              placeholder="Honey-Do List"
            />
          </label>

          <div
            style={{
              marginTop: '6px',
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
              <strong style={{ fontSize: '0.9rem' }}>Family scene banner</strong>
              <p className="meta" style={{ margin: '2px 0 0' }}>
                Upload a header illustration for the top of your hearth, or let your assistant swap it weekly.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <label className="btn secondary" style={{ cursor: bannerBusy ? 'wait' : 'pointer' }}>
                {bannerBusy ? 'Uploading…' : household?.bannerPhotoPath ? 'Replace family banner' : 'Upload family banner'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: 'none' }}
                  disabled={bannerBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file || !api.uploadBannerPhoto) return
                    setBannerError(null)
                    setBannerBusy(true)
                    void api.uploadBannerPhoto(file)
                      .catch((err: unknown) => {
                        setBannerError(err instanceof Error ? err.message : 'Could not upload banner.')
                      })
                      .finally(() => setBannerBusy(false))
                  }}
                />
              </label>
              {household?.bannerPhotoPath && (
                <button
                  className="text-btn"
                  type="button"
                  onClick={() => api.updateHouseholdSettings({ bannerPhotoPath: null })}
                >
                  Remove banner
                </button>
              )}
            </div>
            {bannerError && <p className="error" style={{ margin: 0, fontSize: '0.82rem' }}>{bannerError}</p>}
          </div>

          <div
            style={{
              marginTop: '6px',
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
              <strong style={{ fontSize: '0.9rem' }}>Assistant setup guide</strong>
              <p className="meta" style={{ margin: '2px 0 0' }}>
                Give your Grok Bot complete instructions pre-filled for {household?.name || 'this hearth'} — including inbox, debriefs, recipes, custom avatars, and weekly family banners.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                className="btn secondary"
                type="button"
                disabled={!household?.id}
                onClick={() => {
                  if (!household?.id) return
                  const guide = buildBotSetupGuide({
                    householdId: household.id,
                    householdName: household.name,
                    assistantName: household.assistantName,
                    honeyDoLabel: household.honeyDoLabel,
                    locationName: household.locationName,
                    timezone: household.timezone,
                    people,
                  })
                  void navigator.clipboard.writeText(guide)
                  setGuideCopied(true)
                  setTimeout(() => setGuideCopied(false), 2500)
                }}
              >
                {guideCopied ? '✓ Setup guide copied!' : 'Copy bot setup guide'}
              </button>
              <button
                className="text-btn"
                type="button"
                onClick={() => setGuidePreviewOpen((prev) => !prev)}
              >
                {guidePreviewOpen ? 'Hide preview' : 'Preview guide'}
              </button>
            </div>
            {guidePreviewOpen && household?.id && (
              <textarea
                readOnly
                rows={10}
                value={buildBotSetupGuide({
                  householdId: household.id,
                  householdName: household.name,
                  assistantName: household.assistantName,
                  honeyDoLabel: household.honeyDoLabel,
                  locationName: household.locationName,
                  timezone: household.timezone,
                  people,
                })}
                onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                style={{ fontFamily: 'monospace', fontSize: '0.75rem', width: '100%' }}
              />
            )}
          </div>

          <div
            style={{
              marginTop: '6px',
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
              <strong style={{ fontSize: '0.9rem' }}>Connect / reconnect household assistant</strong>
              <p className="meta" style={{ margin: '2px 0 0' }}>
                Setting up a new Grok Bot or replacing a lost refresh token? Generate a fresh private token using your hearth passcode.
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

        {/* 3b. Weather & Timezone Section */}
        <section className="settings-sub settings-sub-divided">
          <div>
            <h3>Weather &amp; Timezone</h3>
            <p className="meta">
              {household?.locationName && household.latitude != null
                ? `Weather set to ${household.locationName}`
                : 'Set your city or ZIP to show daily weather on Today and in morning debriefs.'}
            </p>
          </div>
          <form onSubmit={handleSearchLocation} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              placeholder="City, State or ZIP (e.g. Austin, TX)"
              aria-label="Search city or ZIP"
              style={{ flex: 1 }}
            />
            <button
              className="btn secondary"
              type="submit"
              disabled={locationSearching || locationQuery.trim().length < 2}
              style={{ flex: 'none' }}
            >
              {locationSearching ? 'Searching…' : 'Search'}
            </button>
          </form>
          {locationResults.length > 0 && (
            <div className="chips" role="group" aria-label="Matching locations">
              {locationResults.map((place) => (
                <button
                  key={`${place.label}-${place.latitude}-${place.longitude}`}
                  type="button"
                  className="chip"
                  onClick={() => handleSelectPlace(place)}
                >
                  📍 {place.label}
                </button>
              ))}
            </div>
          )}
          {household?.locationName && household.latitude != null && (
            <div>
              <button className="text-btn" type="button" onClick={handleClearLocation}>
                Turn off weather
              </button>
            </div>
          )}
          {locationError && <p className="error" style={{ margin: 0, fontSize: '0.84rem' }}>{locationError}</p>}
          {locationMessage && <p className="hint" style={{ margin: 0, fontSize: '0.84rem', color: '#2f6f62' }}>{locationMessage}</p>}

          <label style={{ marginTop: '4px' }}>
            <span className="kicker" style={{ display: 'block', marginBottom: '4px' }}>Household Timezone</span>
            <select
              value={resolveTimeZone(household?.timezone)}
              onChange={(e) => api.updateHouseholdSettings({ timezone: e.target.value })}
              style={{ width: '100%', padding: '8px 10px', borderRadius: '10px' }}
            >
              {!COMMON_TIMEZONES.some((tz) => tz.value === resolveTimeZone(household?.timezone)) && (
                <option value={resolveTimeZone(household?.timezone)}>{resolveTimeZone(household?.timezone)}</option>
              )}
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
            </select>
          </label>
          <p className="hint" style={{ fontSize: '0.82rem', margin: 0 }}>
            Controls when "today" rolls over for chores, meals, reminders, and calendar feeds.
          </p>
        </section>

        </SettingsGroup>

        <SettingsGroup
          title="Briefings & Recipes"
          subtitle="Morning notes, sharing & nutrition"
          badge={briefingsBadge}
          open={openGroup === 'briefings'}
          onToggle={() => setOpenGroup((cur) => (cur === 'briefings' ? null : 'briefings'))}
        >
        {/* 4. Morning Debriefs Section */}
        <section className="settings-sub">
          <h3>Morning Debriefs</h3>
          <div>
            <p className="kicker" style={{ marginBottom: '6px' }}>Style</p>
            <div className="chips" role="group" aria-label="Debrief style">
              <button
                type="button"
                className="chip"
                aria-pressed={debriefStyle === 'detailed'}
                onClick={() => handleDebriefStyleChange('detailed')}
              >
                Detailed
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={debriefStyle === 'brief'}
                onClick={() => handleDebriefStyleChange('brief')}
              >
                Brief
              </button>
            </div>
          </div>
          <label className="checkline">
            <input
              type="checkbox"
              checked={includeTomorrow}
              onChange={(e) => handleIncludeTomorrowChange(e.target.checked)}
            />
            <span>Include tomorrow&apos;s heads-up</span>
          </label>
        </section>

        {/* 5. Family Recipe Sharing Section */}
        <section className="settings-sub settings-sub-divided">
          <div>
            <h3>Recipes</h3>
            <p className="meta">
              {data?.recipes.filter((r) => r.isShared).length ?? 0} shared with family hearths
            </p>
          </div>
          <label className="checkline">
            <input
              type="checkbox"
              checked={showNutrition}
              onChange={(e) => handleShowNutritionChange(e.target.checked)}
            />
            <span>Show per-serving nutrition</span>
          </label>
        </section>

        </SettingsGroup>

        <SettingsGroup
          title="App & Account"
          subtitle={otaSupported ? 'Updates, about & switch hearth' : 'About, support & switch hearth'}
          badge={appBadge}
          open={openGroup === 'app'}
          onToggle={() => setOpenGroup((cur) => (cur === 'app' ? null : 'app'))}
        >
        {/* 6. Over-The-Air (OTA) Updates Section (hidden on iOS per App Review Guideline 2.5.2) */}
        {otaSupported && (
        <section className="settings-sub">
          <h3>App Updates</h3>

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

        </section>
        )}

        {/* 7. Household Info & Passcode */}
        <section className={`settings-sub${otaSupported ? ' settings-sub-divided' : ''}`}>
          <h3>About Hearth</h3>
          <p className="meta">
            Household: <strong>{data?.household.name ?? 'Our Hearth'}</strong> · {api.mode === 'local' ? 'On this phone' : 'Synced with Cloud'}
          </p>
          <p className="meta" style={{ fontSize: '0.82rem' }}>
            Household ID: <code>{data?.household.id}</code>
          </p>
          <div style={{ display: 'flex', gap: '14px', fontSize: '0.86rem', marginTop: '2px' }}>
            <a href="https://hilltophearth.netlify.app/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
            <a href="https://hilltophearth.netlify.app/support" target="_blank" rel="noopener noreferrer">Support</a>
          </div>
          {(api.leaveHousehold || api.deleteHousehold) && (
            <div style={{ marginTop: '6px', paddingTop: '10px', borderTop: '1px solid var(--line, #eee)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {api.leaveHousehold && (
                !confirmLeave ? (
                  <button
                    className="text-btn"
                    type="button"
                    onClick={() => {
                      setConfirmLeave(true)
                      setConfirmDelete(false)
                    }}
                    style={{ alignSelf: 'flex-start', color: '#a85a52' }}
                  >
                    Switch or leave hearth…
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <p className="hint" style={{ margin: 0, fontSize: '0.84rem' }}>
                      This only disconnects this phone so you can join or create another hearth. Your family&apos;s data stays safely saved.
                    </p>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        className="btn danger"
                        type="button"
                        disabled={leaving}
                        onClick={() => void handleLeaveHearth()}
                      >
                        {leaving ? 'Disconnecting…' : 'Disconnect this phone'}
                      </button>
                      <button
                        className="text-btn"
                        type="button"
                        disabled={leaving}
                        onClick={() => setConfirmLeave(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )
              )}

              {api.deleteHousehold && (
                !confirmDelete ? (
                  <button
                    className="text-btn"
                    type="button"
                    onClick={() => {
                      setConfirmDelete(true)
                      setConfirmLeave(false)
                      setDeleteTyped('')
                      setDeleteError(null)
                    }}
                    style={{ alignSelf: 'flex-start', color: '#a85a52', fontSize: '0.85rem' }}
                  >
                    Delete this hearth and all its data…
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', borderRadius: '8px', background: 'rgba(168,90,82,0.06)', border: '1px solid rgba(168,90,82,0.25)' }}>
                    <p className="hint" style={{ margin: 0, fontSize: '0.84rem', color: '#8f3f38' }}>
                      <strong>Permanent deletion:</strong> This permanently deletes <strong>{data?.household.name ?? 'this hearth'}</strong>, all chores, meals, recipes, events, notes, and uploaded photos for every connected device. Type <strong>{data?.household.name ?? 'Our Hearth'}</strong> to confirm.
                    </p>
                    <input
                      value={deleteTyped}
                      onChange={(e) => setDeleteTyped(e.target.value)}
                      placeholder={data?.household.name ?? 'Our Hearth'}
                      aria-label="Confirm household name for deletion"
                    />
                    {deleteError && <p className="error" style={{ margin: 0, fontSize: '0.82rem' }}>{deleteError}</p>}
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button
                        className="btn danger"
                        type="button"
                        disabled={deleting || deleteTyped.trim() !== (data?.household.name ?? '').trim()}
                        onClick={() => void handleDeleteHearth()}
                      >
                        {deleting ? 'Deleting…' : 'Permanently delete hearth'}
                      </button>
                      <button
                        className="text-btn"
                        type="button"
                        disabled={deleting}
                        onClick={() => {
                          setConfirmDelete(false)
                          setDeleteTyped('')
                          setDeleteError(null)
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>
        </SettingsGroup>

        <div className="row-actions">
          <button className="btn" type="button" onClick={onClose}>Done</button>
        </div>
      </div>
    </Sheet>
    <MealOnboardingSheet open={mealOnboardOpen} onClose={() => setMealOnboardOpen(false)} />
    <GroceryCartSheet open={cartSheetOpen} onClose={() => setCartSheetOpen(false)} />
    </>
  )
}

function SettingsGroup({
  title,
  subtitle,
  badge,
  badgeTone = 'neutral',
  open,
  onToggle,
  children,
}: {
  title: string
  subtitle: string
  badge: string
  badgeTone?: 'good' | 'neutral'
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className={`card settings-group${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="settings-group-toggle"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="settings-group-copy">
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </span>
        <span className="settings-group-right">
          <span className={`settings-badge${badgeTone === 'good' ? ' is-good' : ''}`}>{badge}</span>
          <span className={`settings-group-chevron${open ? ' is-open' : ''}`} aria-hidden="true">
            <ChevronIcon size={16} />
          </span>
        </span>
      </button>
      {open && <div className="settings-group-body">{children}</div>}
    </div>
  )
}
