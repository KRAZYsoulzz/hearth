import { isHiddenEvent } from './hiddenEvents.ts'
import { Capacitor } from '@capacitor/core'
import { CapacitorCalendar, type Calendar, type CalendarEvent as DeviceCalendarEvent } from '@ebarooni/capacitor-calendar'
import type { Data, Person } from '../types.ts'
import type { EventInput } from './mutate.ts'
import {
  deviceAllDayEndDate,
  deviceEventDate,
  deviceEventDayOfWeek,
} from './deviceEventDates.ts'
import {
  buildDeviceExternalId,
  checkEventDedupe,
  findExistingByExternalId,
  isEventSyncIgnored,
  isLegacyManualDuplicate,
  type DedupeCandidate,
  type DedupeResult,
} from './calendarDedupe.ts'

export {
  buildDeviceExternalId,
  checkEventDedupe,
  findExistingByExternalId,
  isEventSyncIgnored,
  isLegacyManualDuplicate,
  type DedupeCandidate,
  type DedupeResult,
}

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
    const perm =
      Capacitor.getPlatform() === 'ios'
        ? await CapacitorCalendar.requestFullCalendarAccess()
        : await CapacitorCalendar.requestReadOnlyCalendarAccess()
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
    return { syncedCount: 0, updatedCount: 0, duplicateCount: 0, error: 'Device calendar sync is available in the native mobile app.' }
  }

  const hasPerm = await checkOrRequestCalendarPermission()
  if (!hasPerm) {
    return { syncedCount: 0, updatedCount: 0, duplicateCount: 0, error: 'Calendar permission was not granted.' }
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
    // Shallow-copy so local dedupe tracking never mutates React state objects in place.
    const workingEvents = data.events
      .filter((e) => (!e.householdId || e.householdId === data.household.id) && (!e.ownerHouseholdId || e.ownerHouseholdId === data.household.id))
      .map((e) => ({ ...e }))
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
      // Hidden titles (e.g. UBC meetings) are never imported; they're filtered from data.events,
      // so importing them would re-insert duplicates on every sync.
      if (isHiddenEvent(eventTitle)) continue
      if (!eventTitle) continue

      const externalId = buildDeviceExternalId(devEvent)
      const altExternalIds = devEvent.isPartOfSeries
        ? [String(devEvent.id)]
        : [`${devEvent.id}:${devEvent.startDate}`]

      const allDay = Boolean(devEvent.isAllDay)
      const eventDate = deviceEventDate(devEvent.startDate, allDay)
      const startTime = allDay ? null : formatISOTime(devEvent.startDate)
      const endTime = allDay || !devEvent.endDate ? null : formatISOTime(devEvent.endDate)
      const endDate = allDay
        ? deviceAllDayEndDate(devEvent.startDate, devEvent.endDate)
        : null

      const calendar = devEvent.calendarId ? calendarMap.get(devEvent.calendarId) : undefined

      const notesParts: string[] = []
      if (devEvent.description?.trim()) notesParts.push(devEvent.description.trim())
      if (devEvent.location?.trim()) notesParts.push(`📍 ${devEvent.location.trim()}`)
      if (calendar?.title?.trim()) notesParts.push(`📅 ${calendar.title.trim()}`)
      const notes = notesParts.join('\n')

      const dayOfWeek = deviceEventDayOfWeek(devEvent.startDate, allDay)
      const candidate: DedupeCandidate = {
        externalId,
        altExternalIds,
        title: eventTitle,
        eventDate,
        startTime,
        endTime,
        allDay,
        endDate,
        notes,
        daysOfWeek: [dayOfWeek],
      }

      const dedupeResult = checkEventDedupe(candidate, workingEvents, syncIgnores, settings)

      if (dedupeResult.action === 'skip_ignored') {
        continue
      }

      if (dedupeResult.action === 'skip_duplicate') {
        duplicateCount++
        continue
      }

      if (dedupeResult.action === 'update') {
        const existingWithExternalId = dedupeResult.existing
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
          endDate,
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
          existingWithExternalId.endDate = endDate
          existingWithExternalId.notes = notes
          existingWithExternalId.source = 'device'
          existingWithExternalId.externalId = externalId
          existingWithExternalId.externalCalendarId = devEvent.calendarId ?? existingWithExternalId.externalCalendarId ?? null
        }
        continue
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
        endDate,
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
          endDate,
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
