#!/usr/bin/env node

/**
 * Reconnect / repair a Grok Bot for a Hearth household.
 * Usage:
 *   node scripts/repair-bot.mjs <passcode> [household_id]
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT'

const passcode = process.argv[2]
const expectedHouseholdId = process.argv[3]

if (!passcode) {
  console.error('Usage: node scripts/repair-bot.mjs <household_passcode> [household_id]')
  process.exit(1)
}

async function main() {
  console.log('1. Creating fresh bot anonymous credentials...')
  const signupRes = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  })

  if (!signupRes.ok) {
    const err = await signupRes.text()
    console.error('Failed to create credentials:', err)
    process.exit(1)
  }

  const authData = await signupRes.json()
  const accessToken = authData.access_token
  const refreshToken = authData.refresh_token

  if (!accessToken || !refreshToken) {
    console.error('No credentials returned from Supabase auth.')
    process.exit(1)
  }

  console.log('2. Joining household with passcode...')
  const joinRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/join_household`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_passcode: passcode.trim() }),
  })

  if (!joinRes.ok) {
    const err = await joinRes.text()
    console.error('Failed to join household:', err)
    process.exit(1)
  }

  const joinData = await joinRes.json()
  const matched = joinData?.[0]
  if (!matched || !matched.id) {
    console.error('Incorrect passcode. Could not match any household.')
    process.exit(1)
  }

  if (expectedHouseholdId && matched.id !== expectedHouseholdId) {
    console.error(`Passcode joined "${matched.name}" (${matched.id}), but expected ${expectedHouseholdId}`)
    process.exit(1)
  }

  console.log(`\n🎉 Successfully re-paired assistant for: "${matched.name}" (${matched.id})`)
  console.log('Provide the following refresh token to your bot assistant privately:')
  console.log('----------------------------------------------------------------------')
  console.log(refreshToken)
  console.log('----------------------------------------------------------------------')
  console.log('⚠️  Store this token in persistent secret storage.')
  console.log('⚠️  Rotate it immediately whenever refreshed and NEVER log it.\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
