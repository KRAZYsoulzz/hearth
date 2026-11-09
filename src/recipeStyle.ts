export const PIP_FOOTER = 'No spice · no peppers · made with love by Chef Pip 🧡'

export type CardStep = { kind: 'step' | 'pull' | 'tip'; body: string }

export type RichPart = { italic: boolean; text: string }

export function parseCardSteps(steps: string): CardStep[] {
  return steps.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    if (line.startsWith('PULL|')) return { kind: 'pull', body: line.slice(5).trim() }
    if (line.startsWith('TIP|')) return { kind: 'tip', body: line.slice(4).trim() }
    return { kind: 'step', body: line }
  })
}

export function richParts(text: string): RichPart[] {
  const parts: RichPart[] = []
  const pattern = /<i>([\s\S]*?)<\/i>|\*([^*\n]+)\*/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > cursor) parts.push({ italic: false, text: text.slice(cursor, index) })
    parts.push({ italic: true, text: match[1] ?? match[2] ?? '' })
    cursor = index + match[0].length
  }
  if (cursor < text.length) parts.push({ italic: false, text: text.slice(cursor) })
  return parts.filter((part) => part.text.length > 0)
}

export function plainIngredient(value: string): string {
  return value
    .replace(/<i>([\s\S]*?)<\/i>/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 0.25,
  '¾': 0.75,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875,
}

export function parseQuantity(str: string): number {
  const trimmed = str.trim()
  if (UNICODE_FRACTIONS[trimmed]) return UNICODE_FRACTIONS[trimmed]
  if (trimmed.includes(' ')) {
    const parts = trimmed.split(/\s+/)
    return parseFloat(parts[0]) + parseQuantity(parts.slice(1).join(' '))
  }
  if (trimmed.includes('/')) {
    const [num, den] = trimmed.split('/')
    return parseFloat(num) / parseFloat(den)
  }
  for (const [char, val] of Object.entries(UNICODE_FRACTIONS)) {
    if (trimmed.endsWith(char)) {
      return parseFloat(trimmed.slice(0, -char.length)) + val
    }
  }
  return parseFloat(trimmed)
}

export function formatQuantity(num: number): string {
  if (Math.abs(num - Math.round(num)) < 0.01) return String(Math.round(num))
  const whole = Math.floor(num)
  const remainder = num - whole
  const fractions: [number, string][] = [
    [0.125, '⅛'],
    [0.25, '¼'],
    [0.3333, '⅓'],
    [0.375, '⅜'],
    [0.5, '½'],
    [0.625, '⅝'],
    [0.6667, '⅔'],
    [0.75, '¾'],
    [0.875, '⅞'],
  ]
  for (const [val, symbol] of fractions) {
    if (Math.abs(remainder - val) < 0.04) {
      return whole > 0 ? `${whole} ${symbol}` : symbol
    }
  }
  return num.toFixed(2).replace(/\.?0+$/, '')
}

export function scaleIngredient(raw: string, scale: number): string {
  if (scale === 1 || !raw) return raw

  // Match range e.g. '1-2' or '1 to 2'
  const rangeMatch = raw.match(
    /^(\s*(?:[-*•]\s*)?)(\d+(?:\.\d+)?|\d+\/\d+|\d+\s+[½⅓⅔¼¾⅛⅜⅝⅞]|[½⅓⅔¼¾⅛⅜⅝⅞])\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?|\d+\/\d+|\d+\s+[½⅓⅔¼¾⅛⅜⅝⅞]|[½⅓⅔¼¾⅛⅜⅝⅞])(?=[\s()/–-]|$)(.*)$/i,
  )
  if (rangeMatch) {
    const prefix = rangeMatch[1]
    const q1 = parseQuantity(rangeMatch[2])
    const q2 = parseQuantity(rangeMatch[3])
    const rest = rangeMatch[4]
    if (!isNaN(q1) && !isNaN(q2)) {
      return `${prefix}${formatQuantity(q1 * scale)}–${formatQuantity(q2 * scale)}${rest}`
    }
  }

  // Match single quantity at start
  const singleMatch = raw.match(
    /^(\s*(?:[-*•]\s*)?)(\d+\s+\d+\/\d+|\d+\s+[½⅓⅔¼¾⅛⅜⅝⅞]|\d+\/\d+|\d+(?:\.\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞])(?=[\s()/–-]|$)(.*)$/i,
  )
  if (singleMatch) {
    const prefix = singleMatch[1]
    const q = parseQuantity(singleMatch[2])
    const rest = singleMatch[3]
    if (!isNaN(q)) {
      return `${prefix}${formatQuantity(q * scale)}${rest}`
    }
  }

  return raw
}

export function prepChip(minutes: number | null): string | null {
  if (minutes == null) return null
  return `⏱ Prep ${minutes} min`
}

export function cookChip(minutes: number | null, timingLabel: string): string | null {
  const label = timingLabel.trim()
  if (label) return withChipIcon(label, /freeze/i.test(label) ? '❄️' : '🔥')
  if (minutes == null) return null
  return `🔥 Cook ${minutes} min`
}

export function servingsChip(servings: number | null, label: string): string | null {
  const text = label.trim()
  if (text) return text
  if (servings == null) return null
  return `${servings} servings`
}

export function looksLikeTreat(input: { title: string; subtitle: string; timingLabel: string; proteinNote: string }): boolean {
  const text = `${input.title} ${input.subtitle}`
  if (/\b(pops?|treats?|desserts?|snacks?|bonus|cookies?|brownies?|ice cream|popsicles?)\b/i.test(text)) return true
  return /freeze/i.test(input.timingLabel) && !input.proteinNote.trim()
}

export function proteinLabel(note: string): string | null {
  const text = note.trim().replace(/^💪\s*/, '').split('(')[0]?.trim() ?? ''
  if (!text) return null
  return text.length > 32 ? `${text.slice(0, 32).trim()}…` : text
}

export function proteinChip(note: string): string | null {
  const text = note.trim().replace(/^💪\s*/, '')
  return text || null
}

function withChipIcon(label: string, icon: string): string {
  if (/^(⏱|🔥|❄️|❄|🍽|💪)/u.test(label)) return label
  return `${icon} ${label}`
}

export function stripPersonIngredient(item: string): string {
  const notePattern = /\s*([*([]+[^*)\]]*[*)\]]+)/g
  let cleaned = item.replace(notePattern, (match, note) => {
    if (
      /\b(dad|mom|papa|mama|father|mother|alexa|gage|lilah|lolly|pop|katie|granny|girls?|boys?|kids?|baby|toddler|children|sensitive stomachs?)\b/i.test(note) ||
      /\b(for\s+\w+|\w+'s\s+portion|\w+\s+only|no\s+\w+\s+for)\b/i.test(note)
    ) {
      return ''
    }
    return match
  })
  cleaned = cleaned.replace(/[,–-]?\s*\b(?:for\s+(?:Alexa|Dad|Mom|Gage|Lilah|Lolly|Pop|Katie|Granny|the kids|girls|boys)|(?:girls|boys|kids|Dad|Mom|Alexa|Gage|Lilah)\s+only)\b.*$/i, '')
  return cleaned.replace(/[\s,–-]+$/, '').replace(/\s{2,}/g, ' ').trim()
}

export function stripPersonSteps(steps: string): string {
  return steps
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim()
      if (/^PULL[|:]/i.test(trimmed)) return false
      if (/^(?:pull|scoop|set aside)\s+.*\b(dad|mom|papa|mama|alexa|gage|lilah|lolly|pop|katie|granny)\b/i.test(trimmed)) return false
      return true
    })
    .join('\n')
}

export function sanitizeSharedRecipe<T extends { ingredients: string[]; steps: string }>(recipe: T): T {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map(stripPersonIngredient).filter(Boolean),
    steps: stripPersonSteps(recipe.steps),
  }
}

export type NutritionItem = { key: string; label: string; value: string }

export function getNutritionItems(recipe: {
  calories?: number | null
  proteinG?: number | null
  carbsG?: number | null
  fatG?: number | null
  fiberG?: number | null
  sugarG?: number | null
  sodiumMg?: number | null
  protein_g?: number | null
  carbs_g?: number | null
  fat_g?: number | null
  fiber_g?: number | null
  sugar_g?: number | null
  sodium_mg?: number | null
  proteinNote?: string
  protein_note?: string
}): NutritionItem[] {
  const items: NutritionItem[] = []
  const cal = recipe.calories
  if (cal != null && cal > 0) {
    items.push({ key: 'calories', label: 'Calories', value: `${cal} cal` })
  }
  const protein = recipe.proteinG ?? recipe.protein_g
  if (protein != null && protein > 0) {
    items.push({ key: 'protein', label: 'Protein', value: `${protein}g protein` })
  } else {
    const note = (recipe.proteinNote ?? recipe.protein_note ?? '').trim().replace(/^💪\s*/, '')
    if (note) {
      items.push({ key: 'protein_note', label: 'Protein', value: note })
    }
  }
  const carbs = recipe.carbsG ?? recipe.carbs_g
  if (carbs != null && carbs > 0) {
    items.push({ key: 'carbs', label: 'Carbs', value: `${carbs}g carbs` })
  }
  const fat = recipe.fatG ?? recipe.fat_g
  if (fat != null && fat > 0) {
    items.push({ key: 'fat', label: 'Fat', value: `${fat}g fat` })
  }
  const fiber = recipe.fiberG ?? recipe.fiber_g
  if (fiber != null && fiber > 0) {
    items.push({ key: 'fiber', label: 'Fiber', value: `${fiber}g fiber` })
  }
  const sugar = recipe.sugarG ?? recipe.sugar_g
  if (sugar != null && sugar > 0) {
    items.push({ key: 'sugar', label: 'Sugar', value: `${sugar}g sugar` })
  }
  const sodium = recipe.sodiumMg ?? recipe.sodium_mg
  if (sodium != null && sodium > 0) {
    items.push({ key: 'sodium', label: 'Sodium', value: `${sodium}mg sodium` })
  }
  return items
}
