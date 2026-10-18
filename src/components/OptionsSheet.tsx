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
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { Calendar } from '@ebarooni/capacitor-calendar'
import { PersonChips, Sheet } from './bits.tsx'

export function OptionsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useHousehold()
  const data = api.data
  const people = data?.people ?? []

  const [settings, setSettings] = useState<CalendarSyncSettings>(getCalendarSettings)
  const [calendars, setCalendars] = useState<Calendar[]>([])
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const isNative = isNativeCalendarSupported()

  // Load calendars and permission state when sheet opens
  useEffect(() => {
    if (!open) return
    const current = getCalendarSettings()
    setSettings(current)
    setSyncMessage(null)

    if (isNative) {
      void fetchDeviceCalendars().then((list) => {
        setCalendars(list)
        setHasPermission(list.length > 0)
      })
    }
  }, [open, isNative])

  function updateSettings(patch: Partial<CalendarSyncSettings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveCalendarSettings(next)
  }

  async function handleToggleEnabled(enabled: boolean) {
    if (enabled && isNative && !hasPermission) {
      const granted = await checkOrRequestCalendarPermission()
      setHasPermission(granted)
      if (granted) {
        const list = await fetchDeviceCalendars()
        setCalendars(list)
      } else {
        setSyncMessage('Calendar access was not granted by Android.')
        return
      }
    }
    updateSettings({ enabled })
    if (enabled && data) {
      void handleSyncNow({ ...settings, enabled: true })
    }
  }

  async function handleSyncNow(override?: CalendarSyncSettings) {
    if (!data) return
    setSyncing(true)
    setSyncMessage(null)
    const result: SyncResult = await syncDeviceCalendar(data, api.saveEvent, override ?? settings)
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

  return (
    <Sheet open={open} title="Options & Settings" onClose={onClose}>
      <div className="stack" style={{ gap: '18px' }}>
        {/* Native Calendar Sync Section */}
        <section className="card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div className="section-row">
            <div>
              <h3>Device Calendar Sync</h3>
              <p className="meta">Pull events from your Google or phone calendars</p>
            </div>
            <label className="checkline" style={{ margin: 0 }}>
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => void handleToggleEnabled(e.target.checked)}
              />
            </label>
          </div>

          {!isNative && (
            <p className="hint" style={{ fontSize: '0.85rem' }}>
              ℹ️ Direct device calendar sync is enabled in the installed native Android APK.
            </p>
          )}

          {settings.enabled && isNative && (
            <div className="stack" style={{ gap: '12px', marginTop: '6px', borderTop: '1px solid var(--line)', paddingTop: '10px' }}>
              {calendars.length > 0 && (
                <div>
                  <p className="kicker" style={{ marginBottom: '6px' }}>Select Calendars</p>
                  <div className="chips" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={settings.selectedCalendarIds.length === 0}
                      onClick={() => updateSettings({ selectedCalendarIds: [] })}
                    >
                      All calendars ({calendars.length})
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

              <div>
                <p className="kicker" style={{ marginBottom: '6px' }}>Who gets imported events?</p>
                <label className="checkline" style={{ marginBottom: '8px' }}>
                  <input
                    type="checkbox"
                    checked={settings.autoMatchPerson}
                    onChange={(e) => updateSettings({ autoMatchPerson: e.target.checked })}
                  />
                  <span>Auto-detect avatar from calendar or event name (e.g. Alexa, Gage)</span>
                </label>
                <p className="hint" style={{ fontSize: '0.82rem', marginBottom: '4px' }}>Fallback avatar if no name matches:</p>
                <PersonChips
                  people={people}
                  value={settings.defaultPersonId}
                  onChange={(id) => updateSettings({ defaultPersonId: id })}
                  allowClear
                  emptyLabel="Everyone"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={settings.preventDuplicates}
                    onChange={(e) => updateSettings({ preventDuplicates: e.target.checked })}
                  />
                  <span>Prevent duplicate events (ignore events already on Hearth)</span>
                </label>

                <label className="checkline">
                  <input
                    type="checkbox"
                    checked={settings.syncOnLaunch}
                    onChange={(e) => updateSettings({ syncOnLaunch: e.target.checked })}
                  />
                  <span>Auto-sync when Hearth opens</span>
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                <button
                  className="btn"
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncNow()}
                  style={{ minWidth: '130px' }}
                >
                  {syncing ? 'Syncing...' : 'Sync Now'}
                </button>
                {settings.lastSyncAt && (
                  <span className="meta" style={{ fontSize: '0.8rem' }}>
                    Last synced: {new Date(settings.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>

              {syncMessage && (
                <p className="hint" style={{ fontWeight: 'bold', color: syncMessage.startsWith('Error') ? '#a85a52' : '#2f6f62' }}>
                  {syncMessage}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Household Info & App Details */}
        <section className="card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h3>About Hearth</h3>
          <p className="meta">
            Household: <strong>{data?.household.name ?? 'Our Hearth'}</strong> · {api.mode === 'local' ? 'On this phone' : 'Synced with Cloud'}
          </p>
          <p className="meta" style={{ fontSize: '0.82rem' }}>
            Version: <strong>Hearth Native Android v1.0.1</strong>
          </p>
        </section>

        <div className="row-actions">
          <button className="btn" type="button" onClick={onClose}>Done</button>
        </div>
      </div>
    </Sheet>
  )
}
