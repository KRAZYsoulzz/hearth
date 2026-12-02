import { addDays, formatClock, formatMonthDay, householdDateISO, weekdayIndex, WEEKDAY_SHORT } from './dates.ts'
import type { AssistantNote, CalendarEvent, Recipe, Reminder } from './types.ts'
import { filterHiddenEvents } from './lib/hiddenEvents.ts'

/**
 * True when every weekday (0=Sun..6=Sat) is picked. A dated plan with all seven days
 * (e.g. "Thanksgiving Break", Nov 21–29) is really a plain date range.
 */
function allSevenDays(days: number[]): boolean {
  return [0, 1, 2, 3, 4, 5, 6].every((day) => days.includes(day))
}

/**
 * A weekly plan that also carries a start date: event_date is the first day it may happen,
 * days_of_week says which weekdays, end_date (optional) is the last day. Hearth's own editor
 * never saves this shape, but Ember/House Pip and older imports do, e.g. Coffee Date =
 * { event_date: 2026-10-30, days_of_week: [5], end_date: 2028-12-31 }.
 */
export function isDatedWeekly(event: Pick<CalendarEvent, 'eventDate' | 'daysOfWeek'>): boolean {
  return Boolean(event.eventDate) && event.daysOfWeek.length > 0 && !allSevenDays(event.daysOfWeek)
}

export function occursOn(event: CalendarEvent, iso: string): boolean {
  if (event.exceptionDates.includes(iso)) return false
  if (event.daysOfWeek.length > 0) {
    // Weekday picks always win. Before this, a row with a start date AND weekdays was
    // treated as a date range, so a Fridays-only plan showed every day from start to end.
    if (event.eventDate && iso < event.eventDate) return false
    if (event.endDate && iso > event.endDate) return false
    return event.daysOfWeek.includes(weekdayIndex(iso))
  }
  if (event.eventDate) {
    const end = event.endDate && event.endDate >= event.eventDate ? event.endDate : event.eventDate
    return iso >= event.eventDate && iso <= end
  }
  return false
}

export function isRepeating(event: CalendarEvent): boolean {
  return (!event.eventDate && event.daysOfWeek.length > 0) || isDatedWeekly(event)
}

export function canSkipDate(event: CalendarEvent): boolean {
  return isRepeating(event) || Boolean(event.eventDate && event.endDate && event.endDate > event.eventDate)
}

export function normalizeEventTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .replace(/[\s\-_.:,;!?()]/g, '')
    .trim()
}

function isNoSchoolTitle(title: string): boolean {
  const t = title.trim().toLowerCase()
  return (
    t.startsWith('no school') ||
    t === 'christmas break' ||
    t === 'winter break' ||
    t === 'spring break' ||
    t === 'thanksgiving break'
  )
}

export function eventsOnDate(events: CalendarEvent[], iso: string): CalendarEvent[] {
  const matching = filterHiddenEvents(events).filter((event) => occursOn(event, iso))
  // Prefer manual over device, dated over repeating, and timed over all-day
  matching.sort((a, b) => {
    const manualDiff = (a.source === 'device' ? 1 : 0) - (b.source === 'device' ? 1 : 0)
    if (manualDiff !== 0) return manualDiff
    const datedDiff = (b.eventDate ? 1 : 0) - (a.eventDate ? 1 : 0)
    if (datedDiff !== 0) return datedDiff
    const timedDiff = (a.allDay ? 1 : 0) - (b.allDay ? 1 : 0)
    if (timedDiff !== 0) return timedDiff
    return (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99')
  })

  const hasSpecificNoSchool = matching.some((e) => /^no school\s*:/i.test(e.title.trim()))
  const hasAnyNoSchool = matching.some((e) => isNoSchoolTitle(e.title))

  const seenExact = new Set<string>()
  const seenTitleAny = new Map<string, CalendarEvent>()
  const deduped: CalendarEvent[] = []
  for (const event of matching) {
    const trimmed = event.title.trim()
    const normTitle = normalizeEventTitle(trimmed)

    // Hide repeating "School" on days that already have a No School / Break event
    if (hasAnyNoSchool && !event.eventDate && normTitle === 'school') continue
    // Hide generic "No school" / "Christmas Break" when a specific "No School: ..." row is present
    if (hasSpecificNoSchool && (normTitle === 'noschool' || normTitle === 'christmasbreak')) continue

    const key = normTitle
      ? `${normTitle}:${event.allDay ? 'all' : event.startTime ?? 'none'}`
      : `${trimmed.toLowerCase()}:${event.startTime ?? ''}`
    if (seenExact.has(key)) continue

    // Also collapse when the same normalized title appears as both timed + all-day,
    // or as two synced device copies at different times on the same day (e.g. PayDay vs Pay Day 23:00).
    if (normTitle) {
      const prior = seenTitleAny.get(normTitle)
      if (prior) {
        const oneAllDay = Boolean(prior.allDay) || Boolean(event.allDay)
        const bothDevice = prior.source === 'device' && event.source === 'device'
        if (oneAllDay || bothDevice) continue
      }
      seenTitleAny.set(normTitle, event)
    }

    seenExact.add(key)
    deduped.push(event)
  }
  return deduped.sort((a, b) => sortKey(a) - sortKey(b) || a.title.localeCompare(b.title))
}

function placedOnCalendar(event: CalendarEvent): boolean {
  return Boolean(event.eventDate) || event.daysOfWeek.length > 0
}

export function unscheduledEvents(events: CalendarEvent[]): CalendarEvent[] {
  return events.filter((event) => {
    if (placedOnCalendar(event)) return false
    const title = event.title.trim().toLowerCase()
    const covered = events.some((other) =>
      other.id !== event.id
      && other.personId === event.personId
      && other.title.trim().toLowerCase() === title
      && placedOnCalendar(other),
    )
    return !covered
  })
}

export function describeDays(event: CalendarEvent): string {
  if (event.eventDate && !isDatedWeekly(event)) {
    if (event.endDate && event.endDate > event.eventDate) return `${formatMonthDay(event.eventDate)}–${formatMonthDay(event.endDate)}`
    return 'Just this date'
  }
  if (event.daysOfWeek.length === 0) return 'Days not set'
  const order = [...event.daysOfWeek].sort((a, b) => a - b)
  let label = 'Every day'
  if (order.length !== 7) label = order.join(',') === '1,2,3,4,5' ? 'Mon–Fri' : order.map((day) => WEEKDAY_SHORT[day] ?? '').join(', ')
  if (event.endDate) label = `${label} until ${formatMonthDay(event.endDate)}`
  return label
}

export function recipeTiming(recipe: Recipe): string {
  const parts: string[] = []
  if (recipe.prepMinutes != null) parts.push(`${recipe.prepMinutes} min prep`)
  if (recipe.cookMinutes != null) parts.push(`${recipe.cookMinutes} min cook`)
  if (recipe.servings != null) parts.push(`Serves ${recipe.servings}`)
  return parts.join(' · ')
}

export function formatSpan(event: CalendarEvent): string {
  if (event.allDay) return 'All day'
  const start = formatClock(event.startTime)
  const end = formatClock(event.endTime)
  const leave = formatClock(event.leaveTime)
  let main = 'Anytime'
  if (start && end) main = `${start}–${end}`
  else if (start) main = start
  else if (end) main = `until ${end}`
  if (leave) main = `Leave ${leave} · ${main}`
  return main
}

export function visibleNotes(notes: AssistantNote[], today: string): AssistantNote[] {
  const start = addDays(today, -3)
  const yesterday = addDays(today, -1)
  const hasTodayDebrief = notes.some((n) => !n.dismissed && n.noteType === 'debrief' && n.noteDate === today)
  return notes
    .filter((note) => {
      if (note.dismissed) return false
      if (note.noteDate === today) return true
      if (!hasTodayDebrief && note.noteType === 'debrief' && note.noteDate === yesterday) return true
      return note.noteType === 'conflict' && note.noteDate >= start && note.noteDate <= today
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function dueReminders(reminders: Reminder[], today: string, timeZone?: string | null): Reminder[] {
  return reminders
    .filter((reminder) => !reminder.done && householdDateISO(reminder.dueAt, timeZone) <= today)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
}

export function repeatLabel(repeat: Reminder['repeat']): string {
  if (repeat === 'daily') return 'Daily'
  if (repeat === 'weekly') return 'Weekly'
  return 'Once'
}

export function safeHttpUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    const url = new URL(trimmed)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString()
  } catch {
    return null
  }
  return null
}

function sortKey(event: CalendarEvent): number {
  if (event.allDay) return -1
  return minutes(event.leaveTime ?? event.startTime)
}

function minutes(value: string | null): number {
  if (!value) return 24 * 60 + 1
  const [h, m] = value.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return 24 * 60 + 1
  return h * 60 + m
}
