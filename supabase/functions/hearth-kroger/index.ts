import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from '@supabase/supabase-js';
import {
  addItemsToKrogerCart,
  buildAuthorizeUrl,
  exchangeAuthCode,
  findRufeSnowLocation,
  getClientCredentialsToken,
  refreshAccessToken,
  searchPickupProducts,
  type KrogerCandidate,
} from './kroger.ts';
import { pickBestKrogerProducts } from './picker.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_HOUSEHOLD_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41';
const WEEKLY_BUDGET = 125;

function getSharedSecret(): string {
  return Deno.env.get('KROGER_SYNC_SECRET') || Deno.env.get('HEARTH_INBOX_WEBHOOK_SECRET') || '';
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

function isAuthorized(req: Request, queryToken?: string | null): boolean {
  const secret = getSharedSecret();
  if (!secret) return false;
  const headerToken = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const token = headerToken || (queryToken ?? '').trim();
  return Boolean(token && timingSafeEqual(token, secret));
}

async function signState(householdId: string, secret: string): Promise<string> {
  const payload = `${householdId}.${Date.now()}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const sig = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${payload}.${sig}`;
}

async function verifyState(state: string, secret: string): Promise<string | null> {
  const parts = state.split('.');
  if (parts.length !== 3) return null;
  const [householdId, tsStr, sig] = parts;
  if (!UUID_RE.test(householdId)) return null;
  const ts = Number(tsStr);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 15 * 60_000) return null;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${householdId}.${tsStr}`));
  const expectedSig = Array.from(new Uint8Array(expectedBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return timingSafeEqual(sig, expectedSig) ? householdId : null;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function htmlPage(title: string, body: string, status = 200): Response {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:460px;margin:48px auto;padding:24px;background:#faf7f2;color:#222;line-height:1.5}h1{font-size:1.35rem;margin-bottom:8px}p{color:#444}</style></head><body><h1>${safeTitle}</h1><p>${safeBody}</p></body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const krogerClientId = Deno.env.get('KROGER_CLIENT_ID') || '';
  const krogerClientSecret = Deno.env.get('KROGER_CLIENT_SECRET') || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';

  const redirectUri = `${supabaseUrl}/functions/v1/hearth-kroger?action=callback`;
  const supabase = createClient(supabaseUrl, serviceKey);

  // 1) OAuth start: GET ?action=connect&household_id=...&token=...
  if (req.method === 'GET' && url.searchParams.get('action') === 'connect') {
    if (!isAuthorized(req, url.searchParams.get('token'))) {
      return htmlPage('Unauthorized', 'Missing or invalid token.', 401);
    }
    if (!krogerClientId || !krogerClientSecret) {
      return htmlPage('Not Configured', 'Set KROGER_CLIENT_ID and KROGER_CLIENT_SECRET in Supabase Secrets first.', 500);
    }
    const householdId = url.searchParams.get('household_id') || DEFAULT_HOUSEHOLD_ID;
    if (!UUID_RE.test(householdId)) {
      return htmlPage('Invalid Household', 'Valid household_id is required.', 400);
    }
    const state = await signState(householdId, getSharedSecret());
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
    const householdId = await verifyState(state, getSharedSecret());
    if (!householdId) {
      return htmlPage('Expired Link', 'That sign-in link expired or is invalid. Ask Antigravity for a fresh link.', 400);
    }
    try {
      const tokens = await exchangeAuthCode(krogerClientId, krogerClientSecret, redirectUri, code);
      if (!tokens.refresh_token) {
        throw new Error('Kroger did not return a refresh_token');
      }
      const catalogToken = await getClientCredentialsToken(krogerClientId, krogerClientSecret);
      const loc = await findRufeSnowLocation(catalogToken, '76248', 'rufe snow');
      const expiresAt = new Date(Date.now() + Math.max(60, tokens.expires_in - 60) * 1000).toISOString();

      const { error } = await supabase.from('kroger_connections').upsert(
        {
          household_id: householdId,
          location_id: loc.locationId,
          location_name: loc.name,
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
        `Hearth is now linked to ${loc.name} for Pickup cart sync. You can close this tab.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[hearth-kroger] callback error:', msg);
      return htmlPage('Connection Failed', 'Could not complete Kroger sign-in. Please try again.', 500);
    }
  }

  // 3) Cart sync: POST /functions/v1/hearth-kroger
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!isAuthorized(req)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!krogerClientId || !krogerClientSecret) {
    return new Response(JSON.stringify({ error: 'KROGER_CLIENT_ID / KROGER_CLIENT_SECRET not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = (await req.json().catch(() => ({}))) as {
    household_id?: string;
    dry_run?: boolean;
    post_summary?: boolean;
    test_items?: string[];
  };
  const householdId = body.household_id || DEFAULT_HOUSEHOLD_ID;
  const dryRun = Boolean(body.dry_run);
  const postSummary = body.post_summary !== false;

  if (!UUID_RE.test(householdId)) {
    return new Response(JSON.stringify({ error: 'Invalid household_id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    // Load Kroger connection (optional in dry_run if test_items provided)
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
        return new Response(
          JSON.stringify({ error: 'Kroger not connected yet. Open the connect link first.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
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

    // Load unsynced open grocery items (or test_items in dry_run)
    let pendingItems: Array<{ id: string; name: string }> = [];
    if (dryRun && Array.isArray(body.test_items) && body.test_items.length > 0) {
      pendingItems = body.test_items.map((name, idx) => ({ id: `test-${idx + 1}`, name }));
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
      return new Response(
        JSON.stringify({ synced: 0, skipped: 0, location: locationName, message: 'No new grocery items' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Search Kroger pickup catalog in parallel (batches of 5 to stay polite on rate limits)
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

    const choices = await pickBestKrogerProducts(geminiKey, itemsWithCandidates);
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
      return new Response(
        JSON.stringify({ dry_run: true, location: locationName, matched, unmatched }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Add matched items to Alexa's Kroger pickup cart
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

    // Estimate running synced cart total for budget awareness
    const { data: allSynced } = await supabase
      .from('kroger_synced_items')
      .select('quantity, unit_price')
      .eq('household_id', householdId);
    const estTotal = (allSynced ?? []).reduce(
      (sum, r) => sum + Number(r.quantity || 1) * Number(r.unit_price || 0),
      0
    );

    if (postSummary && (matched.length > 0 || unmatched.length > 0)) {
      const lines: string[] = [];
      if (matched.length > 0) {
        lines.push(`Added ${matched.length} item${matched.length === 1 ? '' : 's'} to the Kroger Rufe Snow pickup cart 🛒:`);
        for (const m of matched) {
          const priceStr = m.unit_price != null ? ` ($${(m.unit_price * m.quantity).toFixed(2)})` : '';
          lines.push(`- ${m.quantity > 1 ? `${m.quantity}× ` : ''}${m.matched_name}${priceStr}`);
        }
      }
      if (unmatched.length > 0) {
        lines.push(`Needs a quick look (not added):`);
        for (const u of unmatched) {
          lines.push(`- ${u.requested_name} — ${u.reason}`);
        }
      }
      if (estTotal > 0) {
        const budgetNote = estTotal > WEEKLY_BUDGET ? ` ⚠️ over the $${WEEKLY_BUDGET} budget` : ` (budget $${WEEKLY_BUDGET})`;
        lines.push(`Est. synced cart total: ~$${estTotal.toFixed(2)}${budgetNote}.`);
      }

      await supabase.from('messages').insert({
        household_id: householdId,
        author_kind: 'assistant',
        person_id: null,
        author_label: 'Chef Pip',
        body: lines.join('\n').slice(0, 2000),
        status: 'handled',
        addressee: 'house_pip',
      });
    }

    return new Response(
      JSON.stringify({
        synced: matched.length,
        skipped: unmatched.length,
        est_total: Number(estTotal.toFixed(2)),
        location: locationName,
        matched,
        unmatched,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[hearth-kroger] sync error:', msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
