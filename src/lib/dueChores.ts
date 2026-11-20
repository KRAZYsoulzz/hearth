import { choreDays } from './choreDays.ts'
import { spreadDays, sundayOnOrBefore, weekDates } from '../dates.ts'
import type { Chore, ChoreInstance, Data } from '../types.ts'

/**
 * Returns planned weekday slots (0=Sun..6=Sat) for a chore.
 * Uses choreDays if explicit days or timesPerWeek >= 7, otherwise spreadDays with index/sortOrder.
 */
export function choreSlots(
  chore: { daysOfWeek?: number[] | null; timesPerWeek?: number; sortOrder?: number },
  index: number = chore.sortOrder ?? 0,
): number[] {
  return choreDays(chore) ?? spreadDays(chore.timesPerWeek ?? 1, index)
}

/**
 * Returns planned ISO dates for a chore or a map of choreId -> dates for all chores in a week.
 */
export function plannedDates(chore: Chore, weekStart: string, index?: number): string[]
export function plannedDates(data: Pick<Data, 'chores'>, weekStart: string): Map<string, string[]>
export function plannedDates(
  target: Chore | Pick<Data, 'chores'>,
  weekStart: string,
  index?: number,
): string[] | Map<string, string[]> {
  const days = weekDates(weekStart)
  if ('chores' in target && Array.isArray(target.chores)) {
    const map = new Map<string, string[]>()
    target.chores.forEach((c, idx) => {
      const slots = choreSlots(c, idx)
      map.set(
        c.id,
        slots.map((s) => days[s]).filter((d): d is string => Boolean(d)),
      )
    })
    return map
  }
  const chore = target as Chore
  const slots = choreSlots(chore, index ?? chore.sortOrder ?? 0)
  return slots.map((s) => days[s]).filter((d): d is string => Boolean(d))
}

/** `${choreId}:${date}` for every chore day that exists, shown or removed (skipped). */
export function takenChoreDays(data: Pick<Data, 'instances' | 'skippedInstances'>): Set<string> {
  const keys = new Set(data.instances.map((item) => `${item.choreId}:${item.date}`))
  for (const item of data.skippedInstances ?? []) keys.add(`${item.choreId}:${item.date}`)
  return keys
}

/**
 * Returns chores that have no instance in the given week.
 * A chore day someone removed (skipped) counts as handled, so it isn't laid out again.
 */
export function missingWeekChores(
  data: Pick<Data, 'chores' | 'instances' | 'skippedInstances'>,
  weekStart: string,
): Chore[] {
  const days = weekDates(weekStart)
  const daysSet = new Set(days)
  const choresWithInstances = new Set(
    [...data.instances, ...(data.skippedInstances ?? [])]
      .filter((item) => daysSet.has(item.date))
      .map((item) => item.choreId),
  )
  return data.chores.filter((chore) => !choresWithInstances.has(chore.id))
}

/**
 * Returns instances scheduled on date, and chores planned for date that have no instance on date.
 */
export function dueChoresOn(
  data: Pick<Data, 'chores' | 'instances' | 'skippedInstances'>,
  date: string,
): { instances: ChoreInstance[]; missing: Chore[] } {
  const instances = data.instances.filter((item) => item.date === date)
  const presentChoreIds = new Set(instances.map((item) => item.choreId))
  // A chore day someone removed isn't "missing" either.
  for (const item of data.skippedInstances ?? []) if (item.date === date) presentChoreIds.add(item.choreId)
  const weekStart = sundayOnOrBefore(date)
  const planned = plannedDates(data, weekStart)
  const missing = data.chores.filter((chore) => {
    if (presentChoreIds.has(chore.id)) return false
    const dates = planned.get(chore.id)
    return dates ? dates.includes(date) : false
  })
  return { instances, missing }
}
