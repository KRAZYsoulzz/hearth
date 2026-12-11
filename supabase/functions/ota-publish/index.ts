import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from '@supabase/supabase-js';

const ALLOWED_PATH_RE = /^(version\.json|dist\.zip|tend\/version\.json|tend\/tend-bundle-[0-9]+\.[0-9]+\.[0-9]+\.zip)$/;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const secret = (req.headers.get('x-ota-secret') || '').trim();
  if (!secret || secret.length < 32) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const path = (url.searchParams.get('path') || '').trim();
  if (!ALLOWED_PATH_RE.test(path)) {
    return new Response(JSON.stringify({ error: 'Invalid OTA object path' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Server misconfigured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const keyHash = await sha256Hex(secret);
  const { data: ok, error: authErr } = await supabase.rpc('verify_ota_publish_key', { p_hash: keyHash });

  if (authErr || ok !== true) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const contentType = path.endsWith('.json') ? 'application/json' : 'application/zip';
  const body = await req.arrayBuffer();
  if (!body.byteLength) {
    return new Response(JSON.stringify({ error: 'Empty body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { error: uploadErr } = await supabase.storage
    .from('app-updates')
    .upload(path, body, { contentType, upsert: true });

  if (uploadErr) {
    return new Response(JSON.stringify({ error: uploadErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ ok: true, path, bytes: body.byteLength }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
