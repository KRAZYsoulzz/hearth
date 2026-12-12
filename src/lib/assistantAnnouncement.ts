import { addDays } from '../dates.ts'
import type { Person } from '../types.ts'
import { isFoodProfileComplete } from './foodProfiles.ts'

const STORAGE_PREFIX = 'hearth.assistantIntro.v1.'

export type AnnouncementPref =
  | { status: 'dismissed' }
  | { status: 'snoozed'; untilDate: string }

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function getStorage(custom?: StorageLike | null): StorageLike | null {
  if (custom) return custom
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function keyFor(householdId: string): string {
  return `${STORAGE_PREFIX}${householdId}`
}

export function getMissingFoodProfilePeople(people: Person[]): Person[] {
  return [...people]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((person) => !isFoodProfileComplete(person.foodProfile))
}

export function readAnnouncementPref(
  householdId: string,
  storage?: StorageLike | null,
): AnnouncementPref | null {
  const store = getStorage(storage)
  if (!store || !householdId) return null
  try {
    const raw = store.getItem(keyFor(householdId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AnnouncementPref>
    if (parsed.status === 'dismissed') return { status: 'dismissed' }
    if (parsed.status === 'snoozed' && typeof parsed.untilDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.untilDate)) {
      return { status: 'snoozed', untilDate: parsed.untilDate }
    }
    return null
  } catch {
    return null
  }
}

export function dismissAssistantAnnouncement(
  householdId: string,
  storage?: StorageLike | null,
): void {
  const store = getStorage(storage)
  if (!store || !householdId) return
  try {
    store.setItem(keyFor(householdId), JSON.stringify({ status: 'dismissed' } satisfies AnnouncementPref))
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

export function snoozeAssistantAnnouncement(
  householdId: string,
  todayIso: string,
  storage?: StorageLike | null,
): string {
  const untilDate = addDays(todayIso, 1)
  const store = getStorage(storage)
  if (store && householdId) {
    try {
      store.setItem(
        keyFor(householdId),
        JSON.stringify({ status: 'snoozed', untilDate } satisfies AnnouncementPref),
      )
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }
  return untilDate
}

export function shouldShowAssistantAnnouncement(
  householdId: string | null | undefined,
  people: Person[],
  todayIso: string,
  storage?: StorageLike | null,
): boolean {
  if (!householdId || people.length === 0) return false
  if (getMissingFoodProfilePeople(people).length === 0) return false
  const pref = readAnnouncementPref(householdId, storage)
  if (!pref) return true
  if (pref.status === 'dismissed') return false
  if (pref.status === 'snoozed') {
    return todayIso >= pref.untilDate
  }
  return true
}
