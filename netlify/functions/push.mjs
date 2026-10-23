import { admin, getFcmAccessToken, runNotifySweep, sendFcmMessage } from './notify.mjs'

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

export default async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  const db = admin()
  if (!db) {
    return new Response(
      JSON.stringify({ ok: false, reason: 'Missing SUPABASE_SERVICE_ROLE_KEY' }),
      { status: 500, headers: CORS_HEADERS }
    )
  }

  let body = {}
  if (request.method === 'POST') {
    body = await request.json().catch(() => ({}))
  }

  if (body.test && body.endpoint) {
    const endpoint = String(body.endpoint)
    if (!endpoint.startsWith('fcm:')) {
      return new Response(
        JSON.stringify({
          ok: false,
          reason: 'This device is not registered with a native Firebase FCM token yet. Install the updated APK and tap Turn On Alerts.',
        }),
        { status: 400, headers: CORS_HEADERS }
      )
    }
    const fcmAuth = await getFcmAccessToken(db)
    if (!fcmAuth) {
      return new Response(
        JSON.stringify({ ok: false, reason: 'Could not initialize Firebase FCM credentials.' }),
        { status: 500, headers: CORS_HEADERS }
      )
    }
    const token = endpoint.slice(4)
    const status = await sendFcmMessage(db, fcmAuth, null, token, {
      title: body.title || 'Hearth 🧡',
      body: body.body || 'Push notifications are active!',
      url: body.url || '/#today',
    })
    if (status === 'sent') {
      return new Response(JSON.stringify({ ok: true, sent: 1 }), { status: 200, headers: CORS_HEADERS })
    }
    return new Response(
      JSON.stringify({ ok: false, reason: `FCM delivery returned: ${status}` }),
      { status: 502, headers: CORS_HEADERS }
    )
  }

  const res = await runNotifySweep(db)
  return new Response(JSON.stringify(res), { status: 200, headers: CORS_HEADERS })
}
