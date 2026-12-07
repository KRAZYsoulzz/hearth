import { describe, it, expect, vi } from 'vitest'

vi.hoisted(() => {
  if (typeof globalThis.WebSocket === 'undefined') {
    globalThis.WebSocket = class {} as unknown as typeof WebSocket
  }
})
import { renderToString } from 'react-dom/server'
import { UsView } from './UsView.tsx'
import { HouseholdContext, type Api } from '../state/HouseholdContext.tsx'
import { createSeed } from '../seed.ts'

function createMockApi(overrides: Partial<Api> = {}): Api {
  return {
    ready: true,
    mode: 'local',
    needsGate: false,
    notice: null,
    data: createSeed(),
    status: null,
    error: null,
    setStatus: () => {},
    clearError: () => {},
    retrySync: () => {},
    refresh: () => {},
    reload: async () => {},
    createHousehold: async () => {},
    renameHousehold: () => {},
    updateHouseholdSettings: () => {},
    addPerson: () => {},
    updatePerson: () => {},
    removePerson: () => {},
    syncPersonEvents: () => {},
    saveEvent: () => {},
    removeEvent: () => {},
    restoreEventDate: () => {},
    skipEventDate: () => {},
    addChore: () => {},
    updateChore: () => {},
    removeChore: () => {},
    setInstance: () => {},
    addInstance: () => {},
    removeInstance: () => {},
    saveMeal: () => {},
    planRecipe: () => {},
    removeMeal: () => {},
    planWeek: () => {},
    saveRecipe: () => {},
    removeRecipe: () => {},
    uploadRecipePhoto: async () => '',
    sendMessage: () => undefined,
    setMessageStatus: () => {},
    markPipSeen: () => {},
    dismissNote: () => {},
    saveReminder: () => {},
    completeReminder: () => {},
    reopenReminder: () => {},
    removeReminder: () => {},
    saveNotifyPrefs: () => {},
    enablePush: async () => undefined,
    disablePush: async () => {},
    createCalendarFeed: () => {},
    updateCalendarFeed: () => {},
    revokeCalendarFeed: () => {},
    addGrocery: () => {},
    removeGrocery: () => {},
    toggleGrocery: () => {},
    clearDoneGroceries: () => {},
    addIngredientsToGroceries: () => {},
    addHoneyDoItem: () => {},
    toggleHoneyDoItem: () => {},
    removeHoneyDoItem: () => {},
    clearDoneHoneyDoItems: () => {},
    addHoneyDoDetail: () => {},
    removeHoneyDoDetail: () => {},
    updateHoneyDoNotes: () => {},
    ...overrides,
  } as unknown as Api
}

describe('UsView messages section', () => {
  it('renders the messages section with a taller thread area and composer', () => {
    const mockApi = createMockApi()
    const html = renderToString(
      <HouseholdContext.Provider value={mockApi}>
        <UsView active />
      </HouseholdContext.Provider>
    )

    // Messages section card exists
    expect(html).toContain('id="messages"')
    expect(html).toContain('inbox-messages-card')
    expect(html).toContain('Messages')

    // Message list thread renders cleanly above the sticky composer dock
    expect(html).toContain('class="thread us-thread"')

    // Messages from seed data are visible
    expect(html).toContain('Hey Pip, can you check on the chore schedule')
    expect(html).toContain('Looking good! Laundry and cat litter are nicely spaced out')

    // Prominent compose form exists
    expect(html).toContain('class="composer us-composer-dock"')
    expect(html).toContain('aria-label="Message"')
    expect(html).toContain('Send</button>')
  })

  it('renders thread-empty placeholder when there are no messages', () => {
    const seed = createSeed()
    seed.messages = []
    const mockApi = createMockApi({ data: seed })

    const html = renderToString(
      <HouseholdContext.Provider value={mockApi}>
        <UsView active />
      </HouseholdContext.Provider>
    )

    expect(html).toContain('thread-empty')
    expect(html).toContain('The board is quiet')
    expect(html).toContain('class="composer us-composer-dock"')
  })

  it('renders articles with id="msg-<id>" and applies bubble-focus to focusMessageId', () => {
    const mockApi = createMockApi()
    const targetMsgId = mockApi.data!.messages[0].id
    const html = renderToString(
      <HouseholdContext.Provider value={mockApi}>
        <UsView active focusMessageId={targetMsgId} />
      </HouseholdContext.Provider>
    )

    expect(html).toContain(`id="msg-${targetMsgId}"`)
    expect(html).toContain('bubble-focus')
  })

  it('renders family roster strip, House Pip badge, date dividers, inline speaker picker, and quick prompts', () => {
    const mockApi = createMockApi({ mode: 'supabase', notice: null })
    const html = renderToString(
      <HouseholdContext.Provider value={mockApi}>
        <UsView active onOpenOptions={() => {}} />
      </HouseholdContext.Provider>
    )

    // Compact family roster strip with Add button (no duplicate household title)
    expect(html).toContain('id="family"')
    expect(html).toContain('us-family-bar')
    expect(html).toContain('aria-label="Add person"')

    // House Pip status pill and date divider in chat
    expect(html).toContain('inbox-bot-pill')
    expect(html).toContain('House Pip')
    expect(html).toContain('thread-day-divider')

    // Inline speaker switcher & quick prompt chips in composer
    expect(html).toContain('aria-label="Posting messages as"')
    expect(html).toContain('composer-speaker-pill')
    expect(html).toContain('aria-label="Quick message starters"')
    expect(html).toContain('Dinner')

    // Sticky bottom composer dock and no redundant settings or duplicate sync pill
    expect(html).toContain('us-composer-dock')
    expect(html).not.toContain('Settings &amp; this phone')
    expect(html).not.toContain('Synced with the family')
  })
})
