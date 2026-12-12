import type { KrogerCandidate } from './kroger.ts';

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const MODEL_CASCADE = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

export interface GroceryChoice {
  grocery_item_id: string;
  requested_name: string;
  matched: boolean;
  upc?: string;
  quantity: number;
  reason?: string;
}

const PICKER_SCHEMA = {
  type: 'object',
  required: ['choices'],
  properties: {
    choices: {
      type: 'array',
      items: {
        type: 'object',
        required: ['grocery_item_id', 'matched', 'quantity'],
        properties: {
          grocery_item_id: { type: 'string' },
          matched: { type: 'boolean' },
          upc: { type: 'string' },
          quantity: { type: 'integer' },
          reason: { type: 'string' },
        },
      },
    },
  },
};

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

export interface KrogerPickerContext {
  householdId?: string;
  householdName?: string;
  locationName?: string;
  assistantMemory?: string;
  foodProfilesSummary?: string;
}

const HILLTOP_HOUSEHOLD_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41';

export async function pickBestKrogerProducts(
  geminiKey: string,
  itemsWithCandidates: Array<{
    grocery_item_id: string;
    requested_name: string;
    candidates: KrogerCandidate[];
  }>,
  context?: KrogerPickerContext
): Promise<GroceryChoice[]> {
  const isHilltop = !context?.householdId || context.householdId === HILLTOP_HOUSEHOLD_ID;
  const householdLabel = context?.householdName || 'Hearth family';
  const storeLabel = context?.locationName || 'Kroger Pickup';

  const systemInstruction = isHilltop
    ? [
        'You are the Kroger pickup shopper for the Ewalt family (Hilltop Hearth, Kroger Rufe Snow).',
        'For each requested grocery item, choose the single best UPC from its candidate list, or set matched=false if none fit or all suitable options are TEMPORARILY_OUT_OF_STOCK.',
        '',
        'STRICT FAMILY SHOPPING RULES:',
        '- CHEESE: NEVER pick pre-shredded cheese! Always pick BLOCK cheese (Kroger Colby Jack block unless another cheese like parmesan or mozzarella is requested).',
        '- LETTUCE: Pick shredded iceberg lettuce (not spring mix or romaine unless requested).',
        '- PASTA: Prefer Barilla Protein+ pasta when available.',
        '- BUTTER: Salted butter STICKS (not unsalted, not tub/spread unless asked).',
        '- MILK: 2% milk (unless another type is asked).',
        '- BROTH: Always BONE broth (chicken or beef bone broth), never regular broth.',
        '- MEAT / CHICKEN: Always RAW meat/chicken unless explicitly requested pre-cooked or rotisserie! Never substitute pre-cooked chicken strips for raw chicken breasts/thighs.',
        '- SPICE / SEASONING: Mild/sweet paprika (never hot), MILD taco seasoning, Montreal STEAK seasoning (not Montreal Chicken). No peppers, nothing spicy.',
        '- BRANDS LIKED: Kroger store brand for value, Kraft Chipotle Aioli, 90/10 ground beef, petite gold potatoes, Mission burrito tortillas, BWW Garlic Parmesan sauce, Chobani 20g protein drinks, Oikos Pro yogurt.',
        '- VALUE & QUANTITY: Respect quantities in requested_name (e.g. "2x milk" or "3 lbs chicken" -> set quantity appropriately based on package size). Prefer good value/promo items and HIGH stock.',
        '- NEVER invent a UPC. Only pick a UPC present in that item\'s candidates list.',
      ].join('\n')
    : [
        `You are the Kroger pickup shopper for "${householdLabel}" (${storeLabel}).`,
        'For each requested grocery item, choose the single best UPC from its candidate list, or set matched=false if none fit or all suitable options are TEMPORARILY_OUT_OF_STOCK.',
        context?.foodProfilesSummary ? `\nFAMILY FOOD PROFILES (respect allergies/hard nos & spice tolerance strictly):\n${context.foodProfilesSummary}` : '',
        context?.assistantMemory ? `\nSAVED HOUSEHOLD PREFERENCES:\n${context.assistantMemory}` : '',
        '',
        'SHOPPING RULES:',
        '- Respect allergies, dietary restrictions, dislikes, and quantities in requested_name (e.g. "2x milk" -> quantity based on package size).',
        '- Prefer good value/promo store brands and HIGH stock curbside pickup items.',
        '- NEVER invent a UPC. Only pick a UPC present in that item\'s candidates list.',
      ]
        .filter(Boolean)
        .join('\n');

  const payload = JSON.stringify({ items: itemsWithCandidates });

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
          input: [{ type: 'user_input', content: [{ type: 'text', text: payload }] }],
          generation_config: { thinking_level: model.startsWith('gemini-4-') ? 'low' : 'minimal' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: PICKER_SCHEMA,
          },
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        if (res.status === 400 || res.status === 401 || res.status === 403) break;
        continue;
      }
      const data = await res.json();
      const raw = extractOutputText(data);
      if (!raw) continue;
      const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()) as {
        choices?: Array<{
          grocery_item_id: string;
          matched: boolean;
          upc?: string;
          quantity?: number;
          reason?: string;
        }>;
      };
      const byId = new Map(itemsWithCandidates.map((i) => [i.grocery_item_id, i]));
      return (parsed.choices ?? []).map((c) => {
        const src = byId.get(c.grocery_item_id);
        const validUpc = src?.candidates.some((cand) => cand.upc === c.upc) ? c.upc : undefined;
        return {
          grocery_item_id: c.grocery_item_id,
          requested_name: src?.requested_name ?? '',
          matched: Boolean(c.matched && validUpc),
          upc: validUpc,
          quantity: Math.min(20, Math.max(1, Math.round(c.quantity ?? 1))),
          reason: c.reason,
        };
      });
    } catch (err) {
      console.warn(`[hearth-kroger] picker model ${model} failed:`, err);
    }
  }

  // Fallback: pick first in-stock candidate deterministically if Gemini is unavailable
  return itemsWithCandidates.map((item) => {
    const first = item.candidates.find((c) => c.stockLevel !== 'TEMPORARILY_OUT_OF_STOCK');
    return {
      grocery_item_id: item.grocery_item_id,
      requested_name: item.requested_name,
      matched: Boolean(first),
      upc: first?.upc,
      quantity: 1,
      reason: first ? 'fallback match' : 'no in-stock pickup item found',
    };
  });
}
