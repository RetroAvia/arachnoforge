// =====================================================================
// ArachnoForge — src/context/useArachnoDerived.js (V46)
// Estrae tutti i calcoli derivati e gli hook secondari dal Provider
// principale (`ArachnoForgeContext.jsx`): Spider-Sense, Auto-Router,
// Exam Readiness, Bounty Board, Tecniche, Backlink Nodi e Giornata Leggera.
// =====================================================================
import { useMemo, useEffect, useState } from 'react';
import {
  computeBloodPactPenalty,
  FATIGUE_STAMINA_THRESHOLD
} from '../utils/xpEngine.js';
import { computeSkillEffects } from '../data/techTree.js';
import { computeCalibration } from '../utils/calibration.js';
import { computeExamReadiness } from '../utils/examReadiness.js';
import { materiaSintesiPlan } from '../utils/sintesiEngine.js';
import { computeCampusSnapshot, FASE, buildCampusCalendar } from '../utils/campusEngine.js';
import { withPlanningDates, appelloDaChiudere } from '../utils/appelli.js';
import { buildKarenPlanContext } from '../services/karenEngine/planContext.js';
import { streakStatus, restAllowance } from '../utils/streakEngine.js';
import { isBountyTarget, computeFriction } from '../utils/friction.js';
import { getDateKey, daysUntilDateOnly, mondayOfDateKey, addDaysToDateOnly } from '../utils/dateUtils.js';
import {
  buildCalendarBusyProvider,
  computeCalendarBusyByDate,
  buildCalendarExportPayload
} from '../utils/googleCalendar.js';
import { evaluateTrophies } from '../data/trophies.js';
import { useProgression } from '../hooks/useProgression.js';
import { useSpiderSense } from '../hooks/useSpiderSense.js';
import { useKarenAutoRouter } from '../hooks/useKarenAutoRouter.js';
import { computePrimaryTarget } from '../utils/karenSuggestor.js';
import { useAchievements } from '../hooks/useAchievements.js';
import { isMaxCarnageActive, isCarnageHour } from '../utils/maxCarnage.js';
import { canClaimWebSling } from '../utils/webSling.js';
import { computeTechniqueMemory } from '../utils/techniqueMemory.js';
import { buildBacklinkIndex } from '../utils/nodeGraph.js';
import { BURNOUT_MINUTES_THRESHOLD } from '../state/reducer.js';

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

  useEffect(() => {
    const id = setInterval(() => setNowTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const evaluatedTrophies = useMemo(
    () => evaluateTrophies(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.profile, state.materie, state.starLog, state.trophies, state.inventory, state.gradeHistory]
  );

  const unlockedTrophyIds = useMemo(() => new Set(state.trophies.map((t) => t.id)), [state.trophies]);

  useAchievements({ evaluated: evaluatedTrophies, unlockedIds: unlockedTrophyIds, dispatch, pushToast, audio });
  const progression = useProgression(state.profile, pushToast, audio, hydrationEpoch);

  const skillEffects = useMemo(
    () => computeSkillEffects(state.profile.unlockedSkills),
    [state.profile.unlockedSkills]
  );

  const dayKey = getDateKey();
  const recoveryDayActive = state.settings?.recoveryDayKey === dayKey;
  const materiePiano = useMemo(() => withPlanningDates(state.materie, dayKey), [state.materie, dayKey]);
  const spiderSense = useSpiderSense(materiePiano, dayKey);

  const calibration = useMemo(
    () => computeCalibration(state),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.starLog, state.materie, state.campus, state.settings.capacitaManuale, state.settings.giorniRiposo, dayKey]
  );

  const karenLoadAdjustmentPct =
    karenBrain.directives && Number.isFinite(karenBrain.directives.mission_control?.load_adjustment_pct)
      ? karenBrain.directives.mission_control.load_adjustment_pct
      : 0;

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

  const { doneToday, doneKey, todayMinutesByMode } = useMemo(() => {
    const map = new Map();
    const perModo = { SINTESI: 0, STUDIO: 0, RIPASSO: 0, ESERCIZI: 0, ALTRO: 0 };
    const materieById = new Map(state.materie.map((m) => [m.id, m]));
    state.starLog.forEach((e) => {
      if (!e || e.type !== 'FOCUS_SESSION' || e.dateKey !== dayKey) return;
      const min = Number(e.minutes) || 0;
      const modo = perModo[e.workMode] != null ? e.workMode : 'ALTRO';
      perModo[e.simulazione ? 'ESERCIZI' : modo] += min;
      if (!e.materiaId) return;
      const d = map.get(e.materiaId) || { sintesi: 0, studio: 0, esercizi: 0, ripasso: 0, altro: 0 };
      const h = min / 60;
      const m = materieById.get(e.materiaId);
      const senzaNodi = !m || !Array.isArray(m.sfide) || m.sfide.length === 0;
      const suNodo = !!e.sfidaId || senzaNodi;
      if (e.simulazione) d.altro += h;
      else if (e.workMode === 'SINTESI') d.sintesi += h;
      else if (e.workMode === 'RIPASSO') d.ripasso += h;
      else if ((e.workMode === 'STUDIO' || e.workMode === 'ESERCIZI') && suNodo) d[e.workMode === 'ESERCIZI' ? 'esercizi' : 'studio'] += h;
      else d.altro += h;
      map.set(e.materiaId, d);
    });
    const key = [...map.entries()]
      .map(([id, d]) => `${id}:${Math.round((d.sintesi + d.studio + d.esercizi + d.ripasso + d.altro) * 60)}`)
      .join('|');
    return { doneToday: map, doneKey: key, todayMinutesByMode: perModo };
  }, [state.starLog, state.materie, dayKey]);

  const campusSnapshot = useMemo(
    () => computeCampusSnapshot(state.campus, new Date(), state.materie, state.starLog, { ritmoSintesi: calibration.sintesiPagesPerHourRaw }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.campus, state.materie, state.starLog, nowTick, calibration.sintesiPagesPerHourRaw]
  );

  const sintesiLezioni = useMemo(() => {
    if (campusSnapshot.fase !== FASE.LEZIONI || campusSnapshot.coda.length === 0) return null;
    return campusSnapshot.coda.map((l) => ({ materiaId: l.materiaId, ore: (l.sintesiMancanteMin || 0) / 60 }));
  }, [campusSnapshot]);

  const karenAutoRouter = useKarenAutoRouter(materiePiano, {
    calibration,
    loadAdjustmentPct: karenLoadAdjustmentPct,
    recoveryDay: recoveryDayActive,
    sintesiLezioni,
    lessonPhase: campusSnapshot.fase === FASE.LEZIONI,
    calendar,
    calendarBusyOf: calendarBusyProvider?.busyOf || null,
    calendarBusyKey,
    doneToday,
    doneKey
  });

  const focusTopId = karenAutoRouter.dailyFocusQuotas[0]?.materiaId ?? null;
  const primaryTarget = useMemo(
    () => computePrimaryTarget(materiePiano, calibration, focusTopId, karenAutoRouter.byMateriaId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [materiePiano, calibration, focusTopId, karenAutoRouter.byMateriaId, dayKey]
  );

  const staminaReadinessScore =
    karenBrain.readinessKnown && karenBrain.briefing && karenBrain.briefing.date === karenBrain.todayStr && Number.isFinite(Number(karenBrain.readinessScore))
      ? Number(karenBrain.readinessScore)
      : null;

  useEffect(() => {
    timerCtxRef.current = {
      primaryTargetMateriaId: primaryTarget ? primaryTarget.materia.id : null,
      capacityHours: Number(calibration.hoursPerDay) > 0 ? Number(calibration.hoursPerDay) : 4.5,
      readinessScore: staminaReadinessScore,
      lessonMateriaIds: (campusSnapshot.coda || []).map((l) => l.materiaId)
    };
  }, [primaryTarget, calibration.hoursPerDay, staminaReadinessScore, campusSnapshot.coda, timerCtxRef]);

  const backlinksByKey = useMemo(() => buildBacklinkIndex(state.materie), [state.materie]);

  const derived = useMemo(() => {
    const fatigued = state.profile.stamina < FATIGUE_STAMINA_THRESHOLD;
    const upcomingExams = materiePiano
      .filter((m) => m && m.examDate && !m.examPassed && (daysUntilDateOnly(m.examDate) ?? -1) >= 0)
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
    const nextExam = upcomingExams[0] || null;

    let trajectory = 'GREEN';
    upcomingExams
      .filter((m) => (daysUntilDateOnly(m.examDate) ?? 99) <= 30)
      .forEach((m) => {
        const q = karenAutoRouter.byMateriaId.get(m.id);
        if (q?.status === 'CRITICO') trajectory = 'RED';
        else if (q?.status === 'ATTENZIONE' && trajectory !== 'RED') trajectory = 'YELLOW';
      });

    const unlockedAtById = new Map(state.trophies.map((r) => [r.id, r.unlockedAt]));
    const trophyList = evaluatedTrophies.map((t) => ({
      ...t,
      unlockedAt: unlockedAtById.get(t.id) || null
    }));

    const bountyTargets = state.materie
      .filter((m) => m && !m.examPassed)
      .flatMap((m) => (Array.isArray(m.sfide) ? m.sfide : []).map((s) => ({ materia: m, sfida: s })))
      .filter(({ sfida }) => (sfida.tentativiSuccessi || 0) + (sfida.tentativiFalliti || 0) >= 3 && isBountyTarget(sfida))
      .map(({ materia, sfida }) => ({
        materiaId: materia.id,
        materiaNome: materia.nome,
        sfidaId: sfida.id,
        sfidaNome: sfida.nome,
        friction: computeFriction(sfida.tentativiSuccessi, sfida.tentativiFalliti)
      }))
      .sort((a, b) => b.friction - a.friction)
      .slice(0, 5);

    const todayKey = dayKey;
    const todayMinutes = state.starLog
      .filter((e) => e.type === 'FOCUS_MINUTES' && e.dateKey === todayKey)
      .reduce((sum, e) => sum + e.minutes, 0);
    const capacityMin = Math.round((Number(calibration.hoursPerDay) || 4.5) * 60);
    const burnoutThresholdMin = Math.max(BURNOUT_MINUTES_THRESHOLD, Math.round(capacityMin * 1.5));
    const burnoutRisk = todayMinutes > burnoutThresholdMin;

    const radarByMateriaId = new Map(spiderSense.memoryRadar.byMateria.map((r) => [r.materiaId, r]));
    const examReadinessByMateriaId = new Map(
      materiePiano
        .filter((m) => m && !m.examPassed)
        .map((m) => [
          m.id,
          computeExamReadiness(m, radarByMateriaId.get(m.id) || null, calibration, { planQuota: karenAutoRouter.byMateriaId.get(m.id) || null, todayKey })
        ])
    );
    const nextExamReadiness = nextExam ? examReadinessByMateriaId.get(nextExam.id) || null : null;

    const sintesiPlanByMateriaId = new Map(
      materiePiano
        .filter((m) => m && !m.examPassed)
        .map((m) => [m.id, materiaSintesiPlan(m, calibration, { chiusuraAppunti: karenAutoRouter.byMateriaId.get(m.id)?.chiusuraAppuntiDateKey })])
    );

    const streak = streakStatus(state.profile, { todayKey, todayMinutes, restDaysPerWeek: restAllowance(state.settings) });
    const appelliDaChiudere = state.materie.map((m) => appelloDaChiudere(m, todayKey)).filter(Boolean);
    const tomorrowPlanToday = state.tomorrowPlan && state.tomorrowPlan.dateKey === todayKey ? state.tomorrowPlan : null;
    const dayClosedToday = (state.dayClosures || []).some((c) => c.dateKey === todayKey);
    const weekKey = mondayOfDateKey(todayKey);

    const planInputs = {
      calibration,
      loadAdjustmentPct: karenLoadAdjustmentPct,
      recoveryDay: recoveryDayActive,
      sintesiLezioni,
      lessonPhase: campusSnapshot.fase === FASE.LEZIONI,
      calendar,
      calendarBusyOf: calendarBusyProvider?.busyOf || null,
      doneToday,
      todayKey
    };

    const tomorrowKey = addDaysToDateOnly(todayKey, 1);
    const googleCalendarTodayEvents = calendarVisibleByDate.get(todayKey)?.visibleEvents || [];
    const googleCalendarTomorrowEvents = calendarVisibleByDate.get(tomorrowKey)?.visibleEvents || [];
    const googleCalendarExportPreview = gcalSettings?.enabled
      ? buildCalendarExportPayload({
          materie: materiePiano,
          planToday: karenAutoRouter.today,
          planTimeline: karenAutoRouter.timeline,
          campus: state.campus,
          googleCalendarState: gcalState,
          gcalSettings,
          todayKey
        })
      : null;

    const techniqueMemory = computeTechniqueMemory(state.materie);
    const karenPlanContext = buildKarenPlanContext({
      planToday: karenAutoRouter.today,
      quotas: karenAutoRouter.quotas,
      materie: materiePiano,
      campus: campusSnapshot,
      streak,
      starLog: state.starLog,
      todayKey,
      techniqueMemory
    });

    return {
      techniqueMemory,
      backlinksByKey,
      recoveryDayActive,
      fatigued,
      nextExam,
      upcomingExams,
      trajectory,
      trophyList,
      todayMinutes,
      todayMinutesByMode,
      burnoutRisk,
      burnoutThresholdMin,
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
      isMaxCarnageActive: isMaxCarnageActive(state.profile),
      carnageCharges: Number(state.profile.carnageCharges) || 0,
      carnageCanActivate: (Number(state.profile.carnageCharges) || 0) > 0 && !isMaxCarnageActive(state.profile) && isCarnageHour(),
      canClaimWebSling: canClaimWebSling(state.profile),
      bountyTargets,
      karenAdaptiveTimerActive: !!karenFocusDirective,
      karenFocusDirective,
      calibration,
      examReadinessByMateriaId,
      sintesiPlanByMateriaId,
      campus: campusSnapshot,
      nextExamReadiness,
      streak,
      appelliDaChiudere,
      tomorrowPlanToday,
      dayClosedToday,
      weekKey,
      karenPlanContext,
      planInputs,
      googleCalendarEventsByDate: calendarVisibleByDate,
      googleCalendarTodayEvents,
      googleCalendarTomorrowEvents,
      googleCalendarExportPreview
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state,
    nowTick,
    spiderSense,
    progression,
    karenAutoRouter,
    primaryTarget,
    skillEffects,
    karenFocusDirective,
    calibration,
    evaluatedTrophies,
    campusSnapshot,
    materiePiano,
    todayMinutesByMode,
    dayKey,
    recoveryDayActive,
    backlinksByKey,
    karenLoadAdjustmentPct,
    sintesiLezioni,
    calendar,
    calendarBusyProvider,
    calendarVisibleByDate,
    gcalSettings,
    gcalState,
    doneToday
  ]);

  return { derived, dayKey, campusSnapshot, spiderSense, karenAutoRouter, primaryTarget, materiePiano };
}
