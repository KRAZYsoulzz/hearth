import { DEFAULT_NOTIFY, isAvatar } from '../types.ts'
import { looksLikeTreat } from '../recipeStyle.ts'
import type {
  AssistantNote,
  AvatarId,
  CalendarEvent,
  Chore,
  ChoreInstance,
  FoodProfile,
  GroceryItem,
  HoneyDoDetail,
  HoneyDoDetailAddedByType,
  HoneyDoDetailKind,
  HoneyDoItem,
  Meal,
  Message,
  CalendarFeed,
  Person,
  PushDevice,
  Recipe,
  Reminder,
  ShareScope,
  Status,
} from '../types.ts'

export type TableName =
  | 'people'
  | 'chores'
  | 'chore_instances'
  | 'meals'
  | 'grocery_items'
  | 'events'
  | 'messages'
  | 'assistant_notes'
  | 'reminders'
  | 'recipes'
  | 'push_subscriptions'
  | 'calendar_feeds'
  | 'event_shares'
  | 'honey_do_items'
  | 'honey_do_details'

function asDays(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.map(Number).filter((day) => day >= 0 && day <= 6)
}

function asChoreDays(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null
  return value.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
}

function clock(value: string | null | undefined): string | null {
  if (!value) return null
  return value.slice(0, 5)
}

function asDates(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item)).map((item) => item.slice(0, 10))
}

function asTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
}

function asFoodProfile(value: unknown): FoodProfile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  if (Object.keys(raw).length === 0) return null
  const role = raw.role === 'adult' || raw.role === 'teen' || raw.role === 'kid' || raw.role === 'toddler' ? raw.role : ''
  const spiceLevel = raw.spiceLevel === 'none' || raw.spiceLevel === 'mild' || raw.spiceLevel === 'medium' || raw.spiceLevel === 'spicy' ? raw.spiceLevel : ''
  return {
    role,
    dietStyle: asTextList(raw.dietStyle),
    healthGoals: asTextList(raw.healthGoals),
    allergies: asTextList(raw.allergies),
    dislikes: asTextList(raw.dislikes),
    loves: asTextList(raw.loves),
    spiceLevel,
    quirks: asTextList(raw.quirks),
    pullNote: typeof raw.pullNote === 'string' ? raw.pullNote.trim() : '',
    completedAt: typeof raw.completedAt === 'string' && raw.completedAt ? raw.completedAt : null,
  }
}

export function mapPerson(row: { id: string; name: string; color: string; avatar: string; avatar_photo_path?: string | null; food_profile?: unknown; sort_order: number; notify_reminders?: boolean | null; notify_notes?: boolean | null; notify_inbox?: boolean | null; notify_chores?: boolean | null }): Person {
  const avatar: AvatarId = isAvatar(row.avatar) ? row.avatar : 'sprout'
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    avatar,
    avatarPhotoPath: row.avatar_photo_path ?? null,
    foodProfile: asFoodProfile(row.food_profile),
    sortOrder: row.sort_order,
    notify: {
      reminders: row.notify_reminders ?? DEFAULT_NOTIFY.reminders,
      notes: row.notify_notes ?? DEFAULT_NOTIFY.notes,
      inbox: row.notify_inbox ?? DEFAULT_NOTIFY.inbox,
      chores: row.notify_chores ?? DEFAULT_NOTIFY.chores,
    },
  }
}

export function mapChore(row: {
  id: string
  name: string
  times_per_week: number
  duration_minutes: number
  sort_order: number
  days_of_week?: unknown
  assignee_ids?: unknown
}): Chore {
  const daysOfWeek = asChoreDays(row.days_of_week)
  const assigneeIds = asTextList(row.assignee_ids)
  return {
    id: row.id,
    name: row.name,
    timesPerWeek: daysOfWeek && daysOfWeek.length > 0 ? daysOfWeek.length : row.times_per_week,
    durationMinutes: row.duration_minutes,
    sortOrder: row.sort_order,
    daysOfWeek,
    assigneeIds,
  }
}

export function mapInstance(row: { id: string; chore_id: string; scheduled_date: string; assignee_id: string | null; assignee_ids?: unknown; status: string }): ChoreInstance {
  const status: Status = row.status === 'in_progress' || row.status === 'done' ? row.status : 'todo'
  const list = asTextList(row.assignee_ids)
  const assigneeIds = list.length > 0 ? list : row.assignee_id ? [row.assignee_id] : []
  return { id: row.id, choreId: row.chore_id, date: row.scheduled_date, assigneeId: assigneeIds[0] ?? null, assigneeIds, status }
}

export function mapMeal(row: { id: string; meal_date: string; title: string; notes: string | null; recipe_url: string | null; cook_id: string | null; cook_ids?: unknown; dinner_time?: string | null; recipe_id?: string | null }): Meal {
  const list = asTextList(row.cook_ids)
  const cookIds = list.length > 0 ? list : row.cook_id ? [row.cook_id] : []
  return {
    id: row.id,
    date: row.meal_date,
    title: row.title,
    notes: row.notes ?? '',
    recipeUrl: row.recipe_url ?? '',
    cookId: cookIds[0] ?? null,
    cookIds,
    dinnerTime: clock(row.dinner_time),
    recipeId: row.recipe_id ?? null,
  }
}

export function mapGrocery(row: { id: string; name: string; done: boolean; sort_order: number }): GroceryItem {
  return { id: row.id, name: row.name, done: row.done, sortOrder: row.sort_order }
}

export function mapEvent(row: {
  id: string
  title: string
  person_id: string | null
  start_time: string | null
  end_time: string | null
  leave_time: string | null
  notes: string | null
  days_of_week: unknown
  event_date: string | null
  all_day?: boolean | null
  end_date?: string | null
  exception_dates?: unknown
  share_scope?: string | null
  shared_with_household_id?: string | null
  shared_with_household_name?: string | null
  shared_with_household_ids?: unknown
  event_shares?: unknown
  household_id?: string | null
  household_name?: string | null
  person_name?: string | null
  source?: string | null
  external_id?: string | null
  external_calendar_id?: string | null
}): CalendarEvent {
  const shareScope: ShareScope =
    row.share_scope === 'multi' || row.share_scope === 'household'
      ? row.share_scope
      : row.share_scope === 'global'
      ? 'multi'
      : 'private'
  const source = row.source === 'device' ? 'device' : 'manual'
  let sharedWithHouseholdIds: string[] = []
  if (Array.isArray(row.shared_with_household_ids)) {
    sharedWithHouseholdIds = row.shared_with_household_ids.filter((id): id is string => typeof id === 'string')
  } else if (Array.isArray(row.event_shares)) {
    sharedWithHouseholdIds = (row.event_shares as Array<{ household_id?: unknown }>)
      .map((s) => s?.household_id)
      .filter((id): id is string => typeof id === 'string')
  }
  return {
    id: row.id,
    title: row.title,
    personId: row.person_id,
    startTime: clock(row.start_time),
    endTime: clock(row.end_time),
    leaveTime: clock(row.leave_time),
    notes: row.notes ?? '',
    daysOfWeek: asDays(row.days_of_week),
    eventDate: row.event_date,
    allDay: Boolean(row.all_day),
    endDate: row.end_date ? row.end_date.slice(0, 10) : null,
    exceptionDates: asDates(row.exception_dates),
    shareScope,
    sharedWithHouseholdId: shareScope === 'household' ? (row.shared_with_household_id ?? null) : null,
    sharedWithHouseholdName: row.shared_with_household_name ?? null,
    sharedWithHouseholdIds,
    householdId: row.household_id ?? undefined,
    ownerHouseholdId: row.household_id ?? undefined,
    ownerHouseholdName: row.household_name ?? undefined,
    personName: row.person_name ?? undefined,
    source,
    externalId: row.external_id ?? null,
    externalCalendarId: row.external_calendar_id ?? null,
  }
}

export function mapRecipe(row: {
  id: string
  title: string
  ingredients?: unknown
  steps?: string | null
  prep_minutes?: number | null
  cook_minutes?: number | null
  servings?: number | null
  source_url?: string | null
  photo_path?: string | null
  subtitle?: string | null
  emoji?: string | null
  servings_label?: string | null
  protein_note?: string | null
  timing_label?: string | null
  footer?: string | null
  kind?: string | null
  favorite?: boolean | null
  is_shared?: boolean | null
  household_id?: string | null
  household_name?: string | null
  calories?: number | null
  protein_g?: number | null
  carbs_g?: number | null
  fat_g?: number | null
  fiber_g?: number | null
  sugar_g?: number | null
  sodium_mg?: number | null
}): Recipe {
  const subtitle = row.subtitle ?? ''
  const timingLabel = row.timing_label ?? ''
  const proteinNote = row.protein_note ?? ''
  const kind = row.kind === 'treat' || row.kind === 'dinner'
    ? row.kind
    : looksLikeTreat({ title: row.title, subtitle, timingLabel, proteinNote }) ? 'treat' : 'dinner'
  return {
    id: row.id,
    title: row.title,
    ingredients: asTextList(row.ingredients),
    steps: row.steps ?? '',
    prepMinutes: row.prep_minutes ?? null,
    cookMinutes: row.cook_minutes ?? null,
    servings: row.servings ?? null,
    sourceUrl: row.source_url ?? '',
    photoPath: row.photo_path ?? '',
    subtitle,
    emoji: row.emoji ?? '',
    servingsLabel: row.servings_label ?? '',
    proteinNote,
    timingLabel,
    footer: row.footer ?? '',
    kind,
    favorite: Boolean(row.favorite),
    isShared: Boolean(row.is_shared),
    householdId: row.household_id ?? undefined,
    householdName: row.household_name ?? undefined,
    calories: row.calories ?? null,
    proteinG: row.protein_g != null ? Number(row.protein_g) : null,
    carbsG: row.carbs_g != null ? Number(row.carbs_g) : null,
    fatG: row.fat_g != null ? Number(row.fat_g) : null,
    fiberG: row.fiber_g != null ? Number(row.fiber_g) : null,
    sugarG: row.sugar_g != null ? Number(row.sugar_g) : null,
    sodiumMg: row.sodium_mg != null ? Number(row.sodium_mg) : null,
  }
}

export function mapMessage(row: {
  id: string
  author_kind: string
  person_id: string | null
  author_label: string
  body: string
  photo_path?: string | null
  status: string
  addressee?: string | null
  created_at: string
}): Message {
  return {
    id: row.id,
    authorKind: row.author_kind === 'assistant' ? 'assistant' : 'person',
    personId: row.person_id,
    authorLabel: row.author_label,
    body: row.body,
    photoPath: row.photo_path ?? null,
    status: row.status === 'seen' || row.status === 'handled' ? row.status : 'new',
    addressee: row.addressee === 'pip' ? 'pip' : 'house_pip',
    createdAt: row.created_at,
  }
}

export function mapNote(row: {
  id: string
  note_type: string
  title: string
  body: string
  note_date: string
  dismissed: boolean
  created_at: string
}): AssistantNote {
  const noteType = row.note_type === 'debrief' || row.note_type === 'conflict' ? row.note_type : 'info'
  return {
    id: row.id,
    noteType,
    title: row.title,
    body: row.body,
    noteDate: row.note_date,
    dismissed: row.dismissed,
    createdAt: row.created_at,
  }
}

export function mapReminder(row: {
  id: string
  body: string
  due_at: string
  person_id: string | null
  repeat: string
  done: boolean
  completed_at: string | null
  created_at: string
}): Reminder {
  const repeat = row.repeat === 'daily' || row.repeat === 'weekly' ? row.repeat : 'none'
  return {
    id: row.id,
    body: row.body,
    dueAt: row.due_at,
    personId: row.person_id,
    repeat,
    done: row.done,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  }
}

export function personToRow(person: Person, householdId: string) {
  return {
    id: person.id,
    household_id: householdId,
    name: person.name,
    color: person.color,
    avatar: person.avatar,
    sort_order: person.sortOrder,
  }
}

export function choreToRow(chore: Chore, householdId: string) {
  const daysOfWeek = chore.daysOfWeek ?? null
  return {
    id: chore.id,
    household_id: householdId,
    name: chore.name,
    times_per_week: daysOfWeek && daysOfWeek.length > 0 ? daysOfWeek.length : chore.timesPerWeek,
    duration_minutes: chore.durationMinutes,
    sort_order: chore.sortOrder,
    days_of_week: daysOfWeek,
    assignee_ids: chore.assigneeIds ?? [],
  }
}

export function instanceToRow(instance: ChoreInstance, householdId: string) {
  return {
    id: instance.id,
    household_id: householdId,
    chore_id: instance.choreId,
    scheduled_date: instance.date,
    assignee_id: instance.assigneeId,
    assignee_ids: instance.assigneeIds,
    status: instance.status,
  }
}

export function mealToRow(meal: Meal, householdId: string) {
  return {
    id: meal.id,
    household_id: householdId,
    meal_date: meal.date,
    title: meal.title,
    notes: meal.notes,
    recipe_url: meal.recipeUrl,
    cook_id: meal.cookId,
    cook_ids: meal.cookIds,
    dinner_time: meal.dinnerTime,
    recipe_id: meal.recipeId,
  }
}

export function groceryToRow(item: GroceryItem, householdId: string) {
  return {
    id: item.id,
    household_id: householdId,
    name: item.name,
    done: item.done,
    sort_order: item.sortOrder,
  }
}

export function eventToRow(event: CalendarEvent, householdId: string) {
  const shareScope = event.shareScope === 'global' ? 'multi' : (event.shareScope ?? 'private')
  return {
    id: event.id,
    household_id: householdId,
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

export function recipeToRow(recipe: Recipe, householdId: string) {
  return {
    id: recipe.id,
    household_id: householdId,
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

export function messageToRow(message: Message, householdId: string) {
  return {
    id: message.id,
    household_id: householdId,
    author_kind: message.authorKind,
    person_id: message.personId,
    author_label: message.authorLabel,
    body: message.body,
    photo_path: message.photoPath && !message.photoPath.startsWith('data:') ? message.photoPath : null,
    status: message.status,
    addressee: message.addressee ?? 'house_pip',
    created_at: message.createdAt,
  }
}

export function reminderToRow(reminder: Reminder, householdId: string) {
  return {
    id: reminder.id,
    household_id: householdId,
    body: reminder.body,
    due_at: reminder.dueAt,
    person_id: reminder.personId,
    repeat: reminder.repeat,
    done: reminder.done,
    completed_at: reminder.completedAt,
    created_at: reminder.createdAt,
  }
}

export function mapPushDevice(row: { id: string; person_id: string | null; endpoint: string }): PushDevice {
  return { id: row.id, personId: row.person_id, endpoint: row.endpoint }
}

export function pushDeviceToRow(device: PushDevice & { p256dh: string; authKey: string }, householdId: string) {
  return {
    id: device.id,
    household_id: householdId,
    person_id: device.personId,
    endpoint: device.endpoint,
    p256dh: device.p256dh,
    auth_key: device.authKey,
  }
}

export function mapCalendarFeed(row: { id: string; person_id: string | null; token: string; include_events?: boolean | null; include_chores?: boolean | null; include_meals?: boolean | null; revoked_at?: string | null }): CalendarFeed {
  return {
    id: row.id,
    personId: row.person_id,
    token: row.token,
    includeEvents: row.include_events ?? true,
    includeChores: row.include_chores ?? true,
    includeMeals: row.include_meals ?? true,
    revokedAt: row.revoked_at ?? null,
  }
}

export function calendarFeedToRow(feed: CalendarFeed, householdId: string) {
  return {
    id: feed.id,
    household_id: householdId,
    person_id: feed.personId,
    token: feed.token,
    include_events: feed.includeEvents,
    include_chores: feed.includeChores,
    include_meals: feed.includeMeals,
    revoked_at: feed.revokedAt,
  }
}

export function mapHoneyDoItem(row: {
  id: string
  household_id?: string
  title: string
  done?: boolean | null
  done_at?: string | null
  created_by?: string | null
  created_at?: string
  notes?: string | null
}): HoneyDoItem {
  return {
    id: row.id,
    householdId: row.household_id,
    title: row.title,
    done: Boolean(row.done),
    doneAt: row.done_at ?? null,
    createdBy: row.created_by ?? null,
    createdAt: row.created_at ?? new Date().toISOString(),
    notes: row.notes ?? '',
  }
}

export function honeyDoItemToRow(item: HoneyDoItem, householdId: string) {
  return {
    id: item.id,
    household_id: householdId,
    title: item.title,
    done: item.done,
    done_at: item.doneAt,
    created_by: item.createdBy,
    notes: item.notes,
  }
}

export function mapHoneyDoDetail(row: {
  id: string
  household_id?: string
  item_id: string
  kind: string
  body?: string | null
  part_name?: string | null
  part_number?: string | null
  where_to_buy?: string | null
  link_title?: string | null
  url?: string | null
  added_by_type?: string | null
  added_by_name?: string | null
  person_id?: string | null
  created_at?: string
}): HoneyDoDetail {
  const kind: HoneyDoDetailKind = row.kind === 'part' || row.kind === 'link' ? row.kind : 'note'
  const addedByType: HoneyDoDetailAddedByType = row.added_by_type === 'assistant' ? 'assistant' : 'person'
  return {
    id: row.id,
    householdId: row.household_id,
    itemId: row.item_id,
    kind,
    body: row.body ?? null,
    partName: row.part_name ?? null,
    partNumber: row.part_number ?? null,
    whereToBuy: row.where_to_buy ?? null,
    linkTitle: row.link_title ?? null,
    url: row.url ?? null,
    addedByType,
    addedByName: row.added_by_name ?? null,
    personId: row.person_id ?? null,
    createdAt: row.created_at ?? new Date().toISOString(),
  }
}

export function honeyDoDetailToRow(detail: HoneyDoDetail, householdId: string) {
  return {
    id: detail.id,
    household_id: householdId,
    item_id: detail.itemId,
    kind: detail.kind,
    body: detail.body ?? null,
    part_name: detail.partName ?? null,
    part_number: detail.partNumber ?? null,
    where_to_buy: detail.whereToBuy ?? null,
    link_title: detail.linkTitle ?? null,
    url: detail.url ?? null,
    added_by_type: detail.addedByType,
    added_by_name: detail.addedByName ?? null,
    person_id: detail.personId ?? null,
  }
}
