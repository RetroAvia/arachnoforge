// Pure logic for the bidirectional Personal OS Bridge Edge Function (Deno).

export interface BridgeUserLike {
  id: string;
  email?: string | null;
}

export function parseAllowList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isUserAllowed(
  user: BridgeUserLike | null,
  allowedIds: string[],
  allowedEmails: string[],
  allowAll: boolean
): boolean {
  if (!user) return false;
  if (allowedIds.length === 0 && allowedEmails.length === 0) return allowAll;
  if (allowedIds.includes(user.id.toLowerCase())) return true;
  if (user.email && allowedEmails.includes(user.email.toLowerCase())) return true;
  return false;
}

export function safeEqualHex(a: string, b: string): boolean {
  const sa = String(a || '').toLowerCase();
  const sb = String(b || '').toLowerCase();
  if (!sa || !sb) return false;
  const maxLen = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < sa.length ? sa.charCodeAt(i) : 0;
    const cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export async function hmacSha256Hex(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyHmacRequest(params: {
  bodyText: string;
  timestamp: string;
  signature: string;
  secret: string;
  nowSec?: number;
  maxSkewSec?: number;
}): Promise<boolean> {
  const { bodyText, timestamp, signature, secret, nowSec = Math.floor(Date.now() / 1000), maxSkewSec = 300 } = params;
  if (!secret || !timestamp || !signature) return false;
  const ts = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > maxSkewSec) return false;
  const expected = await hmacSha256Hex(`${timestamp}.${bodyText}`, secret);
  return safeEqualHex(expected, signature);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function clampNum(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, n));
}

function clampInt(v: unknown, min: number, max: number): number | null {
  const n = clampNum(v, min, max);
  return n === null ? null : Math.round(n);
}

export function sanitizeVitruvianSync(raw: Record<string, unknown>, fallbackDate: string) {
  const day = typeof raw.day === 'string' && DATE_RE.test(raw.day) ? raw.day : fallbackDate;
  const biometrics: Record<string, unknown> = {
    date: day,
    source: 'vitruvian',
  };
  const sleepMin = clampNum(raw.sleep_total_min, 0, 1440);
  const rhr = clampNum(raw.resting_hr, 20, 220);
  const steps = clampNum(raw.steps, 0, 200000);
  const cal = clampNum(raw.active_calories, 0, 20000);
  const hrv = clampNum(raw.hrv_ms, 1, 500);
  const weight = clampNum(raw.weight_kg, 20, 400);
  const readiness = clampInt(raw.vitruvian_readiness, 0, 100);
  const fatigue = clampInt(raw.training_fatigue_index, 0, 100);

  if (sleepMin !== null) biometrics.sleep_total_min = sleepMin;
  if (rhr !== null) biometrics.resting_hr = rhr;
  if (steps !== null) biometrics.steps = steps;
  if (cal !== null) biometrics.active_calories = cal;
  if (hrv !== null) biometrics.hrv_ms = hrv;
  if (weight !== null) biometrics.weight_kg = weight;
  if (readiness !== null) biometrics.vitruvian_readiness = readiness;
  if (fatigue !== null) biometrics.training_fatigue_index = fatigue;
  if (typeof raw.active_period_kind === 'string' && raw.active_period_kind.length <= 40) {
    biometrics.active_period_kind = raw.active_period_kind;
  }

  let subjective: Record<string, unknown> | null = null;
  if (raw.mental_log && typeof raw.mental_log === 'object') {
    const ml = raw.mental_log as Record<string, unknown>;
    subjective = {
      date: day,
      source_app: 'vitruvian',
    };
    const mood = clampInt(ml.mood_score, 1, 5);
    const anxiety = clampInt(ml.anxiety_score, 1, 5);
    const rumination = clampInt(ml.rumination_score, 1, 5);
    const clarity = clampInt(ml.mental_clarity, 1, 5);
    const energy = clampInt(ml.energy_score, 1, 5);
    const stress = clampInt(ml.stress_score, 1, 5);
    const caf = clampInt(ml.caffeine_mg, 0, 2000);
    if (mood !== null) subjective.mood = mood;
    if (anxiety !== null) subjective.anxiety_level = anxiety;
    if (rumination !== null) subjective.rumination_level = rumination;
    if (clarity !== null) {
      subjective.clarity_level = clarity;
      subjective.focus_level = clarity;
    }
    if (energy !== null) subjective.energy_level = energy;
    if (stress !== null) subjective.stress_level = stress;
    if (caf !== null) subjective.caffeine_mg = caf;
    if (typeof ml.dominant_state === 'string') subjective.dominant_state = ml.dominant_state.slice(0, 40);
    if (Array.isArray(ml.triggers)) {
      subjective.mood_tags = ml.triggers.filter((t): t is string => typeof t === 'string').slice(0, 10);
    }
  }

  const crossSignal: Record<string, unknown> = { day };
  if (readiness !== null) crossSignal.vitruvian_readiness = readiness;
  const studyCap = clampInt(raw.recommended_study_cap_pct, -50, 0);
  if (studyCap !== null) crossSignal.recommended_study_cap_pct = studyCap;
  if (typeof raw.recommended_training_mode === 'string') {
    crossSignal.recommended_training_mode = raw.recommended_training_mode.slice(0, 30);
  }
  const rpe = clampNum(raw.latest_workout_rpe, 1, 10);
  if (rpe !== null) crossSignal.workout_rpe = rpe;
  if (typeof raw.latest_workout_is_deload === 'boolean') {
    crossSignal.is_deload = raw.latest_workout_is_deload;
  }

  return { day, biometrics, subjective, crossSignal };
}

export function sanitizeThoughtPayload(raw: Record<string, unknown>) {
  const text = typeof raw.thought_text === 'string' ? raw.thought_text.trim().slice(0, 600) : '';
  if (!text) return null;
  const validCategories = ['esame', 'progetto', 'personale', 'urgenza_falsa', 'generale'];
  const validStatuses = ['parked', 'reframed', 'scheduled', 'released', 'resolved'];
  const validSources = ['vitruvian', 'arachnoforge', 'hub'];

  const category = typeof raw.category === 'string' && validCategories.includes(raw.category) ? raw.category : 'generale';
  const status = typeof raw.status === 'string' && validStatuses.includes(raw.status) ? raw.status : 'parked';
  const sourceApp = typeof raw.source_app === 'string' && validSources.includes(raw.source_app) ? raw.source_app : 'arachnoforge';

  return {
    external_id: typeof raw.external_id === 'string' && raw.external_id.length >= 10 ? raw.external_id : crypto.randomUUID(),
    thought_text: text,
    category,
    intensity: clampInt(raw.intensity ?? raw.intensity_before, 1, 5),
    intensity_after: clampInt(raw.intensity_after, 1, 5),
    distortion_tag: typeof raw.distortion_tag === 'string' ? raw.distortion_tag.slice(0, 80) : null,
    reframe_note: typeof raw.reframe_note === 'string' ? raw.reframe_note.slice(0, 600) : null,
    next_micro_action: typeof raw.next_micro_action === 'string' ? raw.next_micro_action.slice(0, 240) : null,
    status,
    source_app: sourceApp,
    linked_context: typeof raw.linked_context === 'string' ? raw.linked_context.slice(0, 200) : null,
  };
}
