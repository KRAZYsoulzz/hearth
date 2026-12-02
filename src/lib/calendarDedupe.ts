import type { CalendarEvent } from '../types.ts'
import { normalizeEventTitle } from '../schedule.ts'

export type CandidateEvent = {
  title: string
  eventDate: string | null
  startTime: string | null
  endTime: string | null
  allDay: boolean
  endDate?: string | null
}

export type DedupeCandidate = CandidateEvent & {
  externalId: string
  altExternalIds?: string[]
  notes?: string
  daysOfWeek?: number[]
}

export type DedupeResult =
  | { action: 'skip_ignored' }
  | { action: 'skip_duplicate'; reason: 'external_id' | 'legacy_manual' | 'prevent_duplicates' | 'manual_override' }
  | { action: 'update'; existing: CalendarEvent }
  | { action: 'insert' }

export function buildDeviceExternalId(devEvent: {
  id: string | number
  startDate?: number | string
  isPartOfSeries?: boolean | null
}): string {
  const baseId = String(devEvent.id)
  if (devEvent.isPartOfSeries && devEvent.startDate != null) {
    return `${baseId}:${devEvent.startDate}`
  }
  return baseId
}

export function isEventSyncIgnored(
  externalId: string,
  syncIgnores: string[],
  altIds?: string[],
): boolean {
  if (syncIgnores.includes(externalId)) return true
  if (altIds && altIds.some((id) => syncIgnores.includes(id))) return true
  return false
}

function cleanTitle(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

function cleanTime(t: string | null | undefined): string | null {
  if (!t) return null
  return t.slice(0, 5)
}

function cleanDate(d: string | null | undefined): string | null {
  if (!d) return null
  return d.slice(0, 10)
}

export function isLegacyManualDuplicate(
  candidate: CandidateEvent,
  existingEvents: CalendarEvent[],
): boolean {
  const candTitle = cleanTitle(candidate.title)
  const candNorm = normalizeEventTitle(candidate.title)
  const candStart = candidate.allDay ? null : cleanTime(candidate.startTime)
  const candEnd = candidate.allDay ? null : cleanTime(candidate.endTime)
  const candDate = cleanDate(candidate.eventDate)
  const candEndDate = cleanDate(candidate.endDate)

  return existingEvents.some((existing) => {
    // Only check rows saved as manual or without external_id
    const isManualOrLegacy = existing.source === 'manual' || !existing.externalId
    if (!isManualOrLegacy) return false

    // 1. Same title
    const existTitle = cleanTitle(existing.title)
    const existNorm = normalizeEventTitle(existing.title)
    const titleMatch =
      existTitle === candTitle ||
      (Boolean(candNorm) && Boolean(existNorm) && candNorm === existNorm)
    if (!titleMatch) return false

    // 2. Same start: date & start time
    if (cleanDate(existing.eventDate) !== candDate) return false
    if (Boolean(existing.allDay) !== Boolean(candidate.allDay)) return false

    const existStart = existing.allDay ? null : cleanTime(existing.startTime)
    if (existStart !== candStart) return false

    // 3. Same end: end time (and end date if both present)
    const existEnd = existing.allDay ? null : cleanTime(existing.endTime)
    if (existEnd !== candEnd) return false

    const existEndDate = cleanDate(existing.endDate)
    if (candEndDate && existEndDate && candEndDate !== existEndDate) {
      return false
    }

    return true
  })
}

export function findExistingByExternalId(
  externalId: string,
  existingEvents: CalendarEvent[],
  altIds?: string[],
): CalendarEvent | undefined {
  const allIds = [externalId, ...(altIds ?? [])]
  return existingEvents.find(
    (e) => e.externalId && allIds.includes(e.externalId),
  )
}

export function hasManualOverride(
  candidate: CandidateEvent,
  existingEvents: CalendarEvent[],
): boolean {
  const candDate = cleanDate(candidate.eventDate)
  if (!candDate) return false

  const candTitle = cleanTitle(candidate.title)
  const candNorm = normalizeEventTitle(candidate.title)

  return existingEvents.some((existing) => {
    if (existing.source === 'device' || existing.externalId) return false

    const existDate = cleanDate(existing.eventDate)
    if (!existDate) return false
    const existEndDate = cleanDate(existing.endDate)
    if (existEndDate && existEndDate >= existDate) {
      if (candDate < existDate || candDate > existEndDate) return false
    } else if (existDate !== candDate) {
      return false
    }

    const existTitle = cleanTitle(existing.title)
    const existNorm = normalizeEventTitle(existing.title)
    const sameTitle =
      (Boolean(candNorm) && Boolean(existNorm) && (
        candNorm === existNorm ||
        (candNorm.length >= 6 && existNorm.startsWith(candNorm))
      )) ||
      existTitle === candTitle
    return sameTitle
  })
}

export function isCrossDeviceDuplicate(
  candidate: CandidateEvent,
  existingEvents: CalendarEvent[],
): boolean {
  const candDate = cleanDate(candidate.eventDate)
  if (!candDate) return false

  const candTitle = cleanTitle(candidate.title)
  const candNorm = normalizeEventTitle(candidate.title)
  const candStart = candidate.allDay ? null : cleanTime(candidate.startTime)

  return existingEvents.some((existing) => {
    if (!existing.externalId && existing.source !== 'device') return false
    const existDate = cleanDate(existing.eventDate)
    if (!existDate) return false
    const existEndDate = cleanDate(existing.endDate)
    const dateMatches =
      existEndDate && existEndDate >= existDate
        ? candDate >= existDate && candDate <= existEndDate
        : existDate === candDate
    if (!dateMatches) return false

    const existTitle = cleanTitle(existing.title)
    const existNorm = normalizeEventTitle(existing.title)
    const sameTitle =
      (Boolean(candNorm) && Boolean(existNorm) && candNorm === existNorm) ||
      existTitle === candTitle
    if (!sameTitle) return false

    // Same all-day status, either one is all-day, or same start time (same event synced by a second phone/calendar)
    const existStart = existing.allDay ? null : cleanTime(existing.startTime)
    if (Boolean(existing.allDay) || Boolean(candidate.allDay)) return true
    return existStart === candStart
  })
}

export function checkEventDedupe(
  candidate: DedupeCandidate,
  existingEvents: CalendarEvent[],
  syncIgnores: string[],
  settings?: { preventDuplicates?: boolean },
): DedupeResult {
  // 1. Skip anything in event_sync_ignores
  if (isEventSyncIgnored(candidate.externalId, syncIgnores, candidate.altExternalIds)) {
    return { action: 'skip_ignored' }
  }

  // 2. Dedupe on external_id before inserting
  const existing = findExistingByExternalId(candidate.externalId, existingEvents, candidate.altExternalIds)
  if (existing) {
    const candStart = candidate.allDay ? null : cleanTime(candidate.startTime)
    const existStart = existing.allDay ? null : cleanTime(existing.startTime)
    const candEnd = candidate.allDay ? null : cleanTime(candidate.endTime)
    const existEnd = existing.allDay ? null : cleanTime(existing.endTime)
    const candDate = cleanDate(candidate.eventDate)
    const existDate = cleanDate(existing.eventDate)
    const candEndDate = cleanDate(candidate.endDate)
    const existEndDate = cleanDate(existing.endDate)

    const changed =
      cleanTitle(existing.title) !== cleanTitle(candidate.title) ||
      existDate !== candDate ||
      existEndDate !== candEndDate ||
      existStart !== candStart ||
      existEnd !== candEnd ||
      Boolean(existing.allDay) !== Boolean(candidate.allDay) ||
      (existing.notes ?? '').trim() !== (candidate.notes ?? '').trim() ||
      existing.source !== 'device' ||
      existing.externalId !== candidate.externalId

    if (changed) {
      if (hasManualOverride(candidate, existingEvents)) {
        return { action: 'skip_duplicate', reason: 'manual_override' }
      }
      return { action: 'update', existing }
    }
    return { action: 'skip_duplicate', reason: 'external_id' }
  }

  // 3. Fallback dedupe for legacy rows saved as manual (same title+start+end) so they aren't re-imported
  if (isLegacyManualDuplicate(candidate, existingEvents)) {
    return { action: 'skip_duplicate', reason: 'legacy_manual' }
  }

  // 4. Manual override: never duplicate manual fixes on candidate's eventDate
  if (hasManualOverride(candidate, existingEvents)) {
    return { action: 'skip_duplicate', reason: 'manual_override' }
  }

  // 4b. Cross-device / multi-calendar dedupe: another phone or shared calendar already synced this event
  if (isCrossDeviceDuplicate(candidate, existingEvents)) {
    return { action: 'skip_duplicate', reason: 'prevent_duplicates' }
  }

  // 5. Standard duplicate prevention (if enabled)
  if (settings?.preventDuplicates) {
    const candTitle = cleanTitle(candidate.title)
    const candNorm = normalizeEventTitle(candidate.title)
    const candDate = cleanDate(candidate.eventDate)
    const isDup = existingEvents.some((existing) => {
      const existTitle = cleanTitle(existing.title)
      const existNorm = normalizeEventTitle(existing.title)
      const sameTitle = candNorm && existNorm ? candNorm === existNorm : existTitle === candTitle
      if (!sameTitle) return false

      if (existing.eventDate) {
        const existDate = cleanDate(existing.eventDate)
        const existEndDate = cleanDate(existing.endDate)
        const sameDay =
          candDate !== null &&
          existDate !== null &&
          (existEndDate && existEndDate >= existDate
            ? candDate >= existDate && candDate <= existEndDate
            : existDate === candDate)
        if (!sameDay) return false
        if (existing.externalId) {
          const existStart = existing.allDay ? null : cleanTime(existing.startTime)
          const candStart = candidate.allDay ? null : cleanTime(candidate.startTime)
          return Boolean(existing.allDay) || Boolean(candidate.allDay) || existStart === candStart
        }
        return true
      }

      if (candidate.daysOfWeek && existing.daysOfWeek && candidate.daysOfWeek.some((d) => existing.daysOfWeek.includes(d))) {
        if (candidate.allDay && existing.allDay) return true
        if (existing.startTime && candidate.startTime) {
          return cleanTime(existing.startTime) === cleanTime(candidate.startTime)
        }
        return true
      }
      return false
    })

    if (isDup) {
      return { action: 'skip_duplicate', reason: 'prevent_duplicates' }
    }
  }

  return { action: 'insert' }
}
