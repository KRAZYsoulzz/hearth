export const HILLTOP_HEARTH_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41'

/**
 * Returns true if the active household matches Hilltop Hearth,
 * which is the only household allowed to see Pip Town.
 */
export function isPipTownHousehold(householdId?: string | null): boolean {
  if (!householdId) return false
  return householdId.trim().toLowerCase() === HILLTOP_HEARTH_ID.toLowerCase()
}

export type TimeOfDayPeriod = 'dawn' | 'day' | 'dusk' | 'night'

export interface ChicagoTimeDetails {
  hour: number
  minute: number
  second: number
  decimalHour: number
  period: TimeOfDayPeriod
  isNight: boolean
  lampPostsOn: boolean
  firefliesOn: boolean
  starsOpacity: number
  skyGradient: [string, string]
  timeString: string
  periodLabel: string
}

/**
 * Extracts hour, minute, second in America/Chicago timezone for a given Date.
 */
export function getChicagoTimeParts(date: Date = new Date()): { hour: number; minute: number; second: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  })
  const parts = formatter.formatToParts(date)
  let hour = 0
  let minute = 0
  let second = 0
  for (const part of parts) {
    if (part.type === 'hour') {
      const val = parseInt(part.value, 10)
      hour = val === 24 ? 0 : val
    } else if (part.type === 'minute') {
      minute = parseInt(part.value, 10)
    } else if (part.type === 'second') {
      second = parseInt(part.value, 10)
    }
  }
  return { hour, minute, second }
}

/**
 * Resolves the time of day and visual atmosphere for Pip Town based on America/Chicago time.
 * - Dawn: 05:30 - 07:00
 * - Day: 07:00 - 18:30
 * - Dusk: 18:30 - 20:00
 * - Night: 20:00 - 05:30
 */
export function getChicagoTimeDetails(date: Date = new Date()): ChicagoTimeDetails {
  const { hour, minute, second } = getChicagoTimeParts(date)
  const decimalHour = hour + minute / 60 + second / 3600

  let period: TimeOfDayPeriod
  let isNight = false
  let lampPostsOn = false
  let firefliesOn = false
  let starsOpacity = 0
  let skyGradient: [string, string] = ['#4a90e2', '#cbe5ff']
  let periodLabel = 'Day'

  if (decimalHour >= 5.5 && decimalHour < 7.0) {
    // Dawn (5:30 AM - 7:00 AM)
    period = 'dawn'
    isNight = false
    lampPostsOn = decimalHour < 6.5
    firefliesOn = false
    const t = (decimalHour - 5.5) / 1.5
    starsOpacity = Math.max(0, 1 - t * 2)
    skyGradient = ['#302b63', '#f8b195']
    periodLabel = 'Dawn'
  } else if (decimalHour >= 7.0 && decimalHour < 18.5) {
    // Day (7:00 AM - 6:30 PM)
    period = 'day'
    isNight = false
    lampPostsOn = false
    firefliesOn = false
    starsOpacity = 0
    skyGradient = ['#4a90e2', '#bfe3f7']
    periodLabel = 'Day'
  } else if (decimalHour >= 18.5 && decimalHour < 20.0) {
    // Dusk (6:30 PM - 8:00 PM)
    period = 'dusk'
    isNight = false
    lampPostsOn = true
    firefliesOn = decimalHour >= 19.2
    const t = (decimalHour - 18.5) / 1.5
    starsOpacity = Math.min(1, t)
    skyGradient = ['#2e2b5e', '#f9a859']
    periodLabel = 'Dusk'
  } else {
    // Night (8:00 PM - 5:30 AM)
    period = 'night'
    isNight = true
    lampPostsOn = true
    firefliesOn = true
    starsOpacity = 1
    skyGradient = ['#0b1021', '#1a233a']
    periodLabel = 'Night'
  }

  const mm = minute.toString().padStart(2, '0')
  const displayHour = hour % 12 === 0 ? 12 : hour % 12
  const ampm = hour >= 12 ? 'PM' : 'AM'
  const timeString = `${displayHour}:${mm} ${ampm} CT`

  return {
    hour,
    minute,
    second,
    decimalHour,
    period,
    isNight,
    lampPostsOn,
    firefliesOn,
    starsOpacity,
    skyGradient,
    timeString,
    periodLabel,
  }
}
