// =====================================================================
// ArachnoForge — src/state/v45Handlers.js (V45)
// Handler puri per le funzionalità V45 estratti dal reducer principale:
//  - LOG_MANUAL_SESSION / UNDO_MANUAL_SESSION / DELETE_MANUAL_SESSION
//  - APPLY_INTELLIGENCE_PATCH / RESTORE_INTELLIGENCE_PATCH
// =====================================================================
import { sanitizeSettings } from '../data/defaultSchema.js';
import {
  computeFocusXp,
  computeFocusStaminaCost,
  applyXpDelta,
  applyXpDeltaWithTokens,
  DIFFICULTY,
  FATIGUE_STAMINA_THRESHOLD
} from '../utils/xpEngine.js';
import { PERSISTED_STATUS } from '../utils/skillTree.js';
import { computeSkillEffects } from '../data/techTree.js';
import { REVIEW_RATING } from '../utils/spiderSense.js';
import { WORK_MODE, isWorkMode, applySintesiProgress } from '../utils/sintesiEngine.js';
import { resolveEffectiveSources, allocateSessionAcrossChildren } from '../utils/nodeGraph.js';
import { ERROR_TAGS } from '../utils/errorNotebook.js';
import { nowIso, getDateKey, todayDateOnlyKey, isValidDateKey, localDateKeyOf } from '../utils/dateUtils.js';
import { QUEST_EVENTS } from '../utils/dailyPatrol.js';
import { computePrimaryTarget } from '../utils/karenSuggestor.js';
import { computeCalibration } from '../utils/calibration.js';
import { computeDailyPlan } from '../utils/quotaEngine.js';
import { withPlanningDates } from '../utils/appelli.js';
import { advanceStreak, restAllowance, STREAK_DAY_MIN_MINUTES } from '../utils/streakEngine.js';
import { applyIntelligencePatch } from '../utils/dossierPatch.js';

const MAX_ESERCIZI_LOG = 30;

export function handleLogManualSession(state, action, deps) {
  const {
    pushLog,
    findMateria,
    updateMateriaSfide,
    appendCapped,
    todayFocusMinutes,
    applyStudyDayStreak,
    applyQuestProgressAndProfile,
    applyReviewSfida
  } = deps;

  const p = action.payload || {};
  const focusMinutes = Math.round(Number(p.focusMinutes) || 0);
  if (!Number.isFinite(focusMinutes) || focusMinutes < 5 || focusMinutes > 480) return state;

  const todayKey = getDateKey();
  const rawDateKey = typeof p.dateKey === 'string' ? p.dateKey.slice(0, 10) : todayKey;
  const dateKey = isValidDateKey(rawDateKey) && rawDateKey <= todayKey ? rawDateKey : todayKey;
  const isToday = dateKey === todayKey;
  const parsedHour = Number(p.hour);
  const hour = Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : new Date().getHours();
  const [yy, mm, dd] = dateKey.split('-').map(Number);
  const sessionDate = new Date(yy, mm - 1, dd, hour, 0, 0);
  const timestamp = Number.isFinite(sessionDate.getTime()) ? sessionDate.toISOString() : nowIso();

  const materia = p.materiaId ? findMateria(state, p.materiaId) : null;
  const materiaId = materia ? materia.id : null;
  const targetNode = materia && p.sfidaId ? materia.sfide.find((s) => s.id === p.sfidaId) || null : null;
  const sfidaId = targetNode ? targetNode.id : null;
  const workMode = isWorkMode(p.workMode) ? p.workMode : WORK_MODE.STUDIO;

  const eserciziFatti = workMode === WORK_MODE.ESERCIZI ? Math.max(0, Math.min(500, Math.round(Number(p.eserciziFatti) || 0))) : 0;
  const eserciziCorretti = Math.min(eserciziFatti, Math.max(0, Math.round(Number(p.eserciziCorretti) || 0)));
  const cleanErrorTags = Array.isArray(p.errorTags)
    ? [...new Set(p.errorTags.filter((tag) => ERROR_TAGS[tag]))]
    : [];
  const pagineFonte = workMode === WORK_MODE.SINTESI ? Math.max(0, Math.min(2000, Math.round(Number(p.pagineFonte) || 0))) : 0;
  const pagineAppuntiProdotte = workMode === WORK_MODE.SINTESI ? Math.max(0, Math.min(500, Math.round(Number(p.pagineAppuntiProdotte) || 0))) : 0;
  const pagineStudiate = workMode === WORK_MODE.STUDIO ? Math.max(0, Math.min(1000, Math.round(Number(p.pagineStudiate) || 0))) : 0;
  const sfidaIdSet = new Set((materia?.sfide || []).filter(Boolean).map((s) => s.id));
  const validBossAllocInputs =
    materia && Array.isArray(p.bossAllocations) && p.bossAllocations.length > 0
      ? p.bossAllocations.filter((a) => a && sfidaIdSet.has(a.sfidaId))
      : [];
  const allocated = validBossAllocInputs.length > 0 ? allocateSessionAcrossChildren(focusMinutes, validBossAllocInputs) : [];
  const totalPagineStudiate =
    allocated.length > 0
      ? allocated.reduce((acc, a) => acc + (workMode === WORK_MODE.STUDIO ? a.pagineStudiate : 0), 0)
      : pagineStudiate;
  const nextPagineStudiate = (s, delta) => {
    if (delta <= 0) return Number(s.pagineStudiate) || 0;
    const cur = Math.max(0, Math.round(Number(s.pagineStudiate) || 0));
    const target = Math.max(
      Math.round(Number(s.pagineAppunti) || 0),
      Math.round(Number(s.pagine) || 0),
      Math.round(Number(s.pagineAppuntiPreviste) || 0)
    );
    return target > 0 ? Math.min(target, cur + delta) : cur + delta;
  };
  const cleanReminder = typeof p.examReminderText === 'string' ? p.examReminderText.trim().slice(0, 240) : '';
  const nota = typeof p.nota === 'string' ? p.nota.trim().slice(0, 160) : '';
  const effectiveSrc = materia && targetNode ? resolveEffectiveSources(targetNode, materia.sfide) : null;
  const requestedOwner =
    materia && typeof p.sourceOwnerId === 'string' && p.sourceOwnerId
      ? materia.sfide.find((s) => s.id === p.sourceOwnerId) || null
      : null;
  const sourceOwnerNode = requestedOwner || effectiveSrc?.owner || targetNode;
  const inheritedFromBoss = !!(sourceOwnerNode && targetNode && sourceOwnerNode.id !== targetNode.id);
  const reminderEntry =
    targetNode && cleanReminder
      ? {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          text: cleanReminder,
          createdAt: timestamp,
          pinned: true,
          done: false
        }
      : null;
  const sessionId =
    typeof p.sessionId === 'string' && p.sessionId ? p.sessionId : `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const difficulty = targetNode ? targetNode.difficulty : DIFFICULTY.MEDIUM;
  const isFatigued = isToday && state.profile.stamina < FATIGUE_STAMINA_THRESHOLD;
  const xpGain = computeFocusXp({
    focusMinutes,
    baseMinutes: focusMinutes,
    cfu: materia ? materia.cfu : 0,
    isOverdrive: false,
    isFatigued,
    difficulty,
    streak: state.profile.streak,
    quality: null,
    xpBonusPct: skillEffects.xpBonusPct,
    overdriveMultiplier: 1,
    streakThresholdBonus: skillEffects.streakThresholdBonus,
    isMaxCarnage: false
  });

  const capacityHours = Number(p.capacityHours) > 0 ? Number(p.capacityHours) : 4.5;
  const readinessScore = Number.isFinite(Number(p.readinessScore)) && p.readinessScore !== null ? Number(p.readinessScore) : null;
  const staminaCost = isToday
    ? computeFocusStaminaCost(focusMinutes, difficulty, skillEffects.staminaCostMultiplier, false, capacityHours, readinessScore)
    : 0;

  let profile = applyXpDeltaWithTokens(state.profile, xpGain);
  if (staminaCost > 0) {
    profile = { ...profile, stamina: Math.max(0, profile.stamina - staminaCost) };
  }

  const starLog = [...state.starLog];
  const dayAggIdx = starLog.findIndex((e) => e && e.type === 'FOCUS_MINUTES' && e.dateKey === dateKey);
  if (dayAggIdx >= 0) {
    starLog[dayAggIdx] = {
      ...starLog[dayAggIdx],
      minutes: (Number(starLog[dayAggIdx].minutes) || 0) + focusMinutes,
      xp: (Number(starLog[dayAggIdx].xp) || 0) + xpGain
    };
  } else {
    starLog.push({ type: 'FOCUS_MINUTES', dateKey, minutes: focusMinutes, xp: xpGain });
  }
  starLog.push({
    id: sessionId,
    type: 'FOCUS_SESSION',
    manual: true,
    dateKey,
    minutes: focusMinutes,
    baseMinutes: focusMinutes,
    xp: xpGain,
    surgeXp: 0,
    hour,
    timestamp,
    quality: null,
    materiaId,
    sfidaId,
    workMode,
    pagineFonte,
    pagineAppuntiProdotte,
    pagineStudiate: totalPagineStudiate,
    ...(allocated.length > 0
      ? {
          allocations: allocated.map(({ sfidaId: id, minutes: m, pagineStudiate: pg }) => ({
            sfidaId: id,
            minutes: m,
            pagineStudiate: workMode === WORK_MODE.STUDIO ? pg : 0
          }))
        }
      : {}),
    ...(inheritedFromBoss && workMode === WORK_MODE.SINTESI && sourceOwnerNode ? { sourceOwnerId: sourceOwnerNode.id } : {}),
    eserciziFatti,
    eserciziCorretti,
    ...(nota ? { nota } : {})
  });

  let nextState = { ...state, profile, starLog };
  if (materia && allocated.length > 0) {
    const allocById = new Map(allocated.map((a) => [a.sfidaId, a]));
    const reminderTargetId = targetNode ? targetNode.id : allocated[0].sfidaId;
    nextState = updateMateriaSfide(nextState, materiaId, (sfide) =>
      sfide.map((s) => {
        const alloc = allocById.get(s.id);
        if (!alloc) {
          if (reminderEntry && s.id === reminderTargetId) {
            return { ...s, examReminders: appendCapped(s.examReminders, reminderEntry, 30) };
          }
          return s;
        }
        const mins = alloc.minutes;
        return {
          ...s,
          focusMinutes: (Number(s.focusMinutes) || 0) + mins,
          focusMinutesSintesi: (Number(s.focusMinutesSintesi) || 0) + (workMode === WORK_MODE.SINTESI ? mins : 0),
          focusMinutesStudio: (Number(s.focusMinutesStudio) || 0) + (workMode === WORK_MODE.STUDIO ? mins : 0),
          minutiEsercizi: (Number(s.minutiEsercizi) || 0) + (workMode === WORK_MODE.ESERCIZI ? mins : 0),
          minutiRipasso: (Number(s.minutiRipasso) || 0) + (workMode === WORK_MODE.RIPASSO ? mins : 0),
          ...(workMode === WORK_MODE.STUDIO && alloc.pagineStudiate > 0
            ? { pagineStudiate: nextPagineStudiate(s, alloc.pagineStudiate) }
            : {}),
          ...(reminderEntry && s.id === reminderTargetId ? { examReminders: appendCapped(s.examReminders, reminderEntry, 30) } : {})
        };
      })
    );
  } else if (materia && targetNode) {
    nextState = updateMateriaSfide(nextState, materiaId, (sfide) =>
      sfide.map((s) => {
        if (s.id === sfidaId) {
          const aggiornato = {
            ...s,
            focusMinutes: (Number(s.focusMinutes) || 0) + focusMinutes,
            focusMinutesSintesi: (Number(s.focusMinutesSintesi) || 0) + (workMode === WORK_MODE.SINTESI ? focusMinutes : 0),
            focusMinutesStudio: (Number(s.focusMinutesStudio) || 0) + (workMode === WORK_MODE.STUDIO ? focusMinutes : 0),
            minutiEsercizi: (Number(s.minutiEsercizi) || 0) + (workMode === WORK_MODE.ESERCIZI ? focusMinutes : 0),
            minutiRipasso: (Number(s.minutiRipasso) || 0) + (workMode === WORK_MODE.RIPASSO ? focusMinutes : 0),
            ...(workMode === WORK_MODE.STUDIO && pagineStudiate > 0
              ? { pagineStudiate: nextPagineStudiate(s, pagineStudiate) }
              : {})
          };
          if (workMode === WORK_MODE.ESERCIZI && eserciziFatti > 0) {
            aggiornato.esercizi = appendCapped(
              s.esercizi,
              {
                at: dateKey,
                fatti: eserciziFatti,
                corretti: eserciziCorretti,
                minuti: focusMinutes,
                ...(eserciziFatti > eserciziCorretti && cleanErrorTags.length > 0 ? { errorTags: cleanErrorTags } : {})
              },
              MAX_ESERCIZI_LOG
            );
          }
          if (reminderEntry) {
            aggiornato.examReminders = appendCapped(s.examReminders, reminderEntry, 30);
          }
          if (workMode !== WORK_MODE.SINTESI || inheritedFromBoss) return aggiornato;
          return {
            ...aggiornato,
            fonti: pagineFonte > 0 ? applySintesiProgress(aggiornato.fonti, pagineFonte) : aggiornato.fonti,
            pagineAppunti: (Number(aggiornato.pagineAppunti) || 0) + pagineAppuntiProdotte
          };
        }
        if (inheritedFromBoss && workMode === WORK_MODE.SINTESI && s.id === sourceOwnerNode.id) {
          return {
            ...s,
            fonti: pagineFonte > 0 ? applySintesiProgress(s.fonti, pagineFonte) : s.fonti,
            pagineAppunti: (Number(s.pagineAppunti) || 0) + pagineAppuntiProdotte
          };
        }
        return s;
      })
    );
  } else if (materia && workMode !== WORK_MODE.RIPASSO) {
    nextState = {
      ...nextState,
      materie: nextState.materie.map((m) =>
        m.id === materia.id ? { ...m, focusMinutesLibere: (Number(m.focusMinutesLibere) || 0) + focusMinutes } : m
      )
    };
  }

  const modoLabel = `${workMode.charAt(0)}${workMode.slice(1).toLowerCase()}`;
  let combatLog = pushLog(
    nextState.combatLog,
    `Sessione manuale registrata [${modoLabel}] (${dateKey})${targetNode ? ` su "${targetNode.nome}"` : materia ? ` su ${materia.nome}` : ''} — ${focusMinutes} min, +${xpGain} XP${staminaCost > 0 ? `, -${staminaCost} Stamina` : ''}.`,
    'FOCUS'
  );

  // Streak: oggi sempre verificata; nel passato solo se quel giorno diventa >= 25m
  // e non siamo dietro all'ultima attività valida già registrata.
  const dayMinutes = todayFocusMinutes(starLog, dateKey);
  if (isToday) {
    const streakUpdate = applyStudyDayStreak(nextState.profile, combatLog, { todayMinutes: dayMinutes, settings: state.settings });
    profile = streakUpdate.profile;
    combatLog = streakUpdate.combatLog;
  } else if (dayMinutes >= STREAK_DAY_MIN_MINUTES) {
    const prevActiveKey = localDateKeyOf(profile.lastActiveDate);
    if (!prevActiveKey || dateKey > prevActiveKey || (Number(profile.streak) || 0) <= 0) {
      const { patch, event } = advanceStreak(profile, dateKey, { restDaysPerWeek: restAllowance(state.settings), nowIso: timestamp });
      if (event !== 'GIA' && event !== 'OROLOGIO') {
        profile = { ...profile, ...patch };
        combatLog = pushLog(combatLog, `Serie aggiornata con sessione retroattiva (${dateKey}): ${profile.streak} giorni.`, 'SYSTEM');
      }
    }
  }

  nextState = { ...nextState, profile, combatLog };

  if (workMode === WORK_MODE.RIPASSO && targetNode && targetNode.status === PERSISTED_STATUS.COMPLETED && REVIEW_RATING[p.reviewRating]) {
    nextState = applyReviewSfida(nextState, {
      materiaId,
      sfidaId,
      rating: p.reviewRating,
      source: 'MANUALE',
      dateKey,
      reviewedAt: timestamp
    });
    profile = nextState.profile;
    combatLog = nextState.combatLog;
  }

  if (!isToday) {
    return { ...nextState, profile, combatLog };
  }

  let primaryTargetMateriaId = p.primaryTargetMateriaId;
  if (primaryTargetMateriaId === undefined) {
    const calNow = computeCalibration(state);
    const plannable = withPlanningDates(state.materie);
    const planNow = computeDailyPlan(plannable, { calibration: calNow });
    const primaryTargetNow = computePrimaryTarget(plannable, calNow, planNow.dailyFocusQuotas[0]?.materiaId ?? null);
    primaryTargetMateriaId = primaryTargetNow ? primaryTargetNow.materia.id : null;
  }
  let questUpdate = applyQuestProgressAndProfile(nextState, profile, combatLog, QUEST_EVENTS.FOCUS_SESSION, {
    minutes: focusMinutes,
    wasOverdrive: false,
    quality: null,
    hour,
    materiaId,
    primaryTargetMateriaId: primaryTargetMateriaId || null,
    workMode,
    pagineAppuntiProdotte,
    lessonMateriaIds: []
  });
  if (eserciziFatti > 0) {
    questUpdate = applyQuestProgressAndProfile(
      { ...nextState, dailyPatrols: questUpdate.dailyPatrols },
      questUpdate.profile,
      questUpdate.combatLog,
      QUEST_EVENTS.EXERCISES_LOGGED,
      { count: eserciziFatti }
    );
  }

  return {
    ...nextState,
    profile: questUpdate.profile,
    combatLog: questUpdate.combatLog,
    dailyPatrols: questUpdate.dailyPatrols
  };
}

export function handleUndoManualSession(state, action, deps) {
  const { pushLog } = deps;
  const snap = action.payload?.previousStateSnapshot;
  if (!snap || typeof snap !== 'object') return state;
  return {
    ...state,
    profile: snap.profile ?? state.profile,
    materie: Array.isArray(snap.materie) ? snap.materie : state.materie,
    starLog: Array.isArray(snap.starLog) ? snap.starLog : state.starLog,
    dailyPatrols: snap.dailyPatrols ?? state.dailyPatrols,
    combatLog: pushLog(state.combatLog, 'Sessione manuale annullata.', 'SYSTEM')
  };
}

/**
 * Elimina a posteriori una sessione MANUALE dallo Star Log (mai una sessione
 * live del timer), stornando minuti, XP, contatori del nodo e log esercizi collegato.
 */
export function handleDeleteManualSession(state, action, deps) {
  const { pushLog, updateMateriaSfide } = deps;
  const p = action.payload || {};
  const list = Array.isArray(state.starLog) ? state.starLog : [];
  const targetIdx = list.findIndex((e) => {
    if (!e || e.type !== 'FOCUS_SESSION' || e.manual !== true) return false;
    if (p.sessionId && e.id === p.sessionId) return true;
    return !p.sessionId && e.timestamp === p.timestamp && e.dateKey === p.dateKey && Number(e.minutes) === Number(p.minutes);
  });
  if (targetIdx < 0) return state;

  const entry = list[targetIdx];
  const mins = Math.max(0, Math.round(Number(entry.minutes) || 0));
  const xp = Math.max(0, Math.round(Number(entry.xp) || 0));

  const nextStarLog = [];
  list.forEach((e, i) => {
    if (i === targetIdx) return;
    if (e && e.type === 'FOCUS_MINUTES' && e.dateKey === entry.dateKey) {
      const remMin = Math.max(0, (Number(e.minutes) || 0) - mins);
      const remXp = Math.max(0, (Number(e.xp) || 0) - xp);
      if (remMin > 0) {
        nextStarLog.push({ ...e, minutes: remMin, xp: remXp });
      }
      return;
    }
    nextStarLog.push(e);
  });

  const profile = xp > 0 ? applyXpDelta(state.profile, -xp) : state.profile;
  let nextState = { ...state, profile, starLog: nextStarLog };

  if (entry.materiaId && Array.isArray(entry.allocations) && entry.allocations.length > 0) {
    const allocById = new Map(entry.allocations.filter((a) => a && a.sfidaId).map((a) => [a.sfidaId, a]));
    nextState = updateMateriaSfide(nextState, entry.materiaId, (sfide) =>
      sfide.map((s) => {
        if (!s || !allocById.has(s.id)) return s;
        const alloc = allocById.get(s.id);
        const aMin = Math.max(0, Math.round(Number(alloc.minutes) || 0));
        const aPag = Math.max(0, Math.round(Number(alloc.pagineStudiate) || 0));
        return {
          ...s,
          focusMinutes: Math.max(0, (Number(s.focusMinutes) || 0) - aMin),
          focusMinutesSintesi: Math.max(
            0,
            (Number(s.focusMinutesSintesi) || 0) - (entry.workMode === WORK_MODE.SINTESI ? aMin : 0)
          ),
          focusMinutesStudio: Math.max(
            0,
            (Number(s.focusMinutesStudio) || 0) - (entry.workMode === WORK_MODE.STUDIO ? aMin : 0)
          ),
          minutiEsercizi: Math.max(0, (Number(s.minutiEsercizi) || 0) - (entry.workMode === WORK_MODE.ESERCIZI ? aMin : 0)),
          minutiRipasso: Math.max(0, (Number(s.minutiRipasso) || 0) - (entry.workMode === WORK_MODE.RIPASSO ? aMin : 0)),
          ...(entry.workMode === WORK_MODE.STUDIO && aPag > 0
            ? { pagineStudiate: Math.max(0, (Number(s.pagineStudiate) || 0) - aPag) }
            : {})
        };
      })
    );
  } else if (entry.materiaId && entry.sfidaId) {
    nextState = updateMateriaSfide(nextState, entry.materiaId, (sfide) =>
      sfide.map((s) => {
        if (!s || s.id !== entry.sfidaId) return s;
        const aggiornato = {
          ...s,
          focusMinutes: Math.max(0, (Number(s.focusMinutes) || 0) - mins),
          focusMinutesSintesi: Math.max(
            0,
            (Number(s.focusMinutesSintesi) || 0) - (entry.workMode === WORK_MODE.SINTESI ? mins : 0)
          ),
          focusMinutesStudio: Math.max(
            0,
            (Number(s.focusMinutesStudio) || 0) - (entry.workMode === WORK_MODE.STUDIO ? mins : 0)
          ),
          minutiEsercizi: Math.max(0, (Number(s.minutiEsercizi) || 0) - (entry.workMode === WORK_MODE.ESERCIZI ? mins : 0)),
          minutiRipasso: Math.max(0, (Number(s.minutiRipasso) || 0) - (entry.workMode === WORK_MODE.RIPASSO ? mins : 0)),
          ...(entry.workMode === WORK_MODE.STUDIO && (Number(entry.pagineStudiate) || 0) > 0
            ? { pagineStudiate: Math.max(0, (Number(s.pagineStudiate) || 0) - (Number(entry.pagineStudiate) || 0)) }
            : {}),
          ...(!entry.sourceOwnerId && entry.workMode === WORK_MODE.SINTESI && (Number(entry.pagineAppuntiProdotte) || 0) > 0
            ? { pagineAppunti: Math.max(0, (Number(s.pagineAppunti) || 0) - (Number(entry.pagineAppuntiProdotte) || 0)) }
            : {})
        };
        if (entry.workMode === WORK_MODE.ESERCIZI && (Number(entry.eserciziFatti) || 0) > 0 && Array.isArray(s.esercizi)) {
          const exArr = [...s.esercizi];
          let rmIdx = -1;
          for (let j = exArr.length - 1; j >= 0; j -= 1) {
            const x = exArr[j];
            if (x && x.at === entry.dateKey && Number(x.fatti) === Number(entry.eserciziFatti) && Number(x.minuti) === mins) {
              rmIdx = j;
              break;
            }
          }
          if (rmIdx >= 0) {
            exArr.splice(rmIdx, 1);
            aggiornato.esercizi = exArr;
          }
        }
        return aggiornato;
      })
    );
    if (entry.sourceOwnerId && entry.workMode === WORK_MODE.SINTESI && (Number(entry.pagineAppuntiProdotte) || 0) > 0) {
      nextState = updateMateriaSfide(nextState, entry.materiaId, (sfide) =>
        sfide.map((s) =>
          s && s.id === entry.sourceOwnerId
            ? { ...s, pagineAppunti: Math.max(0, (Number(s.pagineAppunti) || 0) - (Number(entry.pagineAppuntiProdotte) || 0)) }
            : s
        )
      );
    }
  } else if (entry.materiaId && entry.workMode !== WORK_MODE.RIPASSO) {
    nextState = {
      ...nextState,
      materie: nextState.materie.map((m) =>
        m.id === entry.materiaId ? { ...m, focusMinutesLibere: Math.max(0, (Number(m.focusMinutesLibere) || 0) - mins) } : m
      )
    };
  }

  return {
    ...nextState,
    combatLog: pushLog(
      nextState.combatLog,
      `Sessione manuale eliminata (${entry.dateKey} · ${mins} min${xp > 0 ? `, -${xp} XP` : ''}).`,
      'SYSTEM'
    )
  };
}

export function handleApplyIntelligencePatch(state, action, deps) {
  const { pushLog } = deps;
  const ops = action.payload?.operations;
  if (!Array.isArray(ops) || ops.length === 0) return state;
  const { nextState, appliedCount } = applyIntelligencePatch(state, ops, { todayKey: todayDateOnlyKey() });
  if (appliedCount === 0) return state;
  return {
    ...nextState,
    combatLog: pushLog(
      nextState.combatLog,
      `Intelligence Bridge — ${appliedCount} ${appliedCount === 1 ? 'modifica applicata' : 'modifiche applicate'} al piano.`,
      'SYSTEM'
    )
  };
}

export function handleRestoreIntelligencePatch(state, action, deps) {
  const { pushLog } = deps;
  const snap = action.payload?.rollbackSnapshot;
  if (!snap || typeof snap !== 'object') return state;
  return {
    ...state,
    materie: Array.isArray(snap.materie) ? snap.materie : state.materie,
    settings: snap.settings ? sanitizeSettings(snap.settings) : state.settings,
    tomorrowPlan: snap.tomorrowPlan !== undefined ? snap.tomorrowPlan : state.tomorrowPlan,
    combatLog: pushLog(state.combatLog, 'Patch Intelligence Bridge annullata: stato precedente ripristinato.', 'SYSTEM')
  };
}

/**
 * Arricchisce nodi esistenti (`eserciziMinimi`, `oreStimate`, `difficulty`,
 * `obiettivo`, `pagineAppuntiPreviste`) senza toccare stato, ore o appunti.
 */
export function handleEnrichSfideIa(state, action, deps) {
  const { findMateria, updateMateriaSfide, pushLog } = deps;
  const { materiaId, items } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(items) || items.length === 0) return state;

  const patchById = new Map();
  items.forEach((it) => {
    if (it && it.sfidaId && it.patch && typeof it.patch === 'object') {
      patchById.set(it.sfidaId, it.patch);
    }
  });
  if (patchById.size === 0) return state;

  let touched = 0;
  const next = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => {
      if (!s || !patchById.has(s.id)) return s;
      touched += 1;
      return { ...s, ...patchById.get(s.id) };
    })
  );
  if (touched === 0) return state;
  return {
    ...next,
    combatLog: pushLog(state.combatLog, `Arricchimento IA: aggiornati ${touched} argomenti in ${materia.nome}.`, 'HUB')
  };
}

export function handleRestoreEnrichSfideIa(state, action, deps) {
  const { findMateria, updateMateriaSfide, pushLog } = deps;
  const { materiaId, previousSfide } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(previousSfide)) return state;
  return {
    ...updateMateriaSfide(state, materiaId, () => previousSfide),
    combatLog: pushLog(state.combatLog, `Arricchimento IA annullato in ${materia.nome}.`, 'SYSTEM')
  };
}
