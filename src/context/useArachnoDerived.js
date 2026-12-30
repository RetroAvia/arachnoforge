// =====================================================================
// ArachnoForge — src/context/useArachnoDerived.js (V60)
// Compositore snello dei 3 hook derivati per dominio:
//   - derived/useCalendarDerived.js
//   - derived/usePlannerDerived.js
//   - derived/useProgressionDerived.js
// Con tick temporale adattivo (solo su tab visibile).
// =====================================================================
import { useMemo, useEffect, useState } from 'react';
import { computeBloodPactPenalty } from '../utils/xpEngine.js';
import { buildKarenPlanContext } from '../services/karenEngine/planContext.js';
import { getDateKey } from '../utils/dateUtils.js';
import { isMaxCarnageActive } from '../utils/maxCarnage.js';
import { useCalendarDerived, useGoogleCalendarExportPreview } from './derived/useCalendarDerived.js';
import { usePlannerDerived } from './derived/usePlannerDerived.js';
import { useProgressionDerived } from './derived/useProgressionDerived.js';

export function useArachnoDerived({
  state,
  karenBrain,
  karenFocusDirective,
  hydrationEpoch,
  dispatch,
  pushToast,
  audio,
  timerCtxRef
}) {
  const [nowTick, setNowTick] = useState(0);

  const needsFastTick =
    (Array.isArray(state.campus?.semestri) && state.campus.semestri.length > 0) ||
    isMaxCarnageActive(state.profile) ||
    state.settings?.googleCalendar?.enabled === true;

  // V60 — Tick adattivo: 60s solo se serve aggiornare lezioni live / Carnage / GCal,
  // altrimenti 5 min. In pausa quando il tab non è visibile; riallineato al rientro.
  useEffect(() => {
    const intervalMs = needsFastTick ? 60_000 : 300_000;
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setNowTick((n) => n + 1);
      }
    }, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowTick((n) => n + 1);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      clearInterval(id);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [needsFastTick]);

  const dayKey = getDateKey();

  const {
    calendar,
    gcalSettings,
    gcalState,
    calendarVisibleByDate,
    calendarBusyProvider,
    calendarBusyKey,
    googleCalendarTodayEvents,
    googleCalendarTomorrowEvents
  } = useCalendarDerived({ state, dayKey });

  const {
    recoveryDayActive,
    materiePiano,
    spiderSense,
    calibration,
    todayMinutesByMode,
    campusSnapshot,
    recentExerciseMinutesByMateria,
    karenAutoRouter,
    primaryTarget,
    backlinksByKey,
    examAndPlanMeta,
    planInputs
  } = usePlannerDerived({
    state,
    karenBrain,
    calendar,
    calendarBusyProvider,
    calendarBusyKey,
    dayKey,
    nowTick,
    timerCtxRef
  });

  const {
    progression,
    skillEffects,
    activityAndGamification,
    carnageAndWebSling
  } = useProgressionDerived({
    state,
    calibrationHoursPerDay: calibration.hoursPerDay,
    dayKey,
    nowTick,
    hydrationEpoch,
    dispatch,
    pushToast,
    audio
  });

  const googleCalendarExportPreview = useGoogleCalendarExportPreview({
    gcalSettings,
    materiePiano,
    planToday: karenAutoRouter.today,
    planTimeline: karenAutoRouter.timeline,
    campus: state.campus,
    gcalState,
    dayKey,
    nowTick
  });

  const karenPlanContext = useMemo(
    () =>
      buildKarenPlanContext({
        planToday: karenAutoRouter.today,
        quotas: karenAutoRouter.quotas,
        materie: materiePiano,
        campus: campusSnapshot,
        streak: activityAndGamification.streak,
        starLog: state.starLog,
        todayKey: dayKey,
        techniqueMemory: activityAndGamification.techniqueMemory
      }),
    [
      karenAutoRouter.today,
      karenAutoRouter.quotas,
      materiePiano,
      campusSnapshot,
      activityAndGamification.streak,
      state.starLog,
      dayKey,
      activityAndGamification.techniqueMemory
    ]
  );

  const derived = useMemo(
    () => ({
      ...examAndPlanMeta,
      ...activityAndGamification,
      ...carnageAndWebSling,
      googleCalendarTodayEvents,
      googleCalendarTomorrowEvents,
      googleCalendarExportPreview,
      backlinksByKey,
      recoveryDayActive,
      todayMinutesByMode,
      upcomingReviews: spiderSense.upcomingReviews,
      allTrackedReviews: spiderSense.allTrackedReviews,
      memoryRadar: spiderSense.memoryRadar,
      goblinMaterie: spiderSense.goblinMaterie,
      totalBankedXp: progression.totalBankedXp,
      rankTitle: progression.rankTitle,
      rankMeta: progression.rankMeta,
      xpNeeded: progression.xpNeeded,
      xpPct: progression.xpPct,
      skillEffects,
      effectiveBloodPactPenalty: computeBloodPactPenalty(skillEffects.bloodPactReduction),
      materiePiano,
      karenQuotas: karenAutoRouter.quotas,
      karenQuotaByMateriaId: karenAutoRouter.byMateriaId,
      karenEventHorizonList: karenAutoRouter.eventHorizonList,
      karenDailyFocusIds: karenAutoRouter.dailyFocusIds,
      karenMonotaskActive: karenAutoRouter.monotaskActive,
      karenDailyFocusQuotas: karenAutoRouter.dailyFocusQuotas,
      karenQueuedQuotas: karenAutoRouter.queuedQuotas,
      karenFrozenQuotas: karenAutoRouter.frozenQuotas,
      karenBudget: karenAutoRouter.budget,
      karenCumulativeOverload: karenAutoRouter.cumulativeOverload,
      karenSintesi: karenAutoRouter.sintesi,
      planToday: karenAutoRouter.today,
      planReviews: karenAutoRouter.reviews,
      planTimeline: karenAutoRouter.timeline,
      primaryTarget,
      karenAdaptiveTimerActive: !!karenFocusDirective,
      karenFocusDirective,
      calibration,
      campus: campusSnapshot,
      karenPlanContext,
      planInputs,
      googleCalendarEventsByDate: calendarVisibleByDate,
      recentExerciseMinutesByMateria
    }),
    [
      examAndPlanMeta,
      activityAndGamification,
      carnageAndWebSling,
      googleCalendarTodayEvents,
      googleCalendarTomorrowEvents,
      googleCalendarExportPreview,
      backlinksByKey,
      recoveryDayActive,
      todayMinutesByMode,
      spiderSense,
      progression,
      skillEffects,
      materiePiano,
      karenAutoRouter,
      primaryTarget,
      karenFocusDirective,
      calibration,
      campusSnapshot,
      karenPlanContext,
      planInputs,
      calendarVisibleByDate,
      recentExerciseMinutesByMateria
    ]
  );

  return { derived, dayKey, campusSnapshot, spiderSense, karenAutoRouter, primaryTarget, materiePiano };
}
