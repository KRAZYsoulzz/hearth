import { describe, expect, it } from 'vitest'
import { addChore, fillDailyChores, planWeek, saveRecipe, updateChore } from './mutate.ts'
import { choreToRow, mapChore, mapRecipe, recipeToRow } from './rows.ts'
import { getNutritionItems } from '../recipeStyle.ts'
import { createSeed } from '../seed.ts'
import type { Data } from '../types.ts'

function createSampleData(): Data {
  const seed = createSeed()
  const notify = { reminders: true, notes: true, inbox: true, chores: true }
  return {
    ...seed,
    household: { ...seed.household, id: 'b26c69c0-5a09-4a6b-b0aa-df640201524a', name: "Lolly's Hearth", showNutrition: true },
    people: [
      { ...seed.people[0], id: 'p-lolly', name: 'Lolly', sortOrder: 0, notify },
      { ...seed.people[0], id: 'p-granny', name: 'Granny', sortOrder: 1, notify },
    ],
    chores: [
      { id: 'c-bed', name: 'Make Bed', timesPerWeek: 7, durationMinutes: 10, sortOrder: 0, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], assigneeIds: ['p-lolly', 'p-granny'] },
      { id: 'c-dishes', name: 'Dishes', timesPerWeek: 7, durationMinutes: 20, sortOrder: 1, daysOfWeek: null, assigneeIds: ['p-lolly', 'p-gone'] },
    ],
    instances: [],
    recipes: [],
  }
}

describe('Chore usual assignees', () => {
  it('planWeek gives new instances the chore usual assignees', () => {
    const data = createSampleData()
    const result = planWeek(data, '2026-11-08')
    expect(result.error).toBeUndefined()
    expect(result.data.instances.length).toBe(14)
    const bed = result.data.instances.filter((i) => i.choreId === 'c-bed')
    expect(bed.length).toBe(7)
    for (const inst of bed) {
      expect(inst.assigneeIds).toEqual(['p-lolly', 'p-granny'])
      expect(inst.assigneeId).toBe('p-lolly')
    }
  })

  it('fillDailyChores carries usual assignees and drops people no longer in the hearth', () => {
    const data = createSampleData()
    const result = fillDailyChores(data, '2026-11-08', '2026-11-09')
    const dishes = result.data.instances.filter((i) => i.choreId === 'c-dishes')
    expect(dishes.map((i) => i.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14'])
    for (const inst of dishes) expect(inst.assigneeIds).toEqual(['p-lolly'])
    expect(fillDailyChores(result.data, '2026-11-08', '2026-11-09').changes.length).toBe(0)
  })

  it('addChore and updateChore save usual assignees', () => {
    const data = { ...createSampleData(), chores: [] }
    const added = addChore(data, { name: 'Feed Cats', durationMinutes: 5, daysOfWeek: [1], assigneeIds: ['p-granny', 'p-gone'] }, '2026-11-09')
    const chore = added.data.chores[0]
    expect(chore.assigneeIds).toEqual(['p-granny'])
    expect(added.changes[0]).toMatchObject({ type: 'insert', table: 'chores', row: { assignee_ids: ['p-granny'] } })
    const updated = updateChore(added.data, chore.id, { name: 'Feed Cats', durationMinutes: 5, daysOfWeek: [1], assigneeIds: [] }, '2026-11-09')
    expect(updated.data.chores[0].assigneeIds).toEqual([])
    expect(updated.changes[0]).toMatchObject({ type: 'update', table: 'chores', patch: { assignee_ids: [] } })
    const kept = updateChore(added.data, chore.id, { name: 'Feed the Cats', durationMinutes: 5, daysOfWeek: [1] }, '2026-11-09')
    expect(kept.data.chores[0].assigneeIds).toEqual(['p-granny'])
  })

  it('round-trips assignee_ids through chore rows', () => {
    const chore = createSampleData().chores[0]
    const row = choreToRow(chore, 'h1')
    expect(row.assignee_ids).toEqual(['p-lolly', 'p-granny'])
    expect(mapChore(row).assigneeIds).toEqual(['p-lolly', 'p-granny'])
    expect(mapChore({ ...row, assignee_ids: undefined }).assigneeIds).toEqual([])
  })
})

describe('Recipe Nutrition Fields & Row Mapping', () => {
  it('maps nutrition columns to Recipe and back to row', () => {
    const row = {
      id: 'rec-1',
      title: 'Healthy Chicken Bowl',
      ingredients: ['1 cup rice', '6 oz chicken'],
      steps: 'Cook chicken and serve over rice.',
      calories: 520,
      protein_g: 44.5,
      carbs_g: 50.0,
      fat_g: 12.0,
      fiber_g: 5.5,
      sugar_g: 3.0,
      sodium_mg: 680,
    }

    const recipe = mapRecipe(row as never)
    expect(recipe.calories).toBe(520)
    expect(recipe.proteinG).toBe(44.5)
    expect(recipe.carbsG).toBe(50.0)
    expect(recipe.fatG).toBe(12.0)
    expect(recipe.fiberG).toBe(5.5)
    expect(recipe.sugarG).toBe(3.0)
    expect(recipe.sodiumMg).toBe(680)

    const rowOut = recipeToRow(recipe, 'b26c69c0-5a09-4a6b-b0aa-df640201524a')
    expect(rowOut.calories).toBe(520)
    expect(rowOut.protein_g).toBe(44.5)
    expect(rowOut.carbs_g).toBe(50.0)
    expect(rowOut.fat_g).toBe(12.0)
    expect(rowOut.fiber_g).toBe(5.5)
    expect(rowOut.sugar_g).toBe(3.0)
    expect(rowOut.sodium_mg).toBe(680)
  })

  it('formats compact nutrition items for recipe display', () => {
    const items = getNutritionItems({
      calories: 450,
      proteinG: 38,
      carbsG: 22,
      fatG: 14,
      fiberG: 4,
      sugarG: 5,
      sodiumMg: 580,
    })

    expect(items.map((i) => i.value)).toEqual([
      '450 cal',
      '38g protein',
      '22g carbs',
      '14g fat',
      '4g fiber',
      '5g sugar',
      '580mg sodium',
    ])
  })

  it('falls back to proteinNote when proteinG is not set', () => {
    const items = getNutritionItems({
      proteinNote: '💪 30g protein per bowl',
      calories: 400,
    })

    expect(items.map((i) => i.value)).toEqual([
      '400 cal',
      '30g protein per bowl',
    ])
  })

  it('saveRecipe clamps nutrition numbers into valid bounds', () => {
    const data = createSampleData()
    const result = saveRecipe(data, {
      title: 'Protein Oatmeal',
      subtitle: 'Warm oats',
      emoji: '🥣',
      ingredients: ['1 cup oats'],
      steps: 'Boil oats.',
      prepMinutes: 2,
      cookMinutes: 5,
      servings: 1,
      servingsLabel: '1 bowl',
      proteinNote: '',
      timingLabel: '',
      footer: '',
      sourceUrl: '',
      photoPath: '',
      calories: 350,
      proteinG: 25.4,
      carbsG: 45,
      fatG: 6,
      fiberG: 8,
      sugarG: 4,
      sodiumMg: 150,
    })

    expect(result.error).toBeUndefined()
    const saved = result.data.recipes[0]
    expect(saved.calories).toBe(350)
    expect(saved.proteinG).toBe(25.4)
    expect(saved.sodiumMg).toBe(150)
  })
})
