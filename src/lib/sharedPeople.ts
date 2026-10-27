import type { CalendarEvent, Person } from '../types.ts'

export type SharedPerson = { id: string; name: string }

function norm(name: unknown): string {
  return typeof name === 'string' ? name.trim().toLowerCase() : ''
}

/**
 * Events shared in from another household carry that household's person id, which
 * the viewer's household doesn't know. Map them to the viewer's own person with the
 * same name (e.g. Hilltop's Alexa -> Lolly's Hearth's Alexa) so person chips,
 * avatars and month dots work. The original id is kept in sourcePersonId.
 */
export function resolveSharedPeople(
  events: CalendarEvent[],
  people: Person[],
  sharedPeople: SharedPerson[],
  householdId: string,
): CalendarEvent[] {
  const localIds = new Set(people.map((p) => p.id))
  const byName = new Map<string, Person>()
  for (const p of people) {
    const key = norm(p.name)
    if (key && !byName.has(key)) byName.set(key, p)
  }
  const sharedNames = new Map(sharedPeople.map((s) => [s.id, s.name]))
  return events.map((event) => {
    const owner = event.ownerHouseholdId ?? event.householdId
    if (!event.personId || localIds.has(event.personId) || !owner || owner === householdId) return event
    const name = sharedNames.get(event.personId) ?? event.personName
    const local = byName.get(norm(name))
    if (!local) return name && !event.personName ? { ...event, personName: name } : event
    return { ...event, sourcePersonId: event.personId, personId: local.id, personName: local.name }
  })
}
