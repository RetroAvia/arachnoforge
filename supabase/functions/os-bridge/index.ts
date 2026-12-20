// =============================================================================
// ArachnoForge / Personal OS — supabase/functions/os-bridge/index.ts
// Bidirectional server-to-server bridge between:
//   - Supabase #1 (jmtqixgtuavpjwkurakt): ArachnoForge, RetroAvia-OS, Personal OS Hub
//   - Supabase #2 / Vitruvian Next.js API (kftrfinditotlalxawtj)
//
// Mode A (Inbound HMAC webhook from Vitruvian):
//   Headers: X-OS-Bridge-Timestamp + X-OS-Bridge-Signature (HMAC-SHA256)
// Mode B (User JWT from ArachnoForge / Personal OS Hub):
//   Header: Authorization: Bearer <user-jwt>
//   Actions: 'park_thought' | 'update_thought' | 'sync_cognitive' | 'quick_mental'
// =============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import {
  isUserAllowed,
  parseAllowList,
  sanitizeThoughtPayload,
  sanitizeVitruvianSync,
  verifyHmacRequest,
} from './_logic.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const OS_BRIDGE_SECRET = (Deno.env.get('OS_BRIDGE_SECRET') ?? '').trim();
const OS_OWNER_USER_ID = (Deno.env.get('OS_OWNER_USER_ID') ?? '').trim();
const VITRUVIAN_BRIDGE_URL = (Deno.env.get('VITRUVIAN_BRIDGE_URL') ?? '').trim().replace(/\/+$/, '');

const ALLOWED_USER_IDS = parseAllowList(Deno.env.get('KAREN_ALLOWED_USER_IDS'));
const ALLOWED_EMAILS = parseAllowList(Deno.env.get('KAREN_ALLOWED_EMAILS'));
const ALLOW_ALL = (Deno.env.get('KAREN_ALLOW_ALL') ?? '').trim().toLowerCase() === 'true';

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.length === 0 ? '*' : ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-os-bridge-timestamp, x-os-bridge-signature',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonRes(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  });
}

function todayRome(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
}

async function forwardToVitruvian(path: string, body: Record<string, unknown>): Promise<{ forwarded: boolean; status?: number }> {
  if (!VITRUVIAN_BRIDGE_URL || !OS_BRIDGE_SECRET) return { forwarded: false };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4500);
  try {
    const res = await fetch(`${VITRUVIAN_BRIDGE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OS_BRIDGE_SECRET}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return { forwarded: res.ok, status: res.status };
  } catch {
    return { forwarded: false };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return jsonRes(req, { error: 'Metodo non consentito' }, 405);
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return jsonRes(req, { error: 'Configurazione Supabase mancante' }, 500);
  }

  const rawText = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText);
  } catch {
    return jsonRes(req, { error: 'JSON non valido' }, 400);
  }

  const sig = req.headers.get('X-OS-Bridge-Signature') ?? '';
  const ts = req.headers.get('X-OS-Bridge-Timestamp') ?? '';

  // ---------------------------------------------------------------------------
  // MODE A: Signed server-to-server webhook from Vitruvian
  // ---------------------------------------------------------------------------
  if (sig && ts) {
    if (!OS_BRIDGE_SECRET || !SUPABASE_SERVICE_ROLE_KEY) {
      return jsonRes(req, { error: 'OS_BRIDGE_SECRET non configurato' }, 503);
    }
    const valid = await verifyHmacRequest({ bodyText: rawText, timestamp: ts, signature: sig, secret: OS_BRIDGE_SECRET });
    if (!valid) return jsonRes(req, { error: 'Firma HMAC non valida o scaduta' }, 401);

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const userId = (typeof body.owner_user_id === 'string' && body.owner_user_id.trim()) || OS_OWNER_USER_ID;
    if (!userId) return jsonRes(req, { error: 'OS_OWNER_USER_ID mancante' }, 400);

    const event = String(body.event ?? '');
    const payload = (body.payload ?? {}) as Record<string, unknown>;

    if (event === 'vitruvian_sync' || event === 'health_ingest') {
      const mapped = sanitizeVitruvianSync(payload, todayRome());
      const bioData = { ...mapped.biometrics, user_id: userId };
      const { error: bioErr } = await admin.from('suit_biometrics').upsert(bioData, { onConflict: 'user_id,date' });
      if (bioErr) return jsonRes(req, { ok: false, error: bioErr.message }, 500);

      if (mapped.subjective) {
        await admin.from('cadet_subjective_logs').upsert({ ...mapped.subjective, user_id: userId }, { onConflict: 'user_id,date' });
      }
      await admin.from('os_cross_signals').upsert({ ...mapped.crossSignal, user_id: userId }, { onConflict: 'user_id,day' });
      return jsonRes(req, { ok: true, mode: 'inbound_sync', day: mapped.day });
    }

    if (event === 'thought_sync') {
      const t = sanitizeThoughtPayload(payload);
      if (!t) return jsonRes(req, { error: 'Pensiero non valido' }, 400);
      const { error: tErr } = await admin.from('os_thought_parking').upsert({ ...t, user_id: userId }, { onConflict: 'external_id' });
      if (tErr) return jsonRes(req, { ok: false, error: tErr.message }, 500);
      return jsonRes(req, { ok: true, mode: 'thought_sync' });
    }

    return jsonRes(req, { error: `Evento non supportato: ${event}` }, 400);
  }

  // ---------------------------------------------------------------------------
  // MODE B: Authenticated user JWT from ArachnoForge / Personal OS Hub
  // ---------------------------------------------------------------------------
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonRes(req, { error: 'Sessione non valida' }, 401);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return jsonRes(req, { error: 'Sessione scaduta' }, 401);
  if (!isUserAllowed(user, ALLOWED_USER_IDS, ALLOWED_EMAILS, ALLOW_ALL)) {
    return jsonRes(req, { error: 'Account non autorizzato' }, 403);
  }

  const action = String(body.action ?? '');
  const payload = (body.payload ?? {}) as Record<string, unknown>;

  if (action === 'park_thought') {
    const t = sanitizeThoughtPayload(payload);
    if (!t) return jsonRes(req, { error: 'Scrivi un pensiero valido' }, 400);
    const { data, error } = await supabase
      .from('os_thought_parking')
      .upsert({ ...t, user_id: user.id }, { onConflict: 'external_id' })
      .select('*')
      .single();
    if (error) return jsonRes(req, { ok: false, error: error.message }, 500);

    const vit = await forwardToVitruvian('/api/bridge/thought', {
      external_id: t.external_id,
      thought_text: t.thought_text,
      category: t.category,
      intensity_before: t.intensity,
      status: t.status,
      source_app: t.source_app,
      linked_context: t.linked_context,
    });
    return jsonRes(req, { ok: true, thought: data, vitruvian: vit });
  }

  if (action === 'update_thought') {
    const id = typeof payload.id === 'string' ? payload.id : '';
    const status = typeof payload.status === 'string' ? payload.status : 'released';
    if (!id) return jsonRes(req, { error: 'ID mancante' }, 400);
    const { data, error } = await supabase
      .from('os_thought_parking')
      .update({
        status,
        reframe_note: typeof payload.reframe_note === 'string' ? payload.reframe_note.slice(0, 600) : undefined,
        next_micro_action: typeof payload.next_micro_action === 'string' ? payload.next_micro_action.slice(0, 240) : undefined,
        intensity_after: typeof payload.intensity_after === 'number' ? Math.max(1, Math.min(5, Math.round(payload.intensity_after))) : undefined,
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) return jsonRes(req, { ok: false, error: error.message }, 500);

    const vit = data?.external_id
      ? await forwardToVitruvian('/api/bridge/thought', {
          external_id: data.external_id,
          thought_text: data.thought_text,
          category: data.category,
          balanced_reframe: data.reframe_note,
          next_micro_action: data.next_micro_action,
          intensity_after: data.intensity_after,
          status: data.status,
          source_app: data.source_app,
        })
      : { forwarded: false };
    return jsonRes(req, { ok: true, thought: data, vitruvian: vit });
  }

  if (action === 'sync_cognitive') {
    const day = typeof payload.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.day) ? payload.day : todayRome();
    const row = {
      user_id: user.id,
      day,
      study_minutes: Math.max(0, Math.min(1440, Math.round(Number(payload.study_minutes) || 0))),
      study_sessions: Math.max(0, Math.min(50, Math.round(Number(payload.study_sessions) || 0))),
      study_target_minutes: payload.study_target_minutes != null ? Math.max(0, Math.min(1440, Math.round(Number(payload.study_target_minutes) || 0))) : null,
      next_exam_label: typeof payload.next_exam_label === 'string' ? payload.next_exam_label.slice(0, 120) : null,
      next_exam_days: typeof payload.next_exam_days === 'number' ? Math.round(payload.next_exam_days) : null,
      exam_pressure_index: typeof payload.exam_pressure_index === 'number' ? Math.max(0, Math.min(100, Math.round(payload.exam_pressure_index))) : null,
      post_study_state: typeof payload.post_study_state === 'string' ? payload.post_study_state.slice(0, 60) : null,
      recovery_day_active: Boolean(payload.recovery_day_active),
    };
    const { error } = await supabase.from('os_cross_signals').upsert(row, { onConflict: 'user_id,day' });
    if (error) return jsonRes(req, { ok: false, error: error.message }, 500);

    const vit = await forwardToVitruvian('/api/bridge/ingest-cognitive', {
      ...row,
      rumination_events: Math.max(0, Math.min(200, Math.round(Number(payload.rumination_events) || 0))),
    });
    return jsonRes(req, { ok: true, day, vitruvian: vit });
  }

  if (action === 'quick_mental') {
    const day = typeof payload.log_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.log_date) ? payload.log_date : todayRome();
    const mapped = sanitizeVitruvianSync({ day, mental_log: payload }, day);
    if (!mapped.subjective) return jsonRes(req, { error: 'Dati check-in mancanti' }, 400);
    const { error } = await supabase
      .from('cadet_subjective_logs')
      .upsert({ ...mapped.subjective, user_id: user.id, source_app: String(payload.source_app ?? 'hub') }, { onConflict: 'user_id,date' });
    if (error) return jsonRes(req, { ok: false, error: error.message }, 500);

    const vit = await forwardToVitruvian('/api/bridge/mental-checkin', { ...payload, log_date: day });
    return jsonRes(req, { ok: true, day, vitruvian: vit });
  }

  return jsonRes(req, { error: `Azione non supportata: ${action}` }, 400);
});
