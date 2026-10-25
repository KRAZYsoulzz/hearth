export function deviceEventDate(ms: number, allDay: boolean): string {
  const date = new Date(ms)
  const y = allDay ? date.getUTCFullYear() : date.getFullYear()
  const m = String((allDay ? date.getUTCMonth() : date.getMonth()) + 1).padStart(2, '0')
  const d = String(allDay ? date.getUTCDate() : date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function deviceEventDayOfWeek(ms: number, allDay: boolean): number {
  const date = new Date(ms)
  return allDay ? date.getUTCDay() : date.getDay()
}

export function deviceAllDayEndDate(startMs: number, endMs: number | null | undefined): string | null {
  if (endMs == null) return null
  const startDate = deviceEventDate(startMs, true)
  const inclusiveEndDate = deviceEventDate(endMs - 1, true)
  if (inclusiveEndDate <= startDate) return null
  return inclusiveEndDate
}
