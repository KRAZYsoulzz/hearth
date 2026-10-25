import { describe, expect, it } from 'vitest'
import { isLegacyTab, isTab, mapLegacyHash, resolveTabHash } from './types.ts'

describe('isTab', () => {
  it('returns true for all current tabs including guarded piptown', () => {
    expect(isTab('today')).toBe(true)
    expect(isTab('chores')).toBe(true)
    expect(isTab('meals')).toBe(true)
    expect(isTab('week')).toBe(true)
    expect(isTab('us')).toBe(true)
    expect(isTab('piptown')).toBe(true)
  })

  it('returns false for retired / legacy tabs', () => {
    expect(isTab('recipes')).toBe(false)
    expect(isTab('inbox')).toBe(false)
    expect(isTab('family')).toBe(false)
  })

  it('returns false for arbitrary strings', () => {
    expect(isTab('')).toBe(false)
    expect(isTab('home')).toBe(false)
    expect(isTab('carry')).toBe(false)
    expect(isTab('meals/recipes')).toBe(false)
    expect(isTab('settings')).toBe(false)
  })
})

describe('isLegacyTab', () => {
  it('identifies backwards-compatible tabs', () => {
    expect(isLegacyTab('recipes')).toBe(true)
    expect(isLegacyTab('inbox')).toBe(true)
    expect(isLegacyTab('family')).toBe(true)
    expect(isLegacyTab('us')).toBe(false)
    expect(isLegacyTab('today')).toBe(false)
  })
})

describe('legacy-hash mapping and routing', () => {
  it('maps #recipes to meals tab with recipes subview', () => {
    const route = resolveTabHash('#recipes')
    expect(route).toEqual({ tab: 'meals', mealsSubView: 'recipes' })

    const mapped = mapLegacyHash('#recipes')
    expect(mapped).toEqual({ tab: 'meals', subView: 'recipes' })
  })

  it('maps #recipes/<id> deep link to recipes subview with recipeId', () => {
    const route = resolveTabHash('#recipes/brownie-pie-123')
    expect(route).toEqual({
      tab: 'meals',
      mealsSubView: 'recipes',
      recipeId: 'brownie-pie-123',
    })

    const mapped = mapLegacyHash('#recipes/brownie-pie-123')
    expect(mapped).toEqual({
      tab: 'meals',
      subView: 'recipes',
      recipeId: 'brownie-pie-123',
    })
  })

  it('maps #meals to meals tab with plan subview', () => {
    const route = resolveTabHash('#meals')
    expect(route).toEqual({ tab: 'meals', mealsSubView: 'plan' })

    const mapped = mapLegacyHash('#meals')
    expect(mapped).toEqual({ tab: 'meals', subView: 'plan' })
  })

  it('maps #inbox to us tab', () => {
    const route = resolveTabHash('#inbox')
    expect(route.tab).toBe('us')
    expect(route.usSubView).toBe('inbox')

    const mapped = mapLegacyHash('#inbox')
    expect(mapped.tab).toBe('us')
    expect(mapped.subView).toBe('inbox')
  })

  it('maps #inbox/<id> deep link to us tab with inbox subview and messageId', () => {
    const route = resolveTabHash('#inbox/msg-123')
    expect(route).toEqual({
      tab: 'us',
      usSubView: 'inbox',
      messageId: 'msg-123',
    })

    const mapped = mapLegacyHash('#inbox/msg-123')
    expect(mapped).toEqual({
      tab: 'us',
      subView: 'inbox',
      messageId: 'msg-123',
    })
  })

  it('maps #us/msg/<id> deep link to us tab with inbox subview and messageId', () => {
    const route = resolveTabHash('#us/msg/msg-456')
    expect(route).toEqual({
      tab: 'us',
      usSubView: 'inbox',
      messageId: 'msg-456',
    })

    const mapped = mapLegacyHash('#us/msg/msg-456')
    expect(mapped).toEqual({
      tab: 'us',
      subView: 'inbox',
      messageId: 'msg-456',
    })
  })

  it('maps #family to us tab with family subview/anchor', () => {
    const route = resolveTabHash('#family')
    expect(route.tab).toBe('us')
    expect(route.usSubView).toBe('family')

    const mapped = mapLegacyHash('#family')
    expect(mapped.tab).toBe('us')
    expect(mapped.subView).toBe('family')
  })

  it('maps #home to us tab', () => {
    const route = resolveTabHash('#home')
    expect(route.tab).toBe('us')
  })

  it('works with or without leading hash', () => {
    expect(resolveTabHash('recipes')).toEqual({ tab: 'meals', mealsSubView: 'recipes' })
    expect(resolveTabHash('recipes/xyz')).toEqual({ tab: 'meals', mealsSubView: 'recipes', recipeId: 'xyz' })
    expect(resolveTabHash('inbox')).toEqual({ tab: 'us', usSubView: 'inbox' })
    expect(resolveTabHash('inbox/xyz')).toEqual({ tab: 'us', usSubView: 'inbox', messageId: 'xyz' })
    expect(resolveTabHash('us/msg/xyz')).toEqual({ tab: 'us', usSubView: 'inbox', messageId: 'xyz' })
    expect(resolveTabHash('family')).toEqual({ tab: 'us', usSubView: 'family' })
    expect(resolveTabHash('meals')).toEqual({ tab: 'meals', mealsSubView: 'plan' })
  })

  it('resolves active tabs directly', () => {
    expect(resolveTabHash('#today')).toEqual({ tab: 'today' })
    expect(resolveTabHash('#chores')).toEqual({ tab: 'chores' })
    expect(resolveTabHash('#week')).toEqual({ tab: 'week' })
    expect(resolveTabHash('#us')).toEqual({ tab: 'us' })
    expect(resolveTabHash('#town')).toEqual({ tab: 'piptown' })
    expect(resolveTabHash('#piptown')).toEqual({ tab: 'piptown' })
  })

  it('falls back to today for unknown or empty hash', () => {
    expect(resolveTabHash('')).toEqual({ tab: 'today' })
    expect(resolveTabHash('#')).toEqual({ tab: 'today' })
    expect(resolveTabHash('#unknown-tab')).toEqual({ tab: 'today' })
  })
})
