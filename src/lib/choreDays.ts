export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/**
 * Returns picked days if non-empty array,
 * else legacy (times >= 7 -> all 7 [0..6]; else null meaning spread).
 */
export function choreDays(
  chore: { daysOfWeek?: number[] | null; timesPerWeek?: number } | null | undefined,
): number[] | null {
  if (!chore) return null
  if (Array.isArray(chore.daysOfWeek) && chore.daysOfWeek.length > 0) {
    return [...new Set(chore.daysOfWeek)].sort((a, b) => a - b)
  }
  if (typeof chore.timesPerWeek === 'number' && chore.timesPerWeek >= 7) {
    return [0, 1, 2, 3, 4, 5, 6]
  }
  return null
}

/**
 * Toggles a day (0=Sun..6=Sat) in/out of the days array.
 * Returns unique sorted days.
 */
export function toggleDay(days: number[] | null | undefined, day: number): number[] {
  const current = days ? [...days] : []
  const idx = current.indexOf(day)
  if (idx >= 0) {
    current.splice(idx, 1)
  } else {
    current.push(day)
  }
  return [...new Set(current)].sort((a, b) => a - b)
}

/**
 * Returns true if all 7 days (0..6) are selected.
 */
export function isEveryDay(
  daysOrChore: number[] | { daysOfWeek?: number[] | null; timesPerWeek?: number } | null | undefined,
): boolean {
  const days = Array.isArray(daysOrChore)
    ? daysOrChore
    : daysOrChore && typeof daysOrChore === 'object'
      ? choreDays(daysOrChore) ?? daysOrChore.daysOfWeek
      : null
  if (!days || days.length < 7) return false
  const set = new Set(days)
  return [0, 1, 2, 3, 4, 5, 6].every((d) => set.has(d))
}

/**
 * Formats day picker label, e.g. 'Every day' or 'Mon, Wed, Fri'.
 * Returns '' if empty or not set.
 */
export function dayPickerLabel(
  daysOrChore: number[] | { daysOfWeek?: number[] | null; timesPerWeek?: number } | null | undefined,
): string {
  let days: number[] | null | undefined
  if (Array.isArray(daysOrChore)) {
    days = daysOrChore
  } else if (daysOrChore && typeof daysOrChore === 'object') {
    days = choreDays(daysOrChore) ?? daysOrChore.daysOfWeek
  }
  if (!days || days.length === 0) return ''
  if (isEveryDay(days)) return 'Every day'
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  return sorted
    .map((d) => WEEKDAY_LABELS[d] ?? '')
    .filter(Boolean)
    .join(', ')
}
