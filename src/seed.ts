import { DEFAULT_NOTIFY, type CalendarEvent, type Chore, type ChoreInstance, type Data, type Person } from './types.ts'

const householdId = '00000000-0000-4000-8000-000000000001'
const gageId = '11111111-1111-4111-8111-111111111111'
const alexaId = '22222222-2222-4222-8222-222222222222'
const lilahId = '33333333-3333-4333-8333-333333333333'
const bedroomsId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const bathroomsId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
const kitchenId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'
const litterId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'
const laundryId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'

function instance(id: string, choreId: string, date: string): ChoreInstance {
  return { id, choreId, date, assigneeId: null, assigneeIds: [], status: 'todo' }
}

export function createSeed(): Data {
  const people: Person[] = [
    { id: gageId, name: 'Gage', color: '#2f6f62', avatar: 'gage', sortOrder: 0, notify: { ...DEFAULT_NOTIFY } },
    { id: alexaId, name: 'Alexa', color: '#e07a4c', avatar: 'alexa', sortOrder: 1, notify: { ...DEFAULT_NOTIFY } },
    { id: lilahId, name: 'Lilah', color: '#f4a3c2', avatar: 'lilah', sortOrder: 2, notify: { ...DEFAULT_NOTIFY } },
  ]
  const chores: Chore[] = [
    { id: bedroomsId, name: 'Clean Bedrooms', timesPerWeek: 1, durationMinutes: 45, sortOrder: 0, daysOfWeek: null },
    { id: bathroomsId, name: 'Clean Bathrooms', timesPerWeek: 1, durationMinutes: 45, sortOrder: 1, daysOfWeek: null },
    { id: kitchenId, name: 'Clean Kitchen & Living Room', timesPerWeek: 1, durationMinutes: 60, sortOrder: 2, daysOfWeek: null },
    { id: litterId, name: 'Cat Litter', timesPerWeek: 3, durationMinutes: 10, sortOrder: 3, daysOfWeek: null },
    { id: laundryId, name: 'Laundry', timesPerWeek: 4, durationMinutes: 30, sortOrder: 4, daysOfWeek: null },
  ]
  const instances: ChoreInstance[] = [
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0001', laundryId, '2026-10-17'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0002', litterId, '2026-10-17'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0003', bathroomsId, '2026-10-18'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0004', laundryId, '2026-10-19'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0005', litterId, '2026-10-19'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0006', bedroomsId, '2026-10-19'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0007', kitchenId, '2026-10-20'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0008', laundryId, '2026-10-21'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0009', litterId, '2026-10-22'),
    instance('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbb0010', laundryId, '2026-10-23'),
  ]
  const events: CalendarEvent[] = [
    plan({
      id: '44444444-4444-4444-8444-444444444441',
      title: 'School',
      personId: lilahId,
      startTime: '08:00',
      endTime: '15:35',
      daysOfWeek: [1, 2, 3, 4, 5],
    }),
    plan({
      id: '44444444-4444-4444-8444-444444444442',
      title: 'Gymnastics',
      personId: lilahId,
      startTime: '18:00',
      endTime: '20:00',
      daysOfWeek: [4],
    }),
    plan({
      id: '44444444-4444-4444-8444-444444444443',
      title: 'Bedtime',
      personId: lilahId,
      startTime: '19:30',
      notes: 'Roughly 7:30pm.',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    }),
    plan({
      id: '44444444-4444-4444-8444-444444444444',
      title: 'Disc golf',
      personId: gageId,
      startTime: '07:00',
      endTime: '13:00',
      notes: 'Roughly 7:00am to 1:00pm.',
      daysOfWeek: [0],
    }),
    plan({
      id: '44444444-4444-4444-8444-444444444445',
      title: 'Putt Night',
      personId: gageId,
      startTime: '19:00',
      leaveTime: '18:15',
      notes: 'Leaves around 6:15pm.',
      daysOfWeek: [3],
    }),
  ]
  return {
    household: {
      id: householdId,
      name: 'Our Hearth',
      assistantName: 'House Pip',
      debriefStyle: 'detailed',
      debriefIncludeTomorrow: true,
      honeyDoLabel: 'Honey-Do List',
    },
    people,
    chores,
    instances,
    meals: [],
    groceries: [],
    events,
    messages: [
      {
        id: '55555555-5555-4555-8555-555555550001',
        authorKind: 'person',
        personId: gageId,
        authorLabel: 'Gage',
        body: 'Hey Pip, can you check on the chore schedule for this week?',
        status: 'seen',
        addressee: 'pip',
        createdAt: '2026-10-21T14:30:00.000Z',
      },
      {
        id: '55555555-5555-4555-8555-555555550002',
        authorKind: 'assistant',
        personId: null,
        authorLabel: 'Pip',
        body: 'Looking good! Laundry and cat litter are nicely spaced out across the week.',
        status: 'seen',
        addressee: 'pip',
        createdAt: '2026-10-21T14:32:00.000Z',
      },
    ],
    notes: [],
    reminders: [],
    recipes: [],
    pushDevices: [],
    calendarFeeds: [],
    syncIgnores: [],
    honeyDoItems: [],
    honeyDoDetails: [],
  }
}

function plan(event: Partial<CalendarEvent> & Pick<CalendarEvent, 'id' | 'title'>): CalendarEvent {
  return {
    personId: null,
    startTime: null,
    endTime: null,
    leaveTime: null,
    notes: '',
    daysOfWeek: [],
    eventDate: null,
    allDay: false,
    endDate: null,
    exceptionDates: [],
    ...event,
  }
}
