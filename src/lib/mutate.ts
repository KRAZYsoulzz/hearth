import { advanceDue, chicagoDateISO, sundayOnOrBefore, weekDates } from '../dates.ts'
import { choreSlots, missingWeekChores, takenChoreDays } from './dueChores.ts'
import { choreDays } from './choreDays.ts'
import { findMatchingGrocery } from './groceries.ts'
import {
  choreToRow,
  eventToRow,
  calendarFeedToRow,
  groceryToRow,
  honeyDoDetailToRow,
  honeyDoItemToRow,
  pushDeviceToRow,
  recipeToRow,
  instanceToRow,
  mealToRow,
  messageToRow,
  personToRow,
  reminderToRow,
  type TableName,
} from './rows.ts'
import { plainIngredient, scaleIngredient } from '../recipeStyle.ts'
import { safeHttpUrl } from '../schedule.ts'
import { isLegacyManualDuplicate } from './calendarDedupe.ts'
import { DEFAULT_NOTIFY } from '../types.ts'
import type {
  AvatarId,
  CalendarFeed,
  CalendarEvent,
  EventSource,
  Chore,
  ChoreInstance,
  Data,
  HoneyDoDetail,
  HoneyDoDetailAddedByType,
  HoneyDoDetailKind,
  HoneyDoItem,
  Household,
  Meal,
  Message,
  MessageAddressee,
  MessageStatus,
  NotifyPrefs,
  Person,
  PushDevice,
  Recipe,
  RecipeKind,
  Reminder,
  Repeat,
  ShareScope,
  Status,
} from '../types.ts'

export type HouseholdSettingsPatch = Partial<
  Pick<
    Household,
    | 'name'
    | 'assistantName'
    | 'builtInAssistant'
    | 'assistantMemory'
    | 'debriefStyle'
    | 'debriefIncludeTomorrow'
    | 'honeyDoLabel'
    | 'showNutrition'
    | 'bannerPhotoPath'
    | 'locationName'
    | 'latitude'
    | 'longitude'
    | 'timezone'
  >
>

export type Change =
  | { type: 'insert'; table: TableName; row: Record<string, unknown> }
  | { type: 'update'; table: TableName; id: string; patch: Record<string, unknown> }
  | { type: 'delete'; table: TableName; id: string; eventId?: string; householdId?: string; match?: Record<string, unknown> }
  | { type: 'rename-household'; name: string }
  | { type: 'update-household'; patch: HouseholdSettingsPatch }
  | { type: 'see-assistant' }
  | { type: 'rpc'; fn: string; args: Record<string, unknown> }
  /** Mark a chore day removed (status 'skipped'); falls back to a delete before migration 032. */
  | { type: 'skip-instance'; id: string }

export type Result = { data: Data; changes: Change[]; error?: string }

function uid(): string {
  return crypto.randomUUID()
}

function fail(data: Data, error: string): Result {
  return { data, changes: [], error }
}

function nextOrder(items: { sortOrder: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1
}

export function renameHousehold(data: Data, name: string): Result {
  const clean = name.trim()
  if (!clean || clean.length > 80) return fail(data, 'Give the hearth a short name.')
  return {
    data: { ...data, household: { ...data.household, name: clean } },
    changes: [{ type: 'rename-household', name: clean }],
  }
}

export function updateHouseholdSettings(data: Data, patch: HouseholdSettingsPatch): Result {
  const name = patch.name !== undefined ? patch.name.trim() : data.household.name
  if (!name || name.length > 80) return fail(data, 'Give the hearth a short name.')
  const assistantName = patch.assistantName !== undefined ? patch.assistantName.trim() : (data.household.assistantName ?? 'House Pip')
  if (!assistantName || assistantName.length > 60) return fail(data, 'Give the assistant a short name.')
  const builtInAssistant = patch.builtInAssistant !== undefined ? patch.builtInAssistant : (data.household.builtInAssistant !== false)
  const assistantMemory = patch.assistantMemory !== undefined ? patch.assistantMemory.trim().slice(0, 8000) : (data.household.assistantMemory ?? '')
  const debriefStyle = patch.debriefStyle !== undefined ? patch.debriefStyle : (data.household.debriefStyle ?? 'detailed')
  const debriefIncludeTomorrow = patch.debriefIncludeTomorrow !== undefined ? patch.debriefIncludeTomorrow : (data.household.debriefIncludeTomorrow ?? true)
  const honeyDoLabel = patch.honeyDoLabel !== undefined ? patch.honeyDoLabel.trim() : (data.household.honeyDoLabel ?? 'Honey-Do List')
  if (!honeyDoLabel || honeyDoLabel.length > 40) return fail(data, 'Give the list a short name (1–40 characters).')
  const showNutrition = patch.showNutrition !== undefined ? patch.showNutrition : (data.household.showNutrition !== false)
  const bannerPhotoPath = patch.bannerPhotoPath !== undefined ? patch.bannerPhotoPath : (data.household.bannerPhotoPath ?? null)
  const locationName = patch.locationName !== undefined ? (patch.locationName?.trim() || null) : (data.household.locationName ?? null)
  if (locationName && locationName.length > 80) return fail(data, 'Location name is too long.')
  const latitude = patch.latitude !== undefined ? patch.latitude : (data.household.latitude ?? null)
  const longitude = patch.longitude !== undefined ? patch.longitude : (data.household.longitude ?? null)
  if ((latitude === null) !== (longitude === null)) return fail(data, 'Latitude and longitude must be set together.')
  if (latitude !== null && (Number.isNaN(latitude) || latitude < -90 || latitude > 90)) return fail(data, 'Invalid latitude.')
  if (longitude !== null && (Number.isNaN(longitude) || longitude < -180 || longitude > 180)) return fail(data, 'Invalid longitude.')
  const timezone = patch.timezone !== undefined ? (patch.timezone?.trim() || null) : (data.household.timezone ?? null)
  if (timezone && timezone.length > 64) return fail(data, 'Invalid timezone.')

  const household: Household = {
    ...data.household,
    name,
    assistantName,
    builtInAssistant,
    assistantMemory,
    debriefStyle,
    debriefIncludeTomorrow,
    honeyDoLabel,
    showNutrition,
    bannerPhotoPath,
    locationName,
    latitude,
    longitude,
    timezone,
  }
  const changePatch: HouseholdSettingsPatch = {
    name,
    assistantName,
    debriefStyle,
    debriefIncludeTomorrow,
    showNutrition,
  }
  if (patch.builtInAssistant !== undefined) changePatch.builtInAssistant = builtInAssistant
  if (patch.assistantMemory !== undefined) changePatch.assistantMemory = assistantMemory
  if (patch.honeyDoLabel !== undefined) changePatch.honeyDoLabel = honeyDoLabel
  if (patch.bannerPhotoPath !== undefined) changePatch.bannerPhotoPath = bannerPhotoPath
  if (patch.locationName !== undefined) changePatch.locationName = locationName
  if (patch.latitude !== undefined) changePatch.latitude = latitude
  if (patch.longitude !== undefined) changePatch.longitude = longitude
  if (patch.timezone !== undefined) changePatch.timezone = timezone
  return {
    data: { ...data, household },
    changes: [{
      type: 'update-household',
      patch: changePatch,
    }],
  }
}

export function addPerson(data: Data, input: { name: string; color: string; avatar: AvatarId }): Result {
  const name = input.name.trim()
  if (!name || name.length > 40) return fail(data, 'Add a name first.')
  const person: Person = { id: uid(), name, color: input.color, avatar: input.avatar, sortOrder: nextOrder(data.people), notify: { ...DEFAULT_NOTIFY } }
  return {
    data: { ...data, people: [...data.people, person] },
    changes: [{ type: 'insert', table: 'people', row: personToRow(person, data.household.id) }],
  }
}

export function updatePerson(data: Data, id: string, patch: Partial<Pick<Person, 'name' | 'color' | 'avatar' | 'avatarPhotoPath' | 'foodProfile'>>): Result {
  const current = data.people.find((person) => person.id === id)
  if (!current) return fail(data, 'That person is gone.')
  const name = patch.name === undefined ? current.name : patch.name.trim()
  if (!name || name.length > 40) return fail(data, 'Add a name first.')
  const next: Person = { ...current, ...patch, name }
  const rowPatch: Record<string, unknown> = {}
  if (patch.name !== undefined) rowPatch.name = name
  if (patch.color !== undefined) rowPatch.color = patch.color
  if (patch.avatar !== undefined) rowPatch.avatar = patch.avatar
  if (patch.avatarPhotoPath !== undefined) rowPatch.avatar_photo_path = patch.avatarPhotoPath ?? null
  if (patch.foodProfile !== undefined) rowPatch.food_profile = patch.foodProfile ?? {}
  return {
    data: { ...data, people: data.people.map((person) => (person.id === id ? next : person)) },
    changes: [{ type: 'update', table: 'people', id, patch: rowPatch }],
  }
}

export function removePerson(data: Data, id: string): Result {
  return {
    data: {
      ...data,
      people: data.people.filter((person) => person.id !== id),
      instances: data.instances.map((item) => {
        if (item.assigneeId !== id && !item.assigneeIds.includes(id)) return item
        const assigneeIds = item.assigneeIds.filter((pid) => pid !== id)
        return { ...item, assigneeId: assigneeIds[0] ?? null, assigneeIds }
      }),
      meals: data.meals.map((meal) => {
        if (meal.cookId !== id && !meal.cookIds.includes(id)) return meal
        const cookIds = meal.cookIds.filter((pid) => pid !== id)
        return { ...meal, cookId: cookIds[0] ?? null, cookIds }
      }),
      events: data.events.map((event) => (event.personId === id ? { ...event, personId: null } : event)),
      messages: data.messages.map((message) => (message.personId === id ? { ...message, personId: null } : message)),
      reminders: data.reminders.map((reminder) => (reminder.personId === id ? { ...reminder, personId: null } : reminder)),
    },
    changes: [{ type: 'delete', table: 'people', id }],
  }
}

/** Usual assignees for a chore, limited to people still in this hearth. */
function choreDefaultAssignees(data: Data, chore: Chore): string[] {
  const ids = Array.isArray(chore.assigneeIds) ? chore.assigneeIds : []
  return ids.filter((id) => data.people.some((person) => person.id === id))
}

export function fillDailyChores(data: Data, weekStart: string, today: string, choreIds?: string[]): Result {
  const allWeekDays = weekDates(weekStart)
  const targetChores = data.chores.filter(
    (c) => choreDays(c) !== null && (!choreIds || choreIds.includes(c.id)),
  )
  if (targetChores.length === 0) {
    return { data, changes: [] }
  }

  const existing = takenChoreDays(data)
  const newInstances: ChoreInstance[] = []
  const changes: Change[] = []

  for (const chore of targetChores) {
    const days = choreSlots(chore)
    const assigneeIds = choreDefaultAssignees(data, chore)
    for (const dayIndex of days) {
      const date = allWeekDays[dayIndex]
      if (!date || date < today) continue
      const key = `${chore.id}:${date}`
      if (!existing.has(key)) {
        existing.add(key)
        const instance: ChoreInstance = {
          id: uid(),
          choreId: chore.id,
          date,
          assigneeId: assigneeIds[0] ?? null,
          assigneeIds: [...assigneeIds],
          status: 'todo',
        }
        newInstances.push(instance)
        changes.push({
          type: 'insert',
          table: 'chore_instances',
          row: instanceToRow(instance, data.household.id),
        })
      }
    }
  }

  if (newInstances.length === 0) {
    return { data, changes: [] }
  }

  return {
    data: {
      ...data,
      instances: [...data.instances, ...newInstances],
    },
    changes,
  }
}

export function addChore(
  data: Data,
  input: { name: string; timesPerWeek?: number; durationMinutes: number; daysOfWeek?: number[] | null; assigneeIds?: string[] },
  today = chicagoDateISO(),
): Result {
  const name = input.name.trim()
  if (!name || name.length > 80) return fail(data, 'Name the chore.')
  if (input.daysOfWeek !== undefined && input.daysOfWeek !== null && input.daysOfWeek.length === 0) {
    return fail(data, 'Pick at least one day.')
  }
  const daysOfWeek = input.daysOfWeek && input.daysOfWeek.length > 0
    ? [...new Set(input.daysOfWeek)].sort((a, b) => a - b)
    : (input.daysOfWeek ?? null)
  const times = daysOfWeek && daysOfWeek.length > 0
    ? daysOfWeek.length
    : clamp(input.timesPerWeek ?? 1, 1, 14)
  const minutes = clamp(input.durationMinutes, 1, 480)
  const chore: Chore = {
    id: uid(),
    name,
    timesPerWeek: times,
    durationMinutes: minutes,
    sortOrder: nextOrder(data.chores),
    daysOfWeek,
    assigneeIds: (input.assigneeIds ?? []).filter((pid) => data.people.some((p) => p.id === pid)),
  }
  const dataWithChore: Data = { ...data, chores: [...data.chores, chore] }
  const choreChange: Change = { type: 'insert', table: 'chores', row: choreToRow(chore, data.household.id) }

  if (choreDays(chore) !== null) {
    const weekStart = sundayOnOrBefore(today)
    const fillResult = fillDailyChores(dataWithChore, weekStart, today, [chore.id])
    return {
      data: fillResult.data,
      changes: [choreChange, ...fillResult.changes],
    }
  }

  return {
    data: dataWithChore,
    changes: [choreChange],
  }
}

export function updateChore(
  data: Data,
  id: string,
  input: { name: string; timesPerWeek?: number; durationMinutes: number; daysOfWeek?: number[] | null; assigneeIds?: string[] },
  today = chicagoDateISO(),
): Result {
  const current = data.chores.find((chore) => chore.id === id)
  if (!current) return fail(data, 'That chore is gone.')
  const name = input.name.trim()
  if (!name || name.length > 80) return fail(data, 'Name the chore.')
  if (input.daysOfWeek !== undefined && input.daysOfWeek !== null && input.daysOfWeek.length === 0) {
    return fail(data, 'Pick at least one day.')
  }
  const daysOfWeek = input.daysOfWeek !== undefined
    ? (input.daysOfWeek && input.daysOfWeek.length > 0 ? [...new Set(input.daysOfWeek)].sort((a, b) => a - b) : input.daysOfWeek)
    : current.daysOfWeek
  const times = daysOfWeek && daysOfWeek.length > 0
    ? daysOfWeek.length
    : clamp(input.timesPerWeek ?? current.timesPerWeek, 1, 14)
  const next: Chore = {
    ...current,
    name,
    timesPerWeek: times,
    durationMinutes: clamp(input.durationMinutes, 1, 480),
    daysOfWeek,
    assigneeIds: input.assigneeIds !== undefined
      ? input.assigneeIds.filter((pid) => data.people.some((p) => p.id === pid))
      : (current.assigneeIds ?? []),
  }
  const dataWithChore: Data = { ...data, chores: data.chores.map((chore) => (chore.id === id ? next : chore)) }
  const choreChange: Change = {
    type: 'update',
    table: 'chores',
    id,
    patch: {
      name: next.name,
      times_per_week: next.timesPerWeek,
      duration_minutes: next.durationMinutes,
      days_of_week: next.daysOfWeek,
      assignee_ids: next.assigneeIds ?? [],
    },
  }

  if (choreDays(next) !== null) {
    const weekStart = sundayOnOrBefore(today)
    const fillResult = fillDailyChores(dataWithChore, weekStart, today, [next.id])
    return {
      data: fillResult.data,
      changes: [choreChange, ...fillResult.changes],
    }
  }

  return {
    data: dataWithChore,
    changes: [choreChange],
  }
}

export function removeChore(data: Data, id: string): Result {
  return {
    data: {
      ...data,
      chores: data.chores.filter((chore) => chore.id !== id),
      instances: data.instances.filter((item) => item.choreId !== id),
    },
    changes: [{ type: 'delete', table: 'chores', id }],
  }
}

export function addInstance(data: Data, choreId: string, date: string, assigneeIds: string[] = []): Result {
  if (!data.chores.some((chore) => chore.id === choreId)) return fail(data, 'Pick a chore.')
  if (data.instances.some((item) => item.choreId === choreId && item.date === date)) {
    return fail(data, 'That chore is already on this day.')
  }
  const cleanIds = assigneeIds.filter((id) => data.people.some((p) => p.id === id))
  // Putting back a chore day that was removed: revive the same row (chore_id + date is unique).
  const skipped = (data.skippedInstances ?? []).find((item) => item.choreId === choreId && item.date === date)
  if (skipped) {
    const revived: ChoreInstance = { id: skipped.id, choreId, date, assigneeId: cleanIds[0] ?? null, assigneeIds: cleanIds, status: 'todo' }
    return {
      data: {
        ...data,
        instances: [...data.instances, revived],
        skippedInstances: (data.skippedInstances ?? []).filter((item) => item.id !== skipped.id),
      },
      changes: [{ type: 'update', table: 'chore_instances', id: skipped.id, patch: { status: 'todo', assignee_id: revived.assigneeId, assignee_ids: revived.assigneeIds } }],
    }
  }
  const instance: ChoreInstance = { id: uid(), choreId, date, assigneeId: cleanIds[0] ?? null, assigneeIds: cleanIds, status: 'todo' }
  return {
    data: { ...data, instances: [...data.instances, instance] },
    changes: [{ type: 'insert', table: 'chore_instances', row: instanceToRow(instance, data.household.id) }],
  }
}

export function setInstance(data: Data, id: string, patch: { assigneeId?: string | null; assigneeIds?: string[]; status?: Status }): Result {
  const current = data.instances.find((item) => item.id === id)
  if (!current) return fail(data, 'That chore left the day.')
  const nextIds = patch.assigneeIds !== undefined
    ? [...new Set(patch.assigneeIds.filter((pid) => data.people.some((person) => person.id === pid)))]
    : patch.assigneeId !== undefined
      ? (patch.assigneeId ? [patch.assigneeId] : [])
      : current.assigneeIds
  const next: ChoreInstance = {
    ...current,
    assigneeId: nextIds[0] ?? null,
    assigneeIds: nextIds,
    status: patch.status ?? current.status,
  }
  const rowPatch: Record<string, unknown> = {}
  if (patch.assigneeIds !== undefined || patch.assigneeId !== undefined) {
    rowPatch.assignee_id = next.assigneeId
    rowPatch.assignee_ids = next.assigneeIds
  }
  if (patch.status !== undefined) rowPatch.status = patch.status
  return {
    data: { ...data, instances: data.instances.map((item) => (item.id === id ? next : item)) },
    changes: [{ type: 'update', table: 'chore_instances', id, patch: rowPatch }],
  }
}

export function removeInstance(data: Data, id: string): Result {
  const current = data.instances.find((item) => item.id === id)
  if (!current) return { data, changes: [] }
  // Don't hard-delete: the notify sweep (every 10 min), ensure_daily_chore_instances and
  // fillDailyChores re-create any missing chore day, so a deleted chore came right back.
  return {
    data: {
      ...data,
      instances: data.instances.filter((item) => item.id !== id),
      skippedInstances: [...(data.skippedInstances ?? []), { id, choreId: current.choreId, date: current.date }],
    },
    changes: [{ type: 'skip-instance', id }],
  }
}

export function moveInstanceToDate(data: Data, id: string, date: string): Result {
  const current = data.instances.find((item) => item.id === id)
  if (!current) return fail(data, 'That chore left the day.')
  if (current.date === date) return { data, changes: [] }
  if (data.instances.some((item) => item.id !== id && item.choreId === current.choreId && item.date === date)) {
    return fail(data, 'That chore is already on this day.')
  }
  const next: ChoreInstance = { ...current, date }
  return {
    data: { ...data, instances: data.instances.map((item) => (item.id === id ? next : item)) },
    changes: [{ type: 'update', table: 'chore_instances', id, patch: { scheduled_date: date } }],
  }
}

export function planWeek(data: Data, weekStart: string, today?: string): Result {
  const days = weekDates(weekStart)
  const instances = [...data.instances]
  const changes: Change[] = []
  const missing = new Set(missingWeekChores(data, weekStart).map((c) => c.id))
  const taken = takenChoreDays(data)
  data.chores.forEach((chore, index) => {
    if (!missing.has(chore.id)) return
    const slots = choreSlots(chore, index)
    const assigneeIds = choreDefaultAssignees(data, chore)
    for (const slot of slots) {
      const date = days[slot] ?? days[0]
      if (today && date < today) continue
      if (taken.has(`${chore.id}:${date}`)) continue
      taken.add(`${chore.id}:${date}`)
      const instance: ChoreInstance = { id: uid(), choreId: chore.id, date, assigneeId: assigneeIds[0] ?? null, assigneeIds: [...assigneeIds], status: 'todo' }
      instances.push(instance)
      changes.push({ type: 'insert', table: 'chore_instances', row: instanceToRow(instance, data.household.id) })
    }
  })
  if (changes.length === 0) {
    return { data, changes: [] }
  }
  return { data: { ...data, instances }, changes }
}

export type MealInput = { id?: string; date: string; title: string; notes: string; recipeUrl: string; cookId?: string | null; cookIds?: string[]; dinnerTime: string | null; recipeId?: string | null }

export function saveMeal(data: Data, input: MealInput): Result {
  const title = input.title.trim()
  if (!title || title.length > 80) return fail(data, 'Name the dinner.')
  const recipe = safeHttpUrl(input.recipeUrl)
  if (recipe === null) return fail(data, 'Use a full http or https link.')
  const rawCooks = input.cookIds !== undefined ? input.cookIds : input.cookId ? [input.cookId] : []
  if (rawCooks.some((id) => !data.people.some((person) => person.id === id))) return fail(data, 'That cook is not in the hearth.')
  const cookIds = [...new Set(rawCooks)]
  const cookId = cookIds[0] ?? null
  const dinnerTime = emptyTime(input.dinnerTime)
  if (input.id) {
    const current = data.meals.find((meal) => meal.id === input.id)
    if (!current) return fail(data, 'That dinner is gone.')
    const next: Meal = { ...current, date: input.date, title, notes: input.notes.trim(), recipeUrl: recipe, cookId, cookIds, dinnerTime, recipeId: input.recipeId === undefined ? current.recipeId : input.recipeId }
    return {
      data: { ...data, meals: data.meals.map((meal) => (meal.id === next.id ? next : meal)) },
      changes: [{
        type: 'update',
        table: 'meals',
        id: next.id,
        patch: { meal_date: next.date, title: next.title, notes: next.notes, recipe_url: next.recipeUrl, cook_id: next.cookId, cook_ids: next.cookIds, dinner_time: next.dinnerTime, recipe_id: next.recipeId },
      }],
    }
  }
  const meal: Meal = { id: uid(), date: input.date, title, notes: input.notes.trim(), recipeUrl: recipe, cookId, cookIds, dinnerTime, recipeId: input.recipeId ?? null }
  return {
    data: { ...data, meals: [...data.meals, meal] },
    changes: [{ type: 'insert', table: 'meals', row: mealToRow(meal, data.household.id) }],
  }
}

export function removeMeal(data: Data, id: string): Result {
  return {
    data: { ...data, meals: data.meals.filter((meal) => meal.id !== id) },
    changes: [{ type: 'delete', table: 'meals', id }],
  }
}

export function addGrocery(data: Data, name: string): Result {
  const clean = name.trim()
  if (!clean || clean.length > 80) return fail(data, 'Add an item.')
  const found = findMatchingGrocery(data.groceries, clean)
  if (found) {
    return {
      data: {
        ...data,
        groceries: data.groceries.map((g) => (g.id === found.match.id ? { ...g, name: found.mergedName } : g)),
      },
      changes: [{
        type: 'rpc',
        fn: 'add_grocery',
        args: {
          p_household: data.household.id,
          p_name: clean,
          p_id: null,
        },
      }],
    }
  }
  const item = { id: uid(), name: clean, done: false, sortOrder: nextOrder(data.groceries) }
  return {
    data: { ...data, groceries: [...data.groceries, item] },
    changes: [{
      type: 'rpc',
      fn: 'add_grocery',
      args: {
        p_household: data.household.id,
        p_name: clean,
        p_id: item.id,
      },
    }],
  }
}

export function toggleGrocery(data: Data, id: string): Result {
  const current = data.groceries.find((item) => item.id === id)
  if (!current) return fail(data, 'That item is gone.')
  const done = !current.done
  return {
    data: { ...data, groceries: data.groceries.map((item) => (item.id === id ? { ...item, done } : item)) },
    changes: [{ type: 'update', table: 'grocery_items', id, patch: { done } }],
  }
}

export function removeGrocery(data: Data, id: string): Result {
  return {
    data: { ...data, groceries: data.groceries.filter((item) => item.id !== id) },
    changes: [{ type: 'delete', table: 'grocery_items', id }],
  }
}

export function updateGrocery(data: Data, id: string, name: string): Result {
  const clean = name.trim()
  if (!clean || clean.length > 80) return fail(data, 'Add an item.')
  const current = data.groceries.find((item) => item.id === id)
  if (!current) return fail(data, 'That item is gone.')
  if (current.name === clean) return { data, changes: [] }
  return {
    data: { ...data, groceries: data.groceries.map((item) => (item.id === id ? { ...item, name: clean } : item)) },
    changes: [{ type: 'update', table: 'grocery_items', id, patch: { name: clean } }],
  }
}

export function clearDoneGroceries(data: Data): Result {
  const done = data.groceries.filter((item) => item.done)
  return {
    data: { ...data, groceries: data.groceries.filter((item) => !item.done) },
    changes: done.map((item) => ({ type: 'delete', table: 'grocery_items', id: item.id })),
  }
}

export type EventInput = {
  id?: string
  title: string
  personId: string | null
  startTime: string | null
  endTime: string | null
  leaveTime: string | null
  notes: string
  daysOfWeek: number[]
  eventDate: string | null
  allDay: boolean
  endDate: string | null
  exceptionDates: string[]
  shareScope?: ShareScope
  sharedWithHouseholdId?: string | null
  sharedWithHouseholdIds?: string[]
  householdId?: string
  ownerHouseholdId?: string
  source?: EventSource
  externalId?: string | null
  externalCalendarId?: string | null
}

export function isForeignEvent(
  event: { householdId?: string; ownerHouseholdId?: string },
  currentHouseholdId: string,
): boolean {
  const eventHousehold = event.householdId ?? event.ownerHouseholdId
  return Boolean(eventHousehold && eventHousehold !== currentHouseholdId)
}

export function saveEvent(data: Data, input: EventInput): Result {
  const title = input.title.trim()
  if (!title || title.length > 80) return fail(data, 'Name the plan.')
  if (input.personId && !data.people.some((person) => person.id === input.personId)) return fail(data, 'That person is not in the hearth.')
  const endDate = input.endDate || null
  if (input.eventDate && endDate && endDate < input.eventDate) return fail(data, 'The end date is before the start.')
  const days = [...new Set(input.daysOfWeek.filter((day) => day >= 0 && day <= 6))]
  const allDay = input.allDay

  const rawScope = input.shareScope === 'global' ? 'multi' : (input.shareScope ?? 'private')
  let shareScope: ShareScope = rawScope
  let sharedWithHouseholdId: string | null = null
  let sharedWithHouseholdIds: string[] = []

  if (input.sharedWithHouseholdIds && input.sharedWithHouseholdIds.length > 0) {
    const uniqueIds = [...new Set(input.sharedWithHouseholdIds)]
    if (uniqueIds.length > 1) {
      shareScope = 'multi'
      sharedWithHouseholdIds = uniqueIds
      sharedWithHouseholdId = null
    } else if (uniqueIds.length === 1) {
      shareScope = 'household'
      sharedWithHouseholdId = uniqueIds[0]
      sharedWithHouseholdIds = []
    } else {
      shareScope = 'private'
      sharedWithHouseholdId = null
      sharedWithHouseholdIds = []
    }
  } else if (rawScope === 'household') {
    shareScope = 'household'
    sharedWithHouseholdId = input.sharedWithHouseholdId || null
    sharedWithHouseholdIds = []
  } else if (rawScope === 'multi') {
    shareScope = 'multi'
    sharedWithHouseholdId = null
    sharedWithHouseholdIds = []
  } else {
    shareScope = 'private'
    sharedWithHouseholdId = null
    sharedWithHouseholdIds = []
  }

  if (input.externalId && data.syncIgnores?.includes(input.externalId)) {
    return { data, changes: [] }
  }

  const existing = input.id
    ? data.events.find((item) => item.id === input.id)
    : input.externalId
    ? data.events.find((item) => item.externalId === input.externalId)
    : undefined

  if (existing && isForeignEvent(existing, data.household.id)) {
    return fail(data, 'Shared plans cannot be edited.')
  }
  if (isForeignEvent(input, data.household.id)) {
    return fail(data, 'Shared plans cannot be edited.')
  }

  if (
    !existing &&
    input.source === 'device' &&
    isLegacyManualDuplicate(
      {
        title,
        eventDate: input.eventDate,
        startTime: allDay ? null : emptyTime(input.startTime),
        endTime: allDay ? null : emptyTime(input.endTime),
        allDay,
        endDate,
      },
      data.events,
    )
  ) {
    return { data, changes: [] }
  }

  const source: EventSource = input.source ?? existing?.source ?? 'manual'
  const externalId = input.externalId !== undefined ? input.externalId : (existing?.externalId ?? null)
  const externalCalendarId = input.externalCalendarId !== undefined ? input.externalCalendarId : (existing?.externalCalendarId ?? null)
  const eventId = input.id ?? existing?.id ?? uid()

  const event: CalendarEvent = {
    id: eventId,
    title,
    personId: input.personId,
    startTime: allDay ? null : emptyTime(input.startTime),
    endTime: allDay ? null : emptyTime(input.endTime),
    leaveTime: allDay ? null : emptyTime(input.leaveTime),
    notes: input.notes.trim(),
    daysOfWeek: input.eventDate ? [] : days,
    eventDate: input.eventDate,
    allDay,
    endDate,
    exceptionDates: [...new Set(input.exceptionDates)].sort(),
    shareScope,
    sharedWithHouseholdId,
    sharedWithHouseholdIds,
    householdId: existing?.householdId ?? data.household.id,
    ownerHouseholdId: existing?.ownerHouseholdId ?? data.household.id,
    ownerHouseholdName: existing?.ownerHouseholdName,
    personName: existing?.personName,
    source,
    externalId,
    externalCalendarId,
  }

  const oldShares = existing?.sharedWithHouseholdIds ?? []
  const newShares = shareScope === 'multi' ? sharedWithHouseholdIds : []
  const toAdd = newShares.filter((hid) => !oldShares.includes(hid))
  const toRemove = oldShares.filter((hid) => !newShares.includes(hid))

  const shareChanges: Change[] = [
    ...toRemove.map((hid): Change => ({
      type: 'delete',
      table: 'event_shares',
      id: `${eventId}:${hid}`,
      eventId,
      householdId: hid,
      match: { event_id: eventId, household_id: hid },
    })),
    ...toAdd.map((hid): Change => ({
      type: 'insert',
      table: 'event_shares',
      row: { event_id: eventId, household_id: hid },
    })),
  ]

  if (existing) {
    return {
      data: { ...data, events: data.events.map((item) => (item.id === event.id ? event : item)) },
      changes: [
        { type: 'update', table: 'events', id: event.id, patch: eventPatch(event) },
        ...shareChanges,
      ],
    }
  }
  return {
    data: { ...data, events: [...data.events, event] },
    changes: [
      { type: 'insert', table: 'events', row: eventToRow(event, data.household.id) },
      ...shareChanges,
    ],
  }
}

export function skipEventDate(data: Data, id: string, date: string): Result {
  const current = data.events.find((event) => event.id === id)
  if (!current) return fail(data, 'That plan is gone.')
  if (isForeignEvent(current, data.household.id)) return fail(data, 'Shared plans cannot be edited.')
  if (current.exceptionDates.includes(date)) return { data, changes: [] }
  const next: CalendarEvent = { ...current, exceptionDates: [...current.exceptionDates, date].sort() }
  return {
    data: { ...data, events: data.events.map((event) => (event.id === id ? next : event)) },
    changes: [{ type: 'update', table: 'events', id, patch: { exception_dates: next.exceptionDates } }],
  }
}

export function restoreEventDate(data: Data, id: string, date: string): Result {
  const current = data.events.find((event) => event.id === id)
  if (!current || !current.exceptionDates.includes(date)) return { data, changes: [] }
  if (isForeignEvent(current, data.household.id)) return fail(data, 'Shared plans cannot be edited.')
  const next: CalendarEvent = { ...current, exceptionDates: current.exceptionDates.filter((item) => item !== date) }
  return {
    data: { ...data, events: data.events.map((event) => (event.id === id ? next : event)) },
    changes: [{ type: 'update', table: 'events', id, patch: { exception_dates: next.exceptionDates } }],
  }
}

export function syncPersonEvents(
  data: Data,
  personId: string,
  shareScope: ShareScope,
  sharedWithHouseholdId: string | null,
  sharedWithHouseholdIds?: string[],
): Result {
  const eventsToUpdate = data.events.filter(
    (e) => e.personId === personId && !isForeignEvent(e, data.household.id)
  )
  if (eventsToUpdate.length === 0) return { data, changes: [] }

  const effectiveScope: ShareScope = shareScope === 'global' ? 'multi' : shareScope
  const targetShareIds = effectiveScope === 'multi'
    ? [...new Set(sharedWithHouseholdIds ?? [])]
    : []

  const nextEvents = data.events.map((e) => {
    if (e.personId !== personId || isForeignEvent(e, data.household.id)) return e
    return {
      ...e,
      shareScope: effectiveScope,
      sharedWithHouseholdId: effectiveScope === 'household' ? sharedWithHouseholdId : null,
      sharedWithHouseholdIds: effectiveScope === 'multi' ? targetShareIds : [],
    }
  })

  const changes: Change[] = []

  for (const e of eventsToUpdate) {
    changes.push({
      type: 'update',
      table: 'events',
      id: e.id,
      patch: {
        share_scope: effectiveScope,
        shared_with_household_id: effectiveScope === 'household' ? sharedWithHouseholdId : null,
      },
    })

    const oldShares = e.sharedWithHouseholdIds ?? []
    const toAdd = targetShareIds.filter((hid) => !oldShares.includes(hid))
    const toRemove = oldShares.filter((hid) => !targetShareIds.includes(hid))

    for (const hid of toRemove) {
      changes.push({
        type: 'delete',
        table: 'event_shares',
        id: `${e.id}:${hid}`,
        eventId: e.id,
        householdId: hid,
        match: { event_id: e.id, household_id: hid },
      })
    }
    for (const hid of toAdd) {
      changes.push({
        type: 'insert',
        table: 'event_shares',
        row: { event_id: e.id, household_id: hid },
      })
    }
  }

  return {
    data: { ...data, events: nextEvents },
    changes,
  }
}

function eventPatch(event: CalendarEvent): Record<string, unknown> {
  const shareScope = event.shareScope === 'global' ? 'multi' : (event.shareScope ?? 'private')
  return {
    title: event.title,
    person_id: event.personId,
    start_time: event.startTime,
    end_time: event.endTime,
    leave_time: event.leaveTime,
    notes: event.notes,
    days_of_week: event.daysOfWeek,
    event_date: event.eventDate,
    all_day: event.allDay,
    end_date: event.endDate,
    exception_dates: event.exceptionDates,
    share_scope: shareScope,
    shared_with_household_id: shareScope === 'household' ? (event.sharedWithHouseholdId ?? null) : null,
    source: event.source ?? 'manual',
    external_id: event.externalId ?? null,
    external_calendar_id: event.externalCalendarId ?? null,
  }
}

export type RecipeInput = {
  id?: string
  mealId?: string | null
  title: string
  subtitle: string
  emoji: string
  ingredients: string[]
  steps: string
  prepMinutes: number | null
  cookMinutes: number | null
  servings: number | null
  servingsLabel: string
  proteinNote: string
  timingLabel: string
  footer: string
  sourceUrl: string
  photoPath: string
  kind?: RecipeKind
  favorite?: boolean
  isShared?: boolean
  calories?: number | null
  proteinG?: number | null
  carbsG?: number | null
  fatG?: number | null
  fiberG?: number | null
  sugarG?: number | null
  sodiumMg?: number | null
}

export function saveRecipe(data: Data, input: RecipeInput): Result {
  const title = input.title.trim()
  if (!title || title.length > 120) return fail(data, 'Name the recipe.')
  const source = safeHttpUrl(input.sourceUrl)
  if (source === null) return fail(data, 'Use a full http or https link.')
  const ingredients = input.ingredients.map((item) => item.trim()).filter(Boolean).slice(0, 80)
  if (ingredients.some((item) => item.length > 200)) return fail(data, 'Keep each ingredient shorter.')
  const steps = input.steps.trim()
  if (steps.length > 8000) return fail(data, 'The steps are too long.')
  const prepMinutes = optionalMinutes(input.prepMinutes)
  const cookMinutes = optionalMinutes(input.cookMinutes)
  const servings = input.servings == null || Number.isNaN(input.servings) ? null : Math.min(99, Math.max(1, Math.round(input.servings)))
  const photoPath = input.photoPath.trim()
  const subtitle = clip(input.subtitle, 80)
  const emoji = [...input.emoji.trim()].slice(0, 8).join('')
  const servingsLabel = clip(input.servingsLabel, 80)
  const proteinNote = clip(input.proteinNote, 80)
  const timingLabel = clip(input.timingLabel, 40)
  const footer = clip(input.footer, 120)
  const existing = input.id ? data.recipes.find((recipe) => recipe.id === input.id) : undefined
  const kind: RecipeKind = input.kind ?? existing?.kind ?? 'dinner'
  const favorite = input.favorite ?? existing?.favorite ?? false
  const isShared = input.isShared ?? existing?.isShared ?? false
  const calories = optionalInt(input.calories !== undefined ? input.calories : existing?.calories, 0, 10000)
  const proteinG = optionalFloat(input.proteinG !== undefined ? input.proteinG : existing?.proteinG, 0, 1000)
  const carbsG = optionalFloat(input.carbsG !== undefined ? input.carbsG : existing?.carbsG, 0, 1000)
  const fatG = optionalFloat(input.fatG !== undefined ? input.fatG : existing?.fatG, 0, 1000)
  const fiberG = optionalFloat(input.fiberG !== undefined ? input.fiberG : existing?.fiberG, 0, 1000)
  const sugarG = optionalFloat(input.sugarG !== undefined ? input.sugarG : existing?.sugarG, 0, 1000)
  const sodiumMg = optionalInt(input.sodiumMg !== undefined ? input.sodiumMg : existing?.sodiumMg, 0, 50000)
  const recipe: Recipe = {
    id: input.id ?? uid(),
    title,
    subtitle,
    emoji,
    ingredients,
    steps,
    prepMinutes,
    cookMinutes,
    servings,
    servingsLabel,
    proteinNote,
    timingLabel,
    footer,
    sourceUrl: source,
    photoPath,
    kind,
    favorite,
    isShared,
    calories,
    proteinG,
    carbsG,
    fatG,
    fiberG,
    sugarG,
    sodiumMg,
  }
  const recipes = existing
    ? data.recipes.map((item) => (item.id === recipe.id ? recipe : item))
    : [...data.recipes, recipe]
  let meals = data.meals
  const changes: Change[] = [existing
    ? { type: 'update', table: 'recipes', id: recipe.id, patch: recipePatch(recipe) }
    : { type: 'insert', table: 'recipes', row: recipeToRow(recipe, data.household.id) }]
  if (input.mealId) {
    const meal = data.meals.find((item) => item.id === input.mealId)
    if (!meal) return fail(data, 'That dinner is gone.')
    meals = data.meals.map((item) => (item.id === meal.id ? { ...item, recipeId: recipe.id } : item))
    changes.push({ type: 'update', table: 'meals', id: meal.id, patch: { recipe_id: recipe.id } })
  }
  return { data: { ...data, recipes, meals }, changes }
}

export function removeRecipe(data: Data, id: string): Result {
  const meals = data.meals.filter((meal) => meal.recipeId === id)
  return {
    data: {
      ...data,
      recipes: data.recipes.filter((recipe) => recipe.id !== id),
      meals: data.meals.map((meal) => (meal.recipeId === id ? { ...meal, recipeId: null } : meal)),
    },
    changes: [
      ...meals.map((meal) => ({ type: 'update' as const, table: 'meals' as const, id: meal.id, patch: { recipe_id: null } })),
      { type: 'delete' as const, table: 'recipes' as const, id },
    ],
  }
}

export function addIngredientsToGroceries(data: Data, recipeId: string, scale = 1, selectedIndices?: number[]): Result {
  const recipe = data.recipes.find((item) => item.id === recipeId)
  if (!recipe) return fail(data, 'That recipe is gone.')
  const chosen = selectedIndices
    ? recipe.ingredients.filter((_, index) => selectedIndices.includes(index))
    : recipe.ingredients
  const groceries = [...data.groceries]
  const changes: Change[] = []
  for (const name of chosen) {
    const scaled = scale !== 1 ? scaleIngredient(name, scale) : name
    const clean = plainIngredient(scaled).slice(0, 80)
    if (!clean) continue
    const found = findMatchingGrocery(groceries, clean)
    if (found) {
      const idx = groceries.findIndex((g) => g.id === found.match.id)
      if (idx !== -1) {
        groceries[idx] = { ...groceries[idx], name: found.mergedName }
        changes.push({ type: 'update', table: 'grocery_items', id: found.match.id, patch: { name: found.mergedName } })
      }
      continue
    }
    const item = { id: uid(), name: clean, done: false, sortOrder: nextOrder(groceries) }
    groceries.push(item)
    changes.push({ type: 'insert', table: 'grocery_items', row: groceryToRow(item, data.household.id) })
  }
  if (changes.length === 0) return fail(data, 'Those ingredients are already on the list.')
  return { data: { ...data, groceries }, changes }
}

function recipePatch(recipe: Recipe): Record<string, unknown> {
  return {
    title: recipe.title,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    prep_minutes: recipe.prepMinutes,
    cook_minutes: recipe.cookMinutes,
    servings: recipe.servings,
    source_url: recipe.sourceUrl,
    photo_path: recipe.photoPath.startsWith('data:') ? '' : recipe.photoPath,
    emoji: recipe.emoji,
    subtitle: recipe.subtitle,
    servings_label: recipe.servingsLabel,
    protein_note: recipe.proteinNote,
    timing_label: recipe.timingLabel,
    footer: recipe.footer,
    kind: recipe.kind,
    favorite: recipe.favorite,
    is_shared: recipe.isShared ?? false,
    calories: recipe.calories ?? null,
    protein_g: recipe.proteinG ?? null,
    carbs_g: recipe.carbsG ?? null,
    fat_g: recipe.fatG ?? null,
    fiber_g: recipe.fiberG ?? null,
    sugar_g: recipe.sugarG ?? null,
    sodium_mg: recipe.sodiumMg ?? null,
  }
}

export function planRecipe(data: Data, recipeId: string, date: string): Result {
  const recipe = data.recipes.find((item) => item.id === recipeId)
  if (!recipe) return fail(data, 'That recipe is gone.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(data, 'Pick a night.')
  if (data.meals.some((meal) => meal.date === date && meal.recipeId === recipeId)) return fail(data, 'That recipe is already planned that night.')
  return saveMeal(data, {
    date,
    title: recipe.title.slice(0, 80),
    notes: '',
    recipeUrl: recipe.sourceUrl,
    cookId: null,
    dinnerTime: null,
    recipeId: recipe.id,
  })
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max)
}

function optionalInt(value: unknown, min: number, max: number): number | null {
  if (value == null || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(num)) return null
  return Math.min(max, Math.max(min, Math.round(num)))
}

function optionalFloat(value: unknown, min: number, max: number): number | null {
  if (value == null || value === '') return null
  const num = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(num)) return null
  return Math.min(max, Math.max(min, Math.round(num * 10) / 10))
}

function optionalMinutes(value: number | null): number | null {
  if (value == null || Number.isNaN(value)) return null
  return Math.min(1440, Math.max(0, Math.round(value)))
}

export function saveNotifyPrefs(data: Data, personId: string, notify: NotifyPrefs): Result {
  const current = data.people.find((person) => person.id === personId)
  if (!current) return fail(data, 'That person is gone.')
  const next: Person = { ...current, notify }
  return {
    data: { ...data, people: data.people.map((person) => (person.id === personId ? next : person)) },
    changes: [{
      type: 'update',
      table: 'people',
      id: personId,
      patch: {
        notify_reminders: notify.reminders,
        notify_notes: notify.notes,
        notify_inbox: notify.inbox,
        notify_chores: notify.chores,
      },
    }],
  }
}

export function savePushDevice(data: Data, input: { personId: string; endpoint: string; p256dh: string; authKey: string }): Result {
  if (!data.people.some((person) => person.id === input.personId)) return fail(data, 'That person is not in the hearth.')
  const existing = data.pushDevices.find((device) => device.endpoint === input.endpoint)
  const device: PushDevice = { id: existing?.id ?? uid(), personId: input.personId, endpoint: input.endpoint }
  const row = pushDeviceToRow({ ...device, p256dh: input.p256dh, authKey: input.authKey }, data.household.id)
  const pushDevices = existing
    ? data.pushDevices.map((item) => (item.endpoint === input.endpoint ? device : item))
    : [...data.pushDevices, device]
  return {
    data: { ...data, pushDevices },
    changes: [existing
      ? { type: 'update', table: 'push_subscriptions', id: device.id, patch: { person_id: device.personId, p256dh: input.p256dh, auth_key: input.authKey } }
      : { type: 'insert', table: 'push_subscriptions', row }],
  }
}

export function removePushDevice(data: Data, endpoint: string): Result {
  const current = data.pushDevices.find((device) => device.endpoint === endpoint)
  if (!current) return { data, changes: [] }
  return {
    data: { ...data, pushDevices: data.pushDevices.filter((device) => device.id !== current.id) },
    changes: [{ type: 'delete', table: 'push_subscriptions', id: current.id }],
  }
}

export function createCalendarFeed(data: Data, personId: string | null): Result {
  if (personId && !data.people.some((person) => person.id === personId)) return fail(data, 'That person is not in the hearth.')
  const active = data.calendarFeeds.find((feed) => feed.personId === personId && !feed.revokedAt)
  if (active) return { data, changes: [] }
  const feed: CalendarFeed = {
    id: uid(),
    personId,
    token: feedToken(),
    includeEvents: true,
    includeChores: true,
    includeMeals: true,
    revokedAt: null,
  }
  return {
    data: { ...data, calendarFeeds: [...data.calendarFeeds, feed] },
    changes: [{ type: 'insert', table: 'calendar_feeds', row: calendarFeedToRow(feed, data.household.id) }],
  }
}

export function updateCalendarFeed(data: Data, id: string, flags: Pick<CalendarFeed, 'includeEvents' | 'includeChores' | 'includeMeals'>): Result {
  const current = data.calendarFeeds.find((feed) => feed.id === id)
  if (!current || current.revokedAt) return fail(data, 'That calendar link is gone.')
  const next = { ...current, ...flags }
  return {
    data: { ...data, calendarFeeds: data.calendarFeeds.map((feed) => (feed.id === id ? next : feed)) },
    changes: [{
      type: 'update',
      table: 'calendar_feeds',
      id,
      patch: { include_events: next.includeEvents, include_chores: next.includeChores, include_meals: next.includeMeals },
    }],
  }
}

export function revokeCalendarFeed(data: Data, id: string): Result {
  const current = data.calendarFeeds.find((feed) => feed.id === id)
  if (!current || current.revokedAt) return { data, changes: [] }
  const revokedAt = new Date().toISOString()
  return {
    data: { ...data, calendarFeeds: data.calendarFeeds.map((feed) => (feed.id === id ? { ...feed, revokedAt } : feed)) },
    changes: [{ type: 'update', table: 'calendar_feeds', id, patch: { revoked_at: revokedAt } }],
  }
}

function feedToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export function removeEvent(data: Data, id: string): Result {
  const current = data.events.find((event) => event.id === id)
  if (!current) return { data, changes: [] }
  if (isForeignEvent(current, data.household.id)) return fail(data, 'Shared plans cannot be deleted.')
  const nextIgnores = current.externalId && !data.syncIgnores.includes(current.externalId)
    ? [...data.syncIgnores, current.externalId]
    : data.syncIgnores
  return {
    data: {
      ...data,
      events: data.events.filter((event) => event.id !== id),
      syncIgnores: nextIgnores,
    },
    changes: [{ type: 'delete', table: 'events', id }],
  }
}

export function sendMessage(
  data: Data,
  personId: string,
  text: string,
  addressee: MessageAddressee = 'house_pip',
  photoPath?: string | null,
): Result {
  const person = data.people.find((item) => item.id === personId)
  if (!person) return fail(data, 'Pick who is writing.')
  const cleanPhoto = photoPath?.trim() || null
  const body = text.trim() || (cleanPhoto ? 'Shared a photo' : '')
  if (!body) return fail(data, 'Write a note first.')
  if (body.length > 2000) return fail(data, 'That note is a bit long.')
  const message: Message = {
    id: uid(),
    authorKind: 'person' as const,
    personId: person.id,
    authorLabel: person.name,
    body,
    photoPath: cleanPhoto,
    status: 'new' as const,
    addressee: addressee === 'pip' ? 'pip' : 'house_pip',
    createdAt: new Date().toISOString(),
  }
  return {
    data: { ...data, messages: [...data.messages, message] },
    changes: [{ type: 'insert', table: 'messages', row: messageToRow(message, data.household.id) }],
  }
}

export function appendAssistantReply(
  data: Data,
  body: string,
  handledMessageId?: string | null,
  authorLabel?: string,
): Result {
  const clean = body.trim()
  if (!clean) return { data, changes: [] }
  const reply: Message = {
    id: uid(),
    authorKind: 'assistant',
    personId: null,
    authorLabel: authorLabel || data.household.assistantName || 'House Pip',
    body: clean,
    photoPath: null,
    status: 'seen',
    addressee: 'house_pip',
    createdAt: new Date().toISOString(),
  }
  const messages = data.messages.map((m) =>
    handledMessageId && m.id === handledMessageId ? { ...m, status: 'handled' as const } : m,
  )
  const changes: Change[] = [{ type: 'insert', table: 'messages', row: messageToRow(reply, data.household.id) }]
  if (handledMessageId) {
    changes.push({ type: 'update', table: 'messages', id: handledMessageId, patch: { status: 'handled' } })
  }
  return {
    data: { ...data, messages: [...messages, reply] },
    changes,
  }
}

export function setMessageStatus(data: Data, id: string, status: MessageStatus): Result {
  const current = data.messages.find((message) => message.id === id)
  if (!current) return fail(data, 'That note is gone.')
  return {
    data: { ...data, messages: data.messages.map((message) => (message.id === id ? { ...message, status } : message)) },
    changes: [{ type: 'update', table: 'messages', id, patch: { status } }],
  }
}

export function markPipSeen(data: Data): Result {
  let changed = false
  const messages = data.messages.map((message) => {
    if (message.authorKind === 'assistant' && message.status === 'new') {
      changed = true
      return { ...message, status: 'seen' as const }
    }
    return message
  })
  if (!changed) return { data, changes: [] }
  return { data: { ...data, messages }, changes: [{ type: 'see-assistant' }] }
}

export function dismissNote(data: Data, id: string): Result {
  if (!data.notes.some((note) => note.id === id)) return fail(data, 'That note is gone.')
  return {
    data: { ...data, notes: data.notes.map((note) => (note.id === id ? { ...note, dismissed: true } : note)) },
    changes: [{ type: 'update', table: 'assistant_notes', id, patch: { dismissed: true } }],
  }
}

export type ReminderInput = { id?: string; body: string; dueAt: string; personId: string | null; repeat: Repeat }

export function saveReminder(data: Data, input: ReminderInput): Result {
  const body = input.body.trim()
  if (!body) return fail(data, 'Write the reminder first.')
  if (body.length > 500) return fail(data, 'Keep the reminder under 500 characters.')
  if (!input.dueAt || Number.isNaN(new Date(input.dueAt).getTime())) return fail(data, 'Pick a date and time.')
  if (input.repeat !== 'none' && input.repeat !== 'daily' && input.repeat !== 'weekly') return fail(data, 'Pick how it repeats.')
  if (input.personId && !data.people.some((person) => person.id === input.personId)) return fail(data, 'That person is not in the hearth.')
  if (input.id) {
    const existing = data.reminders.find((reminder) => reminder.id === input.id)
    if (!existing) return fail(data, 'That reminder is gone.')
    const next: Reminder = { ...existing, body, dueAt: input.dueAt, personId: input.personId, repeat: input.repeat }
    return {
      data: { ...data, reminders: data.reminders.map((reminder) => (reminder.id === next.id ? next : reminder)) },
      changes: [{
        type: 'update',
        table: 'reminders',
        id: next.id,
        patch: { body, due_at: input.dueAt, person_id: input.personId, repeat: input.repeat },
      }],
    }
  }
  const reminder: Reminder = {
    id: uid(),
    body,
    dueAt: input.dueAt,
    personId: input.personId,
    repeat: input.repeat,
    done: false,
    completedAt: null,
    createdAt: new Date().toISOString(),
  }
  return {
    data: { ...data, reminders: [...data.reminders, reminder] },
    changes: [{ type: 'insert', table: 'reminders', row: reminderToRow(reminder, data.household.id) }],
  }
}

export function completeReminder(data: Data, id: string, now = new Date()): Result {
  const current = data.reminders.find((reminder) => reminder.id === id)
  if (!current || current.done) return { data, changes: [] }
  if (current.repeat !== 'none' && current.completedAt) {
    const elapsed = now.getTime() - new Date(current.completedAt).getTime()
    if (elapsed >= 0 && elapsed < 4000) return { data, changes: [] }
  }
  const completedAt = now.toISOString()
  const next: Reminder = current.repeat === 'none'
    ? { ...current, done: true, completedAt }
    : { ...current, done: false, completedAt, dueAt: advanceDue(current.dueAt, current.repeat, now) }
  return {
    data: { ...data, reminders: data.reminders.map((reminder) => (reminder.id === id ? next : reminder)) },
    changes: [{ type: 'update', table: 'reminders', id, patch: { done: true } }],
  }
}

export function reopenReminder(data: Data, id: string): Result {
  const current = data.reminders.find((reminder) => reminder.id === id)
  if (!current || !current.done || current.repeat !== 'none') return { data, changes: [] }
  const next: Reminder = { ...current, done: false, completedAt: null }
  return {
    data: { ...data, reminders: data.reminders.map((reminder) => (reminder.id === id ? next : reminder)) },
    changes: [{ type: 'update', table: 'reminders', id, patch: { done: false, completed_at: null } }],
  }
}

export function removeReminder(data: Data, id: string): Result {
  return {
    data: { ...data, reminders: data.reminders.filter((reminder) => reminder.id !== id) },
    changes: [{ type: 'delete', table: 'reminders', id }],
  }
}

export function addHoneyDoItem(data: Data, input: { title: string; createdBy?: string | null }): Result {
  const clean = input.title.trim()
  if (!clean || clean.length > 200) return fail(data, 'Title must be between 1 and 200 characters.')
  const item: HoneyDoItem = {
    id: uid(),
    householdId: data.household.id,
    title: clean,
    done: false,
    doneAt: null,
    createdBy: input.createdBy ?? null,
    createdAt: new Date().toISOString(),
    notes: '',
  }
  return {
    data: {
      ...data,
      honeyDoItems: [item, ...data.honeyDoItems],
    },
    changes: [{
      type: 'insert',
      table: 'honey_do_items',
      row: honeyDoItemToRow(item, data.household.id),
    }],
  }
}

export function toggleHoneyDoItem(data: Data, id: string): Result {
  const current = data.honeyDoItems.find((item) => item.id === id)
  if (!current) return fail(data, 'Item not found.')
  const done = !current.done
  const doneAt = done ? new Date().toISOString() : null
  const next: HoneyDoItem = { ...current, done, doneAt }
  return {
    data: {
      ...data,
      honeyDoItems: data.honeyDoItems.map((item) => (item.id === id ? next : item)),
    },
    changes: [{
      type: 'update',
      table: 'honey_do_items',
      id,
      patch: { done, done_at: doneAt },
    }],
  }
}

export function clearDoneHoneyDoItems(data: Data): Result {
  const done = data.honeyDoItems.filter((item) => item.done)
  if (done.length === 0) return { data, changes: [] }
  const doneIds = new Set(done.map((item) => item.id))
  return {
    data: {
      ...data,
      honeyDoItems: data.honeyDoItems.filter((item) => !item.done),
      honeyDoDetails: data.honeyDoDetails.filter((detail) => !doneIds.has(detail.itemId)),
    },
    changes: done.map((item) => ({
      type: 'delete',
      table: 'honey_do_items',
      id: item.id,
    })),
  }
}

export function updateHoneyDoNotes(data: Data, id: string, notes: string): Result {
  const current = data.honeyDoItems.find((item) => item.id === id)
  if (!current) return fail(data, 'Item not found.')
  if (current.notes === notes) return { data, changes: [] }
  const next: HoneyDoItem = { ...current, notes }
  return {
    data: {
      ...data,
      honeyDoItems: data.honeyDoItems.map((item) => (item.id === id ? next : item)),
    },
    changes: [{
      type: 'update',
      table: 'honey_do_items',
      id,
      patch: { notes },
    }],
  }
}

export type HoneyDoDetailInput = {
  itemId: string
  kind: HoneyDoDetailKind
  body?: string | null
  partName?: string | null
  partNumber?: string | null
  whereToBuy?: string | null
  linkTitle?: string | null
  url?: string | null
  addedByType?: HoneyDoDetailAddedByType
  addedByName?: string | null
  personId?: string | null
}

export function addHoneyDoDetail(data: Data, input: HoneyDoDetailInput): Result {
  const item = data.honeyDoItems.find((i) => i.id === input.itemId)
  if (!item) return fail(data, 'Honey-Do item not found.')

  if (input.kind === 'note' && (!input.body || !input.body.trim())) {
    return fail(data, 'Note body is required.')
  }
  if (input.kind === 'part' && (!input.partName || !input.partName.trim())) {
    return fail(data, 'Part name is required.')
  }
  if (input.kind === 'link' && (!input.url || !input.url.trim())) {
    return fail(data, 'URL is required.')
  }

  const detail: HoneyDoDetail = {
    id: uid(),
    householdId: data.household.id,
    itemId: input.itemId,
    kind: input.kind,
    body: input.body?.trim() ?? null,
    partName: input.partName?.trim() ?? null,
    partNumber: input.partNumber?.trim() ?? null,
    whereToBuy: input.whereToBuy?.trim() ?? null,
    linkTitle: input.linkTitle?.trim() ?? null,
    url: input.url?.trim() ?? null,
    addedByType: input.addedByType ?? 'person',
    addedByName: input.addedByName?.trim() ?? null,
    personId: input.personId ?? null,
    createdAt: new Date().toISOString(),
  }

  return {
    data: {
      ...data,
      honeyDoDetails: [...data.honeyDoDetails, detail],
    },
    changes: [{
      type: 'insert',
      table: 'honey_do_details',
      row: honeyDoDetailToRow(detail, data.household.id),
    }],
  }
}

export function removeHoneyDoItem(data: Data, id: string): Result {
  return {
    data: {
      ...data,
      honeyDoItems: data.honeyDoItems.filter((item) => item.id !== id),
      honeyDoDetails: data.honeyDoDetails.filter((detail) => detail.itemId !== id),
    },
    changes: [{ type: 'delete', table: 'honey_do_items', id }],
  }
}

export function removeHoneyDoDetail(data: Data, id: string): Result {
  return {
    data: {
      ...data,
      honeyDoDetails: data.honeyDoDetails.filter((detail) => detail.id !== id),
    },
    changes: [{ type: 'delete', table: 'honey_do_details', id }],
  }
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function emptyTime(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, 5) : null
}
