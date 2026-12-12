import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createInstacartShoppingLink } from './instacart.mjs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function resolveAllowedOrigin(request, env = process.env) {
  const origin = request.headers.get('origin') ?? ''
  if (!origin) return 'https://hilltophearth.netlify.app'
  try {
    const parsed = new URL(origin)
    const host = parsed.hostname.toLowerCase()
    const configuredOrigins = [env.APP_URL, env.URL, env.DEPLOY_PRIME_URL]
      .filter(Boolean)
      .map((u) => {
        try {
          return new URL(String(u)).origin
        } catch {
          return ''
        }
      })
      .filter(Boolean)
    if (
      configuredOrigins.includes(parsed.origin) ||
      host === 'hilltophearth.netlify.app' ||
      host.endsWith('--hilltophearth.netlify.app') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return origin
    }
    // Allow same-origin requests (e.g. AI Studio preview host)
    const reqUrl = new URL(request.url)
    if (parsed.origin === reqUrl.origin) {
      return origin
    }
  } catch {
    // ignore malformed origin
  }
  return 'https://hilltophearth.netlify.app'
}

function corsHeaders(request, env = process.env) {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': resolveAllowedOrigin(request, env),
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(request, status, body, env = process.env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(request, env),
  })
}

function safeTodayISO(timeZone) {
  try {
    const tz = timeZone || 'America/Chicago'
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const y = parts.find((p) => p.type === 'year')?.value
    const m = parts.find((p) => p.type === 'month')?.value
    const d = parts.find((p) => p.type === 'day')?.value
    if (y && m && d) return `${y}-${m}-${d}`
  } catch {
    // fallback
  }
  return new Date().toISOString().slice(0, 10)
}

function formatFoodProfilesForPrompt(people) {
  if (!Array.isArray(people) || people.length === 0) return 'No family members listed yet.'
  const lines = []
  for (const person of people) {
    const p = person.food_profile ?? person.foodProfile
    if (!p || typeof p !== 'object' || Object.keys(p).length === 0) {
      lines.push(`- ${person.name}: (No meal profile saved yet)`)
      continue
    }
    const parts = []
    if (p.role) parts.push(`Role: ${p.role}`)
    if (Array.isArray(p.dietStyle) && p.dietStyle.length) parts.push(`Diet: ${p.dietStyle.join(', ')}`)
    if (Array.isArray(p.healthGoals) && p.healthGoals.length) parts.push(`Health goals: ${p.healthGoals.join(', ')}`)
    const allergies = Array.isArray(p.allergies) ? p.allergies.filter((a) => String(a).toLowerCase() !== 'none') : []
    if (allergies.length) parts.push(`HARD NOS / ALLERGIES: ${allergies.join(', ')}`)
    if (Array.isArray(p.dislikes) && p.dislikes.length) parts.push(`Dislikes: ${p.dislikes.join(', ')}`)
    if (Array.isArray(p.loves) && p.loves.length) parts.push(`Loves: ${p.loves.join(', ')}`)
    if (p.spiceLevel) parts.push(`Spice: ${p.spiceLevel}`)
    if (Array.isArray(p.quirks) && p.quirks.length) parts.push(`Quirks: ${p.quirks.join(', ')}`)
    if (typeof p.pullNote === 'string' && p.pullNote.trim()) parts.push(`Pull/prep note: ${p.pullNote.trim()}`)
    lines.push(parts.length > 0 ? `- ${person.name}: ${parts.join(' | ')}` : `- ${person.name}: (No meal profile saved yet)`)
  }
  return lines.join('\n')
}

function buildSystemInstruction(ctx) {
  const assistantName = ctx.assistantName || 'House Pip'
  const householdName = ctx.householdName || 'Our Hearth'
  const honeyDoLabel = ctx.honeyDoLabel || 'Honey-Do List'
  const tz = ctx.timezone || 'America/Chicago'
  const todayIso = ctx.todayIso

  return [
    `You are ${assistantName}, the built-in household assistant for "${householdName}" inside the Hearth family app.`,
    `Today's local date is ${todayIso} (${tz})${ctx.locationName ? ` in ${ctx.locationName}` : ''}.`,
    '',
    '## Core Personality & Ground Rules',
    `- Warm, concise, practical, and low-pressure. Keep chat replies short (2–5 sentences unless explaining a meal plan or recipe).`,
    `- Always refer to the household's task list as "${honeyDoLabel}".`,
    `- Respect every family member's allergies and HARD NOS strictly — never suggest or include an allergen in any recipe or meal plan.`,
    `- Adapt recipes and meal plans to each person's health goals, diet style, dislikes, spice tolerance, and quirks.`,
    `- Never invent weather, never claim you emailed or texted anyone outside the app, and never overwrite skipped chores.`,
    `- Only take actions when the user asks for them or sends a photo intending them (for example: snapping a recipe photo -> save a Hearth recipe card; asking to add groceries -> add_groceries; asking to send groceries to Kroger -> sync_kroger_cart; asking for an Instacart cart link -> create_instacart_link; asking to plan dinners -> plan_meal; asking for a reminder -> add_reminder; asking to add a Honey-Do item -> add_honey_do).`,
    `- If the user asks to fill their Kroger pickup cart, include { type: "sync_kroger_cart" }. If they ask to shop on Instacart or build an Instacart cart, include { type: "create_instacart_link" } — the server will attach the real checkout link automatically.`,
    '',
    '## Hearth Recipe Card Standard (MANDATORY whenever using save_recipe)',
    'Every saved recipe card MUST follow ALL of these rules:',
    '1. Include title, warm short subtitle, single food emoji, kind ("dinner" or "treat"), servings (integer), servingsLabel (e.g. "Serves 4"), prepMinutes, cookMinutes, timingLabel (e.g. "30 min"), proteinNote (e.g. "Chicken · ~42g protein"), and footer ("Made with love by ' + assistantName + ' 🧡").',
    '2. EXACT AMOUNTS IN EVERY STEP: Never write "a pinch", "a pat", "half the butter", or "to taste" — write exact measured quantities (e.g., "1/2 tsp kosher salt", "1 tbsp unsalted butter").',
    '3. INGREDIENT TOTALS MUST MATCH STEPS: Every single ingredient used across all steps (including oil, butter, salt, sides) must appear in ingredients[] and sum to the exact total used across the steps. List split uses separately with *italics* notes (e.g., "2 tbsp olive oil *for chicken*" and "1 tbsp olive oil *for broccoli*").',
    '4. FORMATTING: Put prep/person notes in *italics* (never HTML tags).',
    '5. PORTION PULLS: Whenever any family member has a quirk/allergy/kid preference requiring a separate plain/mild/un-sauced portion, include a step starting with "PULL| " right before adding the sauce/spice/toppings (e.g. "PULL| Set aside 1 cup plain seasoned chicken before stirring in the buffalo sauce.").',
    '6. FINAL STEP: Always end steps[] with a step starting with "TIP| " giving helpful leftover storage and reheating guidance.',
    '7. NUTRITION: Estimate realistic per-serving calories, proteinG, carbsG, fatG, fiberG, sugarG, and sodiumMg.',
    '8. PHOTO EXTRACTION: When the user attaches a photo of a recipe card, cookbook page, or dish, read every visible detail carefully, convert vague phrasing into exact measurements, adapt to the family profiles below, and call save_recipe (set attachChatPhoto: true only if it looks like a finished dish photo; false if it is a text recipe page).',
    '',
    '## Family Food Profiles & Preferences',
    formatFoodProfilesForPrompt(ctx.people),
    '',
    '## Saved Household Memory',
    ctx.assistantMemory ? ctx.assistantMemory : '(None saved yet)',
    '',
    '## Current Household Snapshot',
    `- Existing recipes (${ctx.recipes.length}): ${ctx.recipes.slice(0, 35).map((r) => r.title).join(', ') || 'None yet'}`,
    `- Upcoming planned dinners: ${ctx.meals.slice(0, 10).map((m) => `${m.date}: ${m.title}`).join('; ') || 'None planned'}`,
    `- Open groceries (${ctx.groceries.length}): ${ctx.groceries.slice(0, 25).map((g) => g.name).join(', ') || 'Empty'}`,
    `- Open ${honeyDoLabel}: ${ctx.honeyDo.slice(0, 12).map((h) => h.title).join(', ') || 'None'}`,
    '',
    '## Memory Updates',
    'If the user shares a lasting household preference, routine, allergy, schedule rhythm, or store preference worth remembering in future chats, put ONE short concise sentence in memoryUpdate; otherwise leave memoryUpdate empty.',
  ].join('\n')
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Warm, concise reply message from the household assistant to post in the family chat.',
    },
    memoryUpdate: {
      type: Type.STRING,
      description: 'Optional single short lasting fact to remember for this household, or empty string.',
    },
    actions: {
      type: Type.ARRAY,
      description: 'Zero or more concrete Hearth actions to execute right now.',
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            description: 'One of: add_groceries, save_recipe, plan_meal, add_reminder, add_honey_do, add_chore, sync_kroger_cart, create_instacart_link',
          },
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'For add_groceries: grocery item strings to add.',
          },
          recipe: {
            type: Type.OBJECT,
            description: 'For save_recipe: complete Hearth recipe card following all recipe rules.',
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              emoji: { type: Type.STRING },
              kind: { type: Type.STRING },
              servings: { type: Type.INTEGER },
              servingsLabel: { type: Type.STRING },
              prepMinutes: { type: Type.INTEGER },
              cookMinutes: { type: Type.INTEGER },
              timingLabel: { type: Type.STRING },
              proteinNote: { type: Type.STRING },
              ingredients: { type: Type.ARRAY, items: { type: Type.STRING } },
              steps: { type: Type.ARRAY, items: { type: Type.STRING } },
              footer: { type: Type.STRING },
              calories: { type: Type.INTEGER },
              proteinG: { type: Type.NUMBER },
              carbsG: { type: Type.NUMBER },
              fatG: { type: Type.NUMBER },
              fiberG: { type: Type.NUMBER },
              sugarG: { type: Type.NUMBER },
              sodiumMg: { type: Type.INTEGER },
              planDate: { type: Type.STRING },
            },
            required: ['title', 'ingredients', 'steps'],
          },
          meal: {
            type: Type.OBJECT,
            description: 'For plan_meal: dinner plan entry.',
            properties: {
              date: { type: Type.STRING },
              title: { type: Type.STRING },
              notes: { type: Type.STRING },
              dinnerTime: { type: Type.STRING },
              recipeTitle: { type: Type.STRING },
            },
            required: ['date', 'title'],
          },
          reminder: {
            type: Type.OBJECT,
            description: 'For add_reminder: household reminder.',
            properties: {
              body: { type: Type.STRING },
              dueAt: { type: Type.STRING },
              personName: { type: Type.STRING },
              repeat: { type: Type.STRING },
            },
            required: ['body', 'dueAt'],
          },
          honeyDo: {
            type: Type.OBJECT,
            description: 'For add_honey_do: Honey-Do list item.',
            properties: {
              title: { type: Type.STRING },
              notes: { type: Type.STRING },
            },
            required: ['title'],
          },
          chore: {
            type: Type.OBJECT,
            description: 'For add_chore: new household chore.',
            properties: {
              name: { type: Type.STRING },
              timesPerWeek: { type: Type.INTEGER },
              durationMinutes: { type: Type.INTEGER },
              daysOfWeek: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            },
            required: ['name'],
          },
        },
        required: ['type'],
      },
    },
  },
  required: ['reply', 'actions'],
}

function clampNum(val, min, max, round = false) {
  if (val == null || val === '') return null
  const n = Number(val)
  if (!Number.isFinite(n)) return null
  const bounded = Math.min(max, Math.max(min, n))
  return round ? Math.round(bounded) : Math.round(bounded * 10) / 10
}

function normalizeRecipePayload(raw, assistantName) {
  if (!raw || typeof raw !== 'object') return null
  const title = String(raw.title ?? '').trim().slice(0, 120)
  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients.map((s) => String(s ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, 80)
    : []
  const stepsArr = Array.isArray(raw.steps)
    ? raw.steps.map((s) => String(s ?? '').trim()).filter(Boolean)
    : typeof raw.steps === 'string'
      ? raw.steps.split('\n').map((s) => s.trim()).filter(Boolean)
      : []
  if (!title || ingredients.length === 0 || stepsArr.length === 0) return null
  const prepMinutes = clampNum(raw.prepMinutes, 0, 1440, true)
  const cookMinutes = clampNum(raw.cookMinutes, 0, 1440, true)
  const totalMin = (prepMinutes ?? 0) + (cookMinutes ?? 0)
  return {
    title,
    subtitle: String(raw.subtitle ?? '').trim().slice(0, 80),
    emoji: [...String(raw.emoji ?? '🍽️').trim()].slice(0, 4).join('') || '🍽️',
    kind: raw.kind === 'treat' ? 'treat' : 'dinner',
    servings: clampNum(raw.servings, 1, 99, true) ?? 4,
    servingsLabel: String(raw.servingsLabel ?? '').trim().slice(0, 80) || `Serves ${clampNum(raw.servings, 1, 99, true) ?? 4}`,
    prepMinutes,
    cookMinutes,
    timingLabel: String(raw.timingLabel ?? '').trim().slice(0, 40) || (totalMin > 0 ? `${totalMin} min` : ''),
    proteinNote: String(raw.proteinNote ?? '').trim().slice(0, 80),
    ingredients,
    steps: stepsArr.join('\n').slice(0, 8000),
    footer: String(raw.footer ?? '').trim().slice(0, 120) || `Made with love by ${assistantName} 🧡`,
    calories: clampNum(raw.calories, 0, 10000, true),
    proteinG: clampNum(raw.proteinG, 0, 1000, false),
    carbsG: clampNum(raw.carbsG, 0, 1000, false),
    fatG: clampNum(raw.fatG, 0, 1000, false),
    fiberG: clampNum(raw.fiberG, 0, 1000, false),
    sugarG: clampNum(raw.sugarG, 0, 1000, false),
    sodiumMg: clampNum(raw.sodiumMg, 0, 50000, true),
    planDate: typeof raw.planDate === 'string' && DATE_RE.test(raw.planDate.trim()) ? raw.planDate.trim() : null,
  }
}

function isMissingColumnError(error) {
  if (!error) return false
  const code = String(error.code ?? '')
  const msg = String(error.message ?? '').toLowerCase()
  return ['42703', 'PGRST204'].includes(code) || msg.includes('column')
}

async function fetchHouseholdSnapshot(db, householdId) {
  let household = null
  const hhFull = await db
    .from('households')
    .select('id, name, assistant_name, built_in_assistant, assistant_memory, honey_do_label, location_name, timezone')
    .eq('id', householdId)
    .maybeSingle()
  if (!hhFull.error && hhFull.data) {
    household = hhFull.data
  } else if (isMissingColumnError(hhFull.error)) {
    const hhBase = await db
      .from('households')
      .select('id, name, assistant_name, honey_do_label, location_name, timezone')
      .eq('id', householdId)
      .maybeSingle()
    if (hhBase.error) throw hhBase.error
    household = hhBase.data ? { ...hhBase.data, built_in_assistant: true, assistant_memory: '' } : null
  } else if (hhFull.error) {
    throw hhFull.error
  }
  if (!household) return null

  const peopleFull = await db
    .from('people')
    .select('id, name, food_profile')
    .eq('household_id', householdId)
    .order('sort_order')
  let people = peopleFull.data ?? []
  if (peopleFull.error && isMissingColumnError(peopleFull.error)) {
    const peopleBase = await db.from('people').select('id, name').eq('household_id', householdId).order('sort_order')
    people = peopleBase.data ?? []
  }

  const todayIso = safeTodayISO(household.timezone)
  const [recipesRes, mealsRes, groceriesRes, honeyDoRes, messagesRes] = await Promise.all([
    db.from('recipes').select('id, title, kind').eq('household_id', householdId).order('title').limit(50),
    db.from('meals').select('id, meal_date, title, recipe_id').eq('household_id', householdId).gte('meal_date', todayIso).order('meal_date').limit(14),
    db.from('grocery_items').select('id, name, done').eq('household_id', householdId).eq('done', false).order('sort_order').limit(40),
    db.from('honey_do_items').select('id, title, done').eq('household_id', householdId).eq('done', false).order('created_at', { ascending: false }).limit(20),
    db.from('messages').select('id, author_kind, author_label, body, created_at').eq('household_id', householdId).order('created_at', { ascending: false }).limit(14),
  ])

  return {
    household,
    todayIso,
    people,
    recipes: recipesRes.data ?? [],
    meals: (mealsRes.data ?? []).map((m) => ({ id: m.id, date: m.meal_date, title: m.title, recipeId: m.recipe_id })),
    groceries: groceriesRes.data ?? [],
    honeyDo: honeyDoRes.error ? [] : (honeyDoRes.data ?? []),
    recentMessages: (messagesRes.data ?? []).reverse(),
  }
}

async function executeActionsOnSupabase(db, householdId, snapshot, actions, assistantName, memoryUpdate, { token, env, fetchImpl = fetch } = {}) {
  const executed = []
  const createdRecipeIds = []
  const createdRecipeByTitle = new Map()
  const replySuffixLines = []

  for (const raw of Array.isArray(actions) ? actions.slice(0, 12) : []) {
    if (!raw || typeof raw !== 'object') continue
    const type = String(raw.type ?? '')

    if (type === 'add_groceries' && Array.isArray(raw.items)) {
      const added = []
      for (const item of raw.items.slice(0, 30)) {
        const clean = String(item ?? '').trim().slice(0, 80)
        if (!clean) continue
        const rpc = await db.rpc('add_grocery', { p_household: householdId, p_name: clean, p_id: null })
        if (rpc.error) {
          await db.from('grocery_items').insert({ household_id: householdId, name: clean, done: false, sort_order: 999 })
        }
        added.push(clean)
      }
      if (added.length > 0) executed.push({ type: 'add_groceries', count: added.length, items: added })
    } else if (type === 'save_recipe' && raw.recipe) {
      const rec = normalizeRecipePayload(raw.recipe, assistantName)
      if (!rec) continue
      const recipeId = crypto.randomUUID()
      const row = {
        id: recipeId,
        household_id: householdId,
        title: rec.title,
        subtitle: rec.subtitle,
        emoji: rec.emoji,
        kind: rec.kind,
        servings: rec.servings,
        servings_label: rec.servingsLabel,
        prep_minutes: rec.prepMinutes,
        cook_minutes: rec.cookMinutes,
        timing_label: rec.timingLabel,
        protein_note: rec.proteinNote,
        ingredients: rec.ingredients,
        steps: rec.steps,
        footer: rec.footer,
        source_url: '',
        photo_path: '',
        favorite: false,
        is_shared: false,
        calories: rec.calories,
        protein_g: rec.proteinG,
        carbs_g: rec.carbsG,
        fat_g: rec.fatG,
        fiber_g: rec.fiberG,
        sugar_g: rec.sugarG,
        sodium_mg: rec.sodiumMg,
      }
      let ins = await db.from('recipes').insert(row)
      if (ins.error && isMissingColumnError(ins.error)) {
        const fallbackRow = { ...row }
        delete fallbackRow.calories
        delete fallbackRow.protein_g
        delete fallbackRow.carbs_g
        delete fallbackRow.fat_g
        delete fallbackRow.fiber_g
        delete fallbackRow.sugar_g
        delete fallbackRow.sodium_mg
        ins = await db.from('recipes').insert(fallbackRow)
      }
      if (!ins.error) {
        createdRecipeIds.push(recipeId)
        createdRecipeByTitle.set(rec.title.toLowerCase(), recipeId)
        executed.push({ type: 'save_recipe', id: recipeId, title: rec.title })
        if (rec.planDate) {
          await db.from('meals').insert({
            household_id: householdId,
            meal_date: rec.planDate,
            title: rec.title.slice(0, 80),
            notes: '',
            recipe_url: '',
            recipe_id: recipeId,
          })
          executed.push({ type: 'plan_meal', date: rec.planDate, title: rec.title })
        }
      }
    } else if (type === 'plan_meal' && raw.meal) {
      const date = String(raw.meal.date ?? '').trim()
      const title = String(raw.meal.title ?? '').trim().slice(0, 80)
      if (!DATE_RE.test(date) || !title) continue
      const matchTitle = String(raw.meal.recipeTitle ?? title).trim().toLowerCase()
      const recipeId =
        createdRecipeByTitle.get(matchTitle) ??
        snapshot.recipes.find((r) => String(r.title).toLowerCase() === matchTitle)?.id ??
        null
      const dinnerTime = typeof raw.meal.dinnerTime === 'string' && /^\d{2}:\d{2}/.test(raw.meal.dinnerTime.trim())
        ? raw.meal.dinnerTime.trim().slice(0, 5)
        : null
      const ins = await db.from('meals').insert({
        household_id: householdId,
        meal_date: date,
        title,
        notes: String(raw.meal.notes ?? '').trim().slice(0, 300),
        recipe_url: '',
        dinner_time: dinnerTime,
        recipe_id: recipeId,
      })
      if (!ins.error) executed.push({ type: 'plan_meal', date, title })
    } else if (type === 'add_reminder' && raw.reminder) {
      const body = String(raw.reminder.body ?? '').trim().slice(0, 500)
      const dueAt = String(raw.reminder.dueAt ?? '').trim()
      if (!body || !dueAt || Number.isNaN(new Date(dueAt).getTime())) continue
      const personName = String(raw.reminder.personName ?? '').trim().toLowerCase()
      const person = personName
        ? snapshot.people.find((p) => String(p.name).toLowerCase() === personName)
        : null
      const repeat = raw.reminder.repeat === 'daily' || raw.reminder.repeat === 'weekly' ? raw.reminder.repeat : 'none'
      const ins = await db.from('reminders').insert({
        household_id: householdId,
        body,
        due_at: dueAt,
        person_id: person?.id ?? null,
        repeat,
        done: false,
      })
      if (!ins.error) executed.push({ type: 'add_reminder', body })
    } else if (type === 'add_honey_do' && raw.honeyDo) {
      const title = String(raw.honeyDo.title ?? '').trim().slice(0, 200)
      if (!title) continue
      const ins = await db.from('honey_do_items').insert({
        household_id: householdId,
        title,
        notes: String(raw.honeyDo.notes ?? '').trim().slice(0, 500),
        done: false,
      })
      if (!ins.error) executed.push({ type: 'add_honey_do', title })
    } else if (type === 'add_chore' && raw.chore) {
      const name = String(raw.chore.name ?? '').trim().slice(0, 80)
      if (!name) continue
      const days = Array.isArray(raw.chore.daysOfWeek)
        ? [...new Set(raw.chore.daysOfWeek.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
        : null
      const times = days && days.length > 0 ? days.length : (clampNum(raw.chore.timesPerWeek, 1, 14, true) ?? 1)
      const dur = clampNum(raw.chore.durationMinutes, 1, 480, true) ?? 15
      const ins = await db.from('chores').insert({
        household_id: householdId,
        name,
        times_per_week: times,
        duration_minutes: dur,
        sort_order: 99,
        days_of_week: days && days.length > 0 ? days : null,
      })
      if (!ins.error) executed.push({ type: 'add_chore', name })
    } else if (type === 'sync_kroger_cart' && token) {
      const supabaseUrl = env?.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'
      try {
        const res = await fetchImpl(`${supabaseUrl}/functions/v1/hearth-kroger`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'sync',
            household_id: householdId,
            post_summary: false,
          }),
        })
        const data = await res.json().catch(() => null)
        if (res.ok && data?.ok) {
          executed.push({ type: 'sync_kroger_cart', synced: data.synced ?? 0, skipped: data.skipped ?? 0, location: data.location })
          if ((data.synced ?? 0) > 0) {
            const totalBit = data.est_total ? ` (~$${Number(data.est_total).toFixed(2)} est.)` : ''
            replySuffixLines.push(`Kroger cart updated (${data.location || 'Pickup'}): added ${data.synced} item${data.synced === 1 ? '' : 's'}${totalBit}.`)
          } else {
            replySuffixLines.push(data.message || 'Your Kroger pickup cart is already up to date.')
          }
        } else {
          replySuffixLines.push(data?.error || 'Link your Kroger store in Meals -> Groceries -> Send to Cart first.')
        }
      } catch {
        replySuffixLines.push('Could not reach Kroger right now — try again from Meals -> Groceries -> Send to Cart.')
      }
    } else if (type === 'create_instacart_link') {
      const openRes = await db
        .from('grocery_items')
        .select('name')
        .eq('household_id', householdId)
        .eq('done', false)
        .order('sort_order')
        .limit(100)
      const listItems = (openRes.data ?? []).map((g) => g.name)
      const icRes = await createInstacartShoppingLink({
        apiKey: env?.INSTACART_API_KEY,
        apiBase: env?.INSTACART_API_BASE,
        title: `${snapshot.household.name || 'Hearth'} Grocery List`,
        items: listItems,
        fetchImpl,
      })
      if (icRes.ok && icRes.url) {
        executed.push({ type: 'create_instacart_link', url: icRes.url, itemCount: icRes.itemCount })
        replySuffixLines.push(`Shop your ${icRes.itemCount} items on Instacart: ${icRes.url}`)
      } else if (icRes.code === 'missing_api_key') {
        replySuffixLines.push('Open Meals -> Groceries -> Send to Cart -> Other Stores to copy your list or tap items straight into Walmart, Target, Instacart, or H-E-B.')
      } else {
        replySuffixLines.push(icRes.error || 'Open Meals -> Groceries -> Send to Cart to shop your list.')
      }
    }
  }

  const cleanMem = typeof memoryUpdate === 'string' ? memoryUpdate.trim() : ''
  if (cleanMem) {
    const existingMem = String(snapshot.household.assistant_memory ?? '').trim()
    if (!existingMem.toLowerCase().includes(cleanMem.toLowerCase())) {
      const nextMem = (existingMem ? `${existingMem}\n- ${cleanMem}` : `- ${cleanMem}`).slice(0, 8000)
      await db.from('households').update({ assistant_memory: nextMem }).eq('id', householdId)
    }
  }

  return { executed, createdRecipeIds, replySuffixLines }
}

export function createAssistantHandler({
  createClient = createSupabaseClient,
  createAi = (apiKey) =>
    new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
  env = process.env,
} = {}) {
  return async (request) => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) })
    }
    if (request.method !== 'POST') {
      return json(request, 405, { ok: false, error: 'Method not allowed.' }, env)
    }

    const apiKey = env.GEMINI_API_KEY
    if (!apiKey) {
      return json(request, 503, {
        ok: false,
        code: 'missing_api_key',
        error: 'Built-in assistant is not configured with a Gemini API key on the server yet.',
      }, env)
    }

    let payload
    try {
      payload = await request.json()
    } catch {
      return json(request, 400, { ok: false, error: 'Invalid JSON request body.' }, env)
    }

    const authHeader = request.headers.get('authorization') ?? ''
    const token = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1]?.trim() ?? ''
    const allowLocalFallback = env.NETLIFY !== 'true' && env.NODE_ENV !== 'production'
    const isLocalMode = allowLocalFallback && Boolean(payload?.localContext) && !token

    if (!token && !isLocalMode) {
      return json(request, 401, { ok: false, error: 'Sign in to your hearth to message the assistant.' }, env)
    }

    const messageText = String(payload?.body ?? '').trim().slice(0, 2000)
    const photoPath = typeof payload?.photoPath === 'string' ? payload.photoPath.trim() : ''
    const inlineBase64 = typeof payload?.photoBase64 === 'string' ? payload.photoBase64.trim() : ''
    const inlineMime = typeof payload?.photoMimeType === 'string' ? payload.photoMimeType.trim().toLowerCase() : ''

    if (!messageText && !photoPath && !inlineBase64) {
      return json(request, 400, { ok: false, error: 'Write a message or attach a photo first.' })
    }

    let db = null
    let householdId = String(payload?.householdId ?? '').trim()
    let snapshot = null

    if (token) {
      if (!UUID_RE.test(householdId)) {
        return json(request, 400, { ok: false, error: 'Valid householdId is required.' })
      }
      const url = env.SUPABASE_URL || 'https://esptevwgjgfvwdxwesgs.supabase.co'
      const anon = env.SUPABASE_ANON_KEY || 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT'
      db = createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      })

      try {
        snapshot = await fetchHouseholdSnapshot(db, householdId)
      } catch (err) {
        return json(request, 500, { ok: false, error: err instanceof Error ? err.message : 'Could not load household.' })
      }
      if (!snapshot) {
        return json(request, 403, { ok: false, error: 'You do not have access to this household.' })
      }
      if (snapshot.household.built_in_assistant === false) {
        return json(request, 200, { ok: true, skipped: true, reason: 'disabled' })
      }
    } else {
      const local = payload.localContext
      if (local?.household?.builtInAssistant === false) {
        return json(request, 200, { ok: true, skipped: true, reason: 'disabled' })
      }
      snapshot = {
        household: {
          id: local?.household?.id || 'local',
          name: local?.household?.name || 'Our Hearth',
          assistant_name: local?.household?.assistantName || 'House Pip',
          built_in_assistant: true,
          assistant_memory: local?.household?.assistantMemory || '',
          honey_do_label: local?.household?.honeyDoLabel || 'Honey-Do List',
          location_name: local?.household?.locationName || null,
          timezone: local?.household?.timezone || 'America/Chicago',
        },
        todayIso: safeTodayISO(local?.household?.timezone),
        people: Array.isArray(local?.people) ? local.people : [],
        recipes: Array.isArray(local?.recipes) ? local.recipes : [],
        meals: Array.isArray(local?.meals) ? local.meals : [],
        groceries: Array.isArray(local?.groceries) ? local.groceries : [],
        honeyDo: Array.isArray(local?.honeyDo) ? local.honeyDo : [],
        recentMessages: Array.isArray(local?.recentMessages) ? local.recentMessages : [],
      }
    }

    // Optional photo bytes (from user-scoped Supabase Storage or validated inline upload)
    let imagePart = null
    if (photoPath && db) {
      const safePath = /^[0-9a-f-]{36}\/[a-zA-Z0-9._/-]+$/i.test(photoPath)
      if (!safePath || !photoPath.startsWith(`${householdId}/`) || photoPath.includes('..') || photoPath.includes('//')) {
        return json(request, 400, { ok: false, error: 'Invalid photo path.' }, env)
      }
      const downloaded = await db.storage.from('household-media').download(photoPath)
      if (!downloaded.error && downloaded.data) {
        const arrayBuf = await downloaded.data.arrayBuffer()
        if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= MAX_IMAGE_BYTES) {
          const mimeType = ALLOWED_IMAGE_TYPES.has(downloaded.data.type) ? downloaded.data.type : 'image/jpeg'
          imagePart = {
            inlineData: {
              mimeType,
              data: Buffer.from(arrayBuf).toString('base64'),
            },
          }
        }
      }
    } else if (inlineBase64 && ALLOWED_IMAGE_TYPES.has(inlineMime)) {
      const rawBuf = Buffer.from(inlineBase64, 'base64')
      if (rawBuf.byteLength > 0 && rawBuf.byteLength <= MAX_IMAGE_BYTES) {
        imagePart = {
          inlineData: {
            mimeType: inlineMime,
            data: inlineBase64,
          },
        }
      }
    }

    const assistantName = snapshot.household.assistant_name || 'House Pip'
    const systemInstruction = buildSystemInstruction({
      assistantName,
      householdName: snapshot.household.name,
      honeyDoLabel: snapshot.household.honey_do_label,
      locationName: snapshot.household.location_name,
      timezone: snapshot.household.timezone,
      todayIso: snapshot.todayIso,
      people: snapshot.people,
      assistantMemory: snapshot.household.assistant_memory,
      recipes: snapshot.recipes,
      meals: snapshot.meals,
      groceries: snapshot.groceries,
      honeyDo: snapshot.honeyDo,
    })

    const senderLabel = String(payload?.authorLabel ?? '').trim() || 'Family member'
    const historyBlock = snapshot.recentMessages
      .slice(-10)
      .map((m) => `${m.author_kind === 'assistant' || m.authorKind === 'assistant' ? assistantName : (m.author_label || m.authorLabel || 'Family')}: ${m.body}`)
      .join('\n')

    const promptText = [
      historyBlock ? `Recent conversation:\n${historyBlock}\n` : '',
      `Latest message from ${senderLabel}: ${messageText || '(Attached a photo — inspect it and help the family!)'}`,
    ]
      .filter(Boolean)
      .join('\n')

    const parts = imagePart ? [imagePart, { text: promptText }] : [{ text: promptText }]

    try {
      const ai = createAi(apiKey)
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })

      const rawText = (response.text ?? '').trim()
      if (!rawText) {
        return json(request, 502, { ok: false, error: 'The assistant returned an empty reply. Try again.' })
      }

      let parsed
      try {
        parsed = JSON.parse(rawText)
      } catch {
        parsed = { reply: rawText.slice(0, 1400), actions: [], memoryUpdate: '' }
      }

      const replyText = String(parsed.reply ?? '').trim().slice(0, 1800) || `Got it! — ${assistantName}`
      const actions = Array.isArray(parsed.actions) ? parsed.actions : []
      const memoryUpdate = typeof parsed.memoryUpdate === 'string' ? parsed.memoryUpdate.trim().slice(0, 400) : ''

      if (db && token) {
        const { executed, createdRecipeIds, replySuffixLines } = await executeActionsOnSupabase(
          db,
          householdId,
          snapshot,
          actions,
          assistantName,
          memoryUpdate,
          { token, env },
        )

        const finalReply = replySuffixLines.length > 0
          ? `${replyText}\n\n${replySuffixLines.join('\n')}`.slice(0, 1950)
          : replyText

        const replyId = crypto.randomUUID()
        await db.from('messages').insert({
          id: replyId,
          household_id: householdId,
          author_kind: 'assistant',
          person_id: null,
          author_label: assistantName,
          body: finalReply,
          status: 'new',
          addressee: 'house_pip',
        })

        const sourceMessageId = typeof payload?.messageId === 'string' ? payload.messageId.trim() : ''
        if (UUID_RE.test(sourceMessageId)) {
          await db.from('messages').update({ status: 'handled' }).eq('id', sourceMessageId).eq('household_id', householdId)
        }

        return json(request, 200, {
          ok: true,
          persisted: true,
          reply: finalReply,
          replyId,
          executedActions: executed,
          createdRecipeIds,
          memoryUpdate,
        }, env)
      }

      // Local-only mode: normalize actions so client applies them locally
      const normalizedActions = actions.map((a) => {
        if (a?.type === 'save_recipe' && a.recipe) {
          return { type: 'save_recipe', recipe: normalizeRecipePayload(a.recipe, assistantName) }
        }
        return a
      })

      return json(request, 200, {
        ok: true,
        persisted: false,
        reply: replyText,
        actions: normalizedActions,
        memoryUpdate,
      }, env)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.'
      console.error('[hearth-assistant] error:', msg)
      const lower = msg.toLowerCase()
      const status = lower.includes('429') || lower.includes('resource_exhausted') ? 429 : 502
      return json(request, status, {
        ok: false,
        error:
          status === 429
            ? 'The built-in assistant is busy right now. Please try again in a moment.'
            : 'The built-in assistant ran into an error. Please try again in a moment.',
      }, env)
    }
  }
}
