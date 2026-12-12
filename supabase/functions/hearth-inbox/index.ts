import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { executeActions } from './actions.ts';
import { planInboxResponse, type HouseholdContext } from './gemini.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const expected = Deno.env.get('HEARTH_INBOX_WEBHOOK_SECRET') || '';
  if (!expected) {
    console.error('[hearth-inbox] HEARTH_INBOX_WEBHOOK_SECRET is not configured');
    return false;
  }
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return false;
  return timingSafeEqual(token, expected);
}

async function loadHouseholdContext(
  supabase: SupabaseClient,
  householdId: string
): Promise<HouseholdContext | null> {
  const today = new Date();
  const past3 = new Date(today.getTime() - 3 * 86_400_000).toISOString().slice(0, 10);
  const next30 = new Date(today.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);

  const [
    hhRes,
    peopleRes,
    msgsRes,
    choresRes,
    ciRes,
    eventsRes,
    remRes,
    grocRes,
    mealsRes,
    recRes,
    hdRes,
  ] = await Promise.all([
    // Never select passcode_hash
    supabase
      .from('households')
      .select('id, name, assistant_name, honey_do_label, timezone')
      .eq('id', householdId)
      .maybeSingle(),
    supabase
      .from('people')
      .select('id, name')
      .eq('household_id', householdId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('messages')
      .select('author_kind, author_label, body, created_at')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('chores')
      .select('id, name, times_per_week, duration_minutes, days_of_week')
      .eq('household_id', householdId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('chore_instances')
      .select('id, chore_id, scheduled_date, status, assignee_id')
      .eq('household_id', householdId)
      .gte('scheduled_date', past3)
      .lte('scheduled_date', next30),
    supabase
      .from('events')
      .select('id, title, person_id, event_date, end_date, days_of_week, start_time, end_time, all_day, notes, source')
      .eq('household_id', householdId)
      .or(`event_date.is.null,event_date.gte.${past3}`)
      .limit(80),
    supabase
      .from('reminders')
      .select('id, body, due_at, repeat, person_id, done')
      .eq('household_id', householdId)
      .eq('done', false)
      .order('due_at', { ascending: true })
      .limit(40),
    supabase
      .from('grocery_items')
      .select('id, name, done')
      .eq('household_id', householdId)
      .eq('done', false)
      .order('created_at', { ascending: true })
      .limit(80),
    supabase
      .from('meals')
      .select('id, meal_date, title, dinner_time, notes, recipe_id')
      .eq('household_id', householdId)
      .gte('meal_date', past3)
      .lte('meal_date', next30)
      .order('meal_date', { ascending: true }),
    supabase
      .from('recipes')
      .select('id, title, subtitle, kind, is_shared')
      .eq('household_id', householdId)
      .order('title', { ascending: true })
      .limit(50),
    supabase
      .from('honey_do_items')
      .select('id, title, notes, done')
      .eq('household_id', householdId)
      .eq('done', false)
      .limit(30),
  ]);

  if (hhRes.error || !hhRes.data) {
    console.error('[hearth-inbox] household not found:', hhRes.error?.message);
    return null;
  }

  return {
    household: {
      id: hhRes.data.id,
      name: hhRes.data.name || 'Hearth',
      assistant_name: hhRes.data.assistant_name || 'House Pip',
      honey_do_label: hhRes.data.honey_do_label || 'Honey-Do List',
      timezone: hhRes.data.timezone || 'America/Chicago',
    },
    people: peopleRes.data ?? [],
    recentMessages: (msgsRes.data ?? []).reverse(),
    chores: choresRes.data ?? [],
    choreInstances: ciRes.data ?? [],
    events: eventsRes.data ?? [],
    reminders: remRes.data ?? [],
    groceries: grocRes.data ?? [],
    meals: mealsRes.data ?? [],
    recipes: recRes.data ?? [],
    honeyDoItems: hdRes.data ?? [],
  };
}

async function processLiveMessage(
  supabase: SupabaseClient,
  geminiKey: string,
  householdId: string,
  messageId: string
): Promise<void> {
  const startedAt = Date.now();

  // When the built-in assistant is enabled, the frontend calls /.netlify/functions/assistant directly.
  // Skip claiming/replying here so households never receive duplicate replies in Us chat.
  const hhToggle = await supabase
    .from('households')
    .select('built_in_assistant')
    .eq('id', householdId)
    .maybeSingle();
  if (!hhToggle.error && hhToggle.data?.built_in_assistant === true) {
    console.log(`[hearth-inbox] skipping msg=${messageId} for ${householdId} (built_in_assistant enabled)`);
    return;
  }

  // Atomically claim the message ('new' -> 'seen') so duplicate webhooks never double-reply.
  const { data: claimed, error: claimErr } = await supabase
    .from('messages')
    .update({ status: 'seen' })
    .eq('id', messageId)
    .eq('household_id', householdId)
    .eq('author_kind', 'person')
    .eq('status', 'new')
    .select('id, author_label, addressee, body')
    .maybeSingle();

  if (claimErr) {
    console.error('[hearth-inbox] claim error:', claimErr.message);
    return;
  }
  if (!claimed) {
    console.log(`[hearth-inbox] message ${messageId} already claimed/handled or not a person message`);
    return;
  }

  let actionsExecuted = false;
  try {
    const context = await loadHouseholdContext(supabase, householdId);
    if (!context) {
      await supabase.from('messages').update({ status: 'new' }).eq('id', messageId).eq('household_id', householdId);
      return;
    }

    const addressee = claimed.addressee === 'pip' ? 'pip' : 'house_pip';
    const authorLabel = addressee === 'pip' ? 'Pip' : context.household.assistant_name || 'House Pip';

    const { plan, model } = await planInboxResponse(geminiKey, context, {
      author: claimed.author_label || 'Family',
      addressee,
      body: claimed.body,
    });

    let finalReply = plan.reply;
    if (!plan.is_ack_only && plan.actions.length > 0) {
      const result = await executeActions(supabase, householdId, authorLabel, context.people, plan.actions);
      actionsExecuted = result.executed.length > 0;
      console.log(
        `[hearth-inbox] msg=${messageId} model=${model} executed=${JSON.stringify(result.executed)} failed=${JSON.stringify(result.failed)}`
      );
      if (result.failed.length > 0) {
        const note =
          result.executed.length === 0
            ? "Hmm, I hit a snag saving that change — could you try rephrasing or let Gage know?"
            : `${finalReply}\n\n(Note: one part hit a snag saving, so double-check the board.)`;
        finalReply = note;
      }
    }

    if (!plan.is_ack_only) {
      const replyBody = (finalReply || 'Got it!').trim().slice(0, 2000);
      const { error: replyErr } = await supabase.from('messages').insert({
        household_id: householdId,
        author_kind: 'assistant',
        person_id: null,
        author_label: authorLabel,
        body: replyBody,
        status: 'handled',
        addressee,
      });
      if (replyErr) {
        console.error('[hearth-inbox] failed to insert reply:', replyErr.message);
      }
    }

    await supabase
      .from('messages')
      .update({ status: 'handled' })
      .eq('id', messageId)
      .eq('household_id', householdId);

    console.log(
      `[hearth-inbox] done msg=${messageId} ack=${plan.is_ack_only} model=${model} in ${Date.now() - startedAt}ms`
    );
  } catch (err) {
    console.error('[hearth-inbox] processing failed:', err instanceof Error ? err.message : String(err));
    if (!actionsExecuted) {
      await supabase
        .from('messages')
        .update({ status: 'new' })
        .eq('id', messageId)
        .eq('household_id', householdId);
    }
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
    return new Response(JSON.stringify({ error: 'Server misconfiguration: missing required env vars' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload !== 'object') {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { household_id, message_id, dry_run, test_message, test_author, addressee } = payload as {
    household_id?: string;
    message_id?: string;
    dry_run?: boolean;
    test_message?: string;
    test_author?: string;
    addressee?: string;
  };

  if (!household_id || !UUID_RE.test(household_id)) {
    return new Response(JSON.stringify({ error: 'Valid household_id is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  // Safe dry-run mode for testing without mutating any DB rows
  if (dry_run === true) {
    if (!test_message || typeof test_message !== 'string') {
      return new Response(JSON.stringify({ error: 'test_message is required for dry_run' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const startedAt = Date.now();
    const context = await loadHouseholdContext(supabase, household_id);
    if (!context) {
      return new Response(JSON.stringify({ error: 'Household not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const { plan, model } = await planInboxResponse(geminiKey, context, {
      author: test_author || 'Gage',
      addressee: addressee === 'pip' ? 'pip' : 'house_pip',
      body: test_message,
    });
    return new Response(
      JSON.stringify({ dry_run: true, model, latency_ms: Date.now() - startedAt, plan }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (!message_id || !UUID_RE.test(message_id)) {
    return new Response(JSON.stringify({ error: 'Valid message_id is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Return 202 immediately so pg_net's 5s timeout never fires; Gemini runs in background.
  EdgeRuntime.waitUntil(processLiveMessage(supabase, geminiKey, household_id, message_id));

  return new Response(JSON.stringify({ accepted: true, message_id }), {
    status: 202,
    headers: { 'Content-Type': 'application/json' },
  });
});
