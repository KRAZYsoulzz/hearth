import { addDays, formatClock, localDateISO, weekdayIndex, WEEKDAY_SHORT } from './dates.ts'
import type { AssistantNote, CalendarEvent, Reminder } from './types.ts'

export function eventsOnDate(events: CalendarEvent[], iso: string): CalendarEvent[] {
  const day = weekdayIndex(iso)
  return events
    .filter((event) => (event.eventDate ? event.eventDate === iso : event.daysOfWeek.includes(day)))
    .sort((a, b) => minutes(a.leaveTime ?? a.startTime) - minutes(b.leaveTime ?? b.startTime) || a.title.localeCompare(b.title))
}

export function unscheduledEvents(events: CalendarEvent[]): CalendarEvent[] {
  return events.filter((event) => !event.eventDate && event.daysOfWeek.length === 0)
}

export function describeDays(days: number[], eventDate: string | null): string {
  if (eventDate) return 'Just this date'
  if (days.length === 0) return 'Days not set'
  if (days.length === 7) return 'Every day'
  const order = [...days].sort((a, b) => a - b)
  if (order.join(',') === '1,2,3,4,5') return 'Mon–Fri'
  return order.map((day) => WEEKDAY_SHORT[day] ?? '').join(', ')
}

export function formatSpan(event: CalendarEvent): string {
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
  return notes
    .filter((note) => {
      if (note.dismissed) return false
      if (note.noteDate === today) return true
      return note.noteType === 'conflict' && note.noteDate >= start && note.noteDate <= today
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function dueReminders(reminders: Reminder[], today: string): Reminder[] {
  return reminders
    .filter((reminder) => !reminder.done && localDateISO(new Date(reminder.dueAt)) <= today)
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

function minutes(value: string | null): number {
  if (!value) return 24 * 60 + 1
  const [h, m] = value.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return 24 * 60 + 1
  return h * 60 + m
}
