import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  addDaysISO,
  dueChoresOnDate,
  eventsOnDate,
  fetchWeather,
  formatClock,
  formatShortHeading,
  localDateISO,
  weekdayIndex,
  type ChoreInstanceRow,
  type ChoreRow,
  type EventRow,
} from './helpers.ts';

const DEFAULT_HOUSEHOLD_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const MODEL_CASCADE = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

type RoutineMode = 'daily' | 'weekly' | 'cook_night' | 'grocery_last_call';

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
    dry_run?: boolean;
  };
  const mode: RoutineMode = reqBody.mode || 'daily';
  const householdId = reqBody.household_id || DEFAULT_HOUSEHOLD_ID;
  const dryRun = Boolean(reqBody.dry_run);

  if (!UUID_RE.test(householdId)) {
    return new Response(JSON.stringify({ error: 'Invalid household_id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    // Never select passcode_hash
    const { data: hh, error: hhErr } = await supabase
      .from('households')
      .select('id, name, assistant_name, debrief_style, debrief_include_tomorrow, location_name, latitude, longitude, timezone')
      .eq('id', householdId)
      .maybeSingle();
    if (hhErr || !hh) {
      return new Response(JSON.stringify({ error: 'Household not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const tz = hh.timezone || 'America/Chicago';
    const today = localDateISO(tz, 0);
    const tomorrow = addDaysISO(today, 1);

    // 1) GROCERY LAST CALL (Sundays 9 AM)
    if (mode === 'grocery_last_call') {
      const { count } = await supabase
        .from('grocery_items')
        .select('id', { count: 'exact', head: true })
        .eq('household_id', householdId)
        .eq('done', false);
      const countNote = count && count > 0 ? ` (${count} item${count === 1 ? '' : 's'} on the list so far)` : '';
      const msg = `Good morning! Last call for this week's groceries${countNote} — add anything you need to Hearth's grocery list or drop a note here before noon so we can lock in the Kroger Rufe Snow pickup order. 🛒`;
      if (!dryRun) {
        await supabase.from('messages').insert({
          household_id: householdId,
          author_kind: 'assistant',
          person_id: null,
          author_label: 'Chef Pip',
          body: msg,
          status: 'handled',
          addressee: 'house_pip',
        });
      }
      return new Response(JSON.stringify({ mode, dry_run: dryRun, posted: true, body: msg }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 2) COOK-NIGHT HEADS-UP (Daily 3 PM — silent if no meal planned!)
    if (mode === 'cook_night') {
      const { data: meals } = await supabase
        .from('meals')
        .select('id, title, dinner_time, notes, recipe_id')
        .eq('household_id', householdId)
        .eq('meal_date', today)
        .limit(1);
      const meal = meals?.[0];
      if (!meal) {
        return new Response(JSON.stringify({ mode, dry_run: dryRun, posted: false, reason: 'no_meal_planned' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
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
      const targetTime = meal.dinner_time ? formatClock(meal.dinner_time) : isWed ? '5:15 PM (Putt Night)' : '6:00 PM';
      const startHint = isWed ? ' Aim to start by ~4:45 PM so you make Putt Night!' : '';
      const notesHint = meal.notes ? ` Note: ${meal.notes}` : '';
      const msg = `🍳 Dinner heads-up: **${meal.title}**${recipeInfo} tonight for ${targetTime}.${startHint}${notesHint} (Check the recipe card in Hearth if anything needs thawing!)`;

      if (!dryRun) {
        await supabase.from('messages').insert({
          household_id: householdId,
          author_kind: 'assistant',
          person_id: null,
          author_label: 'Chef Pip',
          body: msg.slice(0, 2000),
          status: 'handled',
          addressee: 'house_pip',
        });
      }
      return new Response(JSON.stringify({ mode, dry_run: dryRun, posted: true, body: msg }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Load shared household data for daily / weekly summaries
    const endRange = addDaysISO(today, mode === 'weekly' ? 7 : 2);
    const [peopleRes, choresRes, ciRes, eventsRes, mealsRes, remRes, weather] = await Promise.all([
      supabase.from('people').select('id, name').eq('household_id', householdId).order('sort_order', { ascending: true }),
      supabase.from('chores').select('id, name, times_per_week, duration_minutes, sort_order, days_of_week').eq('household_id', householdId).order('sort_order', { ascending: true }),
      supabase.from('chore_instances').select('id, chore_id, scheduled_date, status').eq('household_id', householdId).gte('scheduled_date', today).lte('scheduled_date', endRange),
      supabase.from('events').select('id, title, person_id, event_date, end_date, days_of_week, start_time, end_time, all_day, notes, exception_dates').eq('household_id', householdId),
      supabase.from('meals').select('meal_date, title, dinner_time, notes').eq('household_id', householdId).gte('meal_date', today).lte('meal_date', endRange),
      supabase.from('reminders').select('body, due_at, repeat, person_id').eq('household_id', householdId).eq('done', false).order('due_at', { ascending: true }).limit(25),
      mode === 'daily' ? fetchWeather(hh.latitude, hh.longitude, tz) : Promise.resolve({ available: false, summary: '', alerts: [], alertsChecked: false, tomorrow: null }),
    ]);

    const peopleMap = new Map((peopleRes.data ?? []).map((p) => [p.id, p.name]));
    const chores = (choresRes.data ?? []) as ChoreRow[];
    const instances = (ciRes.data ?? []) as ChoreInstanceRow[];
    const allEvents = (eventsRes.data ?? []) as EventRow[];
    const mealsByDate = new Map((mealsRes.data ?? []).map((m) => [m.meal_date, m]));

    const buildDayBundle = (iso: string) => {
      const dayEvents = eventsOnDate(allEvents, iso).map((e) => ({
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

    // 3) DAILY FAMILY SUMMARY (Daily ~7 AM)
    if (mode === 'daily') {
      const todayBundle = buildDayBundle(today);
      const tomorrowBundle = hh.debrief_include_tomorrow ? buildDayBundle(tomorrow) : null;
      const title = `☀️ Today's Plan – ${formatShortHeading(today)}`;

      const systemInstruction = [
        `You are ${hh.assistant_name || 'House Pip'}, writing the morning debrief for ${hh.name}.`,
        `Preferred debrief style: ${hh.debrief_style || 'detailed'}. Include tomorrow preview: ${Boolean(hh.debrief_include_tomorrow)}.`,
        '',
        'STRICT FORMATTING RULES (GROK.md §3B):',
        '- Do NOT start the body with a redundant "📅 Today\'s Plans" header — list today\'s weather/schedule bullets right away.',
        '- Weather: if weather.available is true, include weather.summary cleanly at the top (put any weather.alerts FIRST!). If weather.available is false, say NOTHING about weather. Never guess or invent weather.',
        '- Chores section (🧹 **Chores**): list each chore on its own line. Open chores: `- Chore Name` (or with minutes). Done chores MUST be written `- ✓ ~~Chore Name~~` (NEVER "(done ☑️)").',
        '- Dinner section (🍽 **Dinner**): state tonight\'s planned meal, or "Dinner\'s still open" if null.',
        '- Include relevant reminders due today or overdue.',
        '- If include_tomorrow is true, add a short "Looking ahead to tomorrow" section at the bottom (include tomorrow\'s weather high/low/rain if available).',
        '- Conflicts: check if Alexa has a Work shift (~6 AM-8 PM) overlapping with Gage being away (Putt Night, etc.) leaving nobody home for Lilah (school ends 3:35 PM, gymnastics Tue 5-7 PM). Only set conflict_title/conflict_body if there is a REAL overlap or coverage gap.',
        '- Tone: warm, calm, friendly, scannable, concise.',
      ].join('\n');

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
        { today: todayBundle, tomorrow: tomorrowBundle, weather, open_reminders: remRes.data ?? [] },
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
        emailed = householdId === DEFAULT_HOUSEHOLD_ID ? await maybeSendAlexaEmail(title, result.body) : false;
      }

      return new Response(
        JSON.stringify({ mode, dry_run: dryRun, model, title, emailed, result }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 4) SUNDAY WEEK SUMMARY (Sundays ~6 PM)
    const weekStart = addDaysISO(today, 1);
    const days = Array.from({ length: 7 }, (_, i) => buildDayBundle(addDaysISO(weekStart, i)));
    const rangeLabel = `${formatShortHeading(weekStart)} – ${formatShortHeading(addDaysISO(weekStart, 6))}`;
    const title = `🗓️ Our Week Ahead – ${rangeLabel}`;

    const systemInstruction = [
      `You are ${hh.assistant_name || 'House Pip'}, writing the Sunday week-ahead overview for ${hh.name}.`,
      '- Give a warm, scannable day-by-day rundown for the next 7 days: key events (Alexa shifts, Lilah gymnastics Tue 5-7, Wed Putt Night, Cowboys games), planned dinners, and each day\'s chores with total chore minutes.',
      '- Call out any scheduling conflicts or busy days up front.',
      '- Keep it concise, tidy, and easy to read on a phone (max 3500 chars).',
    ].join('\n');

    const { data: weekResult, model } = await callGeminiJson<{ body: string }>(
      geminiKey,
      systemInstruction,
      { range: rangeLabel, days, open_reminders: remRes.data ?? [] },
      { type: 'object', required: ['body'], properties: { body: { type: 'string' } } }
    );

    let emailed = false;
    if (!dryRun) {
      await upsertAssistantNote(supabase, householdId, 'info', today, title, weekResult.body);
      emailed = householdId === DEFAULT_HOUSEHOLD_ID ? await maybeSendAlexaEmail(title, weekResult.body) : false;
    }

    return new Response(
      JSON.stringify({ mode, dry_run: dryRun, model, title, emailed, body: weekResult.body }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[hearth-summary] error:', msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
