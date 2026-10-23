import type { GroceryItem } from '../types.ts'

export type Aisle = 'produce' | 'meat' | 'dairy' | 'pantry' | 'frozen' | 'other'

export const AISLE_ORDER: Aisle[] = ['produce', 'meat', 'dairy', 'pantry', 'frozen', 'other']

export const AISLE_LABELS: Record<Aisle, string> = {
  produce: '🥦 Produce',
  meat: '🥩 Meat & Seafood',
  dairy: '🧀 Dairy & Eggs',
  pantry: '🥫 Pantry & Bakery',
  frozen: '🧊 Frozen',
  other: '🛒 Household & Other',
}

export const QUICK_STAPLES = [
  'Milk',
  'Eggs',
  'Bananas',
  'Bread',
  'Butter',
  'Chicken',
  'Rice',
  'Berries',
] as const

const PRODUCE_WORDS = /\b(onion|onions|garlic|potato|potatoes|broccoli|romaine|lettuce|spinach|kale|berry|berries|strawberry|strawberries|blueberry|blueberries|banana|bananas|apple|apples|lemon|lemons|lime|limes|tomato|tomatoes|pepper|peppers|jalapeno|avocado|avocados|cilantro|parsley|basil|green bean|green beans|carrot|carrots|celery|cucumber|zucchini|squash|mushroom|mushrooms|fruit|salad|ginger|scallion|shallot)\b/i
const MEAT_WORDS = /\b(chicken|beef|steak|sirloin|sausage|pork|bacon|turkey|ham|salmon|shrimp|fish|tilapia|cod|chorizo|meatball|meatballs|ground chuck|ground beef|brisket|ribs|roast)\b/i
const DAIRY_WORDS = /\b(milk|cheese|colby|cheddar|parmesan|mozzarella|provolone|feta|queso|yogurt|butter|sour cream|heavy cream|whipping cream|half and half|creamer|egg|eggs|cottage cheese|cream cheese)\b/i
const FROZEN_WORDS = /\b(frozen|ice cream|popsicle|pops|waffles|tater tots|nuggets|fries)\b/i
const PANTRY_WORDS = /\b(rice|pasta|spaghetti|fettuccine|penne|macaroni|noodle|noodles|broth|stock|oil|olive oil|vinegar|seasoning|sauce|alfredo|marinara|salsa|taco|tortilla|tortillas|bread|bun|buns|roll|rolls|bagel|flour|sugar|honey|syrup|salt|pepper|spice|cumin|paprika|chili powder|oregano|cinnamon|vanilla|beans|black beans|pinto beans|corn|oats|cereal|chips|crackers|peanut butter|jam|jelly|ketchup|mustard|mayo|mayonnaise|soy sauce)\b/i

export function classifyAisle(name: string): Aisle {
  const lower = name.toLowerCase()
  if (FROZEN_WORDS.test(lower)) return 'frozen'
  if (MEAT_WORDS.test(lower)) return 'meat'
  if (DAIRY_WORDS.test(lower)) return 'dairy'
  if (PRODUCE_WORDS.test(lower)) return 'produce'
  if (PANTRY_WORDS.test(lower)) return 'pantry'
  return 'other'
}

export function parseItemQuantity(raw: string): { baseName: string; key: string; count: number } {
  const trimmed = raw.trim()

  const parenMatch = trimmed.match(/^(.*?)\s*\((?:x|×)\s*(\d+)\)$/i)
  if (parenMatch && parenMatch[1].trim()) {
    const baseName = parenMatch[1].trim()
    const count = Math.max(1, parseInt(parenMatch[2], 10) || 1)
    return { baseName, key: normalizeKey(baseName), count }
  }

  const trailingMatch = trimmed.match(/^(.*?)\s+(?:x|×)\s*(\d+)$/i)
  if (trailingMatch && trailingMatch[1].trim()) {
    const baseName = trailingMatch[1].trim()
    const count = Math.max(1, parseInt(trailingMatch[2], 10) || 1)
    return { baseName, key: normalizeKey(baseName), count }
  }

  const leadingMatch = trimmed.match(/^(\d+)\s*(?:x|×)\s+(.+)$/i)
  if (leadingMatch && leadingMatch[2].trim()) {
    const baseName = leadingMatch[2].trim()
    const count = Math.max(1, parseInt(leadingMatch[1], 10) || 1)
    return { baseName, key: normalizeKey(baseName), count }
  }

  return { baseName: trimmed, key: normalizeKey(trimmed), count: 1 }
}

function normalizeKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/^\d+(?:\.\d+)?\s*(?:lbs?|oz|cups?|tbsp|tsp|cloves?|cans?|packages?|packs?|bags?|boxes?)?\s+/i, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function findMatchingGrocery(
  groceries: GroceryItem[],
  incomingName: string
): { match: GroceryItem; mergedName: string } | null {
  const incoming = parseItemQuantity(incomingName)
  if (!incoming.key) return null

  const active = groceries.filter((item) => !item.done)
  for (const item of active) {
    const existing = parseItemQuantity(item.name)
    if (existing.key === incoming.key || existing.baseName.toLowerCase() === incoming.baseName.toLowerCase()) {
      const nextCount = existing.count + incoming.count
      const mergedName = `${existing.baseName} (×${nextCount})`.slice(0, 80)
      return { match: item, mergedName }
    }
  }
  return null
}
