import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  handledKey,
  applyHandled,
  markHandledInSet,
  unmarkHandledInSet,
  loadHandledSet,
  saveHandledSet,
  HANDLED_STORAGE_KEY,
} from './handled.ts'
import type { PipBot } from './types.ts'

describe('handled pure helpers', () => {
  const sampleBots: PipBot[] = [
    {
      id: 'chef_pip',
      name: 'Chef Pip',
      place: 'kitchen',
      activity: 'Prepping dinner',
      status: 'Menu planning',
      needsGage: true,
      ask: 'Should we make lasagna or tacos?',
      overnight: false,
    },
    {
      id: 'code_pip',
      name: 'Code Pip',
      place: 'workshop',
      activity: 'Running vitest',
      status: 'Green tests',
      needsGage: true,
      ask: 'Approve dependency upgrade?',
      overnight: false,
    },
    {
      id: 'penny',
      name: 'Penny',
      place: 'bank',
      activity: 'Auditing ledger',
      status: 'Balanced',
      needsGage: false,
      ask: null,
      overnight: true,
    },
  ]

  describe('handledKey', () => {
    it('creates key with botId and trimmed ask', () => {
      expect(handledKey('chef_pip', 'Should we make lasagna?')).toBe(
        'chef_pip::Should we make lasagna?'
      )
      expect(handledKey('chef_pip', '   Should we make lasagna?   ')).toBe(
        'chef_pip::Should we make lasagna?'
      )
    })

    it('handles null, undefined, or missing ask', () => {
      expect(handledKey('penny', null)).toBe('penny::')
      expect(handledKey('penny', undefined)).toBe('penny::')
      expect(handledKey('penny')).toBe('penny::')
    })
  })

  describe('applyHandled', () => {
    it('sets needsGage=false for bots in handledSet', () => {
      const handled = new Set([
        handledKey('chef_pip', 'Should we make lasagna or tacos?'),
      ])

      const result = applyHandled(sampleBots, handled)
      expect(result).toHaveLength(3)

      const chef = result.find((b) => b.id === 'chef_pip')!
      const code = result.find((b) => b.id === 'code_pip')!
      const penny = result.find((b) => b.id === 'penny')!

      expect(chef.needsGage).toBe(false)
      expect(code.needsGage).toBe(true)
      expect(penny.needsGage).toBe(false)
    })

    it('does not mutate original bot objects', () => {
      const handled = new Set([
        handledKey('chef_pip', 'Should we make lasagna or tacos?'),
      ])
      const result = applyHandled(sampleBots, handled)

      expect(sampleBots[0].needsGage).toBe(true)
      expect(result[0].needsGage).toBe(false)
    })

    it('returns empty array when given empty bots list', () => {
      const handled = new Set(['chef_pip::test'])
      expect(applyHandled([], handled)).toEqual([])
    })

    it('returns original bots when handledSet is empty', () => {
      const result = applyHandled(sampleBots, new Set())
      expect(result).toEqual(sampleBots)
    })
  })

  describe('new ask re-shows', () => {
    it('re-shows (needsGage=true) when bot receives a different ask text', () => {
      // First ask was handled
      const originalAsk = 'Should we make lasagna or tacos?'
      const handled = new Set([handledKey('chef_pip', originalAsk)])

      // Bot with original ask is marked handled
      const handledBots = applyHandled(sampleBots, handled)
      expect(handledBots[0].needsGage).toBe(false)

      // Later, bot status updates with a NEW ask text
      const updatedBots: PipBot[] = [
        {
          ...sampleBots[0],
          needsGage: true,
          ask: 'Need garlic bread from the grocery store',
        },
      ]

      // The new ask key is not in handledSet, so needsGage remains true!
      const reShownBots = applyHandled(updatedBots, handled)
      expect(reShownBots[0].needsGage).toBe(true)
      expect(reShownBots[0].ask).toBe('Need garlic bread from the grocery store')
    })
  })

  describe('markHandledInSet and unmarkHandledInSet (rollback helper)', () => {
    it('markHandledInSet adds key to a new set without mutating original', () => {
      const initial = new Set<string>()
      const next = markHandledInSet(initial, 'chef_pip', 'Should we make lasagna or tacos?')

      expect(initial.size).toBe(0)
      expect(next.has('chef_pip::Should we make lasagna or tacos?')).toBe(true)
    })

    it('unmarkHandledInSet rolls back handled key', () => {
      const initial = new Set(['chef_pip::Should we make lasagna or tacos?'])
      const rolledBack = unmarkHandledInSet(initial, 'chef_pip', 'Should we make lasagna or tacos?')

      expect(initial.size).toBe(1)
      expect(rolledBack.size).toBe(0)
      expect(rolledBack.has('chef_pip::Should we make lasagna or tacos?')).toBe(false)

      // Applying the rolled-back set preserves needsGage=true
      const result = applyHandled(sampleBots, rolledBack)
      expect(result[0].needsGage).toBe(true)
    })
  })

  describe('localStorage load and save', () => {
    const store = new Map<string, string>()
    const mockStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value))
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
      clear: () => {
        store.clear()
      },
    }

    beforeEach(() => {
      vi.stubGlobal('localStorage', mockStorage)
      store.clear()
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('saves and loads handled set from localStorage', () => {
      const set = new Set(['bot1::ask1', 'bot2::ask2'])
      saveHandledSet(set)

      const stored = localStorage.getItem(HANDLED_STORAGE_KEY)
      expect(stored).toBeDefined()
      expect(JSON.parse(stored!)).toEqual(['bot1::ask1', 'bot2::ask2'])

      const loaded = loadHandledSet()
      expect(loaded.size).toBe(2)
      expect(loaded.has('bot1::ask1')).toBe(true)
      expect(loaded.has('bot2::ask2')).toBe(true)
    })

    it('returns empty set when localStorage is empty or key is missing', () => {
      expect(loadHandledSet()).toEqual(new Set())
    })

    it('handles corrupt JSON in localStorage without throwing', () => {
      localStorage.setItem(HANDLED_STORAGE_KEY, '{ invalid json')
      expect(loadHandledSet()).toEqual(new Set())
    })
  })
})
