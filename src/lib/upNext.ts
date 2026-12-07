import { formatClock, resolveTimeZone } from '../dates.ts'
import type { CalendarEvent, Meal, Recipe } from '../types.ts'

export interface UpNextCue {
  kind: 'cook' | 'dinner' | 'event'
  label: string
  detail: string
  urgent: boolean
  meal?: Meal
  recipe?: Recipe
  event?: CalendarEvent
}

function parseHHMM(raw?: string | null): number | null {
  if (!raw) return null
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h < 0 || h > 23 || min < 0 || min > 59) return null
  return h * 60 + min
}

export function currentMinutesInZone(now: Date, timeZone?: string | null): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimeZone(timeZone),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now)
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')
  return h * 60 + m
}

export function formatMinutesAway(mins: number): string {
  const m = Math.max(0, Math.round(mins))
  if (m === 0) return 'now'
  if (m < 60) return `in ${m}m`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem > 0 ? `in ${h}h ${rem}m` : `in ${h}h`
}

/**
 * Finds the single most helpful upcoming cue for Today:
 * - A "Start cooking" countdown when tonight's dinner has a time + recipe prep/cook minutes
 * - Or the next timed event happening today
 * Returns null if nothing timed is coming up today.
 */
export function computeUpNext({
  events,
  meals,
  recipes,
  nowMinutes,
}: {
  events: CalendarEvent[]
  meals: Meal[]
  recipes: Recipe[]
  nowMinutes: number
}): UpNextCue | null {
  type Candidate = { delta: number; cue: UpNextCue }
  const candidates: Candidate[] = []

  for (const ev of events) {
    const start = parseHHMM(ev.startTime)
    if (start === null) continue
    const delta = start - nowMinutes
    if (delta < -15 || delta > 12 * 60) continue
    const timeStr = formatClock(ev.startTime) ?? ''
    candidates.push({
      delta: Math.max(0, delta),
      cue: {
        kind: 'event',
        label: delta <= 0 ? `${ev.title} · Happening now` : `${ev.title} ${formatMinutesAway(delta)}`,
        detail: timeStr,
        urgent: delta <= 20,
        event: ev,
      },
    })
  }

  for (const meal of meals) {
    const dinnerMin = parseHHMM(meal.dinnerTime)
    if (dinnerMin === null) continue
    const recipe = meal.recipeId ? recipes.find((r) => r.id === meal.recipeId) : undefined
    const totalCookMins = (recipe?.prepMinutes ?? 0) + (recipe?.cookMinutes ?? 0)
    if (totalCookMins > 0) {
      const startCookMin = dinnerMin - totalCookMins
      const delta = startCookMin - nowMinutes
      // Show "Start cooking" cue from 2 hours before start until dinner time
      if (delta >= -totalCookMins && delta <= 180) {
        const isNow = delta <= 0
        candidates.push({
          delta: Math.max(0, delta),
          cue: {
            kind: 'cook',
            label: isNow
              ? `Time to cook ${meal.title}`
              : `Start ${meal.title} ${formatMinutesAway(delta)}`,
            detail: `${totalCookMins}m prep & cook · Dinner ${formatClock(meal.dinnerTime) ?? ''}`.trim(),
            urgent: delta <= 15,
            meal,
            recipe,
          },
        })
      }
    } else {
      const delta = dinnerMin - nowMinutes
      if (delta >= 0 && delta <= 180) {
        candidates.push({
          delta,
          cue: {
            kind: 'dinner',
            label: `${meal.title} ${formatMinutesAway(delta)}`,
            detail: formatClock(meal.dinnerTime) ?? '',
            urgent: delta <= 20,
            meal,
            recipe,
          },
        })
      }
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => a.delta - b.delta)
  return candidates[0].cue
}
