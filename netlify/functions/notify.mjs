import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'

let cachedFcmToken = null
let cachedFcmExpiry = 0
let cachedProjectId = 'hearth-e2913'

export function initWebPush() {
  const vapid = vapidKeys()
  if (vapid) {
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey)
    return true
  }
  return false
}

export async function runNotifySweep(db) {
  const hasVapid = initWebPush()
  const fcmAuth = await getFcmAccessToken(db)

  // Ensure daily chore instances exist for ALL households (even those with no push devices yet)
  let householdsRes = await db.from('households').select('id, timezone')
  if (householdsRes.error) {
    householdsRes = await db.from('households').select('id')
  }
  for (const hh of householdsRes.data ?? []) {
    try {
      // Migration 031. Errors (e.g. not applied yet) must not stop the push sweep.
      await db.rpc('ensure_daily_chore_instances', {
        p_household: hh.id,
        p_date: dateInTimeZone(new Date(), hh.timezone),
      })
    } catch {
      // ignore
    }
  }

  const subscriptions = await db
    .from('push_subscriptions')
    .select('id, household_id, person_id, endpoint, p256dh, auth_key')
  if (subscriptions.error) return { ok: false, reason: subscriptions.error.message }

  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString()
  const grouped = new Map()
  for (const subscription of subscriptions.data ?? []) {
    const list = grouped.get(subscription.household_id) ?? []
    list.push(subscription)
    grouped.set(subscription.household_id, list)
  }

  let sent = 0
  for (const [householdId, devices] of grouped) {
    const people = await loadPeople(db, householdId)
    sent += await fanout(db, fcmAuth, hasVapid, devices, people, await dueReminders(db, householdId, since), 'reminders', (row) => ({
      key: `reminder:${row.id}:${row.due_at}`,
      personId: row.person_id,
      payload: { title: 'Reminder ⏰', body: clip(row.body), url: '/#today' },
    }))
    sent += await fanout(db, fcmAuth, hasVapid, devices, people, await freshNotes(db, householdId, since), 'notes', (row) => ({
      key: `note:${row.id}`,
      personId: null,
      payload: { title: row.title || 'From House Pip ☀️', body: clip(row.body), url: '/#today' },
    }))
    sent += await fanout(db, fcmAuth, hasVapid, devices, people, await freshReplies(db, householdId, since), 'inbox', (row) => ({
      key: `message:${row.id}`,
      personId: null,
      payload: { title: row.author_label || 'House Pip 💬', body: clip(row.body), url: `/#inbox/${row.id}`, messageId: row.id },
    }))
    sent += await fanout(db, fcmAuth, hasVapid, devices, people, await freshChores(db, householdId, since), 'chores', (row) => ({
      key: `chore:${row.id}:${row.assignee_id}`,
      personId: row.assignee_id,
      payload: { title: 'A chore for you 🧹', body: clip(row.name), url: '/#chores' },
    }))
  }
  return { ok: true, sent }
}

export default async () => {
  const db = admin()
  if (!db) {
    console.error('Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY')
    return json({ ok: false, reason: 'SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY is required.' }, 500)
  }
  const res = await runNotifySweep(db)
  return json(res)
}

export const config = { schedule: '*/10 * * * *' }

async function fanout(db, fcmAuth, hasVapid, devices, people, rows, pref, shape) {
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
        const result = await sendDevicePush(db, fcmAuth, hasVapid, device, item.payload)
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
  const { error } = await db
    .from('notification_deliveries')
    .insert({ household_id: householdId, person_id: personId, dedupe_key: key })
  return !error
}

async function release(db, personId, key) {
  await db.from('notification_deliveries').delete().eq('person_id', personId).eq('dedupe_key', key)
}

function isAllowedWebPushEndpoint(raw) {
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    return (
      host === 'fcm.googleapis.com' ||
      host === 'android.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host === 'web.push.apple.com' ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.notify.windows.com')
    )
  } catch {
    return false
  }
}

export async function sendDevicePush(db, fcmAuth, hasVapid, device, payload) {
  const endpoint = device.endpoint || ''
  if (endpoint.startsWith('fcm:')) {
    if (!fcmAuth) return 'fail'
    const token = endpoint.slice(4)
    return sendFcmMessage(db, fcmAuth, device.id, token, payload)
  }
  if (endpoint.startsWith('capacitor://')) {
    return 'fail'
  }
  if (!hasVapid || !isAllowedWebPushEndpoint(endpoint)) return 'fail'
  try {
    await webpush.sendNotification(
      {
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth_key },
      },
      JSON.stringify(payload)
    )
    return 'sent'
  } catch (error) {
    const status = error?.statusCode
    if (status === 404 || status === 410) {
      if (device.id) await db.from('push_subscriptions').delete().eq('id', device.id)
      return 'gone'
    }
    return 'fail'
  }
}

export async function sendFcmMessage(db, fcmAuth, deviceId, fcmToken, payload) {
  try {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${fcmAuth.projectId}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${fcmAuth.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token: fcmToken,
            notification: {
              title: payload.title || 'Hearth',
              body: payload.body || '',
            },
            data: {
              url: payload.url || '/#today',
              title: payload.title || 'Hearth',
              body: payload.body || '',
              ...(payload.messageId ? { messageId: String(payload.messageId) } : {}),
            },
            android: {
              priority: 'HIGH',
              notification: {
                channel_id: 'hearth_default',
                sound: 'default',
                default_vibrate_timings: true,
              },
            },
            apns: {
              headers: { 'apns-priority': '10' },
              payload: {
                aps: {
                  sound: 'default',
                  'mutable-content': 1,
                },
              },
            },
          },
        }),
      }
    )
    if (res.ok) return 'sent'
    const errBody = await res.json().catch(() => ({}))
    const errCode = errBody?.error?.details?.[0]?.errorCode || errBody?.error?.status || ''
    if (res.status === 404 || res.status === 410 || errCode === 'UNREGISTERED') {
      if (deviceId && db) {
        await db.from('push_subscriptions').delete().eq('id', deviceId)
      }
      return 'gone'
    }
    return 'fail'
  } catch {
    return 'fail'
  }
}

export async function getFcmAccessToken(db) {
  const now = Math.floor(Date.now() / 1000)
  if (cachedFcmToken && cachedFcmExpiry > now + 60) {
    return { accessToken: cachedFcmToken, projectId: cachedProjectId }
  }
  try {
    let sa = null
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
    } else if (db) {
      const { data: blob, error } = await db.storage
        .from('internal-config')
        .download('firebase-service-account.json')
      if (!error && blob) {
        sa = JSON.parse(await blob.text())
      }
    }
    if (!sa || !sa.private_key || !sa.client_email) return null

    cachedProjectId = sa.project_id || 'hearth-e2913'
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
    const claim = Buffer.from(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      })
    ).toString('base64url')
    const signer = crypto.createSign('RSA-SHA256')
    signer.update(`${header}.${claim}`)
    const sig = signer.sign(sa.private_key, 'base64url')
    const jwt = `${header}.${claim}.${sig}`

    const tokenRes = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt,
      }),
    })
    if (!tokenRes.ok) return null
    const tokenJson = await tokenRes.json()
    if (!tokenJson.access_token) return null
    cachedFcmToken = tokenJson.access_token
    cachedFcmExpiry = now + (tokenJson.expires_in || 3500)
    return { accessToken: cachedFcmToken, projectId: cachedProjectId }
  } catch {
    return null
  }
}

async function dueReminders(db, householdId, since) {
  const result = await db
    .from('reminders')
    .select('id, household_id, body, due_at, person_id')
    .eq('household_id', householdId)
    .eq('done', false)
    .lte('due_at', new Date().toISOString())
    .gte('due_at', since)
  return result.data ?? []
}

async function freshNotes(db, householdId, since) {
  const result = await db
    .from('assistant_notes')
    .select('id, household_id, title, body, note_type')
    .eq('household_id', householdId)
    .eq('dismissed', false)
    .in('note_type', ['debrief', 'conflict'])
    .gte('created_at', since)
  return result.data ?? []
}

async function freshReplies(db, householdId, since) {
  const result = await db
    .from('messages')
    .select('id, household_id, body, author_label')
    .eq('household_id', householdId)
    .eq('author_kind', 'assistant')
    .gte('created_at', since)
  return result.data ?? []
}

export function dateInTimeZone(now = new Date(), timeZone = 'America/Chicago') {
  let tz = (typeof timeZone === 'string' && timeZone.trim()) || 'America/Chicago'
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz })
  } catch {
    tz = 'America/Chicago'
  }
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (type) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function chicagoToday(now = new Date()) {
  return dateInTimeZone(now, 'America/Chicago')
}

async function freshChores(db, householdId, since) {
  let instances = await db
    .from('chore_instances')
    .select('id, household_id, chore_id, assignee_id, assignee_ids, assignee_set_at')
    .eq('household_id', householdId)
    .gte('assignee_set_at', since)
  if (instances.error) {
    instances = await db
      .from('chore_instances')
      .select('id, household_id, chore_id, assignee_id, assignee_set_at')
      .eq('household_id', householdId)
      .gte('assignee_set_at', since)
  }
  if (instances.error) return []
  let chores = await db.from('chores').select('id, name, assignee_ids').eq('household_id', householdId)
  if (chores.error) chores = await db.from('chores').select('id, name').eq('household_id', householdId)
  const names = new Map((chores.data ?? []).map((chore) => [chore.id, chore.name]))
  // Instances auto-created with a chore's usual assignees are routine, not a fresh hand-off: no push.
  const usual = new Map((chores.data ?? []).map((chore) => [chore.id, Array.isArray(chore.assignee_ids) ? chore.assignee_ids : []]))
  const rows = []
  for (const item of instances.data ?? []) {
    const ids = Array.isArray(item.assignee_ids) && item.assignee_ids.length > 0
      ? item.assignee_ids
      : (item.assignee_id ? [item.assignee_id] : [])
    const choreUsual = usual.get(item.chore_id) ?? []
    for (const pid of ids) {
      if (!pid || choreUsual.includes(pid)) continue
      rows.push({ ...item, assignee_id: pid, name: names.get(item.chore_id) ?? 'Chore' })
    }
  }
  return rows
}

async function loadPeople(db, householdId) {
  const extra = await db
    .from('people')
    .select('id, notify_reminders, notify_notes, notify_inbox, notify_chores')
    .eq('household_id', householdId)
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
  return (base.data ?? []).map((person) => ({
    id: person.id,
    reminders: true,
    notes: true,
    inbox: true,
    chores: true,
  }))
}

export function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  if (!key) {
    console.error('Missing SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY')
    return null
  }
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
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > 1500 ? `${text.slice(0, 1499)}…` : text
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    },
  })
}
