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

    // Message list thread has taller min-height
    expect(html).toContain('class="thread"')
    expect(html).toContain('min-height:55vh')
    expect(html).toContain('overflow-y:auto')

    // Messages from seed data are visible
    expect(html).toContain('Hey Pip, can you check on the chore schedule')
    expect(html).toContain('Looking good! Laundry and cat litter are nicely spaced out')

    // Prominent compose form exists
    expect(html).toContain('class="composer"')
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
    expect(html).toContain('class="composer"')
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

  it('hides Pip Town reply messages while showing normal messages', () => {
    const seed = createSeed()
    seed.messages = [
      {
        id: 'msg-normal-1',
        authorKind: 'person',
        personId: seed.people[0].id,
        authorLabel: seed.people[0].name,
        body: 'Can someone grab sourdough bread from the store?',
        status: 'new',
        addressee: 'house_pip',
        createdAt: '2026-10-25T12:00:00.000Z',
      },
      {
        id: 'msg-piptown-reply-1',
        authorKind: 'person',
        personId: seed.people[0].id,
        authorLabel: seed.people[0].name,
        body: '@Chef Pip (Pip Town reply): Let us do tacos tonight\n— re: What should we have for dinner?',
        status: 'new',
        addressee: 'house_pip',
        createdAt: '2026-10-25T12:05:00.000Z',
      },
    ]
    const mockApi = createMockApi({ data: seed })

    const html = renderToString(
      <HouseholdContext.Provider value={mockApi}>
        <UsView active />
      </HouseholdContext.Provider>
    )

    // Normal message is displayed in thread
    expect(html).toContain('Can someone grab sourdough bread from the store?')
    expect(html).toContain('id="msg-msg-normal-1"')

    // Pip Town reply is filtered out
    expect(html).not.toContain('Let us do tacos tonight')
    expect(html).not.toContain('id="msg-msg-piptown-reply-1"')
  })
})
