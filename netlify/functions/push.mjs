import crypto from 'node:crypto'
import { admin, getFcmAccessToken, initWebPush, runNotifySweep, sendDevicePush } from './notify.mjs'

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function verifyPushSecret(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) {
    return false
  }
  const hashProvided = crypto.createHash('sha256').update(provided).digest()
  const hashExpected = crypto.createHash('sha256').update(expected).digest()
  return crypto.timingSafeEqual(hashProvided, hashExpected)
}

export default async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  if (request.method !== 'POST') {
    return new Response(
      JSON.stringify({ ok: false, reason: 'Method not allowed' }),
      { status: 405, headers: CORS_HEADERS }
    )
  }

  const db = admin()
  if (!db) {
    return new Response(
      JSON.stringify({ ok: false, reason: 'Missing SUPABASE_SERVICE_ROLE_KEY' }),
      { status: 500, headers: CORS_HEADERS }
    )
  }

  let body = {}
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  if (body?.test) {
    const authHeader = request.headers.get('authorization')
    const match = authHeader ? authHeader.match(/^Bearer\s+(.+)$/i) : null
    const jwt = match ? match[1].trim() : null
    if (!jwt) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'unauthorized' }),
        { status: 401, headers: CORS_HEADERS }
      )
    }

    const { data: authData, error: authError } = await db.auth.getUser(jwt)
    if (authError || !authData?.user) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'unauthorized' }),
        { status: 401, headers: CORS_HEADERS }
      )
    }

    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : ''
    if (!endpoint) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'unauthorized' }),
        { status: 401, headers: CORS_HEADERS }
      )
    }

    const { data: subscription, error: subError } = await db
      .from('push_subscriptions')
      .select('id, household_id, endpoint, p256dh, auth_key')
      .eq('endpoint', endpoint)
      .maybeSingle()

    if (subError || !subscription) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'unauthorized' }),
        { status: 401, headers: CORS_HEADERS }
      )
    }

    const { data: membership, error: memError } = await db
      .from('household_members')
      .select('household_id')
      .eq('household_id', subscription.household_id)
      .eq('user_id', authData.user.id)
      .maybeSingle()

    if (memError || !membership) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'unauthorized' }),
        { status: 401, headers: CORS_HEADERS }
      )
    }

    if (endpoint.startsWith('capacitor://')) {
      return new Response(
        JSON.stringify({
          ok: false,
          reason: 'This device is not registered with a native Firebase FCM token yet. Install the updated APK and tap Turn On Alerts.',
        }),
        { status: 400, headers: CORS_HEADERS }
      )
    }

    const payload = {
      title: body.title || 'Hearth 🧡',
      body: body.body || 'Push notifications are active!',
      url: body.url || '/#today',
    }
    const fcmAuth = endpoint.startsWith('fcm:') ? await getFcmAccessToken(db) : null
    const hasVapid = endpoint.startsWith('fcm:') ? false : initWebPush()
    if (endpoint.startsWith('fcm:') && !fcmAuth) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'Could not initialize Firebase FCM credentials.' }),
        { status: 500, headers: CORS_HEADERS }
      )
    }
    if (!endpoint.startsWith('fcm:') && !hasVapid) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'Web Push VAPID keys are not configured on Netlify.' }),
        { status: 500, headers: CORS_HEADERS }
      )
    }

    const status = await sendDevicePush(db, fcmAuth, hasVapid, subscription, payload)
    if (status === 'sent') {
      return new Response(JSON.stringify({ ok: true, sent: 1 }), { status: 200, headers: CORS_HEADERS })
    }
    return new Response(
      JSON.stringify({ ok: false, reason: `Push delivery returned: ${status}` }),
      { status: 502, headers: CORS_HEADERS }
    )
  }

  const pushSecret = process.env.PUSH_SECRET
  const headerSecret = request.headers.get('x-push-secret')
  if (!pushSecret || !headerSecret || !verifyPushSecret(headerSecret, pushSecret)) {
    return new Response(
      JSON.stringify({ ok: false, reason: 'unauthorized' }),
      { status: 401, headers: CORS_HEADERS }
    )
  }

  const res = await runNotifySweep(db)
  return new Response(JSON.stringify(res), { status: 200, headers: CORS_HEADERS })
}
