// =====================================================================
// ArachnoForge — src/utils/ecosystemBridge.js (V58.0)
// Ponte puro (zero React) verso Personal OS (Room OS), Vitruvian e RetroAvia-OS
// con calendario Google live & safe focus window clamp.
// =====================================================================

export function buildStudyRoomBrief({
  activeMateriaTitle = '',
  daysToNextExam = null,
  readinessScore = null,
  hour = new Date().getHours(),
} = {}) {
  const isLateNight = hour >= 22 || hour < 6;
  const lowReadiness = typeof readinessScore === 'number' && readinessScore > 0 && readinessScore < 50;

  let macroId = 'study-sprint';
  let label = 'Studio Focus';
  let reason = activeMateriaTitle
    ? `Prepara la stanza per studiare ${activeMateriaTitle}.`
    : 'Luce nitida e scrivania pronta per la sessione.';

  if (isLateNight) {
    macroId = 'night-stealth';
    label = 'Modalità Notte';
    reason = 'Fascia tarda: luci calde basse per proteggere il sonno.';
  } else if (lowReadiness) {
    macroId = 'cinema-complete';
    label = 'Decompressione';
    reason = `Readiness ${readinessScore}/100: sessione leggera con luci morbide.`;
  } else if (typeof daysToNextExam === 'number' && daysToNextExam >= 0 && daysToNextExam <= 7) {
    macroId = 'study-sprint';
    label = `Sprint Esame (-${daysToNextExam}g)`;
    reason = activeMateriaTitle
      ? `Volata finale su ${activeMateriaTitle}: massima concentrazione.`
      : 'Esame imminente: attiva illuminazione ad alta nitidezza.';
  }

  return {
    macroId,
    label,
    reason,
    activeMateriaTitle,
    daysToNextExam,
    readinessScore,
  };
}

function normalizeEventMinutes(ev) {
  if (!ev || ev.allDay) return null;
  if (typeof ev.startMin === 'number' && typeof ev.endMin === 'number' && ev.endMin > ev.startMin) {
    return {
      title: String(ev.title || 'Impegno'),
      startMin: Math.round(ev.startMin),
      endMin: Math.round(ev.endMin),
    };
  }
  if (typeof ev.startIso === 'string' && typeof ev.endIso === 'string') {
    const s = new Date(ev.startIso);
    const e = new Date(ev.endIso);
    if (!Number.isFinite(s.getTime()) || !Number.isFinite(e.getTime()) || e <= s) return null;
    const startMin = s.getHours() * 60 + s.getMinutes();
    const endMin = e.getHours() * 60 + e.getMinutes();
    if (endMin <= startMin) return null;
    return {
      title: String(ev.title || 'Impegno'),
      startMin,
      endMin,
    };
  }
  return null;
}

export function computeCalendarSafeFocusWindow({
  nowMinutes,
  todayEvents = [],
  defaultFocusMin = 50,
} = {}) {
  const safeNow =
    typeof nowMinutes === 'number' && Number.isFinite(nowMinutes)
      ? nowMinutes
      : new Date().getHours() * 60 + new Date().getMinutes();

  const seen = new Set();
  const normalized = [];
  for (const raw of Array.isArray(todayEvents) ? todayEvents : []) {
    const n = normalizeEventMinutes(raw);
    if (!n) continue;
    const sig = `${n.title.toLowerCase()}|${n.startMin}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    normalized.push(n);
  }
  normalized.sort((a, b) => a.startMin - b.startMin);

  const activeEvent = normalized.find((ev) => ev.startMin <= safeNow && ev.endMin > safeNow) || null;
  const nextEvent = normalized.find((ev) => ev.startMin > safeNow) || null;
  const minutesUntilNext = nextEvent ? Math.max(1, nextEvent.startMin - safeNow) : null;

  let recommendedFocusMin = defaultFocusMin;
  let constrained = false;
  if (minutesUntilNext !== null && minutesUntilNext >= 20 && minutesUntilNext <= defaultFocusMin + 5) {
    recommendedFocusMin = Math.max(15, minutesUntilNext - 5);
    constrained = true;
  }

  return {
    activeEvent,
    nextEvent,
    minutesUntilNext,
    recommendedFocusMin,
    constrained,
  };
}

function toGcalStamp(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

export function buildGoogleCalendarStudyUrl({
  materiaTitle = 'Studio',
  durationMin = 50,
  startDate,
} = {}) {
  const start = startDate instanceof Date ? startDate : new Date(Date.now() + 10 * 60_000);
  const end = new Date(start.getTime() + Math.max(15, durationMin) * 60_000);
  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', `Studio · ${materiaTitle}`);
  url.searchParams.set('dates', `${toGcalStamp(start)}/${toGcalStamp(end)}`);
  url.searchParams.set('details', 'Sessione pianificata da ArachnoForge.');
  return url.toString();
}

export async function fetchPersonalOsCalendarContext() {
  try {
    const res = await fetch('http://127.0.0.1:3131/api/calendar/context', {
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function pushEventsToPersonalOs(events = []) {
  try {
    if (!Array.isArray(events) || events.length === 0) return { ok: false };
    const payload = events
      .filter((e) => e && e.title && (e.start || e.startIso) && (e.end || e.endIso))
      .slice(0, 120)
      .map((e) => ({
        id: e.id,
        title: e.title,
        startIso: e.startIso || e.start,
        endIso: e.endIso || e.end,
        calendarName: e.calendarName,
        calendarColor: e.calendarColor,
        allDay: Boolean(e.allDay),
        source: 'arachnoforge',
      }));
    if (payload.length === 0) return { ok: false };
    const res = await fetch('http://127.0.0.1:3131/api/calendar/sync-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: payload, sourceApp: 'arachnoforge' }),
      signal: AbortSignal.timeout(2500),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function triggerPersonalOsStudyMacro(macroId = 'study-sprint') {
  try {
    const res = await fetch('http://127.0.0.1:3131/api/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'macro:run', macroId }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status}` };
    }
    return { ok: true, macroId };
  } catch (err) {
    return { ok: false, reason: err?.message || 'Personal OS locale non raggiungibile' };
  }
}
