// =====================================================================
// ArachnoForge — supabase/functions/google-calendar-bridge/index.ts
// Edge Function dedicata per la sincronizzazione bidirezionale con
// Google Calendar tramite Google Apps Script Web App.
//
// Deploy:  supabase functions deploy google-calendar-bridge
// Secrets:
//   supabase secrets set GCAL_APPS_SCRIPT_URL=https://script.google.com/macros/s/.../exec
//   supabase secrets set GCAL_SHARED_SECRET=<stesso-segreto-su-apps-script>
//   (Riutilizza KAREN_ALLOWED_EMAILS / KAREN_ALLOWED_USER_IDS / ALLOWED_ORIGINS
//    oppure GCAL_ALLOWED_EMAILS / GCAL_ALLOWED_USER_IDS dedicati)
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import {
  parseAllowList,
  isUserAllowed,
  validateBridgeRequest,
  sanitizeBridgeResponse
} from './_logic.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const GCAL_APPS_SCRIPT_URL = (Deno.env.get('GCAL_APPS_SCRIPT_URL') ?? '').trim();
const GCAL_SHARED_SECRET = (Deno.env.get('GCAL_SHARED_SECRET') ?? '').trim();

const ALLOWED_USER_IDS = parseAllowList(Deno.env.get('GCAL_ALLOWED_USER_IDS') ?? Deno.env.get('KAREN_ALLOWED_USER_IDS'));
const ALLOWED_EMAILS = parseAllowList(Deno.env.get('GCAL_ALLOWED_EMAILS') ?? Deno.env.get('KAREN_ALLOWED_EMAILS'));
const ALLOW_ALL =
  (Deno.env.get('GCAL_ALLOW_ALL') ?? Deno.env.get('KAREN_ALLOW_ALL') ?? '').trim().toLowerCase() === 'true';

const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const BRIDGE_TIMEOUT_MS = 25_000;

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.length === 0 ? '*' : ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin'
  };
}

function jsonResponse(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Metodo non consentito.' }, 405);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse(req, { error: 'Sessione non valida: effettua il login.' }, 401);
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return jsonResponse(req, { error: 'Configurazione Supabase mancante sulla Edge Function.' }, 500);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } }
  });

  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return jsonResponse(req, { error: 'Sessione non valida o scaduta.' }, 401);
  }

  if (!isUserAllowed(user, ALLOWED_USER_IDS, ALLOWED_EMAILS, ALLOW_ALL)) {
    return jsonResponse(req, { error: 'Account non autorizzato per il bridge Google Calendar.' }, 403);
  }

  if (!GCAL_APPS_SCRIPT_URL || !GCAL_SHARED_SECRET) {
    return jsonResponse(
      req,
      {
        code: 'bridge_not_configured',
        error:
          'Bridge Google Calendar non ancora configurato su Supabase: imposta i secret GCAL_APPS_SCRIPT_URL e GCAL_SHARED_SECRET (vedi guida in Impostazioni).'
      },
      503
    );
  }

  const body = await req.json().catch(() => null);
  const serverToday = new Date().toISOString().slice(0, 10);
  const validated = validateBridgeRequest(body, serverToday);
  if (!validated.ok) {
    return jsonResponse(req, { error: validated.error }, 400);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BRIDGE_TIMEOUT_MS);

  try {
    const res = await fetch(GCAL_APPS_SCRIPT_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...validated.data,
        secret: GCAL_SHARED_SECRET
      }),
      signal: controller.signal
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      console.error('google-calendar-bridge: risposta non JSON da Apps Script', { status: res.status, len: text.length });
      return jsonResponse(
        req,
        {
          error:
            'Apps Script ha risposto in formato non JSON (verifica che la distribuzione Web App sia impostata su "Chiunque" e che l\'URL termini in /exec).'
        },
        502
      );
    }

    const clean = sanitizeBridgeResponse(parsed);
    if (!clean.ok) {
      const status = clean.error === 'unauthorized' ? 502 : 400;
      const msg =
        clean.error === 'unauthorized'
          ? 'Segreto condiviso rifiutato da Apps Script: controlla che GCAL_SHARED_SECRET coincida con AF_SHARED_SECRET.'
          : clean.error || 'Errore Apps Script.';
      return jsonResponse(req, { error: msg }, status);
    }

    return jsonResponse(req, clean, 200);
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    console.error('google-calendar-bridge: errore fetch Apps Script', { aborted });
    return jsonResponse(
      req,
      {
        error: aborted
          ? 'Timeout di connessione verso Google Apps Script (>25s). Riprova tra qualche secondo.'
          : 'Impossibile raggiungere Google Apps Script.'
      },
      aborted ? 504 : 502
    );
  } finally {
    clearTimeout(timer);
  }
});
