export const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function localDateISO(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayISO(): string {
  return localDateISO(new Date())
}

export const HEARTH_TIME_ZONE = 'America/Chicago'

export const COMMON_TIMEZONES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'America/New_York', label: 'Eastern Time (ET)' },
  { value: 'America/Chicago', label: 'Central Time (CT)' },
  { value: 'America/Denver', label: 'Mountain Time (MT)' },
  { value: 'America/Phoenix', label: 'Arizona (MST, no DST)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { value: 'America/Anchorage', label: 'Alaska Time (AKT)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time (HT)' },
  { value: 'America/Toronto', label: 'Eastern – Toronto' },
  { value: 'America/Vancouver', label: 'Pacific – Vancouver' },
  { value: 'Europe/London', label: 'UK (London)' },
  { value: 'Europe/Paris', label: 'Central Europe (Paris)' },
  { value: 'Australia/Sydney', label: 'Australia (Sydney)' },
]

function chicagoInstant(now: Date | string | number): Date {
  return now instanceof Date ? now : new Date(now)
}

export function resolveTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim()
  if (!candidate) return HEARTH_TIME_ZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate })
    return candidate
  } catch {
    return HEARTH_TIME_ZONE
  }
}

/** Calendar date in the given IANA time zone (defaults to America/Chicago). Independent of the device time zone. */
export function householdDateISO(now: Date | string | number = new Date(), timeZone?: string | null): string {
  const tz = resolveTimeZone(timeZone)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(chicagoInstant(now))
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  return `${year}-${month}-${day}`
}

/** Calendar date in America/Chicago. Independent of the device time zone. */
export function chicagoDateISO(now: Date | string | number = new Date()): string {
  return householdDateISO(now, HEARTH_TIME_ZONE)
}

export function formatChicagoHeading(now: Date | string | number = new Date()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: HEARTH_TIME_ZONE,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(chicagoInstant(now))
}

export function formatChicagoTime(now: Date | string | number = new Date()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: HEARTH_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(chicagoInstant(now))
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

export function weekdayIndex(iso: string): number {
  return parseISODate(iso).getDay()
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso)
  date.setDate(date.getDate() + days)
  return localDateISO(date)
}

/** Calendar weeks start on Sunday and run through Saturday (7 days). */
export function sundayOnOrBefore(iso: string): string {
  const date = parseISODate(iso)
  const day = date.getDay()
  date.setDate(date.getDate() - day)
  return localDateISO(date)
}

export const saturdayOnOrBefore = sundayOnOrBefore

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(start, index))
}

export function formatLong(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}

export function formatDayHeading(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

export function formatWeekLabel(start: string): string {
  const end = addDays(start, 6)
  const a = parseISODate(start)
  const b = parseISODate(end)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `${months[a.getMonth()]} ${a.getDate()}–${b.getDate()}, ${a.getFullYear()}`
  }
  return `${months[a.getMonth()]} ${a.getDate()} – ${months[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`
}

export function formatStamp(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDue(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatMonthDay(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function formatMonthYear(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

export function monthGridDays(year: number, month: number): Array<{ iso: string; currentMonth: boolean; dayNum: number }> {
  const firstDay = new Date(year, month, 1)
  const startDayOfWeek = firstDay.getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, month, 0).getDate()

  const result: Array<{ iso: string; currentMonth: boolean; dayNum: number }> = []

  // Preceding month trailing days
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i
    const prevDate = new Date(year, month - 1, d)
    result.push({ iso: localDateISO(prevDate), currentMonth: false, dayNum: d })
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const curDate = new Date(year, month, d)
    result.push({ iso: localDateISO(curDate), currentMonth: true, dayNum: d })
  }

  // Trailing next month days to complete 7-day grid rows
  const remaining = (7 - (result.length % 7)) % 7
  for (let d = 1; d <= remaining; d++) {
    const nextDate = new Date(year, month + 1, d)
    result.push({ iso: localDateISO(nextDate), currentMonth: false, dayNum: d })
  }

  return result
}

export function formatClock(value: string | null): string | null {
  if (!value) return null
  const [hRaw, mRaw] = value.slice(0, 5).split(':')
  const h = Number(hRaw)
  const m = Number(mRaw)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  const suffix = h >= 12 ? 'pm' : 'am'
  const hr = h % 12 || 12
  return `${hr}:${String(m).padStart(2, '0')}${suffix}`
}

export function combineLocal(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).toISOString()
}

export function splitLocal(iso: string): { date: string; time: string } {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return { date: todayISO(), time: '17:00' }
  return {
    date: localDateISO(date),
    time: `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
  }
}

/** Next due instant, 24h or 168h later, skipping any slots already in the past. */
export function advanceDue(dueAtIso: string, repeat: 'daily' | 'weekly', now = new Date()): string {
  const step = (repeat === 'daily' ? 1 : 7) * 24 * 60 * 60 * 1000
  let due = new Date(dueAtIso).getTime()
  if (Number.isNaN(due)) due = now.getTime()
  let guard = 0
  do {
    due += step
    guard += 1
  } while (due <= now.getTime() && guard < 400)
  return new Date(due).toISOString()
}

export function spreadDays(times: number, offset: number): number[] {
  const slots = 7
  const count = Math.max(0, Math.min(times, slots))
  const used = new Set<number>()
  const out: number[] = []
  for (let i = 0; i < count; i += 1) {
    let idx = count === 1 ? (offset + 2) % slots : Math.round((i * (slots - 1)) / (count - 1))
    if (count !== 1) idx = (idx + offset) % slots
    let guard = 0
    while (used.has(idx) && guard < slots) {
      idx = (idx + 1) % slots
      guard += 1
    }
    used.add(idx)
    out.push(idx)
  }
  return out.sort((a, b) => a - b)
}

export function frequencyLabel(times: number): string {
  if (times === 1) return 'once a week'
  return `${times}× a week`
}

export function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}
