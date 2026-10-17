import type { CalendarEvent, Chore, ChoreInstance, Data, Meal, Person, Recipe } from './types.ts'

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
  return { id, choreId, date, assigneeId: null, status: 'todo' }
}

export function createSeed(): Data {
  const people: Person[] = [
    { id: gageId, name: 'Gage', color: '#2f6f62', avatar: 'gage', sortOrder: 0 },
    { id: alexaId, name: 'Alexa', color: '#e07a4c', avatar: 'alexa', sortOrder: 1 },
    { id: lilahId, name: 'Lilah', color: '#f4a3c2', avatar: 'lilah', sortOrder: 2 },
  ]
  const chores: Chore[] = [
    { id: bedroomsId, name: 'Clean Bedrooms', timesPerWeek: 1, durationMinutes: 45, sortOrder: 0 },
    { id: bathroomsId, name: 'Clean Bathrooms', timesPerWeek: 1, durationMinutes: 45, sortOrder: 1 },
    { id: kitchenId, name: 'Clean Kitchen & Living Room', timesPerWeek: 1, durationMinutes: 60, sortOrder: 2 },
    { id: litterId, name: 'Cat Litter', timesPerWeek: 3, durationMinutes: 10, sortOrder: 3 },
    { id: laundryId, name: 'Laundry', timesPerWeek: 4, durationMinutes: 30, sortOrder: 4 },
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
    plan({
      id: '44444444-4444-4444-8444-444444444446',
      title: 'Work',
      personId: alexaId,
      startTime: '06:00',
      endTime: '20:00',
      notes: 'Alternating 2-day and 3-day weeks, about 6:00am–8:00pm. Days are not set yet.',
    }),
    plan({
      id: '44444444-4444-4444-8444-444444444447',
      title: 'Cabin weekend',
      allDay: true,
      notes: 'Pack the slow cooker.',
      eventDate: '2026-10-17',
      endDate: '2026-10-19',
    }),
  ]
  const recipeId = '55555555-5555-4555-8555-555555555551'
  const recipes: Recipe[] = [
    {
      id: recipeId,
      title: 'Tomato soup and grilled cheese',
      ingredients: ['1 can tomato soup', '1 cup milk', '6 slices of bread', 'butter', 'sliced cheddar'],
      steps: 'Warm the soup with the milk.\nButter the outside of the bread, tuck in the cheddar, and grill until golden.\nLadle the soup and cut the sandwiches in half.',
      prepMinutes: 10,
      cookMinutes: 15,
      servings: 3,
      sourceUrl: 'https://en.wikipedia.org/wiki/Tomato_soup',
      photoPath: soupPhoto,
    },
  ]
  const meals: Meal[] = [
    {
      id: '66666666-6666-4666-8666-666666666661',
      date: '2026-10-17',
      title: 'Tomato soup & grilled cheese',
      notes: 'Lilah likes the soup extra warm.',
      recipeUrl: '',
      cookId: alexaId,
      dinnerTime: '18:00',
      recipeId,
    },
  ]
  return {
    household: { id: householdId, name: 'Our Hearth' },
    people,
    chores,
    instances,
    meals,
    groceries: [],
    events,
    messages: [],
    notes: [],
    reminders: [],
    recipes,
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

const soupPhoto = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400" fill="#f6c7a4"/><ellipse cx="320" cy="250" rx="150" ry="70" fill="#e07a4c"/><rect x="190" y="150" width="260" height="110" rx="24" fill="#fff4e4"/><path d="M230 190c30-36 50-20 80 0 28-24 60-10 80 8" fill="none" stroke="#e07a4c" stroke-width="14" stroke-linecap="round"/></svg>')}`
