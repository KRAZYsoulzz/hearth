export function deviceEventDate(ms: number | string, allDay: boolean): string {
  const num = typeof ms === 'number' ? ms : Number(ms)
  const date = Number.isFinite(num) ? new Date(num) : new Date(ms)
  const y = allDay ? date.getUTCFullYear() : date.getFullYear()
  const m = String((allDay ? date.getUTCMonth() : date.getMonth()) + 1).padStart(2, '0')
  const d = String(allDay ? date.getUTCDate() : date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function deviceEventDayOfWeek(ms: number | string, allDay: boolean): number {
  const num = typeof ms === 'number' ? ms : Number(ms)
  const date = Number.isFinite(num) ? new Date(num) : new Date(ms)
  return allDay ? date.getUTCDay() : date.getDay()
}

export function deviceAllDayEndDate(
  startMs: number | string,
  endMs: number | string | null | undefined,
): string | null {
  if (endMs == null) return null
  const endNum = typeof endMs === 'number' ? endMs : Number(endMs)
  const startNum = typeof startMs === 'number' ? startMs : Number(startMs)
  if (Number.isFinite(endNum) && Number.isFinite(startNum) && endNum <= startNum) return null
  const startDate = deviceEventDate(startMs, true)
  const endAdjusted = typeof endMs === 'number' ? endMs - 1 : (Number.isFinite(endNum) ? endNum - 1 : endMs)
  const inclusiveEndDate = deviceEventDate(endAdjusted, true)
  if (inclusiveEndDate <= startDate) return null
  return inclusiveEndDate
}
