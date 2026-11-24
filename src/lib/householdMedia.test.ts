import { describe, expect, it } from 'vitest'
import { mapPerson } from './rows.ts'
import { updateHouseholdSettings, updatePerson } from './mutate.ts'
import { DEFAULT_NOTIFY, type Data } from '../types.ts'

function sampleData(): Data {
  return {
    household: {
      id: '11111111-2222-3333-4444-555555555555',
      name: 'Maple House',
      assistantName: 'Barnaby',
      debriefStyle: 'detailed',
      debriefIncludeTomorrow: true,
      showNutrition: true,
      bannerPhotoPath: null,
    },
    people: [
      {
        id: 'p-1',
        name: 'Sam',
        color: '#2f6f62',
        avatar: 'man',
        avatarPhotoPath: null,
        sortOrder: 0,
        notify: { ...DEFAULT_NOTIFY },
      },
    ],
    chores: [],
    instances: [],
    meals: [],
    groceries: [],
    events: [],
    messages: [],
    notes: [],
    reminders: [],
    recipes: [],
    pushDevices: [],
    calendarFeeds: [],
    syncIgnores: [],
    honeyDoItems: [],
    honeyDoDetails: [],
  }
}

describe('household media (custom avatars & banners)', () => {
  it('maps avatar_photo_path on people rows', () => {
    const mapped = mapPerson({
      id: 'p-1',
      name: 'Sam',
      color: '#2f6f62',
      avatar: 'man',
      avatar_photo_path: '11111111-2222-3333-4444-555555555555/avatars/p-1.webp',
      sort_order: 0,
    })
    expect(mapped.avatarPhotoPath).toBe('11111111-2222-3333-4444-555555555555/avatars/p-1.webp')
  })

  it('updates and clears avatarPhotoPath on a person', () => {
    const setRes = updatePerson(sampleData(), 'p-1', {
      avatarPhotoPath: '11111111-2222-3333-4444-555555555555/avatars/p-1.webp',
    })
    expect(setRes.data.people[0].avatarPhotoPath).toBe('11111111-2222-3333-4444-555555555555/avatars/p-1.webp')
    expect(setRes.changes[0]).toMatchObject({
      type: 'update',
      table: 'people',
      id: 'p-1',
      patch: { avatar_photo_path: '11111111-2222-3333-4444-555555555555/avatars/p-1.webp' },
    })

    const clearRes = updatePerson(setRes.data, 'p-1', { avatarPhotoPath: null })
    expect(clearRes.data.people[0].avatarPhotoPath).toBeNull()
    expect(clearRes.changes[0]).toMatchObject({
      type: 'update',
      table: 'people',
      id: 'p-1',
      patch: { avatar_photo_path: null },
    })
  })

  it('updates and clears bannerPhotoPath on household settings', () => {
    const setRes = updateHouseholdSettings(sampleData(), {
      bannerPhotoPath: '11111111-2222-3333-4444-555555555555/banners/week-1.webp',
    })
    expect(setRes.data.household.bannerPhotoPath).toBe('11111111-2222-3333-4444-555555555555/banners/week-1.webp')
    expect(setRes.changes[0]).toMatchObject({
      type: 'update-household',
      patch: { bannerPhotoPath: '11111111-2222-3333-4444-555555555555/banners/week-1.webp' },
    })

    const clearRes = updateHouseholdSettings(setRes.data, { bannerPhotoPath: null })
    expect(clearRes.data.household.bannerPhotoPath).toBeNull()
    expect(clearRes.changes[0]).toMatchObject({
      type: 'update-household',
      patch: { bannerPhotoPath: null },
    })
  })
})
