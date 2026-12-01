// =====================================================================
// ArachnoForge — src/services/geminiByokClient.js (V45)
// Client opzionale BYOK (Bring Your Own Key) per Gemini Free Tier.
//
// SICUREZZA: la chiave API personale risiede ESCLUSIVAMENTE nel
// `localStorage` di questo dispositivo (`BYOK_KEY_STORAGE`). Non entra
// MAI in `state`, quindi non viene mai salvata su Supabase e non finisce
// mai nei file JSON esportati.
// =====================================================================

const BYOK_KEY_STORAGE = 'arachnoforge_byok_gemini_key';
const BYOK_MODEL_STORAGE = 'arachnoforge_byok_gemini_model';

export const DEFAULT_BYOK_MODEL = 'gemini-2.5-flash';
export const FALLBACK_BYOK_MODEL = 'gemini-2.0-flash';
export const BYOK_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (consigliato)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (alternativo)' }
];

export function getGeminiByokKey() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return String(window.localStorage.getItem(BYOK_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setGeminiByokKey(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const clean = String(key || '').trim();
    if (!clean) {
      window.localStorage.removeItem(BYOK_KEY_STORAGE);
      return true;
    }
    window.localStorage.setItem(BYOK_KEY_STORAGE, clean);
    return true;
  } catch {
    return false;
  }
}

export function clearGeminiByokKey() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(BYOK_KEY_STORAGE);
  } catch {
    /* best effort */
  }
}

export function hasGeminiByokKey() {
  return getGeminiByokKey().length >= 10;
}

export function getGeminiByokModel() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_BYOK_MODEL;
    const stored = window.localStorage.getItem(BYOK_MODEL_STORAGE);
    return BYOK_MODELS.some((m) => m.id === stored) ? stored : DEFAULT_BYOK_MODEL;
  } catch {
    return DEFAULT_BYOK_MODEL;
  }
}

export function setGeminiByokModel(model) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (BYOK_MODELS.some((m) => m.id === model)) {
      window.localStorage.setItem(BYOK_MODEL_STORAGE, model);
    }
  } catch {
    /* best effort */
  }
}

function humanGeminiError(status, detail = '') {
  if (status === 400) return `Richiesta rifiutata da Gemini (400). ${detail}`.trim();
  if (status === 401 || status === 403) return 'Chiave API Gemini non valida o priva di permessi: controllala in Karen OS Settings.';
  if (status === 429) return 'Limite gratuito giornaliero/al minuto di Gemini raggiunto (429). Riprova tra poco o usa Dossier & Patch manuale.';
  if (status >= 500) return `Servizio Gemini momentaneamente non disponibile (${status}).`;
  return `Errore Gemini (${status}): ${detail || 'impossibile completare la chiamata.'}`;
}

async function postGenerate({ apiKey, model, body, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body),
    signal
  });
  return res;
}

/**
 * Invia un prompt testuale a Gemini Flash con la chiave BYOK locale dell'utente.
 */
export async function callGeminiByok({ apiKey = getGeminiByokKey(), prompt, model = getGeminiByokModel(), signal, jsonMode = true, maxOutputTokens = 4096 } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('Nessuna chiave API Gemini configurata su questo dispositivo.');

  const body = {
    contents: [{ role: 'user', parts: [{ text: String(prompt || '') }] }],
    generationConfig: {
      temperature: 0.25,
      maxOutputTokens,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {})
    }
  };

  let res;
  let usedModel = model;
  try {
    res = await postGenerate({ apiKey: key, model, body, signal });
    if (res.status === 404 && model !== FALLBACK_BYOK_MODEL) {
      usedModel = FALLBACK_BYOK_MODEL;
      res = await postGenerate({ apiKey: key, model: FALLBACK_BYOK_MODEL, body, signal });
    }
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('Richiesta annullata.');
    throw new Error('Impossibile contattare Google Gemini (controlla la connessione).');
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const msg = payload?.error?.message || '';
    throw new Error(humanGeminiError(res.status, msg));
  }

  const parts = payload?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p?.text || '').join('') : '';
  if (!text.trim()) {
    throw new Error('Risposta vuota ricevuta da Gemini.');
  }
  return { text, model: usedModel };
}

/**
 * Verifica leggera della chiave BYOK configurata da Karen OS Settings.
 */
export async function testGeminiByokKey(apiKey, model = getGeminiByokModel()) {
  const res = await callGeminiByok({
    apiKey,
    model,
    prompt: 'Rispondi esattamente con la parola: OK',
    jsonMode: false,
    maxOutputTokens: 12
  });
  return { ok: true, model: res.model };
}
