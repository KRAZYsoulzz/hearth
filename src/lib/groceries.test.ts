import { describe, expect, it, vi } from 'vitest'

if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class {} as unknown as typeof WebSocket
}

import { createSeed } from '../seed.ts'
import type { GroceryItem } from '../types.ts'
import { findMatchingGrocery, parseItemQuantity } from './groceries.ts'
import { addGrocery } from './mutate.ts'

const { applyChange, supabase } = await import('./supabase.ts')

describe('parseItemQuantity', () => {
  it('parses plain item names without quantity', () => {
    expect(parseItemQuantity('Milk')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 1,
    })
  })

  it('parses existing parenthesized quantity forms', () => {
    expect(parseItemQuantity('Milk (x2)')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('Milk (×2)')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('Milk (X2)')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
  })

  it('parses bare trailing quantity forms', () => {
    expect(parseItemQuantity('Milk x2')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('Milk ×2')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('Milk X2')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('Milk x 2')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('Milk × 2')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
  })

  it('parses leading quantity forms', () => {
    expect(parseItemQuantity('2x Milk')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('2 x Milk')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('2X Milk')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('2× Milk')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
    expect(parseItemQuantity('2 × Milk')).toEqual({
      baseName: 'Milk',
      key: 'milk',
      count: 2,
    })
  })

  it('returns the same normalized baseName as plain Milk across all forms', () => {
    const plain = parseItemQuantity('Milk')
    const forms = [
      'Milk (x2)',
      'Milk (×2)',
      'Milk x2',
      'Milk ×2',
      'Milk X2',
      'Milk x 2',
      '2x Milk',
      '2 x Milk',
      '2X Milk',
      '2× Milk',
      '2 × Milk',
    ]

    for (const form of forms) {
      const parsed = parseItemQuantity(form)
      expect(parsed.baseName).toBe(plain.baseName)
      expect(parsed.key).toBe(plain.key)
    }
  })

  it('does not break names that merely contain x or numbers without quantity syntax', () => {
    expect(parseItemQuantity('Xylitol gum')).toEqual({
      baseName: 'Xylitol gum',
      key: 'xylitol gum',
      count: 1,
    })
    expect(parseItemQuantity('Box')).toEqual({
      baseName: 'Box',
      key: 'box',
      count: 1,
    })
    expect(parseItemQuantity('Chex mix')).toEqual({
      baseName: 'Chex mix',
      key: 'chex mix',
      count: 1,
    })
    expect(parseItemQuantity('Twix')).toEqual({
      baseName: 'Twix',
      key: 'twix',
      count: 1,
    })
    expect(parseItemQuantity('Box 2')).toEqual({
      baseName: 'Box 2',
      key: 'box 2',
      count: 1,
    })
    expect(parseItemQuantity('2x4 wood')).toEqual({
      baseName: '2x4 wood',
      key: '2x4 wood',
      count: 1,
    })
  })

  it('correctly parses items containing x when they also have quantity', () => {
    expect(parseItemQuantity('Box x2')).toEqual({
      baseName: 'Box',
      key: 'box',
      count: 2,
    })
    expect(parseItemQuantity('Box ×2')).toEqual({
      baseName: 'Box',
      key: 'box',
      count: 2,
    })
    expect(parseItemQuantity('2x Box')).toEqual({
      baseName: 'Box',
      key: 'box',
      count: 2,
    })
    expect(parseItemQuantity('Box (x2)')).toEqual({
      baseName: 'Box',
      key: 'box',
      count: 2,
    })
    expect(parseItemQuantity('Xylitol gum x3')).toEqual({
      baseName: 'Xylitol gum',
      key: 'xylitol gum',
      count: 3,
    })
    expect(parseItemQuantity('3x Xylitol gum')).toEqual({
      baseName: 'Xylitol gum',
      key: 'xylitol gum',
      count: 3,
    })
  })
})

describe('findMatchingGrocery', () => {
  const sampleItem: GroceryItem = {
    id: '1',
    name: 'Milk',
    done: false,
    sortOrder: 0,
  }

  it('merges incoming trailing quantity with existing item', () => {
    const match = findMatchingGrocery([sampleItem], 'Milk x2')
    expect(match).not.toBeNull()
    expect(match?.match.id).toBe('1')
    expect(match?.mergedName).toBe('Milk (×3)')
  })

  it('merges incoming leading quantity with existing item', () => {
    const match = findMatchingGrocery([sampleItem], '2x Milk')
    expect(match).not.toBeNull()
    expect(match?.match.id).toBe('1')
    expect(match?.mergedName).toBe('Milk (×3)')
  })

  it('merges incoming plain name with existing quantity item', () => {
    const existingWithQty: GroceryItem = {
      ...sampleItem,
      name: 'Milk x2',
    }
    const match = findMatchingGrocery([existingWithQty], 'Milk')
    expect(match).not.toBeNull()
    expect(match?.mergedName).toBe('Milk (×3)')
  })
})

describe('addGrocery emitting rpc change', () => {
  it('emits an rpc change with local new id when adding a new item', () => {
    const data = createSeed()
    data.groceries = []
    const result = addGrocery(data, 'Apples')

    expect(result.error).toBeUndefined()
    expect(result.data.groceries).toHaveLength(1)
    const localItem = result.data.groceries[0]
    expect(localItem.name).toBe('Apples')
    expect(localItem.done).toBe(false)
    expect(localItem.id).toBeDefined()

    expect(result.changes).toHaveLength(1)
    const change = result.changes[0]
    expect(change).toEqual({
      type: 'rpc',
      fn: 'add_grocery',
      args: {
        p_household: data.household.id,
        p_name: 'Apples',
        p_id: localItem.id,
      },
    })
  })

  it('emits an rpc change with null p_id when updating an existing matching item', () => {
    const data = createSeed()
    data.groceries = [
      { id: 'item-1', name: 'Milk', done: false, sortOrder: 0 },
    ]
    const result = addGrocery(data, 'Milk x2')

    expect(result.error).toBeUndefined()
    expect(result.data.groceries).toHaveLength(1)
    expect(result.data.groceries[0]).toEqual({
      id: 'item-1',
      name: 'Milk (×3)',
      done: false,
      sortOrder: 0,
    })

    expect(result.changes).toHaveLength(1)
    const change = result.changes[0]
    expect(change).toEqual({
      type: 'rpc',
      fn: 'add_grocery',
      args: {
        p_household: data.household.id,
        p_name: 'Milk x2',
        p_id: null,
      },
    })
  })

  it('handles leading quantity forms when matching existing item', () => {
    const data = createSeed()
    data.groceries = [
      { id: 'item-1', name: 'Eggs (×2)', done: false, sortOrder: 0 },
    ]
    const result = addGrocery(data, '2x Eggs')

    expect(result.error).toBeUndefined()
    expect(result.data.groceries[0].name).toBe('Eggs (×4)')
    expect(result.changes[0]).toEqual({
      type: 'rpc',
      fn: 'add_grocery',
      args: {
        p_household: data.household.id,
        p_name: '2x Eggs',
        p_id: null,
      },
    })
  })

  it('ignores completed items when checking for matches and inserts new item', () => {
    const data = createSeed()
    data.groceries = [
      { id: 'item-1', name: 'Milk', done: true, sortOrder: 0 },
    ]
    const result = addGrocery(data, 'Milk')

    expect(result.error).toBeUndefined()
    expect(result.data.groceries).toHaveLength(2)
    const newItem = result.data.groceries[1]
    expect(newItem.name).toBe('Milk')
    expect(newItem.id).not.toBe('item-1')
    expect(result.changes[0]).toEqual({
      type: 'rpc',
      fn: 'add_grocery',
      args: {
        p_household: data.household.id,
        p_name: 'Milk',
        p_id: newItem.id,
      },
    })
  })

  it('rejects invalid names without emitting changes', () => {
    const data = createSeed()
    const emptyResult = addGrocery(data, '   ')
    expect(emptyResult.error).toBe('Add an item.')
    expect(emptyResult.changes).toEqual([])

    const longResult = addGrocery(data, 'a'.repeat(81))
    expect(longResult.error).toBe('Add an item.')
    expect(longResult.changes).toEqual([])
  })

  it('applyChange invokes supabase.rpc for rpc changes', async () => {
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({ data: null, error: null } as never)
    const householdId = '00000000-0000-4000-8000-000000000001'

    await applyChange({
      type: 'rpc',
      fn: 'add_grocery',
      args: {
        p_household: householdId,
        p_name: 'Milk',
        p_id: 'test-id',
      },
    }, householdId)

    expect(rpcSpy).toHaveBeenCalledWith('add_grocery', {
      p_household: householdId,
      p_name: 'Milk',
      p_id: 'test-id',
    })

    rpcSpy.mockRestore()
  })
})
