// =====================================================================
// ArachnoForge — src/utils/googleCalendar.js (V47)
// Motore puro per l'integrazione bidirezionale con Google Calendar:
//  - Sanitizzazione impostazioni e normalizzazione eventi/calendari
//  - Filtro anti-loop e regole di esclusione per calendari/parole
//  - Merge intervalli sovrapposti e calcolo capacità giornaliera libera
//  - Allocazione slot liberi (attorno a impegni reali + lezioni Campus)
//  - Builder idempotente degli eventi da esportare (blocchi studio + appelli)
//
// Modulo PURO: nessun React, nessun accesso a rete, nessuna mutazione.
// =====================================================================
import { addDaysToDateOnly, isValidDateKey, localDateKeyOf, todayDateOnlyKey } from './dateUtils.js';
import { lessonsOn } from './campusEngine.js';
import { timelineDayTotals } from './studyPlanner.js';
import { FORMATO_ESAME, formatoMeta, isFormatoEsame } from './appelli.js';

export const DEFAULT_GCAL_TARGET_NAME = 'ArachnoForge · Studio';

export const ALL_DAY_MODE = {
  IGNORE: 'ignore',
  HALF: 'half',
  FULL: 'full'
};

export const DEFAULT_GCAL_SETTINGS = {
  enabled: false,
  importDaysAhead: 14,
  exportDaysAhead: 7,
  subtractBusyFromCapacity: false,
  busyHourWeight: 0.75,
  allDayMode: ALL_DAY_MODE.IGNORE,
  studyWindowStart: '09:00',
  studyWindowEnd: '21:00',
  targetCalendarName: DEFAULT_GCAL_TARGET_NAME,
  excludedCalendars: [],
  excludedKeywords: [],
  exportStudyBlocks: true,
  exportExams: true,
  autoSyncEnabled: false,
  lastSyncAt: null,
  lastImportCount: 0,
  lastExportCount: 0
};

export const MAX_GCAL_EVENTS = 250;
export const MAX_GCAL_CALENDARS = 50;
const MAX_FILTER_LIST = 20;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function nonNegInt(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function timeStringToMinutes(t) {
  if (typeof t !== 'string' || !TIME_RE.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTimeString(min) {
  const safe = clamp(Math.round(Number(min) || 0), 0, 24 * 60 - 1);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function sanitizeStringArray(raw, maxItems = MAX_FILTER_LIST) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  raw.forEach((item) => {
    if (typeof item !== 'string') return;
    const clean = item.trim().slice(0, 60);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  });
  return out.slice(0, maxItems);
}

export function sanitizeGoogleCalendarSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawImport = src.importDaysAhead != null && src.importDaysAhead !== '' ? Number(src.importDaysAhead) : NaN;
  const importDays = Number.isFinite(rawImport) ? clamp(Math.round(rawImport), 7, 14) : DEFAULT_GCAL_SETTINGS.importDaysAhead;
  const rawExport = src.exportDaysAhead != null && src.exportDaysAhead !== '' ? Number(src.exportDaysAhead) : NaN;
  const exportDays = Number.isFinite(rawExport) ? clamp(Math.round(rawExport), 1, 14) : DEFAULT_GCAL_SETTINGS.exportDaysAhead;
  const weightRaw = Number(src.busyHourWeight);
  const busyHourWeight = Number.isFinite(weightRaw) ? round2(clamp(weightRaw, 0.25, 1)) : DEFAULT_GCAL_SETTINGS.busyHourWeight;
  const allDayMode = Object.values(ALL_DAY_MODE).includes(src.allDayMode) ? src.allDayMode : ALL_DAY_MODE.IGNORE;

  let startStr = TIME_RE.test(src.studyWindowStart) ? src.studyWindowStart : DEFAULT_GCAL_SETTINGS.studyWindowStart;
  let endStr = TIME_RE.test(src.studyWindowEnd) ? src.studyWindowEnd : DEFAULT_GCAL_SETTINGS.studyWindowEnd;
  const startMin = timeStringToMinutes(startStr);
  const endMin = timeStringToMinutes(endStr);
  if (startMin == null || endMin == null || endMin <= startMin + 30) {
    startStr = DEFAULT_GCAL_SETTINGS.studyWindowStart;
    endStr = DEFAULT_GCAL_SETTINGS.studyWindowEnd;
  }

  const targetName =
    typeof src.targetCalendarName === 'string' && src.targetCalendarName.trim()
      ? src.targetCalendarName.trim().slice(0, 60)
      : DEFAULT_GCAL_TARGET_NAME;

  const lastSyncAt =
    typeof src.lastSyncAt === 'string' && Number.isFinite(Date.parse(src.lastSyncAt)) ? src.lastSyncAt : null;

  return {
    enabled: src.enabled === true,
    importDaysAhead: importDays,
    exportDaysAhead: exportDays,
    subtractBusyFromCapacity: src.subtractBusyFromCapacity === true,
    busyHourWeight,
    allDayMode,
    studyWindowStart: startStr,
    studyWindowEnd: endStr,
    targetCalendarName: targetName,
    excludedCalendars: sanitizeStringArray(src.excludedCalendars),
    excludedKeywords: sanitizeStringArray(src.excludedKeywords),
    exportStudyBlocks: src.exportStudyBlocks !== false,
    exportExams: src.exportExams !== false,
    autoSyncEnabled: src.autoSyncEnabled === true,
    lastSyncAt,
    lastImportCount: nonNegInt(src.lastImportCount),
    lastExportCount: nonNegInt(src.lastExportCount)
  };
}

export function createDefaultGoogleCalendarState() {
  return {
    events: [],
    calendars: [],
    lastSyncedAt: null,
    lastExportHash: null,
    lastExportSummary: null
  };
}

function localMinutesFromIso(iso) {
  if (typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

export function normalizeCalendarEvent(raw, idx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 140) : 'Impegno';
  const allDay = raw.allDay === true;

  const dateKey = isValidDateKey(raw.dateKey) ? raw.dateKey : localDateKeyOf(raw.start);
  if (!dateKey) return null;

  let endDateKey = isValidDateKey(raw.endDateKey) ? raw.endDateKey : localDateKeyOf(raw.end);
  if (!endDateKey || endDateKey < dateKey) endDateKey = dateKey;

  let startMin = Number.isFinite(Number(raw.startMin)) ? clamp(Math.round(Number(raw.startMin)), 0, 1439) : null;
  let endMin = Number.isFinite(Number(raw.endMin)) ? clamp(Math.round(Number(raw.endMin)), 0, 1440) : null;

  if (allDay) {
    startMin = 0;
    endMin = 1440;
    // Se arriva una data end esclusiva ISO "YYYY-MM-DD" a mezzanotte senza endDateKey esplicita, la convertiamo in inclusiva.
    if (!isValidDateKey(raw.endDateKey) && typeof raw.end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.end) && raw.end > dateKey) {
      endDateKey = addDaysToDateOnly(raw.end, -1);
      if (endDateKey < dateKey) endDateKey = dateKey;
    }
  } else {
    if (startMin == null) startMin = localMinutesFromIso(raw.start) ?? 0;
    if (endMin == null) {
      const parsedEnd = localMinutesFromIso(raw.end);
      endMin = parsedEnd != null ? (parsedEnd === 0 && endDateKey > dateKey ? 1440 : parsedEnd) : Math.min(1440, startMin + 60);
    }
    if (dateKey === endDateKey && endMin <= startMin) {
      endMin = Math.min(1440, startMin + 30);
    }
  }

  const calendarName =
    typeof raw.calendarName === 'string' && raw.calendarName.trim() ? raw.calendarName.trim().slice(0, 80) : 'Principale';
  const calendarColor = typeof raw.calendarColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.calendarColor.trim()) ? raw.calendarColor.trim() : null;
  const id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 140) : `gcal_${dateKey}_${idx}`;

  return {
    id,
    title,
    start: typeof raw.start === 'string' ? raw.start : dateKey,
    end: typeof raw.end === 'string' ? raw.end : endDateKey,
    dateKey,
    endDateKey,
    startMin,
    endMin,
    allDay,
    calendarName,
    calendarColor,
    isBusy: raw.isBusy !== false,
    afManaged: raw.afManaged === true
  };
}

export function normalizeGoogleCalendarState(raw) {
  const defaults = createDefaultGoogleCalendarState();
  if (!raw || typeof raw !== 'object') return defaults;

  const seenEvents = new Set();
  const events = (Array.isArray(raw.events) ? raw.events : [])
    .map((e, i) => normalizeCalendarEvent(e, i))
    .filter((e) => {
      if (!e || seenEvents.has(e.id)) return false;
      seenEvents.add(e.id);
      return true;
    })
    .slice(0, MAX_GCAL_EVENTS);

  const seenCal = new Set();
  const calendars = (Array.isArray(raw.calendars) ? raw.calendars : [])
    .filter((c) => c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim())
    .map((c, idx) => {
      const name = c.name.trim().slice(0, 80);
      const id = typeof c.id === 'string' && c.id ? c.id.slice(0, 140) : `cal_${idx}`;
      return {
        id,
        name,
        primary: c.primary === true,
        color: typeof c.color === 'string' ? c.color.slice(0, 20) : null
      };
    })
    .filter((c) => {
      const key = c.id.toLowerCase();
      if (seenCal.has(key)) return false;
      seenCal.add(key);
      return true;
    })
    .slice(0, MAX_GCAL_CALENDARS);

  const lastSyncedAt =
    typeof raw.lastSyncedAt === 'string' && Number.isFinite(Date.parse(raw.lastSyncedAt)) ? raw.lastSyncedAt : null;

  const sum = raw.lastExportSummary && typeof raw.lastExportSummary === 'object' ? raw.lastExportSummary : null;
  const lastExportSummary = sum
    ? {
        created: nonNegInt(sum.created),
        updated: nonNegInt(sum.updated),
        deleted: nonNegInt(sum.deleted),
        unchanged: nonNegInt(sum.unchanged),
        calendarName: typeof sum.calendarName === 'string' ? sum.calendarName.slice(0, 60) : DEFAULT_GCAL_TARGET_NAME,
        at: typeof sum.at === 'string' ? sum.at : lastSyncedAt
      }
    : null;

  return {
    events,
    calendars,
    lastSyncedAt,
    lastExportHash: typeof raw.lastExportHash === 'string' ? raw.lastExportHash : null,
    lastExportSummary
  };
}

/**
 * Regola anti-loop e filtri utente:
 * - Esclude SEMPRE eventi gestiti da ArachnoForge (`afManaged`, calendario target, tag `[AF_UID:`)
 * - Esclude calendari in `excludedCalendars` e titoli con parole in `excludedKeywords`.
 */
export function isEventExcluded(event, gcalSettings = DEFAULT_GCAL_SETTINGS) {
  if (!event || typeof event !== 'object') return true;
  if (event.afManaged === true) return true;
  const s = gcalSettings || DEFAULT_GCAL_SETTINGS;
  const targetName = String(s.targetCalendarName || DEFAULT_GCAL_TARGET_NAME).trim().toLowerCase();
  const calName = String(event.calendarName || '').trim().toLowerCase();
  if (calName && calName === targetName) return true;
  const title = String(event.title || '');
  const titleLower = title.toLowerCase();
  if (titleLower.includes('[af_uid:') || titleLower.includes('[arachnoforge]')) return true;

  const excludedCals = Array.isArray(s.excludedCalendars) ? s.excludedCalendars : [];
  if (calName && excludedCals.some((c) => String(c || '').trim().toLowerCase() === calName)) return true;

  const excludedKw = Array.isArray(s.excludedKeywords) ? s.excludedKeywords : [];
  if (excludedKw.some((kw) => {
    const clean = String(kw || '').trim().toLowerCase();
    return clean.length > 0 && titleLower.includes(clean);
  })) {
    return true;
  }
  return false;
}

export function filterVisibleCalendarEvents(events, gcalSettings = DEFAULT_GCAL_SETTINGS) {
  return (Array.isArray(events) ? events : [])
    .filter((e) => !isEventExcluded(e, gcalSettings))
    .slice()
    .sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return (a.startMin ?? 0) - (b.startMin ?? 0);
    });
}

/** Fonde intervalli `[start, end]` sovrapposti o adiacenti (in minuti). */
export function mergeTimeIntervals(intervals) {
  const valid = (Array.isArray(intervals) ? intervals : [])
    .filter((iv) => Array.isArray(iv) && Number.isFinite(iv[0]) && Number.isFinite(iv[1]) && iv[1] > iv[0])
    .map((iv) => [iv[0], iv[1]])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (valid.length === 0) return [];
  const merged = [valid[0]];
  for (let i = 1; i < valid.length; i += 1) {
    const cur = valid[i];
    const last = merged[merged.length - 1];
    if (cur[0] <= last[1]) {
      last[1] = Math.max(last[1], cur[1]);
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

function eventIntervalOnDate(event, dateKey) {
  if (!event || dateKey < event.dateKey || dateKey > event.endDateKey) return null;
  if (event.allDay) return [0, 1440];
  const s = dateKey === event.dateKey ? event.startMin : 0;
  const e = dateKey === event.endDateKey ? event.endMin : 1440;
  return e > s ? [s, e] : null;
}

/**
 * Calcola per ogni data nell'orizzonte:
 *  - eventi visibili (tutti i non-esclusi)
 *  - intervalli occupati nella finestra di studio
 *  - ore occupate (senza doppio conteggio delle sovrapposizioni)
 *  - riduzione ore capacità e finestra residua massima
 */
export function computeCalendarBusyByDate(events, gcalSettings = DEFAULT_GCAL_SETTINGS, { todayKey = todayDateOnlyKey(), daysAhead = 21 } = {}) {
  const s = sanitizeGoogleCalendarSettings(gcalSettings);
  const winStartMin = timeStringToMinutes(s.studyWindowStart) ?? 540;
  const winEndMin = timeStringToMinutes(s.studyWindowEnd) ?? 1260;
  const winHours = Math.max(0, (winEndMin - winStartMin) / 60);
  const visible = filterVisibleCalendarEvents(events, s);
  const map = new Map();

  for (let d = 0; d <= daysAhead; d += 1) {
    const dk = addDaysToDateOnly(todayKey, d);
    const dayVisible = [];
    const allDayEvents = [];
    const timedIntervals = [];
    const rawBusyIntervals = [];
    let blockedFull = false;
    let allDayReductionRatio = 0;
    let busyEventCount = 0;

    visible.forEach((ev) => {
      const iv = eventIntervalOnDate(ev, dk);
      if (!iv) return;
      dayVisible.push(ev);
      if (!ev.isBusy) return;
      busyEventCount += 1;
      if (ev.allDay) {
        allDayEvents.push(ev);
        if (s.allDayMode === ALL_DAY_MODE.FULL) blockedFull = true;
        else if (s.allDayMode === ALL_DAY_MODE.HALF) allDayReductionRatio = Math.max(allDayReductionRatio, 0.5);
      } else {
        rawBusyIntervals.push(iv);
        const clippedStart = Math.max(winStartMin, iv[0]);
        const clippedEnd = Math.min(winEndMin, iv[1]);
        if (clippedEnd > clippedStart) {
          timedIntervals.push([clippedStart, clippedEnd]);
        }
      }
    });

    const mergedWindow = mergeTimeIntervals(timedIntervals);
    const busyMinutes = mergedWindow.reduce((sum, [a, b]) => sum + (b - a), 0);
    const busyHours = round2(busyMinutes / 60);
    const deductionHours = round2(busyHours * s.busyHourWeight);
    const freeWindowHours = blockedFull ? 0 : round2(Math.max(0, winHours - busyHours));

    if (dayVisible.length > 0 || blockedFull) {
      map.set(dk, {
        dateKey: dk,
        busyHours,
        deductionHours,
        freeWindowHours,
        allDayReductionRatio,
        blockedFull,
        timedIntervals: mergeTimeIntervals(rawBusyIntervals),
        visibleEvents: dayVisible,
        allDayEvents,
        busyEventCount
      });
    }
  }
  return map;
}

/**
 * Provider O(1) per `calibration.capacityForDate` e `studyPlanner.computeStudyPlan`.
 * Ritorna `null` se l'integrazione o la sottrazione automatica sono disattivate.
 */
export function buildCalendarBusyProvider(googleCalendarState, gcalSettings, { todayKey = todayDateOnlyKey(), daysAhead = 30 } = {}) {
  const s = sanitizeGoogleCalendarSettings(gcalSettings);
  if (!s.enabled || !s.subtractBusyFromCapacity) return null;
  const events = Array.isArray(googleCalendarState?.events) ? googleCalendarState.events : [];
  if (events.length === 0) return null;
  const map = computeCalendarBusyByDate(events, s, { todayKey, daysAhead });
  return {
    map,
    busyOf(dateKey) {
      return map.get(dateKey) || null;
    }
  };
}

/**
 * Trova gli slot liberi in un giorno dentro `[windowStartMin, windowEndMin]`
 * evitando gli intervalli occupati (con buffer prima/dopo) e preferendo
 * lasciare libera la pausa pranzo `13:00–14:00` se c'è abbastanza spazio altrove.
 */
export function findFreeSlotsForDay(
  busyIntervals,
  { windowStartMin = 540, windowEndMin = 1260, earliestStartMin = 0, bufferMin = 15, minSlotMin = 30, softLunch = true, requiredMinutes = 0 } = {}
) {
  const startBound = Math.max(windowStartMin, earliestStartMin);
  if (windowEndMin - startBound < minSlotMin) return [];

  const subtractIntervals = (blocked) => {
    const merged = mergeTimeIntervals(
      blocked
        .map(([a, b]) => [Math.max(startBound, a), Math.min(windowEndMin, b)])
        .filter(([a, b]) => b > a)
    );
    const free = [];
    let cursor = startBound;
    merged.forEach(([a, b]) => {
      if (a - cursor >= minSlotMin) free.push([cursor, a]);
      cursor = Math.max(cursor, b);
    });
    if (windowEndMin - cursor >= minSlotMin) free.push([cursor, windowEndMin]);
    return free;
  };

  const expandedBusy = (Array.isArray(busyIntervals) ? busyIntervals : []).map(([a, b]) => [a - bufferMin, b + bufferMin]);
  const baseSlots = subtractIntervals(expandedBusy);
  if (!softLunch || baseSlots.length === 0) return baseSlots;

  // Pausa pranzo morbida 13:00–14:00 (780–840) solo se il restante spazio copre il necessario.
  const withoutLunch = subtractIntervals([...expandedBusy, [780, 840]]);
  const totalWithoutLunch = withoutLunch.reduce((sum, [a, b]) => sum + (b - a), 0);
  if (requiredMinutes > 0 && totalWithoutLunch >= requiredMinutes) {
    return withoutLunch;
  }
  if (requiredMinutes === 0 && totalWithoutLunch >= 90) {
    return withoutLunch;
  }
  return baseSlots;
}

function dominantWorkLabel(item) {
  const pairs = [
    ['Sintesi', Number(item.S) || 0],
    ['Studio', Number(item.T) || 0],
    ['Esercizi', Number(item.E) || 0],
    ['Ripasso', Number(item.F) || 0]
  ].sort((a, b) => b[1] - a[1]);
  return pairs[0][1] > 0 ? pairs[0][0] : 'Studio';
}

function formatBreakdownText(item) {
  return [
    item.S > 0.05 && `Sintesi ${Math.round(item.S * 60)}′`,
    item.T > 0.05 && `Studio ${Math.round(item.T * 60)}′`,
    item.E > 0.05 && `Esercizi ${Math.round(item.E * 60)}′`,
    item.F > 0.05 && `Ripasso ${Math.round(item.F * 60)}′`
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Hash FNV-1a deterministico 32-bit hex per evitare sync inutili se il piano non è cambiato. */
export function hashExportEvents(events) {
  const canonical = JSON.stringify(
    (Array.isArray(events) ? events : [])
      .slice()
      .sort((a, b) => String(a.afUid).localeCompare(String(b.afUid)))
  );
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Costruisce la lista deterministica e idempotente di eventi da sincronizzare
 * sul calendario secondario `ArachnoForge · Studio`:
 *  - Blocchi di studio pianificati (oggi + `exportDaysAhead`), incastrati negli
 *    slot liberi attorno agli impegni Google Calendar reali e alle lezioni Campus
 *  - Appelli d'esame futuri (scritto e orale) delle materie non ancora superate.
 */
export function buildCalendarExportPayload({
  materie = [],
  planToday = null,
  planTimeline = [],
  campus = null,
  googleCalendarState = null,
  gcalSettings = DEFAULT_GCAL_SETTINGS,
  todayKey = todayDateOnlyKey(),
  nowMinutes = null
} = {}) {
  const s = sanitizeGoogleCalendarSettings(gcalSettings);
  const calendarName = s.targetCalendarName || DEFAULT_GCAL_TARGET_NAME;
  const exportDays = s.exportDaysAhead;
  const windowStart = todayKey;
  const windowEnd = addDaysToDateOnly(todayKey, exportDays);
  const winStartMin = timeStringToMinutes(s.studyWindowStart) ?? 540;
  const winEndMin = timeStringToMinutes(s.studyWindowEnd) ?? 1260;

  const materieList = Array.isArray(materie) ? materie.filter((m) => m && !m.examPassed) : [];
  const materieById = new Map(materieList.map((m) => [m.id, m]));
  const timelineByDate = new Map((Array.isArray(planTimeline) ? planTimeline : []).map((d) => [d.dateKey, d]));
  const visibleEvents = filterVisibleCalendarEvents(googleCalendarState?.events || [], s);
  const busyMap = computeCalendarBusyByDate(visibleEvents, s, { todayKey, daysAhead: exportDays });

  const exported = [];
  let studyBlockCount = 0;
  let examCount = 0;

  if (s.exportStudyBlocks) {
    for (let d = 0; d <= exportDays; d += 1) {
      const dk = addDaysToDateOnly(todayKey, d);
      const daySubjects = [];

      if (d === 0 && planToday && Array.isArray(planToday.subjects)) {
        planToday.subjects.forEach((sub) => {
          const rem = nowMinutes != null ? Number(sub.remainingTodayHours ?? sub.todayTargetHours) : Number(sub.todayTargetHours);
          if (!(rem >= 0.25)) return;
          daySubjects.push({
            materiaId: sub.materiaId,
            nome: sub.nome,
            daysRemaining: sub.daysRemaining,
            hours: rem,
            S: Number(sub.todaySintesiHours) || 0,
            T: Number(sub.todayStudioHours) || 0,
            E: Number(sub.todayEserciziHours) || 0,
            F: Number(sub.todayFinalReviewHours) || 0
          });
        });
      } else if (d >= 1) {
        const g = timelineByDate.get(dk);
        if (g) {
          const totMap = timelineDayTotals(g);
          totMap.forEach((x, mId) => {
            const m = materieById.get(mId);
            const hours = (x.S || 0) + (x.T || 0) + (x.E || 0) + (x.F || 0);
            if (!m || !(hours >= 0.25)) return;
            daySubjects.push({
              materiaId: mId,
              nome: m.nome,
              daysRemaining: null,
              hours,
              S: x.S || 0,
              T: x.T || 0,
              E: x.E || 0,
              F: x.F || 0
            });
          });
        }
      }

      if (daySubjects.length === 0) continue;

      const dayBusy = busyMap.get(dk);
      if (dayBusy?.blockedFull) continue;

      const busyIntervals = [...(dayBusy?.timedIntervals || [])];
      if (campus) {
        lessonsOn(campus, dk, materieById).forEach((l) => {
          const a = timeStringToMinutes(l.inizio);
          const b = timeStringToMinutes(l.fine);
          if (a != null && b != null && b > a) busyIntervals.push([a, b]);
        });
      }

      const earliestStartMin =
        d === 0 && Number.isFinite(nowMinutes) ? Math.min(winEndMin, Math.ceil((nowMinutes + 10) / 15) * 15) : 0;
      const totalRequestedMin = daySubjects.reduce((sum, x) => sum + Math.round(x.hours * 60), 0);
      const freeSlots = findFreeSlotsForDay(busyIntervals, {
        windowStartMin: winStartMin,
        windowEndMin: winEndMin,
        earliestStartMin,
        bufferMin: 15,
        minSlotMin: 30,
        softLunch: true,
        requiredMinutes: totalRequestedMin
      });

      if (freeSlots.length === 0) continue;

      let slotIdx = 0;
      let cursor = freeSlots[0][0];
      const slotEnd = () => freeSlots[slotIdx][1];

      const advanceToNextSlot = (minNeeded = 30) => {
        while (slotIdx < freeSlots.length && slotEnd() - cursor < minNeeded) {
          slotIdx += 1;
          if (slotIdx < freeSlots.length) cursor = freeSlots[slotIdx][0];
        }
        return slotIdx < freeSlots.length;
      };

      const perMateriaChunk = new Map();
      daySubjects.forEach((sub) => {
        let minLeft = Math.round(sub.hours * 60);
        while (minLeft >= 25 && advanceToNextSlot(25)) {
          const available = slotEnd() - cursor;
          const chunk = Math.min(minLeft, available, 120);
          if (chunk < 25) {
            slotIdx += 1;
            if (slotIdx < freeSlots.length) cursor = freeSlots[slotIdx][0];
            continue;
          }
          const idxForMat = perMateriaChunk.get(sub.materiaId) || 0;
          perMateriaChunk.set(sub.materiaId, idxForMat + 1);
          const afUid = `af_study_${dk}_${sub.materiaId}_${idxForMat}`;
          const startTime = minutesToTimeString(cursor);
          const endTime = minutesToTimeString(cursor + chunk);
          const kindLabel = dominantWorkLabel(sub);
          const detail = formatBreakdownText(sub);
          const descLines = [
            `Materia: ${sub.nome}`,
            detail ? `Distribuzione giorno: ${detail}` : null,
            sub.daysRemaining != null ? `Esame tra ${sub.daysRemaining} giorni` : null,
            `Generato da ArachnoForge (${chunk} min)`,
            `[AF_UID:${afUid}]`
          ].filter(Boolean);

          exported.push({
            afUid,
            kind: 'STUDY',
            dateKey: dk,
            endDateKey: dk,
            allDay: false,
            startTime,
            endTime,
            materiaId: sub.materiaId,
            materiaNome: sub.nome,
            minutes: chunk,
            title: `${kindLabel} · ${sub.nome}`,
            description: descLines.join('\n')
          });
          studyBlockCount += 1;
          minLeft -= chunk;
          cursor += chunk + 15; // 15 minuti di pausa tra blocchi consecutivi
        }
      });
    }
  }

  let examWindowEnd = windowEnd;
  if (s.exportExams) {
    const seenExams = new Set();
    materieList.forEach((m) => {
      const fMeta = formatoMeta(m);
      const isIdoneita = (isFormatoEsame(m.formatoEsame) ? m.formatoEsame : FORMATO_ESAME.SCRITTO_ORALE) === FORMATO_ESAME.IDONEITA;
      const pushExam = (dateKey, tipoLabel, appId, nota) => {
        if (!isValidDateKey(dateKey) || dateKey < todayKey) return;
        const dedup = `${m.id}:${dateKey}:${tipoLabel}`;
        if (seenExams.has(dedup)) return;
        seenExams.add(dedup);
        const afUid = `af_exam_${m.id}_${appId || dateKey}_${tipoLabel.toLowerCase().replace(/\s+/g, '_')}`;
        if (dateKey > examWindowEnd) examWindowEnd = dateKey;
        const desc = [
          `Materia: ${m.nome} (${m.cfu || 6} CFU · ${fMeta.label})`,
          nota ? `Nota appello: ${nota}` : null,
          `[AF_UID:${afUid}]`
        ]
          .filter(Boolean)
          .join('\n');
        exported.push({
          afUid,
          kind: 'EXAM',
          dateKey,
          endDateKey: dateKey,
          allDay: true,
          startTime: null,
          endTime: null,
          materiaId: m.id,
          materiaNome: m.nome,
          minutes: 0,
          title: `${tipoLabel} · ${m.nome}`,
          description: desc
        });
        examCount += 1;
      };

      const appelli = Array.isArray(m.appelli) ? m.appelli : [];
      if (appelli.length > 0) {
        appelli.forEach((a) => {
          if (!a || a.esito === 'NON_SUPERATO') return;
          if (a.scritto) {
            const label = isIdoneita ? 'Prova' : m.formatoEsame === FORMATO_ESAME.PROGETTO_ORALE ? 'Consegna Progetto' : 'Esame Scritto';
            pushExam(a.scritto, label, a.id, a.nota);
          }
          if (a.orale) {
            pushExam(a.orale, 'Esame Orale', a.id, a.nota);
          }
        });
      } else {
        if (m.examDate) pushExam(m.examDate, isIdoneita ? 'Prova' : 'Esame Scritto', 'target', '');
        if (m.oralDate) pushExam(m.oralDate, 'Esame Orale', 'target_oral', '');
      }
    });
  }

  return {
    calendarName,
    windowStart,
    windowEnd,
    examWindowEnd,
    events: exported,
    studyBlockCount,
    examCount,
    hash: hashExportEvents(exported)
  };
}
