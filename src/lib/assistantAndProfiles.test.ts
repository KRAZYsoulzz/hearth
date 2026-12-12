import { describe, expect, it, vi } from 'vitest'
// @ts-expect-error .mjs lives in netlify/
import { createAssistantHandler } from '../../netlify/lib/assistant.mjs'
import { formatFamilyFoodProfiles, isFoodProfileComplete } from './foodProfiles.ts'
import { sendMessage, updateHouseholdSettings, updatePerson } from './mutate.ts'
import { createSeed } from '../seed.ts'
import { buildBotSetupGuide } from './botPrompt.ts'

describe('Food profiles & Meal Onboarding', () => {
  it('detects completion and formats full family preferences for prompts', () => {
    expect(isFoodProfileComplete(null)).toBe(false)
    expect(isFoodProfileComplete({ dietStyle: [], allergies: [] })).toBe(false)

    const profile = {
      role: 'kid' as const,
      dietStyle: ['Whole foods'],
      healthGoals: ['Kid growth & habits'],
      allergies: ['Peanuts'],
      dislikes: ['Mushrooms', 'Onions'],
      loves: ['Chicken', 'Tacos & Tex-Mex'],
      spiceLevel: 'none' as const,
      quirks: ['Sauce on the side', 'Pull plain portion before saucing'],
      pullNote: 'Pull 4 oz plain chicken before adding glaze',
      completedAt: '2026-12-11T16:00:00.000Z',
    }
    expect(isFoodProfileComplete(profile)).toBe(true)

    const formatted = formatFamilyFoodProfiles([
      { name: 'Lilah', foodProfile: profile },
      { name: 'Gage', foodProfile: null },
    ])
    expect(formatted).toContain('Lilah')
    expect(formatted).toContain('HARD NOS / ALLERGIES: Peanuts')
    expect(formatted).toContain('Pull 4 oz plain chicken before adding glaze')
    expect(formatted).not.toContain('Gage')

    const guide = buildBotSetupGuide({
      householdId: '11111111-1111-4111-8111-111111111111',
      householdName: 'Hilltop Hearth',
      people: [{ name: 'Lilah', foodProfile: profile }],
    })
    expect(guide).toContain('Saved Family Meal Profiles')
    expect(guide).toContain('HARD NOS / ALLERGIES: Peanuts')
  })
})

describe('Built-in assistant & chat photo mutations', () => {
  it('supports toggling builtInAssistant and saving assistantMemory', () => {
    const base = createSeed()
    const off = updateHouseholdSettings(base, { builtInAssistant: false, assistantMemory: 'Shop at Kroger on Sundays.' })
    expect(off.error).toBeUndefined()
    expect(off.data.household.builtInAssistant).toBe(false)
    expect(off.data.household.assistantMemory).toBe('Shop at Kroger on Sundays.')

    const on = updateHouseholdSettings(off.data, { builtInAssistant: true })
    expect(on.data.household.builtInAssistant).toBe(true)
  })

  it('persists foodProfile on person update and photoPath on chat messages', () => {
    const base = createSeed()
    const person = base.people[0]
    const updated = updatePerson(base, person.id, {
      foodProfile: { role: 'adult', dietStyle: ['High protein'], healthGoals: ['Hit daily protein'] },
    })
    expect(updated.error).toBeUndefined()
    expect(updated.data.people[0].foodProfile?.dietStyle).toEqual(['High protein'])

    const photoOnly = sendMessage(updated.data, person.id, '', 'house_pip', `${base.household.id}/chat/pic.jpg`)
    expect(photoOnly.error).toBeUndefined()
    const last = photoOnly.data.messages[photoOnly.data.messages.length - 1]
    expect(last.photoPath).toBe(`${base.household.id}/chat/pic.jpg`)
    expect(last.body).toBe('Shared a photo')
  })
})

describe('Built-in Gemini assistant server handler', () => {
  it('rejects missing API key and unauthenticated non-local requests', async () => {
    const noKeyHandler = createAssistantHandler({ env: {} })
    const res1 = await noKeyHandler(new Request('https://x.test/.netlify/functions/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Hi' }),
    }))
    expect(res1.status).toBe(503)

    const handler = createAssistantHandler({ env: { GEMINI_API_KEY: 'test-key' } })
    const res2 = await handler(new Request('https://x.test/.netlify/functions/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ householdId: '11111111-1111-4111-8111-111111111111', body: 'Hi' }),
    }))
    expect(res2.status).toBe(401)

    const prodHandler = createAssistantHandler({ env: { GEMINI_API_KEY: 'test-key', NETLIFY: 'true' } })
    const res3 = await prodHandler(new Request('https://hilltophearth.netlify.app/.netlify/functions/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: 'Hi',
        localContext: { household: { id: 'local', name: 'Test', builtInAssistant: true }, people: [] },
      }),
    }))
    expect(res3.status).toBe(401)
  })

  it('skips when built_in_assistant is turned off and normalizes recipe cards in local mode', async () => {
    const generateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        reply: 'Saved Chicken Tacos for tonight!',
        memoryUpdate: 'Prefers mild salsa for kids.',
        actions: [
          {
            type: 'save_recipe',
            recipe: {
              title: 'Weeknight Chicken Tacos',
              subtitle: 'Fast family taco night',
              emoji: '🌮',
              kind: 'dinner',
              servings: 4,
              prepMinutes: 10,
              cookMinutes: 15,
              ingredients: ['1.5 lb chicken breast', '1 tbsp olive oil'],
              steps: [
                'Cook 1.5 lb chicken breast in 1 tbsp olive oil for 12 minutes.',
                'PULL| Pull 4 oz plain chicken before adding taco seasoning.',
                'TIP| Store leftovers airtight in the fridge up to 3 days.',
              ],
            },
          },
        ],
      }),
    })

    const handler = createAssistantHandler({
      env: { GEMINI_API_KEY: 'test-key' },
      createAi: () => ({ models: { generateContent } }) as never,
    })

    const skippedRes = await handler(new Request('https://x.test/.netlify/functions/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: 'Plan dinner',
        localContext: { household: { id: 'local', name: 'Test', builtInAssistant: false }, people: [] },
      }),
    }))
    expect(skippedRes.status).toBe(200)
    expect(await skippedRes.json()).toMatchObject({ ok: true, skipped: true, reason: 'disabled' })
    expect(generateContent).not.toHaveBeenCalled()

    const okRes = await handler(new Request('https://x.test/.netlify/functions/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        body: 'Make chicken tacos recipe',
        authorLabel: 'Gage',
        localContext: {
          household: { id: 'local', name: 'Hilltop Hearth', assistantName: 'House Pip', builtInAssistant: true },
          people: [{ name: 'Lilah', foodProfile: { role: 'kid', spiceLevel: 'none' } }],
          recipes: [],
          meals: [],
          groceries: [],
          honeyDo: [],
          recentMessages: [],
        },
      }),
    }))
    expect(okRes.status).toBe(200)
    const body = await okRes.json()
    expect(body.ok).toBe(true)
    expect(body.reply).toBe('Saved Chicken Tacos for tonight!')
    expect(body.actions[0].recipe.title).toBe('Weeknight Chicken Tacos')
    expect(body.actions[0].recipe.steps).toContain('PULL|')
    expect(body.actions[0].recipe.steps).toContain('TIP|')
    expect(body.actions[0].recipe.footer).toContain('House Pip')
  })
})
