const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

export function buildIcs({ name, timeZone = 'America/Chicago', events, chores, meals }) {
  const tz = (typeof timeZone === 'string' && timeZone.trim()) || 'America/Chicago'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hearth//Family//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name || 'Hearth')}`,
    `X-WR-TIMEZONE:${tz}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ]
  for (const event of events) lines.push(...eventLines(event, tz))
  for (const chore of chores) lines.push(...choreLines(chore))
  for (const meal of meals) lines.push(...mealLines(meal, tz))
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

function eventLines(event, tz) {
  if (!event.eventDate && event.daysOfWeek.length === 0) return []
  // A start date + weekdays (not all seven) is a weekly plan that starts on event_date,
  // e.g. Coffee Date on Fridays. Only plain dated plans are day-by-day ranges.
  const datedWeekly = Boolean(event.eventDate) && event.daysOfWeek.length > 0 && event.daysOfWeek.length < 7
  if (event.eventDate && !datedWeekly) return rangedLines(event, tz)
  return vevent({
    uid: `event-${event.id}@hearth`,
    summary: event.title,
    description: eventDescription(event),
    start: datedWeekly ? firstOnOrAfter(event.daysOfWeek, event.eventDate) : anchorDate(event.daysOfWeek, event.endDate),
    allDay: event.allDay || !event.startTime,
    startTime: event.startTime,
    endTime: event.endTime,
    tz,
    rule: weeklyRule(event),
    exdates: event.exceptionDates,
  })
}

function rangedLines(event, tz) {
  const end = event.endDate && event.endDate >= event.eventDate ? event.endDate : event.eventDate
  if (event.exceptionDates.length === 0 && (event.allDay || !event.startTime)) {
    return vevent({
      uid: `event-${event.id}@hearth`,
      summary: event.title,
      description: eventDescription(event),
      start: event.eventDate,
      allDay: true,
      endExclusive: addDays(end, 1),
      tz,
    })
  }
  const lines = []
  for (let day = event.eventDate; day <= end; day = addDays(day, 1)) {
    if (event.exceptionDates.includes(day)) continue
    lines.push(...vevent({
      uid: `event-${event.id}-${day}@hearth`,
      summary: event.title,
      description: eventDescription(event),
      start: day,
      allDay: event.allDay || !event.startTime,
      startTime: event.startTime,
      endTime: event.endTime,
      tz,
    }))
  }
  return lines
}

function weeklyRule(event) {
  const days = [...event.daysOfWeek].sort((a, b) => a - b).map((day) => WEEKDAYS[day]).filter(Boolean)
  if (days.length === 0) return ''
  let rule = `FREQ=WEEKLY;BYDAY=${days.join(',')}`
  if (event.endDate) {
    rule += event.allDay || !event.startTime
      ? `;UNTIL=${compactDate(event.endDate)}`
      : `;UNTIL=${compactDate(event.endDate)}T235959`
  }
  return rule
}

function choreLines(chore) {
  const done = chore.status === 'done' ? 'Done. ' : ''
  const who = chore.assigneeName ? `${chore.assigneeName}. ` : ''
  return vevent({
    uid: `chore-${chore.id}@hearth`,
    summary: chore.name,
    description: `${done}${who}${chore.minutes} min`.trim(),
    start: chore.date,
    allDay: true,
    endExclusive: addDays(chore.date, 1),
    transparent: true,
  })
}

function mealLines(meal, tz) {
  const cook = meal.cookName ? `${meal.cookName} is cooking.` : ''
  return vevent({
    uid: `meal-${meal.id}@hearth`,
    summary: `Dinner: ${meal.title}`,
    description: [cook, meal.notes].filter(Boolean).join(' '),
    start: meal.date,
    allDay: !meal.dinnerTime,
    startTime: meal.dinnerTime,
    endTime: meal.dinnerTime ? addMinutes(meal.dinnerTime, 60) : null,
    transparent: true,
    tz,
  })
}

function vevent(input) {
  const tz = input.tz || 'America/Chicago'
  const stamp = stampNow()
  const lines = [
    'BEGIN:VEVENT',
    `UID:${input.uid}`,
    `DTSTAMP:${stamp}`,
    `SUMMARY:${escapeText(input.summary)}`,
  ]
  if (input.description) lines.push(`DESCRIPTION:${escapeText(input.description)}`)
  if (input.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(input.start)}`)
    lines.push(`DTEND;VALUE=DATE:${compactDate(input.endExclusive ?? addDays(input.start, 1))}`)
  } else {
    const start = input.startTime || '09:00'
    const end = input.endTime || addMinutes(start, 30)
    const endDate = end <= start ? addDays(input.start, 1) : input.start
    lines.push(`DTSTART;TZID=${tz}:${compactDate(input.start)}T${compactTime(start)}`)
    lines.push(`DTEND;TZID=${tz}:${compactDate(endDate)}T${compactTime(end)}`)
  }
  if (input.rule) lines.push(`RRULE:${input.rule}`)
  if (input.exdates?.length) {
    const values = input.exdates.map((day) => input.allDay ? compactDate(day) : `${compactDate(day)}T${compactTime(input.startTime || '09:00')}`)
    lines.push(input.allDay ? `EXDATE;VALUE=DATE:${values.join(',')}` : `EXDATE:${values.join(',')}`)
  }
  lines.push(input.transparent ? 'TRANSP:TRANSPARENT' : 'TRANSP:OPAQUE')
  lines.push('END:VEVENT')
  return lines
}

function eventDescription(event) {
  const parts = []
  if (event.personName) parts.push(event.personName)
  if (event.leaveTime) parts.push(`Leave ${event.leaveTime}`)
  if (event.notes) parts.push(event.notes)
  return parts.join('. ')
}

function firstOnOrAfter(days, startDate) {
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(startDate, offset)
    if (days.includes(weekday(date))) return date
  }
  return startDate
}

function anchorDate(days, endDate) {
  const start = endDate && endDate < '2026-01-04' ? addDays(endDate, -6) : '2026-01-04'
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(start, offset)
    if (days.includes(weekday(date)) && (!endDate || date <= endDate)) return date
  }
  return start
}

function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

function weekday(iso) {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

function addMinutes(value, minutes) {
  const [hour, minute] = value.slice(0, 5).split(':').map(Number)
  const total = (hour * 60 + minute + minutes) % (24 * 60)
  const nextHour = Math.floor(total / 60)
  const nextMinute = total % 60
  return `${String(nextHour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`
}

function compactDate(iso) {
  return iso.slice(0, 10).replaceAll('-', '')
}

function compactTime(value) {
  return `${value.slice(0, 5).replace(':', '')}00`
}

function stampNow() {
  return new Date().toISOString().replaceAll('-', '').replaceAll(':', '').replace(/\.\d{3}Z$/, 'Z')
}

function escapeText(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll(',', '\\,').replaceAll(';', '\\;')
}

function fold(line) {
  if (line.length <= 75) return line
  let output = line.slice(0, 75)
  let rest = line.slice(75)
  while (rest.length > 0) {
    output += `\r\n ${rest.slice(0, 74)}`
    rest = rest.slice(74)
  }
  return output
}
