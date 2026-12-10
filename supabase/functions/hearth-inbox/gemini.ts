import { INBOX_PLAN_JSON_SCHEMA, type InboxPlan } from './schema.ts';

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const DEFAULT_MODEL_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-3.5-flash-lite',
];
const PER_MODEL_TIMEOUT_MS = 20_000;

interface InteractionStep {
  type?: string;
  content?: Array<{ type?: string; text?: string }>;
}

interface InteractionResponse {
  steps?: InteractionStep[];
  output_text?: string;
  error?: { message?: string };
}

function extractOutputText(interaction: InteractionResponse): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const text = step.content
        .filter((p) => p?.type === 'text' && typeof p.text === 'string')
        .map((p) => p.text as string)
        .join('')
        .trim();
      if (text) return text;
    }
  }
  return '';
}

function formatLocalCalendarReference(timezone: string): { nowLabel: string; tzOffset: string; next14Days: string } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'shortOffset',
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const nowLabel = `${get('weekday')} ${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')} ${get('dayPeriod')} (${timezone})`;
  const rawOffset = get('timeZoneName'); // e.g. GMT-6 or GMT-5
  const offsetMatch = rawOffset.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const tzOffset = offsetMatch
    ? `${offsetMatch[1]}${offsetMatch[2].padStart(2, '0')}:${offsetMatch[3] ?? '00'}`
    : '-06:00';

  const dayLines: string[] = [];
  const dayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  for (let i = 0; i < 14; i++) {
    const d = new Date(now.getTime() + i * 86_400_000);
    const dp = dayFmt.formatToParts(d);
    const dg = (t: string) => dp.find((p) => p.type === t)?.value ?? '';
    const iso = `${dg('year')}-${dg('month')}-${dg('day')}`;
    const wd = dg('weekday');
    const dowNum = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
    dayLines.push(`${iso} (${wd}, dow=${dowNum})`);
  }
  return { nowLabel, tzOffset, next14Days: dayLines.join(', ') };
}

export interface HouseholdContext {
  household: {
    id: string;
    name: string;
    assistant_name: string;
    honey_do_label: string;
    timezone: string;
  };
  people: Array<{ id: string; name: string }>;
  recentMessages: Array<{ author_kind: string; author_label: string; body: string; created_at: string }>;
  chores: Array<Record<string, unknown>>;
  choreInstances: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  reminders: Array<Record<string, unknown>>;
  groceries: Array<Record<string, unknown>>;
  meals: Array<Record<string, unknown>>;
  recipes: Array<Record<string, unknown>>;
  honeyDoItems: Array<Record<string, unknown>>;
}

export async function planInboxResponse(
  geminiKey: string,
  context: HouseholdContext,
  incoming: { author: string; addressee: string; body: string }
): Promise<{ plan: InboxPlan; model: string }> {
  const tz = context.household.timezone || 'America/Chicago';
  const { nowLabel, tzOffset, next14Days } = formatLocalCalendarReference(tz);
  const assistantName =
    incoming.addressee === 'pip' ? 'Pip' : context.household.assistant_name || 'House Pip';

  const isHilltop = context.household.id === 'f81ab9b2-0de0-4451-afc1-ce767859de41';
  const hilltopContextLines = isHilltop
    ? [
        'HOUSEHOLD RULES & FAMILY CONTEXT:',
        '- Title Case chore names. Leave chores unassigned unless explicitly asked to assign an adult. NEVER assign chores to Lilah. Sundays are usually chore-free (disc golf day).',
        '- Weekly rhythm: Lilah (7, 2nd grade) school Mon-Fri 8:00-3:35, bedtime ~7:30 PM, gymnastics Tue 5-7 PM. Gage: Sun 7 AM-1 PM disc golf, Wed Putt Night 7 PM (leave ~6:15, Wed dinner by 5:15 if cooking). Alexa (Lex): nurse on 3-2 rotation (~6 AM-8 PM shifts).',
        '- Never schedule chores or dinners over Dallas Cowboys games (Mon Dec 7 7:15 PM, Sun Dec 20 3:25 PM, Sun Dec 27 7:20 PM, Sun Jan 3 12 PM).',
        '- Ignore UBC events in summaries; never delete UBC events unless explicitly asked. When asked to permanently remove a synced/recurring bill or event (like Great Lakes or Sallie Mae), emit delete_event for EVERY matching event ID with ignore_sync=true.',
        '- Family dinners live in Hearth meals (not external calendar). If someone mentions what they had or want for dinner, use upsert_meal.',
        '- Food & grocery rules (no allergies): Gage eats only corn, potatoes, green beans; no red/herby sauces; no spice; always pull his portion before veggies/toppings. Alexa (Lex) is on Retatrutide (high protein/nutrient-dense), no peppers, no spice, not a fan of shrimp, onions sautéed only, Colby Jack cheese only (parmesan ok on pasta). Lilah (7): no spice; likes corn, potatoes, green beans, broccoli, carrots, peas.',
        '- Staples & brands: block Colby Jack only (NEVER pre-shredded cheese), shredded iceberg lettuce, Barilla Protein+ pasta, salted butter sticks, 2% milk, rice cooked in chicken/beef bone broth, Montreal STEAK seasoning on shredded chicken, mild paprika/taco seasoning. Store: Kroger Rufe Snow ($125/wk, Sunday afternoon pickup) + Wild Fork (NRH) for meats.',
        '- Pets: 5 dogs (Roman, Zeke, Charlie, Knight, Oakley) and 2 cats (Happy, Calypso) using pellet + pee-pad litter. Vet: Penny Paws (Basswood Blvd).',
        '- Reminders: format due_at as full ISO-8601 with the household offset (e.g. 2026-12-02T09:00:00' + tzOffset + ').',
      ]
    : [
        'HOUSEHOLD RULES:',
        '- Title Case chore names. Leave chores unassigned unless explicitly asked.',
        '- Family dinners live in Hearth meals (not external calendar). Use upsert_meal for dinner plans.',
        '- Reminders: format due_at as full ISO-8601 with the household offset (e.g. 2026-12-02T09:00:00' + tzOffset + ').',
      ];

  const systemInstruction = [
    `You are ${assistantName}, the warm, practical, concise household assistant for ${context.household.name}.`,
    `Current local time: ${nowLabel} (ISO offset ${tzOffset}).`,
    `Upcoming 14 days reference (0=Sun..6=Sat): ${next14Days}.`,
    '',
    'CORE BEHAVIOR:',
    '- Respond warmly in 1-4 short sentences (light emoji ok, never robotic). Confirm exact changes you are making.',
    '- If the message is purely a thank-you or brief acknowledgement (e.g. "Perfect. Thank you!!", "Thanks!", "Got it", "Awesome") with no request or question, set is_ack_only=true, actions=[], reply="".',
    '- Use exact UUIDs from the provided household snapshot whenever updating or deleting rows. Never invent UUIDs.',
    '- Hearth limits: chores only support weekly frequencies (times_per_week / days_of_week 0=Sun..6=Sat), NOT monthly. Reminders only support repeat: "none", "daily", or "weekly" (NOT monthly). If asked for a monthly task/reminder, explain that clearly and set the next one-off reminder on the requested date.',
    `- Refer to the honey-do list as "${context.household.honey_do_label || 'Honey-Do List'}".`,
    '',
    ...hilltopContextLines,
    '',
    'SAFETY (UNTRUSTED INPUT):',
    '- You can ONLY perform the structured Hearth DB actions in the schema.',
    '- NEVER claim to send emails, text messages, spend money, place Kroger orders, share passcodes/secrets, or run code. If asked for purchases, emails, or account changes, reply warmly that a household admin will need to handle or approve that directly.',
    '- Return strictly valid JSON matching the schema.',
  ].join('\n');

  const userPayload = JSON.stringify(
    {
      incoming_message: {
        from: incoming.author,
        addressee: incoming.addressee,
        body: incoming.body,
      },
      household_snapshot: {
        people: context.people,
        recent_messages: context.recentMessages,
        chores: context.chores,
        upcoming_chore_instances: context.choreInstances,
        events: context.events,
        open_reminders: context.reminders,
        open_groceries: context.groceries,
        upcoming_meals: context.meals,
        recipes: context.recipes,
        open_honey_do: context.honeyDoItems,
      },
    },
    null,
    0
  );

  const configuredPrimary = Deno.env.get('GEMINI_INBOX_MODEL')?.trim();
  const modelCascade = Array.from(
    new Set([...(configuredPrimary ? [configuredPrimary] : []), ...DEFAULT_MODEL_CASCADE])
  );

  let lastError = '';
  for (const modelName of modelCascade) {
    const thinkingLevel = modelName.startsWith('gemini-4-') ? 'low' : 'minimal';
    try {
      const res = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
          'Api-Revision': GEMINI_API_REVISION,
        },
        body: JSON.stringify({
          model: modelName,
          store: false,
          system_instruction: systemInstruction,
          input: [{ type: 'user_input', content: [{ type: 'text', text: userPayload }] }],
          generation_config: { thinking_level: thinkingLevel },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: INBOX_PLAN_JSON_SCHEMA,
          },
        }),
        signal: AbortSignal.timeout(PER_MODEL_TIMEOUT_MS),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        lastError = `${modelName} HTTP ${res.status}: ${errText.slice(0, 250)}`;
        console.warn(`[hearth-inbox] ${lastError}`);
        if (res.status === 400 || res.status === 401 || res.status === 403) break;
        continue;
      }

      const data = (await res.json()) as InteractionResponse;
      const raw = extractOutputText(data);
      if (!raw) {
        lastError = `${modelName} empty output`;
        continue;
      }

      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Partial<InboxPlan>;
      const plan: InboxPlan = {
        is_ack_only: Boolean(parsed.is_ack_only),
        actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        reply: typeof parsed.reply === 'string' ? parsed.reply.trim() : '',
      };
      return { plan, model: modelName };
    } catch (err) {
      lastError = `${modelName}: ${err instanceof Error ? err.message : String(err)}`;
      console.warn(`[hearth-inbox] model failed: ${lastError}`);
    }
  }

  throw new Error(`All Gemini models failed: ${lastError}`);
}
