import { createClient } from '@supabase/supabase-js'
import { buildIcs } from './ics.mjs'
import { filterHiddenEvents } from '../lib/hiddenEvents.mjs'

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'

export default async (request) => {
  const token = new URL(request.url).searchParams.get('token')?.trim() ?? ''
  if (token.length < 32) return text('This calendar link is missing.', 404)
  const db = admin()
  if (!db) return text('The calendar feed is waiting for SUPABASE_SERVICE_ROLE_KEY on Netlify.', 503)

  const feedResult = await db.from('calendar_feeds').select('id, household_id, person_id, include_events, include_chores, include_meals, revoked_at').eq('token', token).maybeSingle()
  if (feedResult.error) return text('The calendar feed is not set up yet. Apply supabase/migrations/003_push_and_calendar.sql.', 503)
  const feed = feedResult.data
  if (!feed || feed.revoked_at) return text('This calendar link was revoked.', 404)

  const householdId = feed.household_id
  const [household, people, events, instances, choreRows, meals] = await Promise.all([
    db.from('households').select('name').eq('id', householdId).maybeSingle(),
    db.from('people').select('id, name').eq('household_id', householdId),
    loadEvents(db, householdId),
    db.from('chore_instances').select('id, chore_id, scheduled_date, assignee_id, status').eq('household_id', householdId),
    db.from('chores').select('id, name, duration_minutes').eq('household_id', householdId),
    loadMeals(db, householdId),
  ])
  const names = new Map((people.data ?? []).map((person) => [person.id, person.name]))
  const choreNames = new Map((choreRows.data ?? []).map((chore) => [chore.id, chore]))
  const personId = feed.person_id
  const personName = personId ? names.get(personId) : null
  const windowStart = shiftToday(-14)
  const windowEnd = shiftToday(180)

  const ics = buildIcs({
    name: personName ? `${household.data?.name ?? 'Hearth'} · ${personName}` : (household.data?.name ?? 'Hearth'),
    events: feed.include_events ? filterHiddenEvents(events ?? []).filter((event) => !personId || !event.person_id || event.person_id === personId).map((event) => ({
      id: event.id,
      title: event.title,
      personName: names.get(event.person_id) ?? '',
      startTime: clock(event.start_time),
      endTime: clock(event.end_time),
      leaveTime: clock(event.leave_time),
      notes: event.notes ?? '',
      daysOfWeek: Array.isArray(event.days_of_week) ? event.days_of_week.map(Number) : [],
      eventDate: event.event_date,
      allDay: Boolean(event.all_day),
      endDate: event.end_date,
      exceptionDates: Array.isArray(event.exception_dates) ? event.exception_dates.map((day) => String(day).slice(0, 10)) : [],
    })) : [],
    chores: feed.include_chores ? (instances.data ?? []).filter((item) => {
      if (item.scheduled_date < windowStart || item.scheduled_date > windowEnd) return false
      return !personId || item.assignee_id === personId
    }).map((item) => ({
      id: item.id,
      name: choreNames.get(item.chore_id)?.name ?? 'Chore',
      date: item.scheduled_date,
      assigneeName: names.get(item.assignee_id) ?? '',
      minutes: choreNames.get(item.chore_id)?.duration_minutes ?? 0,
      status: item.status,
    })) : [],
    // Dinners stay in Hearth only; never publish them to external calendars.
    meals: false ? (meals ?? []).filter((meal) => {
      if (meal.meal_date < windowStart || meal.meal_date > windowEnd) return false
      return !personId || !meal.cook_id || meal.cook_id === personId
    }).map((meal) => ({
      id: meal.id,
      title: meal.title,
      date: meal.meal_date,
      dinnerTime: clock(meal.dinner_time),
      notes: meal.notes ?? '',
      cookName: names.get(meal.cook_id) ?? '',
    })) : [],
  })

  return new Response(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=900',
    },
  })
}

function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false } })
}

async function loadEvents(db, householdId) {
  const extra = await db.from('events').select('id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date, all_day, end_date, exception_dates').eq('household_id', householdId)
  if (!extra.error) return filterHiddenEvents(extra.data ?? [])
  const base = await db.from('events').select('id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date').eq('household_id', householdId)
  return filterHiddenEvents(base.data ?? [])
}

async function loadMeals(db, householdId) {
  const extra = await db.from('meals').select('id, meal_date, title, notes, cook_id, dinner_time').eq('household_id', householdId)
  if (!extra.error) return extra.data ?? []
  const base = await db.from('meals').select('id, meal_date, title, notes, cook_id').eq('household_id', householdId)
  return base.data ?? []
}

function clock(value) {
  if (!value) return null
  return String(value).slice(0, 5)
}

function shiftToday(days) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function text(message, status) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
