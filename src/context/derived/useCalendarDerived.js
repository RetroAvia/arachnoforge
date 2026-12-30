// =====================================================================
// ArachnoForge — src/context/derived/useCalendarDerived.js (V60)
// Hook derivato dedicato a Campus calendar e Google Calendar.
// =====================================================================
import { useMemo } from 'react';
import { buildCampusCalendar } from '../../utils/campusEngine.js';
import {
  buildCalendarBusyProvider,
  computeCalendarBusyByDate,
  buildCalendarExportPayload
} from '../../utils/googleCalendar.js';
import { addDaysToDateOnly } from '../../utils/dateUtils.js';

export function useCalendarDerived({ state, dayKey }) {
  const calendar = useMemo(() => buildCampusCalendar(state.campus, state.materie), [state.campus, state.materie]);

  const gcalSettings = state.settings?.googleCalendar;
  const gcalState = state.googleCalendar;

  const calendarVisibleByDate = useMemo(() => {
    if (!gcalSettings?.enabled) return new Map();
    return computeCalendarBusyByDate(gcalState?.events, gcalSettings, { todayKey: dayKey, daysAhead: 21 });
  }, [gcalSettings, gcalState?.events, dayKey]);

  const calendarBusyProvider = useMemo(
    () => buildCalendarBusyProvider(gcalState, gcalSettings, { todayKey: dayKey, daysAhead: 30 }),
    [gcalState, gcalSettings, dayKey]
  );

  const calendarBusyKey = useMemo(() => {
    if (!calendarBusyProvider) return 'off';
    const entries = [];
    calendarBusyProvider.map.forEach((v, k) => {
      entries.push(`${k}:${v.deductionHours}:${v.freeWindowHours}:${v.allDayReductionRatio}:${v.blockedFull ? 1 : 0}`);
    });
    return entries.join('|') || 'empty';
  }, [calendarBusyProvider]);

  const tomorrowEvents = useMemo(() => {
    const tomorrowKey = addDaysToDateOnly(dayKey, 1);
    return calendarVisibleByDate.get(tomorrowKey)?.visibleEvents || [];
  }, [calendarVisibleByDate, dayKey]);

  const todayEvents = useMemo(() => calendarVisibleByDate.get(dayKey)?.visibleEvents || [], [calendarVisibleByDate, dayKey]);

  return {
    calendar,
    gcalSettings,
    gcalState,
    calendarVisibleByDate,
    calendarBusyProvider,
    calendarBusyKey,
    googleCalendarTodayEvents: todayEvents,
    googleCalendarTomorrowEvents: tomorrowEvents
  };
}

export function useGoogleCalendarExportPreview({
  gcalSettings,
  materiePiano,
  planToday,
  planTimeline,
  campus,
  gcalState,
  dayKey,
  nowTick
}) {
  return useMemo(() => {
    if (!gcalSettings?.enabled) return null;
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return buildCalendarExportPayload({
      materie: materiePiano,
      planToday,
      planTimeline,
      campus,
      googleCalendarState: gcalState,
      gcalSettings,
      todayKey: dayKey,
      nowMinutes
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gcalSettings, materiePiano, planToday, planTimeline, campus, gcalState, dayKey, nowTick]);
}
