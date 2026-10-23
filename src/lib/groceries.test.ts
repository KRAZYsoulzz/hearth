import { describe, expect, it } from 'vitest'
import type { GroceryItem } from '../types.ts'
import { findMatchingGrocery, parseItemQuantity } from './groceries.ts'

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
