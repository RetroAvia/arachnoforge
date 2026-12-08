// =====================================================================
// ArachnoForge — src/services/googleCalendarClient.js (V47)
// Client per la Supabase Edge Function `google-calendar-bridge`.
// =====================================================================
import { supabase } from '../utils/supabaseClient.js';

function isAuthError(err) {
  if (!err) return false;
  const message = String(err.message || err.error || '').toLowerCase();
  const status = err.status || err.code || err.context?.status;
  return (
    status === 401 ||
    status === 'PGRST301' ||
    message.includes('jwt') ||
    message.includes('token') ||
    message.includes('sessione non valida')
  );
}

async function resolveInvokeErrorMessage(err, fallback) {
  if (!err) return fallback;
  try {
    if (err.context && typeof err.context.json === 'function') {
      const body = await err.context.clone().json();
      if (body?.error) return body.error;
    }
  } catch {
    // Corpo non JSON o già letto.
  }
  return err.message || fallback;
}

export async function invokeGoogleCalendarBridge(payload) {
  let { data, error } = await supabase.functions.invoke('google-calendar-bridge', { body: payload });
  if (error && isAuthError(error)) {
    const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
    if (!refreshErr && refreshed?.session) {
      ({ data, error } = await supabase.functions.invoke('google-calendar-bridge', { body: payload }));
    }
  }
  if (error) {
    const msg = await resolveInvokeErrorMessage(error, 'Errore di comunicazione con il bridge Google Calendar.');
    throw new Error(msg);
  }
  if (!data || data.ok !== true) {
    throw new Error(data?.error || 'Risposta non valida dal bridge Google Calendar.');
  }
  return data;
}

export function pingGoogleCalendar({ targetCalendarName, importDaysAhead = 14 } = {}) {
  return invokeGoogleCalendarBridge({
    action: 'ping',
    targetCalendarName,
    importDaysAhead
  });
}

export function importGoogleCalendar({ targetCalendarName, importDaysAhead = 14, windowStart } = {}) {
  return invokeGoogleCalendarBridge({
    action: 'import',
    targetCalendarName,
    importDaysAhead,
    windowStart
  });
}

export function syncGoogleCalendar({
  targetCalendarName,
  importDaysAhead = 14,
  windowStart,
  windowEnd,
  examWindowEnd,
  desiredEvents = []
} = {}) {
  return invokeGoogleCalendarBridge({
    action: 'sync',
    targetCalendarName,
    importDaysAhead,
    windowStart,
    windowEnd,
    examWindowEnd,
    desiredEvents
  });
}

export function resetGoogleCalendar({
  targetCalendarName,
  importDaysAhead = 14,
  windowStart,
  desiredEvents = []
} = {}) {
  return invokeGoogleCalendarBridge({
    action: 'reset',
    targetCalendarName,
    importDaysAhead,
    windowStart,
    desiredEvents
  });
}
