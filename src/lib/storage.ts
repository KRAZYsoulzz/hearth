import { createSeed } from '../seed.ts'
import { isAvatar } from '../types.ts'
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

export function resetLocal(): Data {
  return persist(createSeed())
}

function persist(data: Data): Data {
  saveLocal(data)
  return data
}

function normalize(stored: Partial<Data> & Pick<Data, 'household' | 'people' | 'chores' | 'instances'>): Data {
  return {
    household: { id: stored.household.id, name: stored.household.name || 'Our Hearth' },
    people: stored.people.map((person) => ({
      ...person,
      avatar: isAvatar(person.avatar) ? person.avatar : 'sprout',
    })),
    chores: stored.chores,
    instances: stored.instances.map((item) => ({
      ...item,
      status: validStatus(item.status),
    })),
    meals: stored.meals ?? [],
    groceries: stored.groceries ?? [],
    events: stored.events ?? [],
    messages: stored.messages ?? [],
    notes: stored.notes ?? [],
    reminders: stored.reminders ?? [],
  }
}

function validStatus(status: string): Status {
  if (status === 'in_progress' || status === 'done') return status
  return 'todo'
}
