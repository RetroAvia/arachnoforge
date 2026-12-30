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

  // V49 — Riduzione protettiva automatica dai segnali Vitruvian (readiness bassa, rimuginio/ansia >= 4/5)
  const wellnessCapFromCross = Number.isFinite(Number(karenBrain.crossSignals?.recommended_study_cap_pct))
    ? Number(karenBrain.crossSignals.recommended_study_cap_pct)
    : 0;
  const vitReadiness = Number.isFinite(Number(karenBrain.biometrics?.vitruvian_readiness))
    ? Number(karenBrain.biometrics.vitruvian_readiness)
    : null;
  const subjRum = Number(karenBrain.subjectiveLog?.rumination_level) || 0;
  const subjAnx = Number(karenBrain.subjectiveLog?.anxiety_level) || 0;
  const wellnessAdjustmentPct =
    wellnessCapFromCross < 0
      ? Math.max(-35, wellnessCapFromCross)
      : (vitReadiness !== null && vitReadiness < 45) || (subjRum >= 4 && subjAnx >= 4)
        ? -30
        : subjRum >= 4 || subjAnx >= 4 || (vitReadiness !== null && vitReadiness < 55)
          ? -20
          : 0;
  const effectiveLoadAdjustmentPct = Math.min(karenLoadAdjustmentPct, wellnessAdjustmentPct);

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
      if (!e.simulazione && Array.isArray(e.allocations) && e.allocations.length > 0) {
        const d = e.materiaId ? map.get(e.materiaId) || { sintesi: 0, studio: 0, esercizi: 0, ripasso: 0, altro: 0 } : null;
        e.allocations.forEach((a) => {
          if (!a) return;
          const aMin = Number(a.minutes) || 0;
          if (aMin <= 0) return;
          const aModeRaw = a.workMode || e.workMode;
          const aMode = perModo[aModeRaw] != null ? aModeRaw : 'ALTRO';
          perModo[aMode] += aMin;
          if (d) {
            const h = aMin / 60;
            if (aMode === 'SINTESI') d.sintesi += h;
            else if (aMode === 'RIPASSO') d.ripasso += h;
            else if (aMode === 'ESERCIZI') d.esercizi += h;
            else if (aMode === 'STUDIO') d.studio += h;
            else d.altro += h;
          }
        });
        if (d && e.materiaId) map.set(e.materiaId, d);
        return;
      }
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

  const ankiTelemetry = useMemo(
    () => (Array.isArray(state.anki?.deckTelemetry) ? state.anki.deckTelemetry : []),
    [state.anki?.deckTelemetry]
  );

  const ankiTelemetryKey = useMemo(
    () =>
      ankiTelemetry
        .map((d) => `${d.deckName}:${d.dueToday || 0}:${d.learningCards || 0}:${d.reviews14d || 0}`)
        .join('|'),
    [ankiTelemetry]
  );

  const recentExerciseMinutesByMateria = useMemo(() => {
    const map = new Map();
    const cutoffKey = addDaysToDateOnly(dayKey, -6);
    state.starLog.forEach((e) => {
      if (!e || e.type !== 'FOCUS_SESSION' || !e.dateKey || e.dateKey < cutoffKey || e.dateKey > dayKey) return;
      if (!e.simulazione && Array.isArray(e.allocations) && e.allocations.length > 0) {
        e.allocations.forEach((a) => {
          if (!a || !a.materiaId && !e.materiaId) return;
          const mId = a.materiaId || e.materiaId;
          if ((a.workMode || e.workMode) === 'ESERCIZI') {
            map.set(mId, (map.get(mId) || 0) + (Number(a.minutes) || 0));
          }
        });
        return;
      }
      if (!e.materiaId) return;
      if (e.simulazione || e.workMode === 'ESERCIZI') {
        map.set(e.materiaId, (map.get(e.materiaId) || 0) + (Number(e.minutes) || 0));
      }
    });
    return map;
  }, [state.starLog, dayKey]);

  const karenAutoRouter = useKarenAutoRouter(materiePiano, {
    calibration,
    loadAdjustmentPct: effectiveLoadAdjustmentPct,
    recoveryDay: recoveryDayActive,
    sintesiLezioni,
    lessonPhase: campusSnapshot.fase === FASE.LEZIONI,
    calendar,
    calendarBusyOf: calendarBusyProvider?.busyOf || null,
    calendarBusyKey,
    ankiTelemetry,
    ankiTelemetryKey,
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

  const examAndPlanMeta = useMemo(() => {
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

    const radarByMateriaId = new Map(spiderSense.memoryRadar.byMateria.map((r) => [r.materiaId, r]));
    const examReadinessByMateriaId = new Map(
      materiePiano
        .filter((m) => m && !m.examPassed)
        .map((m) => [
          m.id,
          computeExamReadiness(m, radarByMateriaId.get(m.id) || null, calibration, {
            planQuota: karenAutoRouter.byMateriaId.get(m.id) || null,
            todayKey: dayKey,
            ankiTelemetry
          })
        ])
    );
    const nextExamReadiness = nextExam ? examReadinessByMateriaId.get(nextExam.id) || null : null;

    const sintesiPlanByMateriaId = new Map(
      materiePiano
        .filter((m) => m && !m.examPassed)
        .map((m) => [
          m.id,
          materiaSintesiPlan(m, calibration, {
            chiusuraAppunti: karenAutoRouter.byMateriaId.get(m.id)?.chiusuraAppuntiDateKey
          })
        ])
    );

    const appelliDaChiudere = state.materie.map((m) => appelloDaChiudere(m, dayKey)).filter(Boolean);

    return {
      upcomingExams,
      nextExam,
      trajectory,
      examReadinessByMateriaId,
      nextExamReadiness,
      sintesiPlanByMateriaId,
      appelliDaChiudere
    };
  }, [materiePiano, spiderSense.memoryRadar, calibration, karenAutoRouter.byMateriaId, state.materie, dayKey, ankiTelemetry]);

  const activityAndGamification = useMemo(() => {
    const fatigued = state.profile.stamina < FATIGUE_STAMINA_THRESHOLD;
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

    const todayMinutes = state.starLog
      .filter((e) => e.type === 'FOCUS_MINUTES' && e.dateKey === dayKey)
      .reduce((sum, e) => sum + e.minutes, 0);
    const capacityMin = Math.round((Number(calibration.hoursPerDay) || 4.5) * 60);
    const burnoutThresholdMin = Math.max(BURNOUT_MINUTES_THRESHOLD, Math.round(capacityMin * 1.5));
    const burnoutRisk = todayMinutes > burnoutThresholdMin;

    const streak = streakStatus(state.profile, {
      todayKey: dayKey,
      todayMinutes,
      restDaysPerWeek: restAllowance(state.settings)
    });
    const tomorrowPlanToday = state.tomorrowPlan && state.tomorrowPlan.dateKey === dayKey ? state.tomorrowPlan : null;
    const dayClosedToday = (state.dayClosures || []).some((c) => c.dateKey === dayKey);
    const weekKey = mondayOfDateKey(dayKey);
    const techniqueMemory = computeTechniqueMemory(state.materie);

    return {
      fatigued,
      trophyList,
      bountyTargets,
      todayMinutes,
      burnoutThresholdMin,
      burnoutRisk,
      streak,
      tomorrowPlanToday,
      dayClosedToday,
      weekKey,
      techniqueMemory
    };
  }, [
    state.profile,
    state.trophies,
    evaluatedTrophies,
    state.materie,
    state.starLog,
    state.settings,
    state.tomorrowPlan,
    state.dayClosures,
    calibration.hoursPerDay,
    dayKey
  ]);

  const carnageAndWebSling = useMemo(
    () => ({
      isMaxCarnageActive: isMaxCarnageActive(state.profile),
      carnageCharges: Number(state.profile.carnageCharges) || 0,
      carnageCanActivate:
        (Number(state.profile.carnageCharges) || 0) > 0 && !isMaxCarnageActive(state.profile) && isCarnageHour(),
      canClaimWebSling: canClaimWebSling(state.profile)
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.profile, nowTick]
  );

  const googleCalendarDerived = useMemo(() => {
    const tomorrowKey = addDaysToDateOnly(dayKey, 1);
    const googleCalendarTodayEvents = calendarVisibleByDate.get(dayKey)?.visibleEvents || [];
    const googleCalendarTomorrowEvents = calendarVisibleByDate.get(tomorrowKey)?.visibleEvents || [];
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const googleCalendarExportPreview = gcalSettings?.enabled
      ? buildCalendarExportPayload({
          materie: materiePiano,
          planToday: karenAutoRouter.today,
          planTimeline: karenAutoRouter.timeline,
          campus: state.campus,
          googleCalendarState: gcalState,
          gcalSettings,
          todayKey: dayKey,
          nowMinutes
        })
      : null;

    return {
      googleCalendarTodayEvents,
      googleCalendarTomorrowEvents,
      googleCalendarExportPreview
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    calendarVisibleByDate,
    dayKey,
    gcalSettings,
    materiePiano,
    karenAutoRouter.today,
    karenAutoRouter.timeline,
    state.campus,
    gcalState,
    nowTick
  ]);

  const planInputs = useMemo(
    () => ({
      calibration,
      loadAdjustmentPct: karenLoadAdjustmentPct,
      recoveryDay: recoveryDayActive,
      sintesiLezioni,
      lessonPhase: campusSnapshot.fase === FASE.LEZIONI,
      calendar,
      calendarBusyOf: calendarBusyProvider?.busyOf || null,
      doneToday,
      todayKey: dayKey
    }),
    [
      calibration,
      karenLoadAdjustmentPct,
      recoveryDayActive,
      sintesiLezioni,
      campusSnapshot.fase,
      calendar,
      calendarBusyProvider,
      doneToday,
      dayKey
    ]
  );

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
      ...googleCalendarDerived,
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
      googleCalendarDerived,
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
