// =====================================================================
// ArachnoForge — src/context/derived/useProgressionDerived.js (V60)
// Hook derivato dedicato a trofei, XP/livello, momentum/streak,
// Bounty Targets, tecniche e stato Carnage / Web-Sling.
// =====================================================================
import { useMemo } from 'react';
import { FATIGUE_STAMINA_THRESHOLD } from '../../utils/xpEngine.js';
import { computeSkillEffects } from '../../data/techTree.js';
import { evaluateTrophies } from '../../data/trophies.js';
import { useProgression } from '../../hooks/useProgression.js';
import { useAchievements } from '../../hooks/useAchievements.js';
import { streakStatus, restAllowance } from '../../utils/streakEngine.js';
import { isBountyTarget, computeFriction } from '../../utils/friction.js';
import { mondayOfDateKey } from '../../utils/dateUtils.js';
import { isMaxCarnageActive, isCarnageHour } from '../../utils/maxCarnage.js';
import { canClaimWebSling } from '../../utils/webSling.js';
import { computeTechniqueMemory } from '../../utils/techniqueMemory.js';
import { BURNOUT_MINUTES_THRESHOLD } from '../../state/reducer.js';

export function useProgressionDerived({
  state,
  calibrationHoursPerDay,
  dayKey,
  nowTick,
  hydrationEpoch,
  dispatch,
  pushToast,
  audio
}) {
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
    const capacityMin = Math.round((Number(calibrationHoursPerDay) || 4.5) * 60);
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
    calibrationHoursPerDay,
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

  return {
    progression,
    skillEffects,
    activityAndGamification,
    carnageAndWebSling
  };
}
