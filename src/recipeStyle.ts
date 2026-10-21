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

