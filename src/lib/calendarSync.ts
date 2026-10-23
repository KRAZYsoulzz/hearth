import { Capacitor } from '@capacitor/core'
import { CapacitorCalendar, type Calendar, type CalendarEvent as DeviceCalendarEvent } from '@ebarooni/capacitor-calendar'
import type { Data, Person } from '../types.ts'
import type { EventInput } from './mutate.ts'
import { normalizeEventTitle } from '../schedule.ts'

export type CalendarSyncSettings = {
  enabled: boolean
  selectedCalendarIds: string[] // empty = all visible calendars
  autoMatchPerson: boolean
  defaultPersonId: string | null
  preventDuplicates: boolean
  syncOnLaunch: boolean
  daysAhead: number
  lastSyncAt: string | null
}

const SETTINGS_KEY = 'hearth_calendar_sync_settings'

export const DEFAULT_CALENDAR_SETTINGS: CalendarSyncSettings = {
  enabled: false,
  selectedCalendarIds: [],
  autoMatchPerson: true,
  defaultPersonId: null,
  preventDuplicates: true,
  syncOnLaunch: true,
  daysAhead: 30,
  lastSyncAt: null,
}

export function getCalendarSettings(): CalendarSyncSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_CALENDAR_SETTINGS
    return { ...DEFAULT_CALENDAR_SETTINGS, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_CALENDAR_SETTINGS
  }
}

export function saveCalendarSettings(settings: CalendarSyncSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // ignore local storage errors
  }
}

export function isNativeCalendarSupported(): boolean {
  return Capacitor.isNativePlatform()
}

export async function checkOrRequestCalendarPermission(): Promise<boolean> {
  if (!isNativeCalendarSupported()) return false
  try {
    const perm = await CapacitorCalendar.requestReadOnlyCalendarAccess()
    return perm.result === 'granted'
  } catch {
    return false
  }
}

export async function fetchDeviceCalendars(): Promise<Calendar[]> {
  if (!isNativeCalendarSupported()) return []
  try {
    const hasPerm = await checkOrRequestCalendarPermission()
    if (!hasPerm) return []
    const res = await CapacitorCalendar.listCalendars()
    return res.result ?? []
  } catch (err) {
    console.warn('Failed to list device calendars:', err)
    return []
  }
}

function resolvePersonForEvent(
  event: DeviceCalendarEvent,
  calendar: Calendar | undefined,
  people: Person[],
  settings: CalendarSyncSettings,
): string | null {
  if (settings.autoMatchPerson && people.length > 0) {
    const textPool = [
      calendar?.title ?? '',
      calendar?.accountName ?? '',
      calendar?.ownerAccount ?? '',
      event.title ?? '',
      event.description ?? '',
    ].join(' ').toLowerCase()

    for (const person of people) {
      const name = person.name.trim().toLowerCase()
      if (name.length >= 3 && textPool.includes(name)) {
        return person.id
      }
    }
  }
  return settings.defaultPersonId ?? null
}

function formatISODate(ms: number): string {
  const date = new Date(ms)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatISOTime(ms: number): string {
  const date = new Date(ms)
  const h = String(date.getHours()).padStart(2, '0')
  const m = String(date.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

export type SyncResult = {
  syncedCount: number
  updatedCount: number
  duplicateCount: number
  error?: string
}

export async function syncDeviceCalendar(
  data: Data,
  saveEvent: (input: EventInput) => string | undefined,
  overrideSettings?: CalendarSyncSettings,
): Promise<SyncResult> {
  const settings = overrideSettings ?? getCalendarSettings()
  if (!isNativeCalendarSupported()) {
    return { syncedCount: 0, updatedCount: 0, duplicateCount: 0, error: 'Device calendar sync is available in the native Android app.' }
  }

  const hasPerm = await checkOrRequestCalendarPermission()
  if (!hasPerm) {
    return { syncedCount: 0, updatedCount: 0, duplicateCount: 0, error: 'Calendar permission was not granted by Android.' }
  }

  try {
    const calendars = await fetchDeviceCalendars()
    const calendarMap = new Map<string, Calendar>()
    for (const c of calendars) calendarMap.set(c.id, c)

    const now = Date.now()
    const from = now - 24 * 60 * 60 * 1000 // include yesterday for ongoing/recent
    const to = now + (settings.daysAhead || 30) * 24 * 60 * 60 * 1000

    const { result: deviceEvents } = await CapacitorCalendar.listEventsInRange({ from, to })
    if (!deviceEvents || deviceEvents.length === 0) {
      settings.lastSyncAt = new Date().toISOString()
      saveCalendarSettings(settings)
      return { syncedCount: 0, updatedCount: 0, duplicateCount: 0 }
    }

    let syncedCount = 0
    let updatedCount = 0
    let duplicateCount = 0

    // Only our own hearth's rows can be claimed or updated (shared/global rows belong to others).
    const workingEvents = data.events.filter((e) => !e.ownerHouseholdId || e.ownerHouseholdId === data.household.id)
    const syncIgnores = data.syncIgnores ?? []

    for (const devEvent of deviceEvents) {
      // Filter by selected calendars if specific ones are chosen
      if (
        settings.selectedCalendarIds.length > 0 &&
        devEvent.calendarId &&
        !settings.selectedCalendarIds.includes(devEvent.calendarId)
      ) {
        continue
      }

      const eventTitle = (devEvent.title ?? '').trim()
      if (!eventTitle) continue

      const externalId = `${devEvent.id}:${devEvent.startDate}`
      if (syncIgnores.includes(externalId)) {
        continue
      }

      const eventDate = formatISODate(devEvent.startDate)
      const allDay = Boolean(devEvent.isAllDay)
      const startTime = allDay ? null : formatISOTime(devEvent.startDate)
      const endTime = allDay || !devEvent.endDate ? null : formatISOTime(devEvent.endDate)

      const calendar = devEvent.calendarId ? calendarMap.get(devEvent.calendarId) : undefined

      const notesParts: string[] = []
      if (devEvent.description?.trim()) notesParts.push(devEvent.description.trim())
      if (devEvent.location?.trim()) notesParts.push(`📍 ${devEvent.location.trim()}`)
      if (calendar?.title?.trim()) notesParts.push(`📅 ${calendar.title.trim()}`)
      const notes = notesParts.join('\n')

      const existingWithExternalId = workingEvents.find((e) => e.externalId === externalId)

      if (existingWithExternalId) {
        const changed =
          existingWithExternalId.title !== eventTitle ||
          existingWithExternalId.eventDate !== eventDate ||
          existingWithExternalId.startTime !== startTime ||
          existingWithExternalId.endTime !== endTime ||
          existingWithExternalId.allDay !== allDay ||
          existingWithExternalId.notes !== notes

        if (changed) {
          const err = saveEvent({
            id: existingWithExternalId.id,
            title: eventTitle,
            personId: existingWithExternalId.personId,
            startTime,
            endTime,
            leaveTime: existingWithExternalId.leaveTime,
            notes,
            daysOfWeek: existingWithExternalId.daysOfWeek ?? [],
            eventDate,
            allDay,
            endDate: existingWithExternalId.endDate,
            exceptionDates: existingWithExternalId.exceptionDates ?? [],
            shareScope: existingWithExternalId.shareScope,
            sharedWithHouseholdId: existingWithExternalId.sharedWithHouseholdId,
            sharedWithHouseholdIds: existingWithExternalId.sharedWithHouseholdIds,
            source: 'device',
            externalId,
            externalCalendarId: devEvent.calendarId ?? existingWithExternalId.externalCalendarId ?? null,
          })
          if (!err) {
            updatedCount++
            existingWithExternalId.title = eventTitle
            existingWithExternalId.eventDate = eventDate
            existingWithExternalId.startTime = startTime
            existingWithExternalId.endTime = endTime
            existingWithExternalId.allDay = allDay
            existingWithExternalId.notes = notes
          }
        }
        continue
      }

      const legacy = workingEvents.find(
        (e) => !e.externalId && e.title.trim().toLowerCase() === eventTitle.toLowerCase() && e.eventDate === eventDate,
      )

      if (legacy) {
        const err = saveEvent({
          id: legacy.id,
          title: legacy.title,
          personId: legacy.personId,
          startTime: legacy.startTime,
          endTime: legacy.endTime,
          leaveTime: legacy.leaveTime,
          notes: legacy.notes,
          daysOfWeek: legacy.daysOfWeek ?? [],
          eventDate: legacy.eventDate,
          allDay: legacy.allDay,
          endDate: legacy.endDate,
          exceptionDates: legacy.exceptionDates ?? [],
          shareScope: legacy.shareScope,
          sharedWithHouseholdId: legacy.sharedWithHouseholdId,
          sharedWithHouseholdIds: legacy.sharedWithHouseholdIds,
          source: 'device',
          externalId,
          externalCalendarId: devEvent.calendarId ?? null,
        })
        if (!err) {
          updatedCount++
          legacy.source = 'device'
          legacy.externalId = externalId
          legacy.externalCalendarId = devEvent.calendarId ?? null
        }
        continue
      }

      // Deduplication check: Keep the preventDuplicates check only for events without external ids
      if (settings.preventDuplicates) {
        const normDevTitle = normalizeEventTitle(eventTitle)
        const isDuplicate = workingEvents.some((existing) => {
          if (existing.externalId) return false
          const normExistingTitle = normalizeEventTitle(existing.title)
          const sameTitle = normDevTitle && normExistingTitle
            ? normDevTitle === normExistingTitle
            : existing.title.trim().toLowerCase() === eventTitle.toLowerCase()
          if (!sameTitle) return false

          // Match by exact single-day date
          if (existing.eventDate) {
            return existing.eventDate === eventDate
          }

          // Match recurring events on that weekday
          const dayOfWeek = new Date(devEvent.startDate).getDay()
          if (existing.daysOfWeek && existing.daysOfWeek.includes(dayOfWeek)) {
            if (allDay && existing.allDay) return true
            if (existing.startTime && startTime) {
              return existing.startTime === startTime
            }
            return true
          }
          return false
        })

        if (isDuplicate) {
          duplicateCount++
          continue
        }
      }

      const personId = resolvePersonForEvent(devEvent, calendar, data.people, settings)

      const input: EventInput = {
        title: eventTitle,
        personId,
        startTime,
        endTime,
        leaveTime: null,
        notes,
        daysOfWeek: [],
        eventDate,
        allDay,
        endDate: null,
        exceptionDates: [],
        source: 'device',
        externalId,
        externalCalendarId: devEvent.calendarId ?? null,
      }

      const err = saveEvent(input)
      if (!err) {
        syncedCount++
        workingEvents.push({
          id: 'temp-' + externalId,
          title: eventTitle,
          personId,
          startTime,
          endTime,
          leaveTime: null,
          notes,
          daysOfWeek: [],
          eventDate,
          allDay,
          endDate: null,
          exceptionDates: [],
          source: 'device',
          externalId,
          externalCalendarId: devEvent.calendarId ?? null,
        })
      }
    }

    settings.lastSyncAt = new Date().toISOString()
    saveCalendarSettings(settings)

    return { syncedCount, updatedCount, duplicateCount }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { syncedCount: 0, updatedCount: 0, duplicateCount: 0, error: msg }
  }
}
