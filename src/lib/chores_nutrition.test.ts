import { describe, expect, it } from 'vitest'
import { ensureDailyChoreInstances, planWeek, saveRecipe } from './mutate.ts'
import { mapRecipe, recipeToRow } from './rows.ts'
import { getNutritionItems } from '../recipeStyle.ts'
import type { Data } from '../types.ts'

function createSampleData(): Data {
  return {
    household: {
      id: 'b26c69c0-5a09-4a6b-b0aa-df640201524a',
      name: "Lolly's Hearth",
      assistantName: 'Ember',
      debriefStyle: 'detailed',
      debriefIncludeTomorrow: true,
      showNutrition: true,
    },
    people: [
      { id: 'p-lolly', name: 'Lolly', color: '#e07a4c', avatar: 'flower', sortOrder: 0, notify: { reminders: true, notes: true, inbox: true, chores: true } },
      { id: 'p-granny', name: 'Granny', color: '#81b29a', avatar: 'granny', sortOrder: 1, notify: { reminders: true, notes: true, inbox: true, chores: true } },
    ],
    chores: [
      { id: 'c-bed', name: 'Make Bed', timesPerWeek: 7, durationMinutes: 10, sortOrder: 0, assigneeIds: ['p-lolly', 'p-granny'] },
      { id: 'c-dishes', name: 'Dishes', timesPerWeek: 7, durationMinutes: 20, sortOrder: 1, assigneeIds: ['p-lolly'] },
    ],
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
  }
}

describe('Chore Assignee Propagation & Daily Instance Assurance', () => {
  it('planWeek carries over chore default assignees', () => {
    const data = createSampleData()
    const result = planWeek(data, '2026-11-09')
    expect(result.error).toBeUndefined()
    expect(result.data.instances.length).toBe(14) // 2 chores * 7 days

    const bedInstances = result.data.instances.filter((i) => i.choreId === 'c-bed')
    expect(bedInstances.length).toBe(7)
    for (const inst of bedInstances) {
      expect(inst.assigneeIds).toEqual(['p-lolly', 'p-granny'])
      expect(inst.assigneeId).toBe('p-lolly')
    }
  })

  it('ensureDailyChoreInstances creates missing instances for daily chores', () => {
    const data = createSampleData()
    const result = ensureDailyChoreInstances(data, '2026-11-09')
    expect(result.error).toBeUndefined()
    expect(result.data.instances.length).toBe(2)

    const bed = result.data.instances.find((i) => i.choreId === 'c-bed')
    expect(bed).toBeDefined()
    expect(bed?.date).toBe('2026-11-09')
    expect(bed?.assigneeIds).toEqual(['p-lolly', 'p-granny'])

    // Calling again does not duplicate
    const secondResult = ensureDailyChoreInstances(result.data, '2026-11-09')
    expect(secondResult.changes.length).toBe(0)
    expect(secondResult.data.instances.length).toBe(2)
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
