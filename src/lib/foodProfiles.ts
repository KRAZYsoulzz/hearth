import type { FoodProfile, FoodProfileRole, Person, SpiceLevel } from '../types.ts'

export const ROLE_OPTIONS: Array<{ id: Exclude<FoodProfileRole, ''>; label: string; emoji: string }> = [
  { id: 'adult', label: 'Adult', emoji: '🧑' },
  { id: 'teen', label: 'Teen', emoji: '🎒' },
  { id: 'kid', label: 'Kid', emoji: '🧒' },
  { id: 'toddler', label: 'Toddler', emoji: '🧸' },
]

export const DIET_STYLE_OPTIONS = [
  'Everything / No restrictions',
  'High protein',
  'Low carb / Keto',
  'Mediterranean',
  'Whole foods',
  'Vegetarian',
  'Vegan',
  'Pescatarian',
  'Gluten-free',
  'Dairy-free',
  'Low sugar',
] as const

export const HEALTH_GOAL_OPTIONS = [
  'Hit daily protein',
  'Lose weight',
  'Build muscle',
  'More veggies',
  'Heart healthy',
  'Low sodium',
  'Balanced family meals',
  'Kid growth & habits',
  'Quick weeknight fuel',
  'Gut / fiber friendly',
] as const

export const ALLERGY_OPTIONS = [
  'None',
  'Peanuts',
  'Tree nuts',
  'Dairy / Milk',
  'Gluten / Wheat',
  'Eggs',
  'Shellfish',
  'Fish',
  'Soy',
  'Sesame',
] as const

export const DISLIKE_OPTIONS = [
  'Mushrooms',
  'Onions',
  'Tomatoes',
  'Olives',
  'Bell peppers',
  'Cilantro',
  'Seafood',
  'Beans',
  'Pickles',
  'Mayo',
  'Spicy food',
  'Cooked veggies',
] as const

export const LOVE_OPTIONS = [
  'Chicken',
  'Beef / Steak',
  'Pork / Bacon',
  'Tacos & Tex-Mex',
  'Pasta & Italian',
  'Asian & Stir-fry',
  'Slow cooker / Comfort',
  'Bowls & Salads',
  'Soups & Chili',
  'Grilled / BBQ',
  'Seafood',
  'Breakfast for dinner',
] as const

export const SPICE_OPTIONS: Array<{ id: Exclude<SpiceLevel, ''>; label: string; hint: string }> = [
  { id: 'none', label: 'No heat', hint: 'Zero spice or pepper heat' },
  { id: 'mild', label: 'Mild', hint: 'Gentle warmth only' },
  { id: 'medium', label: 'Medium', hint: 'Flavorful kick' },
  { id: 'spicy', label: 'Spicy', hint: 'Bring the heat' },
]

export const QUIRK_OPTIONS = [
  'Sauce on the side',
  "Foods can't touch",
  'Pull plain portion before saucing',
  'No mixed casseroles',
  'Loves crispy / crunchy',
  'Cheese on everything',
  'Raw veggies over cooked',
  'Deconstructed plates',
  'Likes leftovers for lunch',
] as const

export function emptyFoodProfile(): FoodProfile {
  return {
    role: '',
    dietStyle: [],
    healthGoals: [],
    allergies: [],
    dislikes: [],
    loves: [],
    spiceLevel: '',
    quirks: [],
    pullNote: '',
    completedAt: null,
  }
}

export function isFoodProfileComplete(profile?: FoodProfile | null): boolean {
  if (!profile) return false
  if (profile.completedAt) return true
  return Boolean(
    profile.role ||
    (profile.dietStyle && profile.dietStyle.length > 0) ||
    (profile.healthGoals && profile.healthGoals.length > 0) ||
    (profile.allergies && profile.allergies.length > 0) ||
    (profile.dislikes && profile.dislikes.length > 0) ||
    (profile.loves && profile.loves.length > 0) ||
    profile.spiceLevel ||
    (profile.quirks && profile.quirks.length > 0) ||
    (profile.pullNote && profile.pullNote.trim().length > 0),
  )
}

export function summarizePersonFoodProfile(person: Pick<Person, 'name' | 'foodProfile'>): string {
  const p = person.foodProfile
  if (!p || !isFoodProfileComplete(p)) return ''
  const parts: string[] = []
  if (p.role) parts.push(`Role: ${p.role}`)
  if (p.dietStyle?.length) parts.push(`Diet: ${p.dietStyle.join(', ')}`)
  if (p.healthGoals?.length) parts.push(`Health goals: ${p.healthGoals.join(', ')}`)
  const realAllergies = (p.allergies ?? []).filter((a) => a.toLowerCase() !== 'none')
  if (realAllergies.length) parts.push(`HARD NOS / ALLERGIES: ${realAllergies.join(', ')}`)
  if (p.dislikes?.length) parts.push(`Dislikes: ${p.dislikes.join(', ')}`)
  if (p.loves?.length) parts.push(`Loves: ${p.loves.join(', ')}`)
  if (p.spiceLevel) parts.push(`Spice tolerance: ${p.spiceLevel}`)
  if (p.quirks?.length) parts.push(`Quirks: ${p.quirks.join(', ')}`)
  if (p.pullNote?.trim()) parts.push(`Portion/prep notes: ${p.pullNote.trim()}`)
  if (parts.length === 0) return ''
  return `- **${person.name}**: ${parts.join(' | ')}`
}

export function formatFamilyFoodProfiles(people: Array<Pick<Person, 'name' | 'foodProfile'>>): string {
  const lines = people
    .map((person) => summarizePersonFoodProfile(person))
    .filter(Boolean)
  return lines.join('\n')
}
