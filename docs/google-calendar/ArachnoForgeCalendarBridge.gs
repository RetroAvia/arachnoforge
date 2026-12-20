/**
 * =====================================================================
 * ArachnoForge — Google Calendar Bidirectional Bridge (Apps Script)
 * =====================================================================
 * Legato al tuo account Google personale (zero OAuth client, zero token
 * settimanali in scadenza). Comunica solo con la Edge Function Supabase
 * `google-calendar-bridge` tramite segreto condiviso.
 *
 * SETUP RAPIDO (5 MINUTI):
 *  1. Apri https://script.google.com -> Nuovo progetto -> incolla questo file.
 *  2. Imposta il segreto in uno di questi due modi:
 *     - (Consigliato) Modifica `SHARED_SECRET_FALLBACK` qui sotto oppure
 *       esegui una volta la funzione `setupSecret()` dopo aver inserito
 *       il tuo segreto casuale in Impostazioni progetto -> Proprietà script
 *       con chiave `AF_SHARED_SECRET`.
 *  3. Clicca "Esegui" su `authorizeCalendar()` una volta sola per concedere
 *     i permessi di lettura/scrittura su Google Calendar.
 *  4. Distribuisci -> Nuova distribuzione -> Tipo: App web:
 *       - Esegui come: Me (il tuo account Google)
 *       - Chi può accedere: Chiunque
 *  5. Copia l'URL `/exec` e imposta i secret Supabase:
 *       GCAL_APPS_SCRIPT_URL=<URL_EXEC>
 *       GCAL_SHARED_SECRET=<STESSO_SEGRETO>
 * =====================================================================
 */

const SHARED_SECRET_FALLBACK = 'SOSTITUISCI_CON_IL_TUO_SEGRETO_CASUALE';
const DEFAULT_TARGET_CALENDAR = 'ArachnoForge · Studio';
const AF_UID_RE = /\[AF_UID:([^\]]+)\]/;

function getExpectedSecret_() {
  try {
    const fromProp = PropertiesService.getScriptProperties().getProperty('AF_SHARED_SECRET');
    if (fromProp && String(fromProp).trim()) return String(fromProp).trim();
  } catch (_) {}
  if (SHARED_SECRET_FALLBACK && SHARED_SECRET_FALLBACK !== 'SOSTITUISCI_CON_IL_TUO_SEGRETO_CASUALE') {
    return SHARED_SECRET_FALLBACK.trim();
  }
  return '';
}

function safeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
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

/** Esegui questa funzione una volta dall'editor Apps Script per autorizzare CalendarApp. */
function authorizeCalendar() {
  const cals = CalendarApp.getAllCalendars();
  Logger.log('Calendari accessibili: ' + cals.length);
  return cals.length;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut_({ ok: true });
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const expected = getExpectedSecret_();
    if (!expected || !safeEqual_(body.secret, expected)) {
      return jsonOut_({ ok: false, error: 'unauthorized' });
    }

    const action = String(body.action || 'ping');
    const targetName = String(body.targetCalendarName || DEFAULT_TARGET_CALENDAR).trim() || DEFAULT_TARGET_CALENDAR;
    const importDays = Math.min(14, Math.max(1, Number(body.importDaysAhead) || 14));
    const windowStart = parseDateOnly_(body.windowStart) || startOfToday_();

    if (action === 'ping') {
      const cals = listCalendars_(targetName);
      return jsonOut_({
        ok: true,
        action: 'ping',
        calendars: cals.calendars,
        targetCalendarExists: cals.targetExists,
        syncedAt: new Date().toISOString()
      });
    }

    if (action === 'import') {
      const imp = importRealEvents_(windowStart, importDays, targetName);
      return jsonOut_({
        ok: true,
        action: 'import',
        calendars: imp.calendars,
        events: imp.events,
        syncedAt: new Date().toISOString()
      });
    }

    if (action === 'sync') {
      const desired = Array.isArray(body.desiredEvents) ? body.desiredEvents : [];
      const windowEnd = parseDateOnly_(body.windowEnd) || addDays_(windowStart, 7);
      const examWindowEnd = parseDateOnly_(body.examWindowEnd) || windowEnd;
      const maxEnd = examWindowEnd > windowEnd ? examWindowEnd : windowEnd;
      const exportSummary = reconcileTargetCalendar_(targetName, windowStart, maxEnd, desired);
      const imp = importRealEvents_(windowStart, importDays, targetName);
      return jsonOut_({
        ok: true,
        action: 'sync',
        calendars: imp.calendars,
        events: imp.events,
        exportSummary: exportSummary,
        syncedAt: new Date().toISOString()
      });
    }

    if (action === 'reset') {
      const desired = Array.isArray(body.desiredEvents) ? body.desiredEvents : [];
      const exportSummary = resetTargetCalendar_(targetName, desired);
      const imp = importRealEvents_(windowStart, importDays, targetName);
      return jsonOut_({
        ok: true,
        action: 'reset',
        calendars: imp.calendars,
        events: imp.events,
        exportSummary: exportSummary,
        syncedAt: new Date().toISOString()
      });
    }

    return jsonOut_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? String(err.message) : 'bridge_error'
    });
  }
}

/* ------------------------------------------------------------------ *
 * Helper date & fuso orario del calendario Google
 * ------------------------------------------------------------------ */

function getTz_() {
  try {
    return CalendarApp.getDefaultCalendar().getTimeZone() || Session.getScriptTimeZone() || 'Europe/Rome';
  } catch (_) {
    return Session.getScriptTimeZone() || 'Europe/Rome';
  }
}

function startOfToday_() {
  const tz = getTz_();
  const todayKey = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  return parseDateOnly_(todayKey);
}

function parseDateOnly_(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
  try {
    return Utilities.parseDate(str + ' 00:00:00', getTz_(), 'yyyy-MM-dd HH:mm:ss');
  } catch (_) {
    const p = str.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0);
  }
}

function parseDateTime_(dateStr, timeStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(timeStr || ''));
  if (!m) return parseDateOnly_(dateStr);
  try {
    return Utilities.parseDate(dateStr + ' ' + m[1] + ':' + m[2] + ':00', getTz_(), 'yyyy-MM-dd HH:mm:ss');
  } catch (_) {
    const base = parseDateOnly_(dateStr);
    if (!base) return null;
    base.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return base;
  }
}

function addDays_(d, days) {
  const tz = getTz_();
  const key = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const p = key.split('-').map(Number);
  const nextUtc = new Date(Date.UTC(p[0], p[1] - 1, p[2] + Number(days || 0)));
  const nextKey = Utilities.formatDate(nextUtc, 'UTC', 'yyyy-MM-dd');
  return parseDateOnly_(nextKey);
}

function formatDateKey_(d, tz) {
  return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
}

function minutesOfDayInTz_(d, tz) {
  const hhmm = Utilities.formatDate(d, tz, 'HH:mm');
  const p = hhmm.split(':').map(Number);
  return p[0] * 60 + p[1];
}

/* ------------------------------------------------------------------ *
 * Lettura calendari & eventi reali (Import)
 * ------------------------------------------------------------------ */

function listCalendars_(targetName) {
  const targetLower = String(targetName || '').trim().toLowerCase();
  const rawCals = CalendarApp.getAllCalendars();
  const calendars = [];
  let targetExists = false;

  for (let i = 0; i < rawCals.length; i++) {
    const cal = rawCals[i];
    if (cal.isHidden()) continue;
    const name = cal.getName() || 'Calendario';
    if (name.trim().toLowerCase() === targetLower) targetExists = true;
    calendars.push({
      id: cal.getId(),
      name: name,
      primary: cal.isMyPrimaryCalendar(),
      color: cal.getColor() || null
    });
  }
  return { calendars: calendars, targetExists: targetExists };
}

function importRealEvents_(windowStart, daysAhead, targetName) {
  const tz = getTz_();
  const targetLower = String(targetName || '').trim().toLowerCase();
  const rangeStart = new Date(windowStart.getTime());
  const rangeEnd = addDays_(windowStart, daysAhead + 1);

  const rawCals = CalendarApp.getAllCalendars();
  const calendars = [];
  const events = [];

  for (let i = 0; i < rawCals.length; i++) {
    const cal = rawCals[i];
    if (cal.isHidden()) continue;
    const calName = cal.getName() || 'Calendario';
    const calColor = cal.getColor() || null;
    calendars.push({
      id: cal.getId(),
      name: calName,
      primary: cal.isMyPrimaryCalendar(),
      color: calColor
    });

    // Anti-loop: non importiamo il calendario di output di ArachnoForge
    if (calName.trim().toLowerCase() === targetLower) continue;

    const calEvents = cal.getEvents(rangeStart, rangeEnd);
    for (let j = 0; j < calEvents.length; j++) {
      const ev = calEvents[j];
      const desc = ev.getDescription() || '';
      const managedTag = ev.getTag('af_managed') === '1' || AF_UID_RE.test(desc);
      if (managedTag) continue;

      const allDay = ev.isAllDayEvent();
      let dateKey;
      let endDateKey;
      let startMin;
      let endMin;
      let startIso;
      let endIso;

      if (allDay) {
        const s = ev.getAllDayStartDate();
        const eExcl = ev.getAllDayEndDate();
        const eIncl = new Date(eExcl.getTime() - 12 * 3600 * 1000);
        dateKey = formatDateKey_(s, tz);
        endDateKey = formatDateKey_(eIncl, tz);
        if (endDateKey < dateKey) endDateKey = dateKey;
        startMin = 0;
        endMin = 1440;
        startIso = dateKey;
        endIso = endDateKey;
      } else {
        const s = ev.getStartTime();
        const e = ev.getEndTime();
        dateKey = formatDateKey_(s, tz);
        endDateKey = formatDateKey_(e, tz);
        startMin = minutesOfDayInTz_(s, tz);
        endMin = minutesOfDayInTz_(e, tz);
        if (endDateKey > dateKey && endMin === 0) {
          endDateKey = formatDateKey_(new Date(e.getTime() - 60000), tz);
          endMin = 1440;
        }
        startIso = s.toISOString();
        endIso = e.toISOString();
      }

      let isBusy = true;
      try {
        if (ev.getTransparency && CalendarApp.Transparency && ev.getTransparency() === CalendarApp.Transparency.TRANSPARENT) {
          isBusy = false;
        }
      } catch (_) {}

      events.push({
        id: ev.getId() + '_' + dateKey + '_' + startMin,
        title: ev.getTitle() || 'Impegno',
        start: startIso,
        end: endIso,
        dateKey: dateKey,
        endDateKey: endDateKey,
        startMin: startMin,
        endMin: endMin,
        allDay: allDay,
        calendarName: calName,
        calendarColor: calColor,
        isBusy: isBusy,
        afManaged: false
      });

      if (events.length >= 250) break;
    }
    if (events.length >= 250) break;
  }

  return { calendars: calendars, events: events };
}

/* ------------------------------------------------------------------ *
 * Scrittura idempotente sul calendario secondario (Export)
 * ------------------------------------------------------------------ */

function getOrCreateTargetCalendar_(targetName) {
  const existing = CalendarApp.getCalendarsByName(targetName);
  if (existing && existing.length > 0) return existing[0];
  return CalendarApp.createCalendar(targetName, {
    summary: 'Blocchi di studio e appelli d\'esame gestiti da ArachnoForge',
    color: '#2563EB'
  });
}

function extractAfUid_(ev) {
  try {
    const tag = ev.getTag('af_uid');
    if (tag) return String(tag);
  } catch (_) {}
  const desc = ev.getDescription() || '';
  const m = AF_UID_RE.exec(desc);
  return m ? m[1] : null;
}

function isManagedEvent_(ev) {
  try {
    if (ev.getTag('af_managed') === '1') return true;
  } catch (_) {}
  return AF_UID_RE.test(ev.getDescription() || '');
}

function buildDesiredDates_(item) {
  if (item.allDay) {
    const start = parseDateOnly_(item.dateKey);
    const endExcl = addDays_(parseDateOnly_(item.endDateKey || item.dateKey), 1);
    return { start: start, end: endExcl, allDay: true };
  }
  const start = parseDateTime_(item.dateKey, item.startTime || '09:00');
  const end = parseDateTime_(item.endDateKey || item.dateKey, item.endTime || '10:00');
  return { start: start, end: end, allDay: false };
}

function applyEventColor_(ev, kind) {
  try {
    if (kind === 'EXAM') ev.setColor(CalendarApp.EventColor.RED);
    else ev.setColor(CalendarApp.EventColor.BLUE);
  } catch (_) {}
}

function createManagedEvent_(cal, item) {
  const d = buildDesiredDates_(item);
  if (!d.start || !d.end) return null;
  let ev;
  if (d.allDay) {
    ev = cal.createAllDayEvent(item.title, d.start, d.end, { description: item.description || '' });
  } else {
    ev = cal.createEvent(item.title, d.start, d.end, { description: item.description || '' });
  }
  try {
    ev.setTag('af_uid', String(item.afUid));
    ev.setTag('af_managed', '1');
  } catch (_) {}
  applyEventColor_(ev, item.kind);
  return ev;
}

function eventMatchesDesired_(ev, item) {
  if ((ev.getTitle() || '') !== (item.title || '')) return false;
  if ((ev.getDescription() || '') !== (item.description || '')) return false;
  if (ev.isAllDayEvent() !== !!item.allDay) return false;
  const d = buildDesiredDates_(item);
  if (item.allDay) {
    return ev.getAllDayStartDate().getTime() === d.start.getTime() &&
      ev.getAllDayEndDate().getTime() === d.end.getTime();
  }
  return ev.getStartTime().getTime() === d.start.getTime() &&
    ev.getEndTime().getTime() === d.end.getTime();
}

function reconcileTargetCalendar_(targetName, windowStart, maxEnd, desiredEvents) {
  const cal = getOrCreateTargetCalendar_(targetName);
  const queryStart = addDays_(windowStart, -1);
  const queryEnd = addDays_(maxEnd, 2);
  const existing = cal.getEvents(queryStart, queryEnd);

  const byUid = {};
  const duplicatesToDelete = [];
  for (let i = 0; i < existing.length; i++) {
    const ev = existing[i];
    if (!isManagedEvent_(ev)) continue;
    const uid = extractAfUid_(ev);
    if (!uid || byUid[uid]) {
      duplicatesToDelete.push(ev);
    } else {
      byUid[uid] = ev;
    }
  }

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let unchanged = 0;
  const keptUids = {};

  for (let j = 0; j < duplicatesToDelete.length; j++) {
    duplicatesToDelete[j].deleteEvent();
    deleted++;
  }

  for (let k = 0; k < desiredEvents.length; k++) {
    const item = desiredEvents[k];
    if (!item || !item.afUid) continue;
    keptUids[item.afUid] = true;
    const prev = byUid[item.afUid];
    if (!prev) {
      createManagedEvent_(cal, item);
      created++;
    } else if (eventMatchesDesired_(prev, item)) {
      unchanged++;
    } else {
      if (prev.isAllDayEvent() !== !!item.allDay) {
        prev.deleteEvent();
        createManagedEvent_(cal, item);
      } else {
        const d = buildDesiredDates_(item);
        prev.setTitle(item.title || '');
        prev.setDescription(item.description || '');
        if (d.allDay) prev.setAllDayDates(d.start, d.end);
        else prev.setTime(d.start, d.end);
        applyEventColor_(prev, item.kind);
      }
      updated++;
    }
  }

  const existingUids = Object.keys(byUid);
  for (let m = 0; m < existingUids.length; m++) {
    const uid = existingUids[m];
    if (!keptUids[uid]) {
      byUid[uid].deleteEvent();
      deleted++;
    }
  }

  return {
    calendarName: targetName,
    created: created,
    updated: updated,
    deleted: deleted,
    unchanged: unchanged,
    at: new Date().toISOString()
  };
}

function resetTargetCalendar_(targetName, desiredEvents) {
  const existingCals = CalendarApp.getCalendarsByName(targetName);
  let deleted = 0;
  let cal = existingCals && existingCals.length > 0 ? existingCals[0] : null;
  if (cal) {
    const now = startOfToday_();
    const events = cal.getEvents(addDays_(now, -7), addDays_(now, 365));
    for (let i = 0; i < events.length; i++) {
      if (isManagedEvent_(events[i])) {
        events[i].deleteEvent();
        deleted++;
      }
    }
  }

  let created = 0;
  if (desiredEvents && desiredEvents.length > 0) {
    cal = cal || getOrCreateTargetCalendar_(targetName);
    for (let k = 0; k < desiredEvents.length; k++) {
      if (desiredEvents[k] && desiredEvents[k].afUid) {
        createManagedEvent_(cal, desiredEvents[k]);
        created++;
      }
    }
  }

  return {
    calendarName: targetName,
    created: created,
    updated: 0,
    deleted: deleted,
    unchanged: 0,
    at: new Date().toISOString()
  };
}
