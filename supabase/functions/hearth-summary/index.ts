import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  addDaysISO,
  dueChoresOnDate,
  eventsOnDate,
  fetchWeather,
  formatClock,
  formatFoodProfiles,
  formatShortHeading,
  localClock,
  localDateISO,
  weekdayIndex,
  type ChoreInstanceRow,
  type ChoreRow,
  type EventRow,
  type PersonFoodProfileRow,
} from './helpers.ts';

const DEFAULT_HOUSEHOLD_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const MODEL_CASCADE = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

type SingleRoutineMode = 'daily' | 'weekly' | 'cook_night' | 'grocery_last_call';
type RoutineMode = SingleRoutineMode | 'auto_hourly';

interface HouseholdRow {
  id: string;
  name: string;
  assistant_name: string | null;
  built_in_assistant: boolean | null;
  assistant_memory: string | null;
  debrief_style: string | null;
  debrief_include_tomorrow: boolean | null;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
}

const HOUSEHOLD_SELECT =
  'id, name, assistant_name, built_in_assistant, assistant_memory, debrief_style, debrief_include_tomorrow, location_name, latitude, longitude, timezone';

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

function authorize(req: Request): boolean {
  const secret = Deno.env.get('HEARTH_INBOX_WEBHOOK_SECRET') || '';
  if (!secret) return false;
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  return Boolean(token && timingSafeEqual(token, secret));
}

function extractOutputText(data: { output_text?: string; steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> }): string {
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const steps = Array.isArray(data.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const txt = step.content
        .filter((p) => p?.type === 'text' && typeof p.text === 'string')
        .map((p) => p.text as string)
        .join('')
        .trim();
      if (txt) return txt;
    }
  }
  return '';
}

async function callGeminiJson<T>(
  geminiKey: string,
  systemInstruction: string,
  payload: unknown,
  schema: Record<string, unknown>
): Promise<{ data: T; model: string }> {
  let lastErr = '';
  for (const model of MODEL_CASCADE) {
    try {
      const res = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
          'Api-Revision': GEMINI_API_REVISION,
        },
        body: JSON.stringify({
          model,
          store: false,
          system_instruction: systemInstruction,
          input: [{ type: 'user_input', content: [{ type: 'text', text: JSON.stringify(payload) }] }],
          generation_config: { thinking_level: model.startsWith('gemini-4-') ? 'low' : 'minimal' },
          response_format: { type: 'text', mime_type: 'application/json', schema },
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        lastErr = `${model} HTTP ${res.status}`;
        if (res.status === 400 || res.status === 401 || res.status === 403) break;
        continue;
      }
      const json = await res.json();
      const raw = extractOutputText(json);
      if (!raw) continue;
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      return { data: JSON.parse(cleaned) as T, model };
    } catch (err) {
      lastErr = `${model}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  throw new Error(`Gemini failed: ${lastErr}`);
}

async function maybeSendAlexaEmail(subject: string, bodyMarkdown: string): Promise<boolean> {
  const resendKey = Deno.env.get('RESEND_API_KEY') || '';
  const toEmail = Deno.env.get('ALEXA_EMAIL') || '';
  const fromEmail = Deno.env.get('HEARTH_FROM_EMAIL') || 'Hilltop Hearth <onboarding@resend.dev>';
  if (!resendKey || !toEmail) return false;

  const htmlBody = bodyMarkdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/~~([^~]+)~~/g, '<del style="color:#888">$1</del>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');

  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#faf7f2;border-radius:16px;color:#2b2623;line-height:1.6">
    <h2 style="margin:0 0 12px;font-size:18px;color:#5c3d2e">${subject}</h2>
    <div style="background:#fff;padding:18px 20px;border-radius:12px;border:1px solid #ede6dc">${htmlBody}</div>
    <p style="margin:14px 0 0;font-size:12px;color:#8c7b70">Sent with love from Hilltop Hearth 🏡</p>
  </div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: fromEmail, to: [toEmail], subject, html }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.warn('[hearth-summary] Resend email failed:', res.status, await res.text().catch(() => ''));
    return false;
  }
  return true;
}

async function upsertAssistantNote(
  supabase: SupabaseClient,
  householdId: string,
  noteType: 'debrief' | 'conflict' | 'info',
  noteDate: string,
  title: string,
  body: string
): Promise<void> {
  const { data: existing } = await supabase
    .from('assistant_notes')
    .select('id')
    .eq('household_id', householdId)
    .eq('note_type', noteType)
    .eq('note_date', noteDate)
    .order('created_at', { ascending: false })
    .limit(1);

  const safeTitle = title.trim().slice(0, 140);
  const safeBody = body.trim().slice(0, 4000);

  if (existing && existing.length > 0) {
    await supabase
      .from('assistant_notes')
      .update({ title: safeTitle, body: safeBody, dismissed: false })
      .eq('id', existing[0].id)
      .eq('household_id', householdId);
  } else {
    await supabase.from('assistant_notes').insert({
      household_id: householdId,
      note_type: noteType,
      title: safeTitle,
      body: safeBody,
      note_date: noteDate,
      dismissed: false,
    });
  }
}

async function hasRecentAssistantMessage(
  supabase: SupabaseClient,
  householdId: string,
  pattern: string
): Promise<boolean> {
  const sinceIso = new Date(Date.now() - 16 * 3_600_000).toISOString();
  const { data } = await supabase
    .from('messages')
    .select('id')
    .eq('household_id', householdId)
    .eq('author_kind', 'assistant')
    .gte('created_at', sinceIso)
    .ilike('body', pattern)
    .limit(1);
  return Boolean(data && data.length > 0);
}

async function runHouseholdRoutine({
  supabase,
  geminiKey,
  hh,
  mode,
  dryRun,
  skipIfAlreadyPosted,
}: {
  supabase: SupabaseClient;
  geminiKey: string;
  hh: HouseholdRow;
  mode: SingleRoutineMode;
  dryRun: boolean;
  skipIfAlreadyPosted: boolean;
}): Promise<Record<string, unknown>> {
  const householdId = hh.id;
  const isHilltop = householdId === DEFAULT_HOUSEHOLD_ID;
  const assistantLabel = hh.assistant_name || 'House Pip';
  const tz = hh.timezone || 'America/Chicago';
  const today = localDateISO(tz, 0);
  const tomorrow = addDaysISO(today, 1);

  // 1) GROCERY LAST CALL (Sundays 9 AM local)
  if (mode === 'grocery_last_call') {
    if (skipIfAlreadyPosted && (await hasRecentAssistantMessage(supabase, householdId, '%Last call for this week%'))) {
      return { household_id: householdId, mode, skipped: true, reason: 'already_posted' };
    }

    const [{ count: openCount }, { count: peopleCount }, krogerConn] = await Promise.all([
      supabase.from('grocery_items').select('id', { count: 'exact', head: true }).eq('household_id', householdId).eq('done', false),
      supabase.from('people').select('id', { count: 'exact', head: true }).eq('household_id', householdId),
      supabase.from('kroger_connections').select('location_name').eq('household_id', householdId).maybeSingle(),
    ]);

    if (skipIfAlreadyPosted && (peopleCount ?? 0) === 0 && (openCount ?? 0) === 0) {
      return { household_id: householdId, mode, skipped: true, reason: 'empty_household' };
    }

    const countNote = openCount && openCount > 0 ? ` (${openCount} item${openCount === 1 ? '' : 's'} on the list so far)` : '';
    const storeName = krogerConn.data?.location_name || '';
    const storeTail = storeName
      ? `so we can lock in the ${storeName} pickup order.`
      : isHilltop
        ? 'before noon so we can lock in the Kroger Rufe Snow pickup order.'
        : "so you're ready for this week's grocery run.";
    const msg = `Good morning! Last call for this week's groceries${countNote} — add anything you need to Hearth's grocery list or drop a note here ${storeTail} 🛒`;
    const authorLabel = isHilltop ? 'Chef Pip' : assistantLabel;

    if (!dryRun) {
      await supabase.from('messages').insert({
        household_id: householdId,
        author_kind: 'assistant',
        person_id: null,
        author_label: authorLabel,
        body: msg,
        status: 'handled',
        addressee: 'house_pip',
      });
    }
    return { household_id: householdId, mode, dry_run: dryRun, posted: true, body: msg };
  }

  // 2) COOK-NIGHT HEADS-UP (Daily 3 PM local — silent if no meal planned!)
  if (mode === 'cook_night') {
    if (skipIfAlreadyPosted && (await hasRecentAssistantMessage(supabase, householdId, '%Dinner heads-up:%'))) {
      return { household_id: householdId, mode, skipped: true, reason: 'already_posted' };
    }

    const { data: meals } = await supabase
      .from('meals')
      .select('id, title, dinner_time, notes, recipe_id')
      .eq('household_id', householdId)
      .eq('meal_date', today)
      .limit(1);
    const meal = meals?.[0];
    if (!meal) {
      return { household_id: householdId, mode, dry_run: dryRun, posted: false, reason: 'no_meal_planned' };
    }

    let recipeInfo = '';
    if (meal.recipe_id) {
      const { data: rec } = await supabase
        .from('recipes')
        .select('prep_minutes, cook_minutes, timing_label')
        .eq('id', meal.recipe_id)
        .eq('household_id', householdId)
        .maybeSingle();
      if (rec) {
        const totalMin = (rec.prep_minutes || 0) + (rec.cook_minutes || 0);
        if (totalMin > 0) recipeInfo = ` (~${totalMin} min total)`;
        else if (rec.timing_label) recipeInfo = ` (${rec.timing_label})`;
      }
    }

    const isWed = weekdayIndex(today) === 3;
    const targetTime = meal.dinner_time
      ? formatClock(meal.dinner_time)
      : isHilltop && isWed
        ? '5:15 PM (Putt Night)'
        : '6:00 PM';
    const startHint = isHilltop && isWed ? ' Aim to start by ~4:45 PM so you make Putt Night!' : '';
    const notesHint = meal.notes ? ` Note: ${meal.notes}` : '';
    const msg = `🍳 Dinner heads-up: **${meal.title}**${recipeInfo} tonight for ${targetTime}.${startHint}${notesHint} (Check the recipe card in Hearth if anything needs thawing!)`;
    const authorLabel = isHilltop ? 'Chef Pip' : assistantLabel;

    if (!dryRun) {
      await supabase.from('messages').insert({
        household_id: householdId,
        author_kind: 'assistant',
        person_id: null,
        author_label: authorLabel,
        body: msg.slice(0, 2000),
        status: 'handled',
        addressee: 'house_pip',
      });
    }
    return { household_id: householdId, mode, dry_run: dryRun, posted: true, body: msg };
  }

  // Guard duplicate daily/weekly notes in hourly cron mode
  if (skipIfAlreadyPosted) {
    const targetType = mode === 'daily' ? 'debrief' : 'info';
    const { data: existingNote } = await supabase
      .from('assistant_notes')
      .select('id')
      .eq('household_id', householdId)
      .eq('note_type', targetType)
      .eq('note_date', today)
      .limit(1);
    if (existingNote && existingNote.length > 0) {
      return { household_id: householdId, mode, skipped: true, reason: 'already_posted' };
    }
  }

  // Load shared household data for daily / weekly summaries
  const endRange = addDaysISO(today, mode === 'weekly' ? 7 : 2);
  const [peopleRes, choresRes, ciRes, eventsRes, mealsRes, remRes, weather] = await Promise.all([
    supabase.from('people').select('id, name, food_profile').eq('household_id', householdId).order('sort_order', { ascending: true }),
    supabase.from('chores').select('id, name, times_per_week, duration_minutes, sort_order, days_of_week').eq('household_id', householdId).order('sort_order', { ascending: true }),
    supabase.from('chore_instances').select('id, chore_id, scheduled_date, status').eq('household_id', householdId).gte('scheduled_date', today).lte('scheduled_date', endRange),
    supabase.from('events').select('id, title, person_id, event_date, end_date, days_of_week, start_time, end_time, all_day, notes, exception_dates').eq('household_id', householdId),
    supabase.from('meals').select('meal_date, title, dinner_time, notes').eq('household_id', householdId).gte('meal_date', today).lte('meal_date', endRange),
    supabase.from('reminders').select('body, due_at, repeat, person_id').eq('household_id', householdId).eq('done', false).order('due_at', { ascending: true }).limit(25),
    mode === 'daily' ? fetchWeather(hh.latitude, hh.longitude, tz) : Promise.resolve({ available: false, summary: '', alerts: [], alertsChecked: false, tomorrow: null }),
  ]);

  const people = (peopleRes.data ?? []) as PersonFoodProfileRow[];
  const chores = (choresRes.data ?? []) as ChoreRow[];
  const instances = (ciRes.data ?? []) as ChoreInstanceRow[];
  const allEvents = (eventsRes.data ?? []) as EventRow[];
  const mealsList = mealsRes.data ?? [];
  const remList = remRes.data ?? [];

  if (
    skipIfAlreadyPosted &&
    people.length === 0 &&
    chores.length === 0 &&
    allEvents.length === 0 &&
    mealsList.length === 0 &&
    remList.length === 0
  ) {
    return { household_id: householdId, mode, skipped: true, reason: 'empty_household' };
  }

  const peopleMap = new Map(people.map((p) => [p.id, p.name]));
  const mealsByDate = new Map(mealsList.map((m) => [m.meal_date, m]));
  const foodProfilesSummary = formatFoodProfiles(people);

  const buildDayBundle = (iso: string) => {
    const dayEvents = eventsOnDate(allEvents, iso, { hideUbc: isHilltop }).map((e) => ({
      title: e.title,
      who: e.person_id ? peopleMap.get(e.person_id) ?? null : null,
      time: e.all_day ? 'All day' : [formatClock(e.start_time), formatClock(e.end_time)].filter(Boolean).join('–'),
      notes: e.notes || undefined,
    }));
    const dayChores = dueChoresOnDate(chores, instances, iso);
    const totalMinutes = dayChores.filter((c) => c.status !== 'done').reduce((s, c) => s + (c.duration_minutes || 0), 0);
    const meal = mealsByDate.get(iso) ?? null;
    return {
      date: iso,
      label: formatShortHeading(iso),
      events: dayEvents,
      chores: dayChores,
      open_chore_minutes: totalMinutes,
      dinner: meal ? { title: meal.title, time: formatClock(meal.dinner_time), notes: meal.notes } : null,
    };
  };

  // 3) DAILY FAMILY SUMMARY (~7 AM local)
  if (mode === 'daily') {
    const todayBundle = buildDayBundle(today);
    const tomorrowBundle = hh.debrief_include_tomorrow ? buildDayBundle(tomorrow) : null;
    const title = `☀️ Today's Plan – ${formatShortHeading(today)}`;

    const conflictRule = isHilltop
      ? '- Conflicts: check if Alexa has a Work shift (~6 AM-8 PM) overlapping with Gage being away (Putt Night, etc.) leaving nobody home for Lilah (school ends 3:35 PM, gymnastics Tue 5-7 PM). Only set conflict_title/conflict_body if there is a REAL overlap or coverage gap.'
      : '- Conflicts: check for genuine scheduling overlaps, childcare/pickup gaps, or double-booked times in today or tomorrow\'s events/reminders/memory. Only set has_conflict=true and conflict_title/conflict_body if there is a REAL overlap or gap.';

    const systemInstruction = [
      `You are ${assistantLabel}, writing the morning debrief for ${hh.name}.`,
      `Preferred debrief style: ${hh.debrief_style || 'detailed'}. Include tomorrow preview: ${Boolean(hh.debrief_include_tomorrow)}.`,
      hh.assistant_memory ? `Saved household memory:\n${hh.assistant_memory}` : '',
      foodProfilesSummary ? `Family food profiles:\n${foodProfilesSummary}` : '',
      '',
      'STRICT FORMATTING RULES:',
      '- Do NOT start the body with a redundant "📅 Today\'s Plans" header — list today\'s weather/schedule bullets right away.',
      '- Weather: if weather.available is true, include weather.summary cleanly at the top (put any weather.alerts FIRST!). If weather.available is false, say NOTHING about weather. Never guess or invent weather.',
      '- Chores section (🧹 **Chores**): list each chore on its own line. Open chores: `- Chore Name` (or with minutes). Done chores MUST be written `- ✓ ~~Chore Name~~` (NEVER "(done ☑️)").',
      '- Dinner section (🍽 **Dinner**): state tonight\'s planned meal, or "Dinner\'s still open" if null.',
      '- Include relevant reminders due today or overdue.',
      '- If include_tomorrow is true, add a short "Looking ahead to tomorrow" section at the bottom (include tomorrow\'s weather high/low/rain if available).',
      conflictRule,
      '- Tone: warm, calm, friendly, scannable, concise.',
    ]
      .filter(Boolean)
      .join('\n');

    const schema = {
      type: 'object',
      required: ['body', 'has_conflict'],
      properties: {
        body: { type: 'string' },
        has_conflict: { type: 'boolean' },
        conflict_title: { type: 'string' },
        conflict_body: { type: 'string' },
      },
    };

    const { data: result, model } = await callGeminiJson<{
      body: string;
      has_conflict: boolean;
      conflict_title?: string;
      conflict_body?: string;
    }>(
      geminiKey,
      systemInstruction,
      { today: todayBundle, tomorrow: tomorrowBundle, weather, open_reminders: remList },
      schema
    );

    let emailed = false;
    if (!dryRun) {
      await upsertAssistantNote(supabase, householdId, 'debrief', today, title, result.body);
      if (result.has_conflict && result.conflict_body) {
        await upsertAssistantNote(
          supabase,
          householdId,
          'conflict',
          today,
          result.conflict_title || `⚠️ Heads up – ${formatShortHeading(today)}`,
          result.conflict_body
        );
      }
      emailed = isHilltop ? await maybeSendAlexaEmail(title, result.body) : false;
    }

    return { household_id: householdId, mode, dry_run: dryRun, model, title, emailed, result };
  }

  // 4) SUNDAY WEEK SUMMARY (Sundays ~6 PM local)
  const weekStart = addDaysISO(today, 1);
  const days = Array.from({ length: 7 }, (_, i) => buildDayBundle(addDaysISO(weekStart, i)));
  const rangeLabel = `${formatShortHeading(weekStart)} – ${formatShortHeading(addDaysISO(weekStart, 6))}`;
  const title = `🗓️ Our Week Ahead – ${rangeLabel}`;

  const weekEventsHint = isHilltop
    ? '- Give a warm, scannable day-by-day rundown for the next 7 days: key events (Alexa shifts, Lilah gymnastics Tue 5-7, Wed Putt Night, Cowboys games), planned dinners, and each day\'s chores with total chore minutes.'
    : '- Give a warm, scannable day-by-day rundown for the next 7 days: key calendar events, planned dinners, and each day\'s chores with total chore minutes.';

  const systemInstruction = [
    `You are ${assistantLabel}, writing the Sunday week-ahead overview for ${hh.name}.`,
    hh.assistant_memory ? `Saved household memory:\n${hh.assistant_memory}` : '',
    foodProfilesSummary ? `Family food profiles:\n${foodProfilesSummary}` : '',
    weekEventsHint,
    '- Call out any scheduling conflicts or busy days up front.',
    '- Keep it concise, tidy, and easy to read on a phone (max 3500 chars).',
  ]
    .filter(Boolean)
    .join('\n');

  const { data: weekResult, model } = await callGeminiJson<{ body: string }>(
    geminiKey,
    systemInstruction,
    { range: rangeLabel, days, open_reminders: remList },
    { type: 'object', required: ['body'], properties: { body: { type: 'string' } } }
  );

  let emailed = false;
  if (!dryRun) {
    await upsertAssistantNote(supabase, householdId, 'info', today, title, weekResult.body);
    emailed = isHilltop ? await maybeSendAlexaEmail(title, weekResult.body) : false;
  }

  return { household_id: householdId, mode, dry_run: dryRun, model, title, emailed, body: weekResult.body };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (!authorize(req)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
  if (!supabaseUrl || !serviceKey || !geminiKey) {
    return new Response(JSON.stringify({ error: 'Missing required env vars' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const reqBody = (await req.json().catch(() => ({}))) as {
    mode?: RoutineMode;
    household_id?: string;
    all_households?: boolean;
    dry_run?: boolean;
  };
  const mode: RoutineMode = reqBody.mode || 'daily';
  const dryRun = Boolean(reqBody.dry_run);
  const allHouseholds = mode === 'auto_hourly' || Boolean(reqBody.all_households);

  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    if (allHouseholds) {
      // Never select passcode_hash
      const { data: households, error: hhsErr } = await supabase
        .from('households')
        .select(HOUSEHOLD_SELECT)
        .eq('built_in_assistant', true);
      if (hhsErr) throw new Error(hhsErr.message);

      const results: Array<Record<string, unknown>> = [];
      for (const hh of (households ?? []) as HouseholdRow[]) {
        const tz = hh.timezone || 'America/Chicago';
        const clock = localClock(tz);
        const targetModes: SingleRoutineMode[] = [];

        if (mode === 'auto_hourly') {
          if (clock.hour === 7) targetModes.push('daily');
          if (clock.dow === 0 && clock.hour === 9) targetModes.push('grocery_last_call');
          if (clock.hour === 15) targetModes.push('cook_night');
          if (clock.dow === 0 && clock.hour === 18) targetModes.push('weekly');
        } else {
          targetModes.push(mode);
        }

        if (targetModes.length === 0) {
          results.push({ household_id: hh.id, name: hh.name, tz, hour: clock.hour, dow: clock.dow, skipped: true, reason: 'no_routine_this_hour' });
          continue;
        }

        for (const m of targetModes) {
          try {
            const r = await runHouseholdRoutine({
              supabase,
              geminiKey,
              hh,
              mode: m,
              dryRun,
              skipIfAlreadyPosted: mode === 'auto_hourly',
            });
            results.push(r);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error(`[hearth-summary] household=${hh.id} mode=${m} failed:`, msg);
            results.push({ household_id: hh.id, mode: m, error: msg });
          }
        }
      }

      return new Response(
        JSON.stringify({ mode, all_households: true, dry_run: dryRun, count: results.length, results }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const householdId = reqBody.household_id || DEFAULT_HOUSEHOLD_ID;
    if (!UUID_RE.test(householdId)) {
      return new Response(JSON.stringify({ error: 'Invalid household_id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: hh, error: hhErr } = await supabase
      .from('households')
      .select(HOUSEHOLD_SELECT)
      .eq('id', householdId)
      .maybeSingle();
    if (hhErr || !hh) {
      return new Response(JSON.stringify({ error: 'Household not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const out = await runHouseholdRoutine({
      supabase,
      geminiKey,
      hh: hh as HouseholdRow,
      mode: mode as SingleRoutineMode,
      dryRun,
      skipIfAlreadyPosted: false,
    });

    return new Response(JSON.stringify(out), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[hearth-summary] error:', msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
