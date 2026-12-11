export interface ParsedDuration {
  label: string
  seconds: number
}

export interface ParsedStepTimer extends ParsedDuration {
  runningLabel: string
  doneLabel: string
}

export interface StepTimerContext {
  recipeTitle?: string
  ingredients?: string[]
}

const DURATION_RE = /\b(?:(\d+)\s*(?:hr|hrs|hour|hours)\s*(?:(?:and\s*)?(\d+)\s*(?:min|mins|minute|minutes))?|(\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?\s*(hr|hrs|hour|hours|min|mins|minute|minutes|sec|secs|second|seconds))\b/gi

// Heat-level & temperature phrases that should NEVER be mistaken for the verb "heat" / "warm"
const NON_VERB_HEAT_RE = /\b(?:over|on|at|to|reduce|lower|increase|raise|turn(?:\s+(?:down|up|off))?|remove\s+from|off(?:\s+the)?)\s+(?:very\s+|gentle\s+|low|med(?:ium)?(?:[\s-](?:low|high))?|high|the)?\s*heat\b|\bkeep\s+warm\b|\bserve\s+warm\b|\bwarm\s+(?:water|milk|broth|tortillas|bowls|plates)\b/gi

type VerbRule = {
  re: RegExp
  ing: string
  fallbackRunning: string
  doneWithTarget: (target: string) => string
  fallbackDone: string
  preferDishTarget?: boolean
}

const VERB_RULES: VerbRule[] = [
  {
    re: /\bpreheat(?:ing)?\b/i,
    ing: 'preheating',
    fallbackRunning: 'Oven preheating',
    doneWithTarget: (t) => `${capitalize(t)} should be ready!`,
    fallbackDone: 'Oven should be ready!',
  },
  {
    re: /\b(?:air[\s-]?fry|pan[\s-]?fry|stir[\s-]?fry|deep[\s-]?fry|fry(?:ing)?)\b/i,
    ing: 'frying',
    fallbackRunning: 'Frying',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pan!',
  },
  {
    re: /\bbak(?:e|ing)\b/i,
    ing: 'baking',
    fallbackRunning: 'Baking',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the oven!',
    preferDishTarget: true,
  },
  {
    re: /\broast(?:ing)?\b/i,
    ing: 'roasting',
    fallbackRunning: 'Roasting',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the oven!',
    preferDishTarget: true,
  },
  {
    re: /\bbroil(?:ing)?\b/i,
    ing: 'broiling',
    fallbackRunning: 'Broiling',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the broiler!',
    preferDishTarget: true,
  },
  {
    re: /\bgrill(?:ing)?\b/i,
    ing: 'grilling',
    fallbackRunning: 'Grilling',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the grill!',
  },
  {
    re: /\bsear(?:ing)?\b/i,
    ing: 'searing',
    fallbackRunning: 'Searing',
    doneWithTarget: (t) => `Flip or check the ${t}!`,
    fallbackDone: 'Check the pan!',
  },
  {
    re: /\bbrown(?:ing)?\b/i,
    ing: 'browning',
    fallbackRunning: 'Browning',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pan!',
  },
  {
    re: /\bsimmer(?:ing)?\b/i,
    ing: 'simmering',
    fallbackRunning: 'Simmering',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pot!',
    preferDishTarget: true,
  },
  {
    re: /\bboil(?:ing)?\b/i,
    ing: 'boiling',
    fallbackRunning: 'Boiling',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pot!',
  },
  {
    re: /\bsaut[eé](?:ing)?\b/i,
    ing: 'sautéing',
    fallbackRunning: 'Sautéing',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pan!',
  },
  {
    re: /\bsteam(?:ing)?\b/i,
    ing: 'steaming',
    fallbackRunning: 'Steaming',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the steamer!',
  },
  {
    re: /\bbrais(?:e|ing)\b/i,
    ing: 'braising',
    fallbackRunning: 'Braising',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pot!',
    preferDishTarget: true,
  },
  {
    re: /\brest(?:ing)?\b|\bstand(?:ing)?\b/i,
    ing: 'resting',
    fallbackRunning: 'Resting',
    doneWithTarget: (t) => `${capitalize(t)} ready!`,
    fallbackDone: 'Done resting!',
    preferDishTarget: true,
  },
  {
    re: /\bcool(?:ing)?\b/i,
    ing: 'cooling',
    fallbackRunning: 'Cooling',
    doneWithTarget: (t) => `${capitalize(t)} should be cool!`,
    fallbackDone: 'Done cooling!',
    preferDishTarget: true,
  },
  {
    re: /\b(?:chill(?:ing)?|refrigerat(?:e|ing)|freez(?:e|ing))\b/i,
    ing: 'chilling',
    fallbackRunning: 'Chilling',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Done chilling!',
    preferDishTarget: true,
  },
  {
    re: /\b(?:marinat(?:e|ing)|soak(?:ing)?|brin(?:e|ing))\b/i,
    ing: 'marinating',
    fallbackRunning: 'Marinating',
    doneWithTarget: () => 'Done marinating!',
    fallbackDone: 'Done marinating!',
  },
  {
    re: /\b(?:ris(?:e|ing)|proof(?:ing)?)\b/i,
    ing: 'rising',
    fallbackRunning: 'Dough rising',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the dough!',
  },
  {
    re: /\bmelt(?:ing)?\b/i,
    ing: 'melting',
    fallbackRunning: 'Melting',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check if melted!',
  },
  {
    re: /\btoast(?:ing)?\b/i,
    ing: 'toasting',
    fallbackRunning: 'Toasting',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check if toasted!',
  },
  {
    re: /\b(?:carameliz(?:e|ing)|reduc(?:e|ing)|thicken(?:ing)?)\b/i,
    ing: 'thickening',
    fallbackRunning: 'Thickening',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the sauce!',
  },
  {
    re: /\b(?:steep(?:ing)?|brew(?:ing)?)\b/i,
    ing: 'steeping',
    fallbackRunning: 'Steeping',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Done steeping!',
  },
  {
    re: /\b(?:whisk(?:ing)?|beat(?:ing)?|mix(?:ing)?|knead(?:ing)?)\b/i,
    ing: 'mixing',
    fallbackRunning: 'Mixing',
    doneWithTarget: (t) => `Done mixing ${t}!`,
    fallbackDone: 'Done mixing!',
  },
  {
    re: /\bcook(?:ing)?\b/i,
    ing: 'cooking',
    fallbackRunning: 'Cooking',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the pan!',
  },
  {
    re: /\bmicrowave(?:ing)?\b/i,
    ing: 'heating',
    fallbackRunning: 'Microwaving',
    doneWithTarget: (t) => `Check the ${t}!`,
    fallbackDone: 'Check the microwave!',
  },
  {
    re: /\b(?:reheat(?:ing)?|warm(?:ing)?|heat(?:ing)?)\b/i,
    ing: 'heating',
    fallbackRunning: 'Heating',
    doneWithTarget: (t) => t === 'oil' || t === 'butter' || t === 'pan' || t === 'skillet' ? `${capitalize(t)} should be hot!` : `Check the ${t}!`,
    fallbackDone: 'Check the pan!',
  },
]

const VEGGIE_SET = new Set([
  'onion', 'onions', 'carrot', 'carrots', 'celery', 'garlic', 'shallot', 'shallots',
  'pepper', 'peppers', 'bell pepper', 'bell peppers', 'mushroom', 'mushrooms',
  'broccoli', 'zucchini', 'squash', 'spinach', 'kale', 'cabbage', 'peas', 'corn',
  'green beans', 'asparagus', 'cauliflower', 'brussels sprouts', 'leek', 'leeks',
])

const FOOD_TARGETS = [
  'chicken thighs', 'chicken breasts', 'chicken tenders', 'chicken wings', 'chicken',
  'pork chops', 'pork tenderloin', 'ground beef', 'ground turkey', 'sweet potatoes',
  'brussels sprouts', 'green beans', 'bell peppers', 'french fries', 'tater tots',
  'puff pastry', 'pie crust', 'pot pie', 'biscuit dough', 'olive oil', 'coconut milk',
  'heavy cream', 'sour cream', 'cream cheese', 'tomato paste', 'tomato sauce',
  'salmon', 'steak', 'pork', 'beef', 'turkey', 'shrimp', 'tofu', 'bacon', 'sausage',
  'meatballs', 'meatloaf', 'burgers', 'patties', 'nuggets', 'fish', 'cod', 'tilapia',
  'pasta', 'noodles', 'spaghetti', 'macaroni', 'tortellini', 'gnocchi', 'orzo', 'rice', 'quinoa', 'couscous', 'oats',
  'potatoes', 'veggies', 'vegetables', 'broccoli', 'carrots', 'carrot', 'celery', 'onions', 'onion', 'garlic', 'shallots',
  'mushrooms', 'peppers', 'tomatoes', 'spinach', 'zucchini', 'squash', 'cauliflower', 'peas',
  'asparagus', 'corn', 'beans', 'lentils', 'greens', 'cabbage',
  'filling', 'sauce', 'soup', 'chili', 'stew', 'gravy', 'glaze', 'broth', 'marinara', 'curry', 'roux', 'flour',
  'butter', 'oil', 'cheese', 'cream', 'milk', 'chocolate', 'eggs', 'egg',
  'bread', 'dough', 'crust', 'cookies', 'cake', 'brownies', 'muffins', 'pie', 'biscuits',
  'rolls', 'pizza', 'lasagna', 'casserole', 'enchiladas', 'tacos', 'pancakes', 'waffles', 'toast',
  'wings', 'thighs', 'breasts', 'chops', 'fillets', 'meat', 'mixture', 'batter', 'topping',
  'oven', 'skillet', 'water',
]

const FOOD_TARGET_RES = FOOD_TARGETS.map((term) => ({
  term,
  re: new RegExp(`\\b${term.replace(/\s+/g, '\\s+')}\\b`, 'i'),
}))

const DISH_STOP_WORDS = new Set([
  'easy', 'quick', 'simple', 'best', 'homemade', 'creamy', 'cozy', 'classic', 'crispy',
  'baked', 'roasted', 'slow', 'cooker', 'instant', 'pot', 'sheet', 'pan', 'one', 'skillet',
  'weeknight', 'family', 'favorite', 'healthy', 'skinny', 'light', 'loaded', 'ultimate', 'bake',
])

const DIRECT_OBJECT_STOP_WORDS = new Set([
  'for', 'about', 'around', 'roughly', 'until', 'till', 'covered', 'uncovered', 'over',
  'on', 'in', 'at', 'to', 'more', 'another', 'each', 'per', 'both', 'all', 'well',
  'thoroughly', 'gently', 'slowly', 'quickly', 'constantly', 'occasionally', 'frequently',
  'further', 'longer', 'additional', 'just', 'only', 'then', 'and', 'or', 'it', 'them', 'this', 'that',
])

function capitalize(str: string): string {
  if (!str) return str
  return str.charAt(0).toUpperCase() + str.slice(1)
}

function stripHeatPhrases(text: string): string {
  return text.replace(NON_VERB_HEAT_RE, ' ')
}

function isolateClause(text: string, matchStart: number, matchEnd: number): {
  clause: string
  preceding: string
  fullClean: string
} {
  const fullClean = text.replace(/[*_`~]/g, '')
  const before = fullClean.slice(0, matchStart)
  const after = fullClean.slice(matchEnd)
  const startBoundary = Math.max(
    before.lastIndexOf('.'),
    before.lastIndexOf('!'),
    before.lastIndexOf('?'),
    before.lastIndexOf(';'),
    before.lastIndexOf(' then '),
    before.lastIndexOf(', then'),
  )
  const clauseStart = startBoundary >= 0 ? startBoundary + 1 : 0
  const afterBreaks = [after.indexOf('.'), after.indexOf('!'), after.indexOf('?'), after.indexOf(';'), after.indexOf(', then')]
    .filter((i) => i >= 0)
  const clauseEnd = afterBreaks.length > 0 ? matchEnd + Math.min(...afterBreaks) : fullClean.length
  return {
    clause: fullClean.slice(clauseStart, clauseEnd).trim(),
    preceding: fullClean.slice(0, clauseStart).trim(),
    fullClean,
  }
}

function extractDynamicIngredientTerms(ingredients?: string[]): string[] {
  if (!ingredients || ingredients.length === 0) return []
  const terms: string[] = []
  const seen = new Set<string>()
  for (const raw of ingredients) {
    // Strip markdown, measurements, fractions, parentheticals, and prep notes
    const cleaned = raw
      .replace(/[*_`~]/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/,.*$/, '')
      .replace(/^[\d\s/¼½¾⅓⅔⅛.-]+/, '')
      .replace(/^(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|grams?|g|kg|ml|liters?|cans?|jars?|packages?|pkgs?|cloves?|slices?|pieces?|pinch|dash|bunch|head|stalks?|sprigs?|bags?|boxes?|bottles?|sticks?|large|medium|small|fresh|dried|frozen|boneless|skinless|chopped|diced|minced|sliced|shredded|grated|cooked|raw|uncooked|melted|softened|unsalted|salted|low-sodium|reduced-sodium|extra-virgin|of)\b\s*/gi, '')
      .trim()
      .toLowerCase()
    if (!cleaned || cleaned.length < 3) continue
    const words = cleaned.split(/\s+/).filter((w) => w.length >= 3 && !DIRECT_OBJECT_STOP_WORDS.has(w))
    const candidate = words.slice(-2).join(' ')
    if (candidate && candidate.length <= 24 && !seen.has(candidate)) {
      seen.add(candidate)
      terms.push(candidate)
    }
    const lastWord = words[words.length - 1]
    if (lastWord && lastWord.length >= 4 && !seen.has(lastWord)) {
      seen.add(lastWord)
      terms.push(lastWord)
    }
  }
  return terms
}

function findFoodTargetsInText(text: string, extraTerms: string[] = []): string[] {
  if (!text) return []
  const hits: Array<{ term: string; idx: number }> = []
  for (const entry of FOOD_TARGET_RES) {
    const m = entry.re.exec(text)
    if (m) hits.push({ term: entry.term, idx: m.index })
  }
  for (const term of extraTerms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`\\b${escaped}\\b`, 'i')
    const m = re.exec(text)
    if (m && !hits.some((h) => h.term === term)) {
      hits.push({ term, idx: m.index })
    }
  }
  hits.sort((a, b) => a.idx - b.idx)
  // Deduplicate overlapping substrings (e.g. "chicken thighs" beats "chicken")
  const filtered: string[] = []
  for (const hit of hits) {
    if (filtered.some((existing) => existing.includes(hit.term) || hit.term.includes(existing))) continue
    filtered.push(hit.term)
  }
  return filtered
}

function summarizeTargets(targets: string[]): string | null {
  if (targets.length === 0) return null
  const nonCookware = targets.filter((t) => t !== 'oven' && t !== 'skillet' && t !== 'water')
  const pool = nonCookware.length > 0 ? nonCookware : targets
  const veggieHits = pool.filter((t) => VEGGIE_SET.has(t))
  if (veggieHits.length >= 2) {
    if (veggieHits.length === 2 && veggieHits.includes('garlic') && (veggieHits.includes('onion') || veggieHits.includes('onions'))) {
      return 'onions & garlic'
    }
    return 'veggies'
  }
  // Prefer sauce/filling/gravy/soup if liquid + thickener are combined (e.g., broth + milk -> sauce)
  if (pool.includes('filling')) return 'filling'
  if (pool.includes('sauce')) return 'sauce'
  if (pool.includes('gravy')) return 'gravy'
  if (pool.includes('broth') && (pool.includes('milk') || pool.includes('cream') || pool.includes('flour'))) {
    return 'sauce'
  }
  return pool[0]
}

function shortDishFromTitle(title?: string): string | null {
  if (!title) return null
  const clean = title.replace(/[*_`~]/g, '').replace(/\([^)]*\)/g, '').trim()
  if (!clean) return null
  if (/\bpot\s+pie\b/i.test(clean)) return 'pot pie'
  const words = clean
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z'-]/g, ''))
    .filter((w) => w.length >= 2 && !DISH_STOP_WORDS.has(w.toLowerCase()))
  if (words.length === 0) return null
  // Keep it short and natural (1–2 words, e.g., "enchiladas", "lasagna", "beef stew")
  return words.slice(-2).join(' ').toLowerCase()
}

function findBestVerb(clause: string): VerbRule | null {
  const sanitized = stripHeatPhrases(clause)
  // Collect all matching verbs with their position; prefer specific culinary verbs over generic "cook"/"heat"
  let bestSpecific: VerbRule | null = null
  let bestGeneric: VerbRule | null = null
  for (const rule of VERB_RULES) {
    if (rule.re.test(sanitized)) {
      if (rule.ing === 'cooking' || rule.ing === 'heating') {
        if (!bestGeneric) bestGeneric = rule
      } else {
        bestSpecific = rule
        break
      }
    }
  }
  return bestSpecific ?? bestGeneric
}

function extractDirectObjectAfterVerb(clause: string): string | null {
  const sanitized = stripHeatPhrases(clause)
  const m = /\b(?:cook|bake|roast|simmer|boil|sear|brown|fry|saut[eé]|grill|broil|steam|melt|toast|warm|heat|reheat|rest|cool)\s+(?:the\s+)?([a-z][a-z'-]+(?:\s+[a-z][a-z'-]+)?)/i.exec(sanitized)
  if (!m) return null
  const words = m[1].toLowerCase().split(/\s+/)
  const kept: string[] = []
  for (const w of words) {
    if (DIRECT_OBJECT_STOP_WORDS.has(w) || /^\d/.test(w)) break
    kept.push(w)
  }
  if (kept.length === 0) return null
  const phrase = kept.join(' ')
  if (phrase.length < 3 || phrase.length > 22) return null
  return phrase
}

export function describeStepTimer(
  stepText: string,
  matchStart = 0,
  matchEnd = stepText.length,
  context?: StepTimerContext,
): {
  runningLabel: string
  doneLabel: string
} {
  const { clause, preceding } = isolateClause(stepText, matchStart, matchEnd)
  const extraTerms = extractDynamicIngredientTerms(context?.ingredients)

  // Check clause first; if clause has no cooking verb (e.g. "10 minutes until set"), check preceding sentence too
  const matchedVerb = findBestVerb(clause) ?? findBestVerb(preceding)

  // Tier 1: food target right inside the timer's clause
  let target = summarizeTargets(findFoodTargetsInText(clause, extraTerms))

  // Tier 2: natural direct object right after the verb in the clause (e.g. "cook the shallots 4 min")
  if (!target) {
    target = extractDirectObjectAfterVerb(clause)
  }

  // Tier 3: food target from the sentence immediately before the timer in the same step
  // (e.g. "Add carrots, celery, and onions. Cook 6-8 min until tender.")
  if (!target && preceding) {
    // Only look at the last sentence of `preceding` so we grab what was just added to the pan
    const prevParts = preceding.split(/[.!?;]+/).map((s) => s.trim()).filter(Boolean)
    const immediatePrev = prevParts[prevParts.length - 1] ?? ''
    target = summarizeTargets(findFoodTargetsInText(immediatePrev, extraTerms))
  }

  // Tier 4: recipe title fallback for whole-dish baking/roasting/simmering/resting steps (e.g. "Bake 25-30 min")
  if (!target && context?.recipeTitle && (!matchedVerb || matchedVerb.preferDishTarget || matchedVerb.ing === 'cooking')) {
    target = shortDishFromTitle(context.recipeTitle)
  }

  if (matchedVerb) {
    if (target) {
      if (matchedVerb.ing === 'preheating' && target === 'oven') {
        return { runningLabel: 'Oven preheating', doneLabel: 'Oven should be ready!' }
      }
      if (target === 'olive oil') target = 'oil'
      return {
        runningLabel: `${capitalize(target)} ${matchedVerb.ing}`,
        doneLabel: matchedVerb.doneWithTarget(target),
      }
    }
    return {
      runningLabel: matchedVerb.fallbackRunning,
      doneLabel: matchedVerb.fallbackDone,
    }
  }

  if (target) {
    return {
      runningLabel: `${capitalize(target)} timer`,
      doneLabel: `Check the ${target}!`,
    }
  }

  return {
    runningLabel: 'Cooking timer',
    doneLabel: 'Timer is up!',
  }
}

/**
 * Extracts practical cooking durations + smart activity labels from a recipe step string.
 * For ranges like "20-25 minutes", uses the lower bound (safer for checking doneness!).
 */
export function extractStepTimers(text: string, context?: StepTimerContext): ParsedStepTimer[] {
  if (!text) return []
  const results: ParsedStepTimer[] = []
  const seen = new Set<number>()
  DURATION_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = DURATION_RE.exec(text)) !== null) {
    let seconds = 0
    if (match[1]) {
      const hrs = Number(match[1])
      const mins = match[2] ? Number(match[2]) : 0
      seconds = hrs * 3600 + mins * 60
    } else if (match[3] && match[5]) {
      const amount = Number(match[3])
      const unit = match[5].toLowerCase()
      if (unit.startsWith('h')) seconds = amount * 3600
      else if (unit.startsWith('m')) seconds = amount * 60
      else seconds = amount
    }
    if (seconds < 10 || seconds > 12 * 3600) continue
    if (seen.has(seconds)) continue
    seen.add(seconds)
    const described = describeStepTimer(text, match.index, match.index + match[0].length, context)
    results.push({
      label: formatShortDuration(seconds),
      seconds,
      runningLabel: described.runningLabel,
      doneLabel: described.doneLabel,
    })
    if (results.length >= 2) break
  }
  return results
}

/**
 * Extracts practical cooking durations from a recipe step string.
 * For ranges like "20-25 minutes", uses the lower bound (safer for checking doneness!).
 */
export function extractStepDurations(text: string): ParsedDuration[] {
  return extractStepTimers(text).map(({ label, seconds }) => ({ label, seconds }))
}

export function formatShortDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
  return `${secs}s`
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`
  return `${mins}:${pad(secs)}`
}

/** Plays a soft, warm 3-note chime via Web Audio API when a cooking timer finishes. */
export function playTimerChime(): void {
  try {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes = [587.33, 739.99, 880] // Warm D5 -> F#5 -> A5 major triad
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.14)
      gain.gain.setValueAtTime(0.001, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.48)
    })
    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 1200)
  } catch {
    // ignore audio restrictions
  }
}
