import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts'

export type RepairBotResult =
  | { ok: true; refreshToken: string; householdId: string; householdName: string }
  | { ok: false; error: string }

export async function repairHouseholdBot(passcode: string, expectedHouseholdId?: string): Promise<RepairBotResult> {
  const code = passcode.trim()
  if (!code || code.length < 8) {
    return { ok: false, error: 'Enter your household passcode (at least 8 characters).' }
  }

  try {
    // 1. Sign up a fresh anonymous user
    const signupRes = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    })

    if (!signupRes.ok) {
      const errBody = (await signupRes.json().catch(() => ({}))) as { msg?: string; error_description?: string }
      return { ok: false, error: errBody.msg || errBody.error_description || 'Failed to create assistant credentials.' }
    }

    const authData = (await signupRes.json()) as { access_token?: string; refresh_token?: string }
    const accessToken = authData.access_token
    const refreshToken = authData.refresh_token

    if (!accessToken || !refreshToken) {
      return { ok: false, error: 'Supabase did not return assistant credentials.' }
    }

    // 2. Join the household using join_household RPC with the fresh token
    const joinRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/join_household`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_passcode: code }),
    })

    if (!joinRes.ok) {
      const errBody = (await joinRes.json().catch(() => ({}))) as { message?: string }
      return { ok: false, error: errBody.message || 'Passcode was rejected.' }
    }

    const joinData = (await joinRes.json()) as Array<{ id: string; name: string }>
    const matched = joinData?.[0]
    if (!matched || !matched.id) {
      return { ok: false, error: 'Incorrect passcode. Could not find this hearth.' }
    }

    if (expectedHouseholdId && matched.id !== expectedHouseholdId) {
      return { ok: false, error: 'Passcode matched a different household than your current one.' }
    }

    return {
      ok: true,
      refreshToken,
      householdId: matched.id,
      householdName: matched.name,
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Network error connecting assistant.'
    return { ok: false, error: msg }
  }
}
