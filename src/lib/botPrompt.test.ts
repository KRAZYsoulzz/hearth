import { describe, expect, it } from 'vitest'
import { buildBotSetupGuide } from './botPrompt.ts'

describe('buildBotSetupGuide', () => {
  const sampleId = '11111111-2222-3333-4444-555555555555'

  it('fills household details, auth rules, nutrition fields, and media upload paths', () => {
    const guide = buildBotSetupGuide({
      householdId: sampleId,
      householdName: 'Maple House',
      assistantName: 'Barnaby',
    })

    expect(guide).toContain('**Barnaby**')
    expect(guide).toContain('**Maple House**')
    expect(guide).toContain(sampleId)
    expect(guide).toContain('/auth/v1/token?grant_type=refresh_token')
    expect(guide).toContain('household-media')
    expect(guide).toContain(`${sampleId}/avatars/`)
    expect(guide).toContain(`${sampleId}/banners/`)
    expect(guide).toContain('avatar_photo_path')
    expect(guide).toContain('banner_photo_path')
    expect(guide).toContain('calories')
    expect(guide).toContain('sodium_mg')
    expect(guide).toContain('skipped')
  })

  it('never leaks Hilltop or Lolly personal data or secret keys', () => {
    const guide = buildBotSetupGuide({
      householdId: sampleId,
      householdName: 'Maple House',
      assistantName: 'Barnaby',
    })

    for (const forbidden of [
      'f81ab9b2-0de0-4451-afc1-ce767859de41',
      'b26c69c0-5a09-4a6b-b0aa-df640201524a',
      'Gage',
      'Alexa',
      'Lilah',
      'Lolly',
      'Granny',
      'Katie',
      'Watauga',
      'Cowboys',
      'sb_secret_',
    ]) {
      expect(guide).not.toContain(forbidden)
    }
  })
})
