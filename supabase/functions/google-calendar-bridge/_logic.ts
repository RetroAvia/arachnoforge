// =====================================================================
// ArachnoForge — supabase/functions/google-calendar-bridge/_logic.ts
// Logica pura per validazione/sanitizzazione del bridge Google Calendar.
// =====================================================================

export type BridgeAction = 'ping' | 'import' | 'sync' | 'reset';

export interface OutboundEvent {
  afUid: string;
  kind: 'STUDY' | 'EXAM';
  dateKey: string;
  endDateKey: string;
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  title: string;
  description: string;
}

export interface ValidatedBridgeRequest {
  action: BridgeAction;
  targetCalendarName: string;
  importDaysAhead: number;
  windowStart: string;
  windowEnd: string;
  examWindowEnd: string;
  desiredEvents: OutboundEvent[];
}

const VALID_ACTIONS = new Set<BridgeAction>(['ping', 'import', 'sync', 'reset']);
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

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

export function isValidDateOnly(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !DATE_ONLY_RE.test(raw)) return false;
  const d = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === raw;
}

export function sanitizeOutboundEvents(rawList: unknown): OutboundEvent[] {
  if (!Array.isArray(rawList)) return [];
  const out: OutboundEvent[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const afUid = typeof obj.afUid === 'string' ? obj.afUid.trim().slice(0, 100) : '';
    if (!afUid || seen.has(afUid)) continue;
    const dateKey = isValidDateOnly(obj.dateKey) ? obj.dateKey : null;
    if (!dateKey) continue;
    const endDateKey = isValidDateOnly(obj.endDateKey) && obj.endDateKey >= dateKey ? obj.endDateKey : dateKey;
    const allDay = obj.allDay === true;
    const startTime = !allDay && typeof obj.startTime === 'string' && TIME_RE.test(obj.startTime) ? obj.startTime : !allDay ? '09:00' : null;
    const endTime = !allDay && typeof obj.endTime === 'string' && TIME_RE.test(obj.endTime) ? obj.endTime : !allDay ? '10:00' : null;
    const kind = obj.kind === 'EXAM' ? 'EXAM' : 'STUDY';
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 140) : 'Studio · ArachnoForge';
    const description = typeof obj.description === 'string' ? obj.description.slice(0, 1000) : `[AF_UID:${afUid}]`;
    seen.add(afUid);
    out.push({ afUid, kind, dateKey, endDateKey, allDay, startTime, endTime, title, description });
    if (out.length >= 120) break;
  }
  return out;
}

export function validateBridgeRequest(raw: unknown, fallbackDateKey: string): { ok: true; data: ValidatedBridgeRequest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Corpo della richiesta non valido.' };
  }
  const obj = raw as Record<string, unknown>;
  const action = String(obj.action ?? 'ping') as BridgeAction;
  if (!VALID_ACTIONS.has(action)) {
    return { ok: false, error: 'Azione Google Calendar non riconosciuta.' };
  }
  const targetCalendarName =
    typeof obj.targetCalendarName === 'string' && obj.targetCalendarName.trim()
      ? obj.targetCalendarName.trim().slice(0, 60)
      : 'ArachnoForge · Studio';
  const importDaysAhead = Math.min(14, Math.max(1, Math.round(Number(obj.importDaysAhead) || 14)));
  const windowStart = isValidDateOnly(obj.windowStart) ? obj.windowStart : fallbackDateKey;
  const windowEnd = isValidDateOnly(obj.windowEnd) && obj.windowEnd >= windowStart ? obj.windowEnd : windowStart;
  const examWindowEnd = isValidDateOnly(obj.examWindowEnd) && obj.examWindowEnd >= windowEnd ? obj.examWindowEnd : windowEnd;
  const desiredEvents = sanitizeOutboundEvents(obj.desiredEvents);

  return {
    ok: true,
    data: {
      action,
      targetCalendarName,
      importDaysAhead,
      windowStart,
      windowEnd,
      examWindowEnd,
      desiredEvents
    }
  };
}

export function sanitizeBridgeResponse(raw: unknown): {
  ok: boolean;
  error?: string;
  calendars?: Array<{ id: string; name: string; primary: boolean; color: string | null }>;
  events?: unknown[];
  exportSummary?: Record<string, unknown> | null;
  targetCalendarExists?: boolean;
  syncedAt?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Risposta non valida dal bridge Apps Script.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.ok !== true) {
    return { ok: false, error: typeof obj.error === 'string' ? obj.error : 'Errore restituito dal bridge Apps Script.' };
  }
  const calendars = Array.isArray(obj.calendars)
    ? obj.calendars
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && typeof (c as Record<string, unknown>).name === 'string')
        .slice(0, 50)
        .map((c, idx) => ({
          id: typeof c.id === 'string' && c.id ? c.id.slice(0, 140) : `cal_${idx}`,
          name: String(c.name).trim().slice(0, 80),
          primary: c.primary === true,
          color: typeof c.color === 'string' ? c.color.slice(0, 20) : null
        }))
    : [];
  const events = Array.isArray(obj.events) ? obj.events.slice(0, 250) : [];
  const exportSummary = obj.exportSummary && typeof obj.exportSummary === 'object' ? (obj.exportSummary as Record<string, unknown>) : null;
  const syncedAt = typeof obj.syncedAt === 'string' ? obj.syncedAt : new Date().toISOString();

  return {
    ok: true,
    calendars,
    events,
    exportSummary,
    ...(typeof obj.targetCalendarExists === 'boolean' ? { targetCalendarExists: obj.targetCalendarExists } : {}),
    syncedAt
  };
}
