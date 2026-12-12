import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from '@supabase/supabase-js';
import {
  addItemsToKrogerCart,
  buildAuthorizeUrl,
  exchangeAuthCode,
  findRufeSnowLocation,
  getClientCredentialsToken,
  refreshAccessToken,
  searchKrogerLocations,
  searchPickupProducts,
  type KrogerCandidate,
} from './kroger.ts';
import { pickBestKrogerProducts } from './picker.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_HOUSEHOLD_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41';
const DEFAULT_ANON_KEY = 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT';
const WEEKLY_BUDGET = 125;

function getSharedSecret(): string {
  return Deno.env.get('KROGER_SYNC_SECRET') || Deno.env.get('HEARTH_INBOX_WEBHOOK_SECRET') || '';
}

function getStateSecret(): string {
  return getSharedSecret() || Deno.env.get('KROGER_CLIENT_SECRET') || '';
}

function resolveAllowedOrigin(req: Request): string {
  const origin = req.headers.get('origin') ?? '';
  if (!origin) return 'https://hilltophearth.netlify.app';
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const extraOrigins = [Deno.env.get('APP_URL'), Deno.env.get('HEARTH_APP_URL')]
      .filter(Boolean)
      .map((u) => {
        try {
          return new URL(String(u)).origin;
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (
      extraOrigins.includes(parsed.origin) ||
      host === 'hilltophearth.netlify.app' ||
      host.endsWith('--hilltophearth.netlify.app') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return origin;
    }
  } catch {
    // ignore malformed origin
  }
  return 'https://hilltophearth.netlify.app';
}

function corsHeaders(req: Request): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(req: Request, status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(req),
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

function extractBearer(req: Request): string {
  return (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

function isSharedSecretAuthorized(req: Request, queryToken?: string | null): boolean {
  const secret = getSharedSecret();
  if (!secret) return false;
  const token = extractBearer(req) || (queryToken ?? '').trim();
  return Boolean(token && timingSafeEqual(token, secret));
}

async function verifyMemberHousehold(
  supabaseUrl: string,
  anonKey: string,
  userJwt: string,
  householdId: string
): Promise<{ id: string; assistant_name?: string | null } | null> {
  if (!userJwt || !UUID_RE.test(householdId)) return null;
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${userJwt}` } },
  });
  const { data, error } = await userClient
    .from('households')
    .select('id, assistant_name')
    .eq('id', householdId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

function toBase64Url(input: string): string {
  return btoa(unescape(encodeURIComponent(input)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  return decodeURIComponent(escape(atob(padded)));
}

async function hmacHex(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface OAuthStatePayload {
  householdId: string;
  locationId?: string;
  locationName?: string;
  ts: number;
}

async function signStatePayload(
  data: Omit<OAuthStatePayload, 'ts'>,
  secret: string
): Promise<string> {
  const encoded = toBase64Url(
    JSON.stringify({
      householdId: data.householdId,
      locationId: data.locationId || undefined,
      locationName: data.locationName ? data.locationName.slice(0, 120) : undefined,
      ts: Date.now(),
    })
  );
  const sig = await hmacHex(`v2.${encoded}`, secret);
  return `v2.${encoded}.${sig}`;
}

async function verifyState(state: string, secret: string): Promise<OAuthStatePayload | null> {
  if (!secret || !state) return null;
  const parts = state.split('.');
  if (parts.length === 3 && parts[0] === 'v2') {
    const [, encoded, sig] = parts;
    const expectedSig = await hmacHex(`v2.${encoded}`, secret);
    if (!timingSafeEqual(sig, expectedSig)) return null;
    try {
      const parsed = JSON.parse(fromBase64Url(encoded)) as Partial<OAuthStatePayload>;
      if (!parsed.householdId || !UUID_RE.test(parsed.householdId)) return null;
      const ts = Number(parsed.ts);
      if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 15 * 60_000) return null;
      return {
        householdId: parsed.householdId,
        locationId: typeof parsed.locationId === 'string' ? parsed.locationId.trim().slice(0, 32) : undefined,
        locationName: typeof parsed.locationName === 'string' ? parsed.locationName.trim().slice(0, 120) : undefined,
        ts,
      };
    } catch {
      return null;
    }
  }

  // Legacy format: `${householdId}.${ts}.${sig}`
  if (parts.length !== 3) return null;
  const [householdId, tsStr, sig] = parts;
  if (!UUID_RE.test(householdId)) return null;
  const ts = Number(tsStr);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 15 * 60_000) return null;
  const expectedSig = await hmacHex(`${householdId}.${tsStr}`, secret);
  return timingSafeEqual(sig, expectedSig) ? { householdId, ts } : null;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function htmlPage(title: string, body: string, status = 200, notifySuccess = false): Response {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body);
  const closeScript = notifySuccess
    ? `<script>try{if(window.opener){window.opener.postMessage({type:'HEARTH_KROGER_CONNECTED'},'*');setTimeout(function(){window.close();},600);}}catch(e){}</script>`
    : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:460px;margin:48px auto;padding:24px;background:#faf7f2;color:#222;line-height:1.5}h1{font-size:1.35rem;margin-bottom:8px}p{color:#444}</style></head><body><h1>${safeTitle}</h1><p>${safeBody}</p>${closeScript}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function runHouseholdSync({
  supabase,
  householdId,
  krogerClientId,
  krogerClientSecret,
  geminiKey,
  dryRun,
  postSummary,
  testItems,
  assistantLabel,
}: {
  supabase: ReturnType<typeof createClient>;
  householdId: string;
  krogerClientId: string;
  krogerClientSecret: string;
  geminiKey: string;
  dryRun: boolean;
  postSummary: boolean;
  testItems?: string[];
  assistantLabel?: string;
}) {
  const { data: conn, error: connErr } = await supabase
    .from('kroger_connections')
    .select('household_id, location_id, location_name, refresh_token, access_token, access_token_expires_at')
    .eq('household_id', householdId)
    .maybeSingle();

  if (connErr) throw new Error(connErr.message);

  let customerAccessToken = '';
  let locationId = conn?.location_id || '';
  let locationName = conn?.location_name || '';

  const catalogToken = await getClientCredentialsToken(krogerClientId, krogerClientSecret);
  if (!locationId) {
    const loc = await findRufeSnowLocation(catalogToken, '76248', 'rufe snow');
    locationId = loc.locationId;
    locationName = loc.name;
  }

  if (!dryRun) {
    if (!conn) {
      return {
        status: 400,
        body: { ok: false, code: 'not_connected', error: 'Kroger is not linked for this household yet.' },
      };
    }
    const expiresMs = conn.access_token_expires_at ? Date.parse(conn.access_token_expires_at) : 0;
    if (conn.access_token && expiresMs > Date.now() + 60_000) {
      customerAccessToken = conn.access_token;
    } else {
      const refreshed = await refreshAccessToken(krogerClientId, krogerClientSecret, conn.refresh_token);
      customerAccessToken = refreshed.access_token;
      const newExpires = new Date(Date.now() + Math.max(60, refreshed.expires_in - 60) * 1000).toISOString();
      await supabase
        .from('kroger_connections')
        .update({
          access_token: refreshed.access_token,
          refresh_token: refreshed.refresh_token || conn.refresh_token,
          access_token_expires_at: newExpires,
          updated_at: new Date().toISOString(),
        })
        .eq('household_id', householdId);
    }
  }

  let pendingItems: Array<{ id: string; name: string }> = [];
  if (dryRun && Array.isArray(testItems) && testItems.length > 0) {
    pendingItems = testItems.map((name, idx) => ({ id: `test-${idx + 1}`, name }));
  } else {
    const [itemsRes, syncedRes] = await Promise.all([
      supabase
        .from('grocery_items')
        .select('id, name')
        .eq('household_id', householdId)
        .eq('done', false)
        .order('created_at', { ascending: true }),
      supabase
        .from('kroger_synced_items')
        .select('grocery_item_id')
        .eq('household_id', householdId),
    ]);
    if (itemsRes.error) throw new Error(itemsRes.error.message);
    if (syncedRes.error) throw new Error(syncedRes.error.message);
    const syncedSet = new Set((syncedRes.data ?? []).map((r) => r.grocery_item_id));
    pendingItems = (itemsRes.data ?? []).filter((it) => !syncedSet.has(it.id));
  }

  if (pendingItems.length === 0) {
    return {
      status: 200,
      body: { ok: true, synced: 0, skipped: 0, location: locationName, message: 'All open grocery items are already in your Kroger cart.' },
    };
  }

  const itemsWithCandidates: Array<{
    grocery_item_id: string;
    requested_name: string;
    candidates: KrogerCandidate[];
  }> = [];
  for (let i = 0; i < pendingItems.length; i += 5) {
    const batch = pendingItems.slice(i, i + 5);
    const results = await Promise.all(
      batch.map(async (it) => ({
        grocery_item_id: it.id,
        requested_name: it.name,
        candidates: await searchPickupProducts(catalogToken, locationId, it.name, 8),
      }))
    );
    itemsWithCandidates.push(...results);
  }

  let resolvedAssistantLabel = assistantLabel || '';
  let householdName = 'Hearth family';
  let assistantMemory = '';
  const hhRes = await supabase
    .from('households')
    .select('name, assistant_name, assistant_memory')
    .eq('id', householdId)
    .maybeSingle();
  if (hhRes.data) {
    householdName = hhRes.data.name || householdName;
    resolvedAssistantLabel = resolvedAssistantLabel || hhRes.data.assistant_name || '';
    assistantMemory = hhRes.data.assistant_memory || '';
  } else {
    const hhFallback = await supabase
      .from('households')
      .select('name, assistant_name')
      .eq('id', householdId)
      .maybeSingle();
    householdName = hhFallback.data?.name || householdName;
    resolvedAssistantLabel = resolvedAssistantLabel || hhFallback.data?.assistant_name || '';
  }

  let foodProfilesSummary = '';
  if (householdId !== DEFAULT_HOUSEHOLD_ID) {
    const peopleRes = await supabase
      .from('people')
      .select('name, food_profile')
      .eq('household_id', householdId)
      .order('sort_order', { ascending: true });
    if (!peopleRes.error && peopleRes.data) {
      foodProfilesSummary = peopleRes.data
        .map((p: { name: string; food_profile?: Record<string, unknown> | null }) => {
          const fp = p.food_profile;
          if (!fp || typeof fp !== 'object') return '';
          const bits: string[] = [];
          const allergies = Array.isArray(fp.allergies) ? fp.allergies.filter((a) => String(a).toLowerCase() !== 'none') : [];
          if (allergies.length) bits.push(`HARD NOS: ${allergies.join(', ')}`);
          if (Array.isArray(fp.dietStyle) && fp.dietStyle.length) bits.push(`Diet: ${fp.dietStyle.join(', ')}`);
          if (Array.isArray(fp.dislikes) && fp.dislikes.length) bits.push(`Dislikes: ${fp.dislikes.join(', ')}`);
          if (Array.isArray(fp.loves) && fp.loves.length) bits.push(`Loves: ${fp.loves.join(', ')}`);
          if (typeof fp.pullNote === 'string' && fp.pullNote.trim()) bits.push(`Notes: ${fp.pullNote.trim()}`);
          return bits.length ? `- ${p.name}: ${bits.join(' | ')}` : '';
        })
        .filter(Boolean)
        .join('\n');
    }
  }

  const choices = await pickBestKrogerProducts(geminiKey, itemsWithCandidates, {
    householdId,
    householdName,
    locationName,
    assistantMemory,
    foodProfilesSummary,
  });
  const candidateLookup = new Map<string, KrogerCandidate>();
  for (const row of itemsWithCandidates) {
    for (const c of row.candidates) candidateLookup.set(`${row.grocery_item_id}:${c.upc}`, c);
  }

  const matched: Array<{
    grocery_item_id: string;
    requested_name: string;
    upc: string;
    matched_name: string;
    quantity: number;
    unit_price: number | null;
  }> = [];
  const unmatched: Array<{ requested_name: string; reason: string }> = [];

  for (const c of choices) {
    if (c.matched && c.upc) {
      const cand = candidateLookup.get(`${c.grocery_item_id}:${c.upc}`);
      if (cand) {
        matched.push({
          grocery_item_id: c.grocery_item_id,
          requested_name: c.requested_name,
          upc: cand.upc,
          matched_name: [cand.description, cand.size].filter(Boolean).join(' · '),
          quantity: c.quantity,
          unit_price: cand.promoPrice ?? cand.regularPrice,
        });
        continue;
      }
    }
    unmatched.push({
      requested_name: c.requested_name,
      reason: c.reason || 'No in-stock pickup match found',
    });
  }

  if (dryRun) {
    return {
      status: 200,
      body: { ok: true, dry_run: true, location: locationName, matched, unmatched },
    };
  }

  if (matched.length > 0) {
    await addItemsToKrogerCart(
      customerAccessToken,
      matched.map((m) => ({ upc: m.upc, quantity: m.quantity }))
    );

    const { error: trackErr } = await supabase.from('kroger_synced_items').upsert(
      matched.map((m) => ({
        household_id: householdId,
        grocery_item_id: m.grocery_item_id,
        upc: m.upc,
        matched_name: m.matched_name,
        quantity: m.quantity,
        unit_price: m.unit_price,
      })),
      { onConflict: 'household_id,grocery_item_id' }
    );
    if (trackErr) console.error('[hearth-kroger] failed to record synced items:', trackErr.message);
  }

  const { data: allSynced } = await supabase
    .from('kroger_synced_items')
    .select('quantity, unit_price')
    .eq('household_id', householdId);
  const estTotal = (allSynced ?? []).reduce(
    (sum, r) => sum + Number(r.quantity || 1) * Number(r.unit_price || 0),
    0
  );

  if (postSummary && (matched.length > 0 || unmatched.length > 0)) {
    const storeShort = locationName || 'Kroger';
    const lines: string[] = [];
    if (matched.length > 0) {
      lines.push(`Added ${matched.length} item${matched.length === 1 ? '' : 's'} to the ${storeShort} pickup cart 🛒:`);
      for (const m of matched) {
        const priceStr = m.unit_price != null ? ` ($${(m.unit_price * m.quantity).toFixed(2)})` : '';
        lines.push(`- ${m.quantity > 1 ? `${m.quantity}× ` : ''}${m.matched_name}${priceStr}`);
      }
    }
    if (unmatched.length > 0) {
      lines.push('Needs a quick look (not added):');
      for (const u of unmatched) {
        lines.push(`- ${u.requested_name} — ${u.reason}`);
      }
    }
    if (estTotal > 0) {
      const budgetNote =
        householdId === DEFAULT_HOUSEHOLD_ID
          ? estTotal > WEEKLY_BUDGET
            ? ` ⚠️ over the $${WEEKLY_BUDGET} budget`
            : ` (budget $${WEEKLY_BUDGET})`
          : '';
      lines.push(`Est. synced cart total: ~$${estTotal.toFixed(2)}${budgetNote}.`);
    }

    const sender = resolvedAssistantLabel || 'House Pip';

    await supabase.from('messages').insert({
      household_id: householdId,
      author_kind: 'assistant',
      person_id: null,
      author_label: sender,
      body: lines.join('\n').slice(0, 2000),
      status: 'handled',
      addressee: 'house_pip',
    });
  }

  return {
    status: 200,
    body: {
      ok: true,
      synced: matched.length,
      skipped: unmatched.length,
      est_total: Number(estTotal.toFixed(2)),
      location: locationName,
      matched,
      unmatched,
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const url = new URL(req.url);
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || DEFAULT_ANON_KEY;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const krogerClientId = Deno.env.get('KROGER_CLIENT_ID') || '';
  const krogerClientSecret = Deno.env.get('KROGER_CLIENT_SECRET') || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';

  const redirectUri = `${supabaseUrl}/functions/v1/hearth-kroger?action=callback`;
  const supabase = createClient(supabaseUrl, serviceKey);

  // 1) Legacy GET OAuth start: GET ?action=connect&household_id=...&token=...
  if (req.method === 'GET' && url.searchParams.get('action') === 'connect') {
    if (!isSharedSecretAuthorized(req, url.searchParams.get('token'))) {
      return htmlPage('Unauthorized', 'Missing or invalid token.', 401);
    }
    if (!krogerClientId || !krogerClientSecret) {
      return htmlPage('Not Configured', 'Set KROGER_CLIENT_ID and KROGER_CLIENT_SECRET in Supabase Secrets first.', 500);
    }
    const householdId = url.searchParams.get('household_id') || DEFAULT_HOUSEHOLD_ID;
    if (!UUID_RE.test(householdId)) {
      return htmlPage('Invalid Household', 'Valid household_id is required.', 400);
    }
    const state = await signStatePayload(
      {
        householdId,
        locationId: url.searchParams.get('location_id') || undefined,
        locationName: url.searchParams.get('location_name') || undefined,
      },
      getStateSecret()
    );
    const authorizeUrl = buildAuthorizeUrl(krogerClientId, redirectUri, state);
    return new Response(null, {
      status: 302,
      headers: {
        Location: authorizeUrl,
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store',
      },
    });
  }

  // 2) OAuth callback: GET ?action=callback&code=...&state=...
  if (req.method === 'GET' && url.searchParams.get('action') === 'callback') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const oauthErr = url.searchParams.get('error');
    if (oauthErr) {
      return htmlPage('Kroger Sign-In Cancelled', `Kroger returned: ${oauthErr}`, 400);
    }
    if (!code || !state) {
      return htmlPage('Invalid Callback', 'Missing OAuth code or state.', 400);
    }
    const stateData = await verifyState(state, getStateSecret());
    if (!stateData) {
      return htmlPage('Expired Link', 'That sign-in link expired or is invalid. Return to Hearth and tap Connect Kroger again.', 400);
    }
    try {
      const tokens = await exchangeAuthCode(krogerClientId, krogerClientSecret, redirectUri, code);
      if (!tokens.refresh_token) {
        throw new Error('Kroger did not return a refresh_token');
      }
      let locationId = stateData.locationId || '';
      let locationName = stateData.locationName || '';
      if (!locationId) {
        const catalogToken = await getClientCredentialsToken(krogerClientId, krogerClientSecret);
        const loc = await findRufeSnowLocation(catalogToken, '76248', 'rufe snow');
        locationId = loc.locationId;
        locationName = loc.name;
      }
      const expiresAt = new Date(Date.now() + Math.max(60, tokens.expires_in - 60) * 1000).toISOString();

      const { error } = await supabase.from('kroger_connections').upsert(
        {
          household_id: stateData.householdId,
          location_id: locationId,
          location_name: locationName,
          refresh_token: tokens.refresh_token,
          access_token: tokens.access_token,
          access_token_expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'household_id' }
      );
      if (error) throw new Error(error.message);

      return htmlPage(
        'Kroger Connected! 🛒',
        `Hearth is now linked to ${locationName || 'your Kroger store'} for Pickup cart sync. You can close this window and return to Hearth.`,
        200,
        true
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[hearth-kroger] callback error:', msg);
      return htmlPage('Connection Failed', 'Could not complete Kroger sign-in. Please try again.', 500);
    }
  }

  // 3) Authenticated POST actions (user JWT or cron shared secret)
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { ok: false, error: 'Method Not Allowed' });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    household_id?: string;
    zip_code?: string;
    location_id?: string;
    location_name?: string;
    dry_run?: boolean;
    post_summary?: boolean;
    test_items?: string[];
  };

  const action = String(body.action ?? 'sync').trim().toLowerCase();
  const isCron = isSharedSecretAuthorized(req);

  // Cron-only multi-household sync: POST { action: 'sync_all' }
  if (action === 'sync_all') {
    if (!isCron) {
      return jsonResponse(req, 401, { ok: false, error: 'Unauthorized' });
    }
    if (!krogerClientId || !krogerClientSecret) {
      return jsonResponse(req, 503, { ok: false, code: 'missing_kroger_keys', error: 'Kroger credentials not configured on server.' });
    }
    const { data: rows, error } = await supabase.from('kroger_connections').select('household_id');
    if (error) return jsonResponse(req, 500, { ok: false, error: error.message });
    const results = [];
    for (const row of rows ?? []) {
      try {
        const res = await runHouseholdSync({
          supabase,
          householdId: row.household_id,
          krogerClientId,
          krogerClientSecret,
          geminiKey,
          dryRun: Boolean(body.dry_run),
          postSummary: body.post_summary !== false,
        });
        results.push({ household_id: row.household_id, ...res.body });
      } catch (err) {
        results.push({
          household_id: row.household_id,
          ok: false,
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }
    return jsonResponse(req, 200, { ok: true, count: results.length, results });
  }

  const householdId = String(body.household_id || (isCron ? DEFAULT_HOUSEHOLD_ID : '')).trim();
  if (!UUID_RE.test(householdId)) {
    return jsonResponse(req, 400, { ok: false, error: 'Valid household_id is required.' });
  }

  let assistantLabel: string | undefined;
  if (!isCron) {
    const member = await verifyMemberHousehold(supabaseUrl, anonKey, extractBearer(req), householdId);
    if (!member) {
      return jsonResponse(req, 403, { ok: false, error: 'Sign in as a member of this household to manage Kroger sync.' });
    }
    assistantLabel = member.assistant_name || undefined;
  }

  // Action: status (never returns OAuth tokens)
  if (action === 'status') {
    const [connRes, countRes] = await Promise.all([
      supabase
        .from('kroger_connections')
        .select('location_id, location_name, connected_at, updated_at')
        .eq('household_id', householdId)
        .maybeSingle(),
      supabase
        .from('kroger_synced_items')
        .select('id', { count: 'exact', head: true })
        .eq('household_id', householdId),
    ]);
    if (connRes.error) {
      return jsonResponse(req, 500, { ok: false, error: 'Could not check Kroger connection.' });
    }
    return jsonResponse(req, 200, {
      ok: true,
      configured: Boolean(krogerClientId && krogerClientSecret),
      connected: Boolean(connRes.data),
      locationId: connRes.data?.location_id ?? null,
      locationName: connRes.data?.location_name ?? null,
      connectedAt: connRes.data?.connected_at ?? null,
      syncedCount: countRes.count ?? 0,
    });
  }

  // Action: disconnect
  if (action === 'disconnect') {
    await Promise.all([
      supabase.from('kroger_synced_items').delete().eq('household_id', householdId),
      supabase.from('kroger_connections').delete().eq('household_id', householdId),
    ]);
    return jsonResponse(req, 200, { ok: true, connected: false });
  }

  if (!krogerClientId || !krogerClientSecret) {
    return jsonResponse(req, 503, {
      ok: false,
      code: 'missing_kroger_keys',
      error: 'Kroger API credentials are not configured in Supabase Secrets yet.',
    });
  }

  // Action: locations (search stores near ZIP)
  if (action === 'locations') {
    try {
      const catalogToken = await getClientCredentialsToken(krogerClientId, krogerClientSecret);
      const locations = await searchKrogerLocations(catalogToken, String(body.zip_code ?? ''), 10);
      return jsonResponse(req, 200, { ok: true, locations });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not search Kroger stores.';
      return jsonResponse(req, 400, { ok: false, error: msg });
    }
  }

  // Action: connect_url (returns Kroger OAuth URL directly for popup / browser launch)
  if (action === 'connect_url') {
    const locationId = String(body.location_id ?? '').trim().slice(0, 32);
    const locationName = String(body.location_name ?? '').trim().slice(0, 120);
    if (!locationId) {
      return jsonResponse(req, 400, { ok: false, error: 'Pick your local store first.' });
    }
    const secret = getStateSecret();
    if (!secret) {
      return jsonResponse(req, 500, { ok: false, error: 'OAuth state secret not configured.' });
    }
    const state = await signStatePayload({ householdId, locationId, locationName }, secret);
    const authorizeUrl = buildAuthorizeUrl(krogerClientId, redirectUri, state);
    return jsonResponse(req, 200, { ok: true, url: authorizeUrl });
  }

  // Default action: sync
  try {
    const res = await runHouseholdSync({
      supabase,
      householdId,
      krogerClientId,
      krogerClientSecret,
      geminiKey,
      dryRun: Boolean(body.dry_run),
      postSummary: body.post_summary !== false,
      testItems: body.test_items,
      assistantLabel,
    });
    return jsonResponse(req, res.status, res.body);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[hearth-kroger] sync error:', msg);
    return jsonResponse(req, 500, { ok: false, error: 'Could not sync items to your Kroger cart right now.' });
  }
});
