import { looksLikeTreat } from '../recipeStyle.ts'
import { createSeed } from '../seed.ts'
import { DEFAULT_NOTIFY, isAvatar } from '../types.ts'
import type { Data, Status } from '../types.ts'

const KEY = 'hearth.v1'

export function loadLocal(): Data {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return persist(createSeed())
    const parsed = JSON.parse(raw) as Partial<Data>
    if (!parsed.household || !Array.isArray(parsed.people) || !Array.isArray(parsed.chores) || !Array.isArray(parsed.instances)) {
      return persist(createSeed())
    }
    return normalize({
      ...parsed,
      household: parsed.household,
      people: parsed.people,
      chores: parsed.chores,
      instances: parsed.instances,
    })
  } catch {
    return persist(createSeed())
  }
}

export function saveLocal(data: Data) {
  localStorage.setItem(KEY, JSON.stringify({ version: 1, ...data }))
}

export function clearStoredHousehold() {
  localStorage.removeItem(KEY)
}

export function resetLocal(): Data {
  return persist(createSeed())
}

function persist(data: Data): Data {
  saveLocal(data)
  return data
}

function normalize(stored: Partial<Data> & Pick<Data, 'household' | 'people' | 'chores' | 'instances'>): Data {
  return {
    household: {
      id: stored.household.id,
      name: stored.household.name || 'Our Hearth',
      assistantName: stored.household.assistantName || 'House Pip',
      debriefStyle: stored.household.debriefStyle === 'brief' ? 'brief' : 'detailed',
      debriefIncludeTomorrow: stored.household.debriefIncludeTomorrow !== false,
      honeyDoLabel: stored.household.honeyDoLabel || 'Honey-Do List',
      showNutrition: stored.household.showNutrition !== false,
      bannerPhotoPath: stored.household.bannerPhotoPath ?? null,
      locationName: stored.household.locationName ?? null,
      latitude: stored.household.latitude ?? null,
      longitude: stored.household.longitude ?? null,
      timezone: stored.household.timezone ?? null,
    },
    people: stored.people.map((person) => ({
      ...person,
      avatar: isAvatar(person.avatar) ? person.avatar : 'sprout',
      avatarPhotoPath: person.avatarPhotoPath ?? null,
      notify: {
        reminders: person.notify?.reminders ?? DEFAULT_NOTIFY.reminders,
        notes: person.notify?.notes ?? DEFAULT_NOTIFY.notes,
        inbox: person.notify?.inbox ?? DEFAULT_NOTIFY.inbox,
        chores: person.notify?.chores ?? DEFAULT_NOTIFY.chores,
      },
    })),
    chores: (stored.chores ?? []).map((chore) => ({
      ...chore,
      assigneeIds: Array.isArray(chore.assigneeIds) ? chore.assigneeIds : [],
    })),
    instances: stored.instances.map((item) => {
      const assigneeIds = Array.isArray(item.assigneeIds)
        ? item.assigneeIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : item.assigneeId ? [item.assigneeId] : []
      return {
        ...item,
        assigneeId: assigneeIds[0] ?? null,
        assigneeIds,
        status: validStatus(item.status),
      }
    }),
    meals: (stored.meals ?? []).map((meal) => {
      const cookIds = Array.isArray(meal.cookIds)
        ? meal.cookIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : meal.cookId ? [meal.cookId] : []
      return {
        ...meal,
        notes: meal.notes ?? '',
        recipeUrl: meal.recipeUrl ?? '',
        cookId: cookIds[0] ?? null,
        cookIds,
        dinnerTime: meal.dinnerTime ?? null,
        recipeId: meal.recipeId ?? null,
      }
    }),
    groceries: stored.groceries ?? [],
    events: (stored.events ?? []).map((event) => ({
      ...event,
      notes: event.notes ?? '',
      daysOfWeek: event.daysOfWeek ?? [],
      eventDate: event.eventDate ?? null,
      allDay: event.allDay ?? false,
      endDate: event.endDate ?? null,
      exceptionDates: event.exceptionDates ?? [],
      shareScope: event.shareScope === 'global' ? 'multi' : (event.shareScope ?? 'private'),
      sharedWithHouseholdId: event.sharedWithHouseholdId ?? null,
      sharedWithHouseholdIds: event.sharedWithHouseholdIds ?? [],
      personName: event.personName,
      source: event.source ?? 'manual',
      externalId: event.externalId ?? null,
      externalCalendarId: event.externalCalendarId ?? null,
    })),
    messages: stored.messages ?? [],
    notes: stored.notes ?? [],
    reminders: stored.reminders ?? [],
    recipes: (stored.recipes ?? []).map((recipe) => ({
      ...recipe,
      ingredients: recipe.ingredients ?? [],
      steps: recipe.steps ?? '',
      prepMinutes: recipe.prepMinutes ?? null,
      cookMinutes: recipe.cookMinutes ?? null,
      servings: recipe.servings ?? null,
      sourceUrl: recipe.sourceUrl ?? '',
      photoPath: recipe.photoPath ?? '',
      subtitle: recipe.subtitle ?? '',
      emoji: recipe.emoji ?? '',
      servingsLabel: recipe.servingsLabel ?? '',
      proteinNote: recipe.proteinNote ?? '',
      timingLabel: recipe.timingLabel ?? '',
      footer: recipe.footer ?? '',
      kind: recipe.kind === 'treat' || recipe.kind === 'dinner'
        ? recipe.kind
        : looksLikeTreat({
          title: recipe.title,
          subtitle: recipe.subtitle ?? '',
          timingLabel: recipe.timingLabel ?? '',
          proteinNote: recipe.proteinNote ?? '',
        }) ? 'treat' : 'dinner',
      favorite: Boolean(recipe.favorite),
      isShared: Boolean(recipe.isShared),
      calories: recipe.calories ?? null,
      proteinG: recipe.proteinG ?? null,
      carbsG: recipe.carbsG ?? null,
      fatG: recipe.fatG ?? null,
      fiberG: recipe.fiberG ?? null,
      sugarG: recipe.sugarG ?? null,
      sodiumMg: recipe.sodiumMg ?? null,
    })),
    pushDevices: stored.pushDevices ?? [],
    calendarFeeds: (stored.calendarFeeds ?? []).map((feed) => ({
      ...feed,
      personId: feed.personId ?? null,
      includeEvents: feed.includeEvents ?? true,
      includeChores: feed.includeChores ?? true,
      includeMeals: feed.includeMeals ?? true,
      revokedAt: feed.revokedAt ?? null,
    })),
    syncIgnores: stored.syncIgnores ?? [],
    honeyDoItems: (stored.honeyDoItems ?? []).map((item) => ({
      ...item,
      done: Boolean(item.done),
      doneAt: item.doneAt ?? null,
      createdBy: item.createdBy ?? null,
      createdAt: item.createdAt ?? new Date().toISOString(),
      notes: item.notes ?? '',
    })),
    honeyDoDetails: (stored.honeyDoDetails ?? []).map((detail) => ({
      ...detail,
      kind: detail.kind === 'part' || detail.kind === 'link' ? detail.kind : 'note',
      body: detail.body ?? null,
      partName: detail.partName ?? null,
      partNumber: detail.partNumber ?? null,
      whereToBuy: detail.whereToBuy ?? null,
      linkTitle: detail.linkTitle ?? null,
      url: detail.url ?? null,
      addedByType: detail.addedByType === 'assistant' ? 'assistant' : 'person',
      addedByName: detail.addedByName ?? null,
      personId: detail.personId ?? null,
      createdAt: detail.createdAt ?? new Date().toISOString(),
    })),
  }
}

function validStatus(status: string): Status {
  if (status === 'in_progress' || status === 'done') return status
  return 'todo'
}

export type PersonSyncPref = {
  enabled: boolean
  householdIds: string[]
}

export function getPersonSyncPref(personId: string): PersonSyncPref {
  try {
    const raw = localStorage.getItem(`hearth.person_sync.${personId}`)
    if (raw) return JSON.parse(raw)
  } catch {}
  return { enabled: false, householdIds: [] }
}

export function setPersonSyncPref(personId: string, pref: PersonSyncPref) {
  try {
    localStorage.setItem(`hearth.person_sync.${personId}`, JSON.stringify(pref))
  } catch {}
}

export type RecipeScaleRecord = {
  scale: number
  updatedAt: string
}

export function getRecipeScale(recipeId: string): RecipeScaleRecord | null {
  try {
    const raw = localStorage.getItem(`hearth.recipe_scale.${recipeId}`)
    if (raw) return JSON.parse(raw)
  } catch {}
  return null
}

export function setRecipeScale(recipeId: string, scale: number) {
  try {
    const record: RecipeScaleRecord = {
      scale,
      updatedAt: new Date().toISOString(),
    }
    localStorage.setItem(`hearth.recipe_scale.${recipeId}`, JSON.stringify(record))
  } catch {}
}
