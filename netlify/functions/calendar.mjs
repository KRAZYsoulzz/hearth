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
  const [household, people, events, instances, choreRows] = await Promise.all([
    loadHouseholdMeta(db, householdId),
    db.from('people').select('id, name').eq('household_id', householdId),
    loadEvents(db, householdId),
    loadInstances(db, householdId),
    db.from('chores').select('id, name, duration_minutes').eq('household_id', householdId),
  ])
  const names = new Map((people.data ?? []).map((person) => [person.id, person.name]))
  const choreNames = new Map((choreRows.data ?? []).map((chore) => [chore.id, chore]))
  const personId = feed.person_id
  const personName = personId ? names.get(personId) : null
  const windowStart = shiftToday(-14)
  const windowEnd = shiftToday(180)

  const ics = buildIcs({
    name: personName ? `${household.data?.name ?? 'Hearth'} · ${personName}` : (household.data?.name ?? 'Hearth'),
    timeZone: household.data?.timezone || 'America/Chicago',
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
    chores: feed.include_chores ? (instances ?? []).filter((item) => {
      if (item.scheduled_date < windowStart || item.scheduled_date > windowEnd) return false
      if (!personId) return true
      const ids = Array.isArray(item.assignee_ids) && item.assignee_ids.length > 0
        ? item.assignee_ids
        : (item.assignee_id ? [item.assignee_id] : [])
      return ids.includes(personId)
    }).map((item) => {
      const ids = Array.isArray(item.assignee_ids) && item.assignee_ids.length > 0
        ? item.assignee_ids
        : (item.assignee_id ? [item.assignee_id] : [])
      return {
        id: item.id,
        name: choreNames.get(item.chore_id)?.name ?? 'Chore',
        date: item.scheduled_date,
        assigneeName: ids.map((id) => names.get(id)).filter(Boolean).join(', '),
        minutes: choreNames.get(item.chore_id)?.duration_minutes ?? 0,
        status: item.status,
      }
    }) : [],
    // Dinners stay in Hearth only; never publish them to external calendars.
    meals: [],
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

async function loadHouseholdMeta(db, householdId) {
  const full = await db.from('households').select('name, timezone').eq('id', householdId).maybeSingle()
  if (!full.error) return full
  return db.from('households').select('name').eq('id', householdId).maybeSingle()
}

async function loadEvents(db, householdId) {
  const selectFull = 'id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date, all_day, end_date, exception_dates'
  const extra = await db.from('events').select(selectFull).eq('household_id', householdId)
  const own = !extra.error
    ? (extra.data ?? [])
    : ((await db.from('events').select('id, title, person_id, start_time, end_time, leave_time, notes, days_of_week, event_date').eq('household_id', householdId)).data ?? [])

  // Include events explicitly shared with this household via event_shares or shared_with_household_id
  const sharedById = new Map()
  try {
    const shares = await db.from('event_shares').select('event_id').eq('household_id', householdId)
    const sharedIds = (shares.data ?? []).map((r) => r.event_id).filter(Boolean)
    if (sharedIds.length > 0) {
      const sharedRes = await db.from('events').select(selectFull).in('id', sharedIds)
      for (const ev of sharedRes.data ?? []) sharedById.set(ev.id, ev)
    }
    const directRes = await db.from('events').select(selectFull).eq('shared_with_household_id', householdId)
    for (const ev of directRes.data ?? []) sharedById.set(ev.id, ev)
  } catch {
    // ignore if sharing tables/columns not present
  }

  for (const ev of own) sharedById.set(ev.id, ev)
  return filterHiddenEvents([...sharedById.values()])
}

async function loadInstances(db, householdId) {
  const full = await db.from('chore_instances').select('id, chore_id, scheduled_date, assignee_id, assignee_ids, status').eq('household_id', householdId)
  // 'skipped' = someone removed that chore day (migration 032); keep it out of the feed.
  if (!full.error) return (full.data ?? []).filter((item) => item.status !== 'skipped')
  const base = await db.from('chore_instances').select('id, chore_id, scheduled_date, assignee_id, status').eq('household_id', householdId)
  return (base.data ?? []).filter((item) => item.status !== 'skipped')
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
