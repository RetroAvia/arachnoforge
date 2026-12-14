// =====================================================================
// ArachnoForge — supabase/functions/karen-oracle/_shared.ts
// Helper puri condivisi: validazione date, allowlist, fallback modello,
// parsing JSON, sanitizzazione testo e governance dei contatori.
// =====================================================================

// ---------------------------------------------------------------------
// Validazione data (Timezone Trap)
// ---------------------------------------------------------------------
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Il Timezone Trap si previene rifiutando qualunque richiesta priva di
 * una data esplicita, MAI calcolandola lato server (il server non ha modo
 * di sapere il fuso orario del Cadetto). Il chiamante (client o cron) è
 * l'unico che conosce il "giorno locale" corretto. */
export function validateDateParam(raw: unknown): string | null {
  if (typeof raw !== 'string' || !DATE_ONLY_RE.test(raw)) return null;
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== raw) return null;
  return raw;
}

/**
 * V42 — La data del client (il "giorno locale") può differire da quella
 * UTC del server di al massimo un giorno (fusi da −12 a +14).
 */
export function isDateWithinServerWindow(dateStr: string, nowMs: number = Date.now()): boolean {
  if (!validateDateParam(dateStr)) return false;
  const serverDay = new Date(nowMs).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(`${dateStr}T00:00:00Z`) - Date.parse(`${serverDay}T00:00:00Z`)) / 86400000);
  return diff >= -1 && diff <= 1;
}

/** V42 — La data `n` giorni prima di una data YYYY-MM-DD (aritmetica sul calendario, niente fusi). */
export function dateKeyDaysBefore(dateStr: string, n: number): string {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) - Math.round(n) * 86400000).toISOString().slice(0, 10);
}

/** V42 — Il giorno UTC del server: la chiave dei contatori di utilizzo (mai la data del client). */
export function serverDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Stessa aritmetica UTC-based di isoDateNDaysBefore/validateDateParam. Positivo = `toDateStr` è nel futuro. */
export function daysBetweenDateOnly(fromDateStr: string, toDateStr: string): number {
  const from = new Date(`${fromDateStr}T00:00:00Z`).getTime();
  const to = new Date(`${toDateStr}T00:00:00Z`).getTime();
  return Math.round((to - from) / 86400000);
}

/** N giorni prima di `dateStr` (YYYY-MM-DD), calcolo UTC-based. */
export function isoDateNDaysBefore(dateStr: string, days: number): string {
  return new Date(new Date(`${dateStr}T00:00:00Z`).getTime() - days * 86400000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------
// Allowlist & Modelli
// ---------------------------------------------------------------------
export function parseAllowList(raw: string | undefined | null): string[] {
  return String(raw ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

export function isUserAllowed(
  user: { id?: string | null; email?: string | null } | null,
  ids: string[],
  emails: string[],
  allowAll = false
): boolean {
  if (!user) return false;
  if (ids.length === 0 && emails.length === 0) return allowAll === true;
  const id = String(user.id ?? '').toLowerCase();
  const email = String(user.email ?? '').toLowerCase();
  return (!!id && ids.includes(id)) || (!!email && emails.includes(email));
}

export const DEFAULT_MODEL = 'claude-sonnet-5';
export const FALLBACK_MODEL = 'claude-haiku-4-5-20251001';
export function fallbackModelFor(model: string): string | null {
  if (model === FALLBACK_MODEL) return null;
  if (model === DEFAULT_MODEL) return FALLBACK_MODEL;
  return DEFAULT_MODEL;
}

// ---------------------------------------------------------------------
// Estrazione JSON & Testo
// ---------------------------------------------------------------------
export function extractJsonObject(text: string): unknown {
  if (typeof text !== 'string' || !text.trim()) return null;
  const candidates: string[] = [];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1]);
  candidates.push(text);
  for (const c of candidates) {
    const start = c.indexOf('{');
    if (start < 0) continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < c.length; i++) {
      const ch = c[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(c.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

/** Testo dei blocchi `text` di una risposta Messages API, in ordine. */
export function responseText(json: unknown): string {
  const content = json && typeof json === 'object' ? (json as Record<string, unknown>).content : null;
  return (Array.isArray(content) ? content : [])
    .filter((b) => b && typeof b === 'object' && (b as Record<string, unknown>).type === 'text' && typeof (b as Record<string, unknown>).text === 'string')
    .map((b) => (b as Record<string, unknown>).text as string)
    .join('\n')
    .trim();
}

/** La risposta è stata troncata dal limite di token? */
export function wasTruncated(json: unknown): boolean {
  return !!json && typeof json === 'object' && (json as Record<string, unknown>).stop_reason === 'max_tokens';
}

export const NOTE_MAX_CHARS = 6000;

export const NOTE_STRUCTURE_HINT =
  'Gli appunti possono essere in formato Esteso ("## In breve", "## Definizioni", "## Formule", "## Procedimento", "## Esempio svolto", "## Errori tipici", "## Domande d’esame", "## Collegamenti") oppure Scheda Rapida ("## Formulario & Ipotesi", "## Nucleo & Metodo", "## Trappole d’esame", "## Trappole di calcolo", "## 3 Domande flash"): usale. Formulario/Formule (con simboli e ipotesi) generano domande di derivazione, caso limite e applicazione; Trappole/Errori tipici generano domande trappola; Domande d’esame/flash indicano i concetti chiave (ispirati senza copiare identico). Una sezione con [DA COMPLETARE] è incompleta: non inventare ciò che manca.';

export function cleanUserText(v: unknown, max = 400): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s{3,}/g, '  ')
    .trim()
    .slice(0, max);
}

export function cleanList(raw: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  raw.forEach((v) => {
    const t = cleanUserText(v, maxChars);
    if (t && !out.includes(t) && out.length < maxItems) out.push(t);
  });
  return out;
}

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export const PLAN_STATUSES = new Set(['OTTIMALE', 'ATTENZIONE', 'CRITICO', 'CONGELATA']);
export const WORK_MODES = new Set(['SINTESI', 'STUDIO', 'RIPASSO', 'ESERCIZI', 'SIMULAZIONE', 'ALTRO']);

// ---------------------------------------------------------------------
// Governance dei costi & retry fallback
// ---------------------------------------------------------------------
export const MAX_FORCE_REGENERATIONS_PER_DAY = 20;
export const MAX_QUIZ_GENERATIONS_PER_DAY = 30;
export const MAX_ORAL_GENERATIONS_PER_DAY = 20;
export const MAX_ORAL_EVALUATIONS_PER_DAY = 80;
export const MAX_WEEKLY_GENERATIONS_PER_DAY = 6;
export const MAX_FALLBACK_RETRIES_PER_DAY = 12;
export const MAX_FIRST_BRIEFINGS_PER_DAY = 6;

export const USAGE_LIMITS = {
  briefing: MAX_FIRST_BRIEFINGS_PER_DAY,
  quiz: MAX_QUIZ_GENERATIONS_PER_DAY,
  regen: MAX_FORCE_REGENERATIONS_PER_DAY,
  retry: MAX_FALLBACK_RETRIES_PER_DAY,
  oral: MAX_ORAL_GENERATIONS_PER_DAY,
  oral_eval: MAX_ORAL_EVALUATIONS_PER_DAY,
  weekly: MAX_WEEKLY_GENERATIONS_PER_DAY
} as const;
export type UsageKind = keyof typeof USAGE_LIMITS;

export const FALLBACK_RETRY_AFTER_MS = 2 * 60 * 1000;

export function isFallbackBriefing(existing: unknown): boolean {
  if (!existing || typeof existing !== 'object') return false;
  const d = (existing as Record<string, unknown>).directives;
  return !!d && typeof d === 'object' && (d as Record<string, unknown>).source === 'fallback';
}

export function shouldRetryFallbackBriefing(existing: unknown, nowMs: number = Date.now()): boolean {
  if (!isFallbackBriefing(existing)) return false;
  const e = existing as Record<string, unknown>;
  const d = e.directives as Record<string, unknown>;
  const stamp = [d.generated_at, e.updated_at, e.created_at].find((v): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v)));
  if (!stamp) return true;
  return nowMs - Date.parse(stamp) >= FALLBACK_RETRY_AFTER_MS;
}
