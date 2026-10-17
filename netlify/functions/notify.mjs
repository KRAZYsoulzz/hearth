import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'

export default async () => {
  const db = admin()
  const vapid = vapidKeys()
  if (!db || !vapid) {
    return json({
      ok: false,
      reason: 'Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, and SUPABASE_SERVICE_ROLE_KEY on Netlify.',
    })
  }
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey)

  const subscriptions = await db.from('push_subscriptions').select('id, household_id, person_id, endpoint, p256dh, auth_key')
  if (subscriptions.error) return json({ ok: false, reason: subscriptions.error.message })

  const since = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString()
  const grouped = new Map()
  for (const subscription of subscriptions.data ?? []) {
    const list = grouped.get(subscription.household_id) ?? []
    list.push(subscription)
    grouped.set(subscription.household_id, list)
  }

  let sent = 0
  for (const [householdId, devices] of grouped) {
    const people = await loadPeople(db, householdId)
    sent += await fanout(db, devices, people, await dueReminders(db, householdId, since), 'reminders', (row) => ({
      key: `reminder:${row.id}:${row.due_at}`,
      personId: row.person_id,
      payload: { title: 'Reminder', body: clip(row.body), url: '/#today' },
    }))
    sent += await fanout(db, devices, people, await freshNotes(db, householdId, since), 'notes', (row) => ({
      key: `note:${row.id}`,
      personId: null,
      payload: { title: row.title, body: clip(row.body), url: '/#today' },
    }))
    sent += await fanout(db, devices, people, await freshReplies(db, householdId, since), 'inbox', (row) => ({
      key: `message:${row.id}`,
      personId: null,
      payload: { title: 'House Pip', body: clip(row.body), url: '/#inbox' },
    }))
    sent += await fanout(db, devices, people, await freshChores(db, householdId, since), 'chores', (row) => ({
      key: `chore:${row.id}:${row.assignee_id}`,
      personId: row.assignee_id,
      payload: { title: 'A chore for you', body: clip(row.name), url: '/#chores' },
    }))
  }
  return json({ ok: true, sent })
}

export const config = { schedule: '*/10 * * * *' }

async function fanout(db, devices, people, rows, pref, shape) {
  let sent = 0
  for (const row of rows) {
    const item = shape(row)
    const personIds = targets(people, pref, item.personId)
    for (const personId of personIds) {
      const mine = devices.filter((device) => device.person_id === personId)
      if (mine.length === 0) continue
      const claimed = await claim(db, row.household_id ?? devices[0]?.household_id, personId, item.key)
      if (!claimed) continue
      let delivered = false
      for (const device of mine) {
        const result = await send(db, device, item.payload)
        if (result === 'sent') delivered = true
      }
      if (!delivered) await release(db, personId, item.key)
      else sent += 1
    }
  }
  return sent
}

function targets(people, pref, personId) {
  if (personId) {
    const person = people.find((item) => item.id === personId)
    return person && person[pref] ? [personId] : []
  }
  return people.filter((person) => person[pref]).map((person) => person.id)
}

async function claim(db, householdId, personId, key) {
  const { error } = await db.from('notification_deliveries').insert({ household_id: householdId, person_id: personId, dedupe_key: key })
  if (!error) return true
  return false
}

async function release(db, personId, key) {
  await db.from('notification_deliveries').delete().eq('person_id', personId).eq('dedupe_key', key)
}

async function send(db, device, payload) {
  try {
    await webpush.sendNotification({
      endpoint: device.endpoint,
      keys: { p256dh: device.p256dh, auth: device.auth_key },
    }, JSON.stringify(payload))
    return 'sent'
  } catch (error) {
    const status = error?.statusCode
    if (status === 404 || status === 410) {
      await db.from('push_subscriptions').delete().eq('id', device.id)
      return 'gone'
    }
    return 'fail'
  }
}

async function dueReminders(db, householdId, since) {
  const result = await db.from('reminders').select('id, household_id, body, due_at, person_id').eq('household_id', householdId).eq('done', false).lte('due_at', new Date().toISOString()).gte('due_at', since)
  return result.data ?? []
}

async function freshNotes(db, householdId, since) {
  const result = await db.from('assistant_notes').select('id, household_id, title, body, note_type').eq('household_id', householdId).eq('dismissed', false).in('note_type', ['debrief', 'conflict']).gte('created_at', since)
  return result.data ?? []
}

async function freshReplies(db, householdId, since) {
  const result = await db.from('messages').select('id, household_id, body').eq('household_id', householdId).eq('author_kind', 'assistant').eq('status', 'new').gte('created_at', since)
  return result.data ?? []
}

async function freshChores(db, householdId, since) {
  const instances = await db.from('chore_instances').select('id, household_id, chore_id, assignee_id, assignee_set_at').eq('household_id', householdId).gte('assignee_set_at', since)
  if (instances.error) return []
  const chores = await db.from('chores').select('id, name').eq('household_id', householdId)
  const names = new Map((chores.data ?? []).map((chore) => [chore.id, chore.name]))
  return (instances.data ?? []).filter((item) => item.assignee_id).map((item) => ({ ...item, name: names.get(item.chore_id) ?? 'Chore' }))
}

async function loadPeople(db, householdId) {
  const extra = await db.from('people').select('id, notify_reminders, notify_notes, notify_inbox, notify_chores').eq('household_id', householdId)
  if (!extra.error) {
    return (extra.data ?? []).map((person) => ({
      id: person.id,
      reminders: person.notify_reminders !== false,
      notes: person.notify_notes !== false,
      inbox: person.notify_inbox !== false,
      chores: person.notify_chores !== false,
    }))
  }
  const base = await db.from('people').select('id').eq('household_id', householdId)
  return (base.data ?? []).map((person) => ({ id: person.id, reminders: true, notes: true, inbox: true, chores: true }))
}

function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false } })
}

function vapidKeys() {
  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT
  if (!publicKey || !privateKey || !subject) return null
  return { publicKey, privateKey, subject }
}

function clip(value) {
  const text = String(value ?? '').trim()
  return text.length > 180 ? `${text.slice(0, 177)}...` : text
}

function json(body) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}
