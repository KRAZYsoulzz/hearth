import { addDays, advanceDue, spreadDays } from '../dates.ts'
import {
  choreToRow,
  eventToRow,
  groceryToRow,
  instanceToRow,
  mealToRow,
  messageToRow,
  personToRow,
  reminderToRow,
  type TableName,
} from './rows.ts'
import { safeHttpUrl } from '../schedule.ts'
import type {
  AvatarId,
  CalendarEvent,
  ChoreInstance,
  Data,
  Meal,
  MessageStatus,
  Person,
  Reminder,
  Repeat,
  Status,
} from '../types.ts'

export type Change =
  | { type: 'insert'; table: TableName; row: Record<string, unknown> }
  | { type: 'update'; table: TableName; id: string; patch: Record<string, unknown> }
  | { type: 'delete'; table: TableName; id: string }
  | { type: 'rename-household'; name: string }
  | { type: 'see-assistant' }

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

export function addPerson(data: Data, input: { name: string; color: string; avatar: AvatarId }): Result {
  const name = input.name.trim()
  if (!name || name.length > 40) return fail(data, 'Add a name first.')
  const person: Person = { id: uid(), name, color: input.color, avatar: input.avatar, sortOrder: nextOrder(data.people) }
  return {
    data: { ...data, people: [...data.people, person] },
    changes: [{ type: 'insert', table: 'people', row: personToRow(person, data.household.id) }],
  }
}

export function updatePerson(data: Data, id: string, patch: Partial<Pick<Person, 'name' | 'color' | 'avatar'>>): Result {
  const current = data.people.find((person) => person.id === id)
  if (!current) return fail(data, 'That person is gone.')
  const name = patch.name === undefined ? current.name : patch.name.trim()
  if (!name || name.length > 40) return fail(data, 'Add a name first.')
  const next: Person = { ...current, ...patch, name }
  const rowPatch: Record<string, unknown> = {}
  if (patch.name !== undefined) rowPatch.name = name
  if (patch.color !== undefined) rowPatch.color = patch.color
  if (patch.avatar !== undefined) rowPatch.avatar = patch.avatar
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
      instances: data.instances.map((item) => (item.assigneeId === id ? { ...item, assigneeId: null } : item)),
      meals: data.meals.map((meal) => (meal.cookId === id ? { ...meal, cookId: null } : meal)),
      events: data.events.map((event) => (event.personId === id ? { ...event, personId: null } : event)),
      messages: data.messages.map((message) => (message.personId === id ? { ...message, personId: null } : message)),
      reminders: data.reminders.map((reminder) => (reminder.personId === id ? { ...reminder, personId: null } : reminder)),
    },
    changes: [{ type: 'delete', table: 'people', id }],
  }
}

export function addChore(data: Data, input: { name: string; timesPerWeek: number; durationMinutes: number }): Result {
  const name = input.name.trim()
  if (!name || name.length > 80) return fail(data, 'Name the chore.')
  const times = clamp(input.timesPerWeek, 1, 14)
  const minutes = clamp(input.durationMinutes, 1, 480)
  const chore = { id: uid(), name, timesPerWeek: times, durationMinutes: minutes, sortOrder: nextOrder(data.chores) }
  return {
    data: { ...data, chores: [...data.chores, chore] },
    changes: [{ type: 'insert', table: 'chores', row: choreToRow(chore, data.household.id) }],
  }
}

export function updateChore(data: Data, id: string, input: { name: string; timesPerWeek: number; durationMinutes: number }): Result {
  const current = data.chores.find((chore) => chore.id === id)
  if (!current) return fail(data, 'That chore is gone.')
  const name = input.name.trim()
  if (!name || name.length > 80) return fail(data, 'Name the chore.')
  const next = { ...current, name, timesPerWeek: clamp(input.timesPerWeek, 1, 14), durationMinutes: clamp(input.durationMinutes, 1, 480) }
  return {
    data: { ...data, chores: data.chores.map((chore) => (chore.id === id ? next : chore)) },
    changes: [{
      type: 'update',
      table: 'chores',
      id,
      patch: { name: next.name, times_per_week: next.timesPerWeek, duration_minutes: next.durationMinutes },
    }],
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

export function addInstance(data: Data, choreId: string, date: string): Result {
  if (!data.chores.some((chore) => chore.id === choreId)) return fail(data, 'Pick a chore.')
  if (data.instances.some((item) => item.choreId === choreId && item.date === date)) {
    return fail(data, 'That chore is already on this day.')
  }
  const instance: ChoreInstance = { id: uid(), choreId, date, assigneeId: null, status: 'todo' }
  return {
    data: { ...data, instances: [...data.instances, instance] },
    changes: [{ type: 'insert', table: 'chore_instances', row: instanceToRow(instance, data.household.id) }],
  }
}

export function setInstance(data: Data, id: string, patch: { assigneeId?: string | null; status?: Status }): Result {
  const current = data.instances.find((item) => item.id === id)
  if (!current) return fail(data, 'That chore left the day.')
  const next: ChoreInstance = {
    ...current,
    assigneeId: patch.assigneeId === undefined ? current.assigneeId : patch.assigneeId,
    status: patch.status ?? current.status,
  }
  const rowPatch: Record<string, unknown> = {}
  if (patch.assigneeId !== undefined) rowPatch.assignee_id = patch.assigneeId
  if (patch.status !== undefined) rowPatch.status = patch.status
  return {
    data: { ...data, instances: data.instances.map((item) => (item.id === id ? next : item)) },
    changes: [{ type: 'update', table: 'chore_instances', id, patch: rowPatch }],
  }
}

export function removeInstance(data: Data, id: string): Result {
  return {
    data: { ...data, instances: data.instances.filter((item) => item.id !== id) },
    changes: [{ type: 'delete', table: 'chore_instances', id }],
  }
}

export function planWeek(data: Data, weekStart: string): Result {
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  if (data.instances.some((item) => days.includes(item.date))) return fail(data, 'This week already has chores.')
  const instances = [...data.instances]
  const changes: Change[] = []
  data.chores.forEach((chore, index) => {
    for (const slot of spreadDays(chore.timesPerWeek, index)) {
      const instance: ChoreInstance = { id: uid(), choreId: chore.id, date: days[slot] ?? days[0], assigneeId: null, status: 'todo' }
      instances.push(instance)
      changes.push({ type: 'insert', table: 'chore_instances', row: instanceToRow(instance, data.household.id) })
    }
  })
  return { data: { ...data, instances }, changes }
}

export type MealInput = { id?: string; date: string; title: string; notes: string; recipeUrl: string; cookId: string | null }

export function saveMeal(data: Data, input: MealInput): Result {
  const title = input.title.trim()
  if (!title || title.length > 80) return fail(data, 'Name the dinner.')
  const recipe = safeHttpUrl(input.recipeUrl)
  if (recipe === null) return fail(data, 'Use a full http or https link.')
  if (input.cookId && !data.people.some((person) => person.id === input.cookId)) return fail(data, 'That cook is not in the hearth.')
  if (input.id) {
    const current = data.meals.find((meal) => meal.id === input.id)
    if (!current) return fail(data, 'That dinner is gone.')
    const next: Meal = { ...current, date: input.date, title, notes: input.notes.trim(), recipeUrl: recipe, cookId: input.cookId }
    return {
      data: { ...data, meals: data.meals.map((meal) => (meal.id === next.id ? next : meal)) },
      changes: [{
        type: 'update',
        table: 'meals',
        id: next.id,
        patch: { meal_date: next.date, title: next.title, notes: next.notes, recipe_url: next.recipeUrl, cook_id: next.cookId },
      }],
    }
  }
  const meal: Meal = { id: uid(), date: input.date, title, notes: input.notes.trim(), recipeUrl: recipe, cookId: input.cookId }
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
  const item = { id: uid(), name: clean, done: false, sortOrder: nextOrder(data.groceries) }
  return {
    data: { ...data, groceries: [...data.groceries, item] },
    changes: [{ type: 'insert', table: 'grocery_items', row: groceryToRow(item, data.household.id) }],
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
}

export function saveEvent(data: Data, input: EventInput): Result {
  const title = input.title.trim()
  if (!title || title.length > 80) return fail(data, 'Name the plan.')
  if (input.personId && !data.people.some((person) => person.id === input.personId)) return fail(data, 'That person is not in the hearth.')
  const days = [...new Set(input.daysOfWeek.filter((day) => day >= 0 && day <= 6))]
  const event: CalendarEvent = {
    id: input.id ?? uid(),
    title,
    personId: input.personId,
    startTime: emptyTime(input.startTime),
    endTime: emptyTime(input.endTime),
    leaveTime: emptyTime(input.leaveTime),
    notes: input.notes.trim(),
    daysOfWeek: input.eventDate ? [] : days,
    eventDate: input.eventDate,
  }
  if (input.id) {
    if (!data.events.some((item) => item.id === input.id)) return fail(data, 'That plan is gone.')
    return {
      data: { ...data, events: data.events.map((item) => (item.id === event.id ? event : item)) },
      changes: [{
        type: 'update',
        table: 'events',
        id: event.id,
        patch: {
          title: event.title,
          person_id: event.personId,
          start_time: event.startTime,
          end_time: event.endTime,
          leave_time: event.leaveTime,
          notes: event.notes,
          days_of_week: event.daysOfWeek,
          event_date: event.eventDate,
        },
      }],
    }
  }
  return {
    data: { ...data, events: [...data.events, event] },
    changes: [{ type: 'insert', table: 'events', row: eventToRow(event, data.household.id) }],
  }
}

export function removeEvent(data: Data, id: string): Result {
  return {
    data: { ...data, events: data.events.filter((event) => event.id !== id) },
    changes: [{ type: 'delete', table: 'events', id }],
  }
}

export function sendMessage(data: Data, personId: string, text: string): Result {
  const person = data.people.find((item) => item.id === personId)
  if (!person) return fail(data, 'Pick who is writing.')
  const body = text.trim()
  if (!body) return fail(data, 'Write a note first.')
  if (body.length > 2000) return fail(data, 'That note is a bit long.')
  const message = {
    id: uid(),
    authorKind: 'person' as const,
    personId: person.id,
    authorLabel: person.name,
    body,
    status: 'new' as const,
    createdAt: new Date().toISOString(),
  }
  return {
    data: { ...data, messages: [...data.messages, message] },
    changes: [{ type: 'insert', table: 'messages', row: messageToRow(message, data.household.id) }],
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

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function emptyTime(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, 5) : null
}
