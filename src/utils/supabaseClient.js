import { createClient } from '@supabase/supabase-js';
import { parseAuthRedirect } from './authFlow.js';

/**
 * V47.1 — Client Supabase condiviso (singleton di modulo).
 * Le credenziali provengono esclusivamente dalle variabili d'ambiente
 * (`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` in `.env.local` o Vercel).
 * Se mancanti, l'app non lancia all'importazione e consente l'uso in Modalità Ospite.
 */
const env = import.meta.env || {};
const SUPABASE_URL = String(env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = String(env.VITE_SUPABASE_ANON_KEY || '').trim();

export const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

if (!SUPABASE_CONFIGURED && typeof console !== 'undefined') {
  console.error(
    '[ArachnoForge] Variabili VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY mancanti. ' +
      'Copia .env.example in .env.local (locale) e impostale nelle Environment Variables di Vercel.'
  );
}

/**
 * V41 — Ritorno da un link inviato per email da Supabase (recupero della
 * password, conferma dell'account).
 */
export const AUTH_REDIRECT =
  typeof window !== 'undefined' ? parseAuthRedirect(window.location.hash, window.location.search) : { recovery: false, error: null };

export const supabase = createClient(
  SUPABASE_URL || 'https://unconfigured.supabase.invalid',
  SUPABASE_ANON_KEY || 'unconfigured-anon-key',
  {
    auth: {
      persistSession: SUPABASE_CONFIGURED,
      autoRefreshToken: SUPABASE_CONFIGURED,
      detectSessionInUrl: SUPABASE_CONFIGURED
    }
  }
);

/** Nome della tabella Cloud State (Pillar 3 — JSONB Strategy). */
export const USER_DATA_TABLE = 'user_data';

export default supabase;
