// =====================================================================
// ArachnoForge — src/state/v47Handlers.js
// Gestori puri V47 — Integrazione Bidirezionale Google Calendar:
//  - UPDATE_GCAL_SETTINGS: aggiorna preferenze (filtri, finestra, peso)
//  - SAVE_GCAL_SYNC: salva eventi importati, calendari e riepilogo export
//  - CLEAR_GCAL_CACHE: pulisce la cache eventi locale mantenendo le opzioni
// =====================================================================
import { sanitizeSettings } from '../data/defaultSchema.js';
import {
  sanitizeGoogleCalendarSettings,
  normalizeGoogleCalendarState,
  createDefaultGoogleCalendarState
} from '../utils/googleCalendar.js';
import { nowIso } from '../utils/dateUtils.js';
import { pushLog } from './reducerShared.js';

export function handleUpdateGoogleCalendarSettings(state, action) {
  const patch = action.payload && typeof action.payload === 'object' ? action.payload : {};
  const nextGcal = sanitizeGoogleCalendarSettings({
    ...(state.settings?.googleCalendar || {}),
    ...patch
  });
  const settings = sanitizeSettings({
    ...state.settings,
    googleCalendar: nextGcal
  });
  return {
    ...state,
    settings
  };
}

export function handleSaveGoogleCalendarSync(state, action) {
  const p = action.payload && typeof action.payload === 'object' ? action.payload : {};
  const prevGcalState = state.googleCalendar || createDefaultGoogleCalendarState();
  const syncedAt = typeof p.syncedAt === 'string' && Number.isFinite(Date.parse(p.syncedAt)) ? p.syncedAt : nowIso();

  const nextGcalState = normalizeGoogleCalendarState({
    events: Array.isArray(p.events) ? p.events : prevGcalState.events,
    calendars: Array.isArray(p.calendars) ? p.calendars : prevGcalState.calendars,
    lastSyncedAt: syncedAt,
    lastExportHash: typeof p.exportHash === 'string' ? p.exportHash : prevGcalState.lastExportHash,
    lastExportSummary: p.exportSummary !== undefined ? p.exportSummary : prevGcalState.lastExportSummary
  });

  const nextGcalSettings = sanitizeGoogleCalendarSettings({
    ...(state.settings?.googleCalendar || {}),
    lastSyncAt: syncedAt,
    lastImportCount: nextGcalState.events.length,
    ...(Number.isFinite(Number(p.exportedCount)) ? { lastExportCount: Math.max(0, Math.round(Number(p.exportedCount))) } : {})
  });
  const settings = sanitizeSettings({
    ...state.settings,
    googleCalendar: nextGcalSettings
  });

  const sum = nextGcalState.lastExportSummary;
  const exportDetails = sum
    ? ` · Export (${sum.created || 0} creati, ${sum.updated || 0} aggiornati, ${sum.deleted || 0} rimossi)`
    : '';
  const logMsg = `Google Calendar sincronizzato: ${nextGcalState.events.length} impegni letti${exportDetails}.`;

  return {
    ...state,
    settings,
    googleCalendar: nextGcalState,
    combatLog: p.silent ? state.combatLog : pushLog(state.combatLog, logMsg, 'SYSTEM')
  };
}

export function handleClearGoogleCalendarCache(state) {
  const nextGcalSettings = sanitizeGoogleCalendarSettings({
    ...(state.settings?.googleCalendar || {}),
    lastSyncAt: null,
    lastImportCount: 0,
    lastExportCount: 0
  });
  return {
    ...state,
    settings: sanitizeSettings({ ...state.settings, googleCalendar: nextGcalSettings }),
    googleCalendar: createDefaultGoogleCalendarState(),
    combatLog: pushLog(state.combatLog, 'Cache Google Calendar locale azzerata.', 'SYSTEM')
  };
}
