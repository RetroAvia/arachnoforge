// =====================================================================
// ArachnoForge — src/hooks/useGoogleCalendarSync.js (V47)
// Controller condiviso per la sincronizzazione bidirezionale Google Calendar.
// =====================================================================
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  pingGoogleCalendar,
  syncGoogleCalendar,
  resetGoogleCalendar
} from '../services/googleCalendarClient.js';
import { buildCalendarExportPayload } from '../utils/googleCalendar.js';
import { getDateKey, localDateKeyOf } from '../utils/dateUtils.js';

const AUTO_SYNC_COOLDOWN_MS = 30 * 60 * 1000;

export function useGoogleCalendarSync({
  state,
  derived,
  actions,
  storageMode,
  cloudReady,
  pushToast
}) {
  const [syncing, setSyncing] = useState(false);
  const [lastError, setLastError] = useState(null);
  const [pingResult, setPingResult] = useState(null);
  const inFlightRef = useRef(false);
  const lastAutoAttemptMsRef = useRef(0);

  const stateRef = useRef(state);
  stateRef.current = state;
  const derivedRef = useRef(derived);
  derivedRef.current = derived;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const ensureCloudAvailable = useCallback(
    (interactive) => {
      if (storageMode !== 'cloud') {
        const msg =
          storageMode === 'guest'
            ? 'La sincronizzazione Google Calendar richiede un account Cloud (non disponibile in Modalità Ospite).'
            : 'Sincronizzazione Google Calendar disabilitata nella Sandbox Admin.';
        if (interactive) {
          setLastError(msg);
          pushToast(msg, 'info');
        }
        return false;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const msg = 'Sei offline: impossibile contattare Google Calendar ora.';
        if (interactive) {
          setLastError(msg);
          pushToast(msg, 'info');
        }
        return false;
      }
      return true;
    },
    [storageMode, pushToast]
  );

  const buildPayload = useCallback(() => {
    const s = stateRef.current;
    const d = derivedRef.current;
    const now = new Date();
    const todayKey = getDateKey(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return buildCalendarExportPayload({
      materie: d?.materiePiano || s?.materie || [],
      planToday: d?.planToday || null,
      planTimeline: d?.planTimeline || [],
      campus: s?.campus || null,
      googleCalendarState: s?.googleCalendar || null,
      gcalSettings: s?.settings?.googleCalendar || null,
      todayKey,
      nowMinutes
    });
  }, []);

  const testConnection = useCallback(async () => {
    if (inFlightRef.current || !ensureCloudAvailable(true)) return null;
    inFlightRef.current = true;
    setSyncing(true);
    setLastError(null);
    try {
      const gcal = stateRef.current?.settings?.googleCalendar || {};
      const res = await pingGoogleCalendar({
        targetCalendarName: gcal.targetCalendarName,
        importDaysAhead: gcal.importDaysAhead || 14
      });
      setPingResult(res);
      if (Array.isArray(res.calendars)) {
        actionsRef.current.saveGoogleCalendarSync({
          calendars: res.calendars,
          syncedAt: res.syncedAt,
          silent: true
        });
      }
      pushToast(
        `Bridge connesso: ${res.calendars?.length || 0} calendari trovati${res.targetCalendarExists ? ` · "${gcal.targetCalendarName}" pronto` : ` · "${gcal.targetCalendarName}" verrà creato alla prima sync`}.`,
        'success'
      );
      return res;
    } catch (err) {
      const msg = err?.message || 'Verifica connessione fallita.';
      setLastError(msg);
      pushToast(msg, 'danger');
      return null;
    } finally {
      inFlightRef.current = false;
      setSyncing(false);
    }
  }, [ensureCloudAvailable, pushToast]);

  const syncNow = useCallback(
    async ({ silent = false } = {}) => {
      if (inFlightRef.current) return null;
      if (!ensureCloudAvailable(!silent)) return null;
      inFlightRef.current = true;
      setSyncing(true);
      setLastError(null);
      try {
        const gcal = stateRef.current?.settings?.googleCalendar || {};
        const exportPayload = buildPayload();
        const res = await syncGoogleCalendar({
          targetCalendarName: exportPayload.calendarName,
          importDaysAhead: gcal.importDaysAhead || 14,
          windowStart: exportPayload.windowStart,
          windowEnd: exportPayload.windowEnd,
          examWindowEnd: exportPayload.examWindowEnd,
          desiredEvents: exportPayload.events
        });

        actionsRef.current.saveGoogleCalendarSync({
          events: res.events || [],
          calendars: res.calendars || [],
          syncedAt: res.syncedAt,
          exportHash: exportPayload.hash,
          exportSummary: res.exportSummary || null,
          exportedCount: exportPayload.events.length,
          silent
        });

        if (!silent) {
          const sum = res.exportSummary || {};
          pushToast(
            `Google Calendar sincronizzato: ${res.events?.length || 0} impegni letti · ${exportPayload.studyBlockCount} blocchi studio, ${exportPayload.examCount} appelli (${sum.created || 0} nuovi, ${sum.updated || 0} agg.).`,
            'success'
          );
        }
        return res;
      } catch (err) {
        const msg = err?.message || 'Sincronizzazione Google Calendar non riuscita.';
        setLastError(msg);
        if (!silent) pushToast(msg, 'danger');
        return null;
      } finally {
        inFlightRef.current = false;
        setSyncing(false);
      }
    },
    [ensureCloudAvailable, buildPayload, pushToast]
  );

  const resetAndRebuild = useCallback(
    async ({ rebuild = true } = {}) => {
      if (inFlightRef.current || !ensureCloudAvailable(true)) return null;
      inFlightRef.current = true;
      setSyncing(true);
      setLastError(null);
      try {
        const gcal = stateRef.current?.settings?.googleCalendar || {};
        const exportPayload = buildPayload();
        const desired = rebuild ? exportPayload.events : [];
        const res = await resetGoogleCalendar({
          targetCalendarName: exportPayload.calendarName,
          importDaysAhead: gcal.importDaysAhead || 14,
          windowStart: exportPayload.windowStart,
          desiredEvents: desired
        });

        actionsRef.current.saveGoogleCalendarSync({
          events: res.events || [],
          calendars: res.calendars || [],
          syncedAt: res.syncedAt,
          exportHash: rebuild ? exportPayload.hash : null,
          exportSummary: res.exportSummary || null,
          exportedCount: desired.length,
          silent: false
        });

        const sum = res.exportSummary || {};
        pushToast(
          rebuild
            ? `Calendario "${exportPayload.calendarName}" ricostruito (${sum.deleted || 0} rimossi, ${sum.created || 0} creati).`
            : `Eventi ArachnoForge rimossi da "${exportPayload.calendarName}" (${sum.deleted || 0} eliminati).`,
          'success'
        );
        return res;
      } catch (err) {
        const msg = err?.message || 'Pulizia calendario non riuscita.';
        setLastError(msg);
        pushToast(msg, 'danger');
        return null;
      } finally {
        inFlightRef.current = false;
        setSyncing(false);
      }
    },
    [ensureCloudAvailable, buildPayload, pushToast]
  );

  // Auto-sync leggera (al massimo ogni 30 min o al cambio giorno, solo in Cloud).
  const gcalEnabled = state?.settings?.googleCalendar?.enabled === true;
  const autoSyncEnabled = state?.settings?.googleCalendar?.autoSyncEnabled === true;
  const lastSyncAt = state?.settings?.googleCalendar?.lastSyncAt || null;

  useEffect(() => {
    if (!cloudReady || !gcalEnabled || !autoSyncEnabled || storageMode !== 'cloud') return;
    const nowMs = Date.now();
    if (nowMs - lastAutoAttemptMsRef.current < AUTO_SYNC_COOLDOWN_MS) return;

    const todayKey = getDateKey();
    const lastDay = localDateKeyOf(lastSyncAt);
    const lastMs = lastSyncAt ? Date.parse(lastSyncAt) : 0;
    const stale = !lastSyncAt || !Number.isFinite(lastMs) || lastDay !== todayKey || nowMs - lastMs >= AUTO_SYNC_COOLDOWN_MS;
    if (!stale) return;

    lastAutoAttemptMsRef.current = nowMs;
    syncNow({ silent: true });
  }, [cloudReady, gcalEnabled, autoSyncEnabled, lastSyncAt, storageMode, syncNow]);

  return useMemo(
    () => ({
      syncing,
      lastError,
      pingResult,
      testConnection,
      syncNow,
      resetAndRebuild
    }),
    [syncing, lastError, pingResult, testConnection, syncNow, resetAndRebuild]
  );
}
