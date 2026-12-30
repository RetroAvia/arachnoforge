// =====================================================================
// ArachnoForge — src/state/v60Handlers.js (V60)
// Gestori puri V60 "Next":
//  - SAVE_EVENING_SHUTDOWN (Rituale chiusura serale 30s)
//  - SET_SFIDA_MICRO_STEPS / TOGGLE_SFIDA_MICRO_STEP (K.A.R.E.N. Scompositore)
//  - UPDATE_SFIDA_POINTER (Puntatore chirurgico UNI leggero)
//  - UPSERT_EXERCISE_TYPE / DELETE_EXERCISE_TYPE (Palestra Esercizi)
//  - LOG_IGNITION_COMPLETE (Avvio 5 Minuti — Momentum senza sensi di colpa)
// =====================================================================
import {
  normalizeEveningShutdown,
  normalizeMicroSteps,
  normalizeExerciseTypes,
  EXERCISE_AUTONOMY
} from '../data/defaultSchema.js';
import { applyXpDeltaWithTokens } from '../utils/xpEngine.js';
import { getDateKey, nowIso } from '../utils/dateUtils.js';
import { findMateria, updateMateriaSfide, pushLog, todayFocusMinutes, applyStudyDayStreak } from './reducerShared.js';

export function handleSaveEveningShutdown(state, action) {
  const payload = action.payload || {};
  const todayKey = typeof payload.dateKey === 'string' && payload.dateKey ? payload.dateKey : getDateKey();
  const normalized = normalizeEveningShutdown({
    ...payload,
    dateKey: todayKey,
    savedAt: payload.savedAt || nowIso()
  });
  if (!normalized) return state;

  const snippet = normalized.nextAction ? `"${normalized.nextAction.slice(0, 72)}"` : 'pronto per domani';
  return {
    ...state,
    profile: { ...state.profile, eveningShutdown: normalized },
    combatLog: pushLog(state.combatLog, `Rituale serale salvato: ${snippet}.`, 'SYSTEM')
  };
}

export function handleSetSfidaMicroSteps(state, action) {
  const { materiaId, sfidaId, microSteps } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !sfidaId) return state;
  const target = materia.sfide.find((s) => s && s.id === sfidaId);
  if (!target) return state;

  const nextSteps = normalizeMicroSteps(microSteps);
  const nextState = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s && s.id === sfidaId ? { ...s, microSteps: nextSteps } : s))
  );
  return {
    ...nextState,
    combatLog: pushLog(
      state.combatLog,
      `Micro-step aggiornati su "${target.nome}" (${nextSteps.filter((x) => x.done).length}/${nextSteps.length}).`,
      'HUB'
    )
  };
}

export function handleToggleSfidaMicroStep(state, action) {
  const { materiaId, sfidaId, stepId } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !sfidaId || !stepId) return state;
  const target = materia.sfide.find((s) => s && s.id === sfidaId);
  if (!target) return state;

  const current = Array.isArray(target.microSteps) ? target.microSteps : [];
  if (!current.some((st) => st && st.id === stepId)) return state;
  const nextSteps = current.map((st) => (st && st.id === stepId ? { ...st, done: !st.done } : st));
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s && s.id === sfidaId ? { ...s, microSteps: nextSteps } : s))
  );
}

export function handleUpdateSfidaPointer(state, action) {
  const { materiaId, sfidaId, nextStepHint, resourceRef } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !sfidaId) return state;
  const target = materia.sfide.find((s) => s && s.id === sfidaId);
  if (!target) return state;

  const patch = {};
  if (typeof nextStepHint === 'string') patch.nextStepHint = nextStepHint.trim().slice(0, 200);
  if (typeof resourceRef === 'string') patch.resourceRef = resourceRef.trim().slice(0, 160);
  if (Object.keys(patch).length === 0) return state;

  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s && s.id === sfidaId ? { ...s, ...patch } : s))
  );
}

export function handleUpsertExerciseType(state, action) {
  const { materiaId, sfidaId, entry } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !sfidaId || !entry || typeof entry !== 'object') return state;
  const target = materia.sfide.find((s) => s && s.id === sfidaId);
  if (!target) return state;

  const existing = Array.isArray(target.exerciseTypes) ? target.exerciseTypes : [];
  const rawId = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : null;
  const idx = rawId ? existing.findIndex((e) => e && e.id === rawId) : -1;
  const stamp = nowIso();
  const countDelta = Number.isFinite(Number(entry.countDelta)) ? Math.round(Number(entry.countDelta)) : 0;

  let nextList;
  if (idx >= 0) {
    const prev = existing[idx];
    const nextAutonomy =
      typeof entry.autonomy === 'string' && EXERCISE_AUTONOMY[entry.autonomy.toUpperCase()]
        ? entry.autonomy.toUpperCase()
        : prev.autonomy;
    const nextCount = Math.max(
      0,
      Number.isFinite(Number(entry.count)) ? Math.round(Number(entry.count)) : (prev.count || 0) + countDelta
    );
    const touched = nextAutonomy !== prev.autonomy || countDelta > 0 || nextCount > (prev.count || 0);
    const updated = {
      ...prev,
      name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 120) : prev.name,
      autonomy: nextAutonomy,
      count: nextCount,
      lastPracticedAt: touched ? stamp : prev.lastPracticedAt
    };
    nextList = existing.map((e, i) => (i === idx ? updated : e));
  } else {
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 120) : '';
    if (!name) return state;
    const newId = rawId || `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const autonomy =
      typeof entry.autonomy === 'string' && EXERCISE_AUTONOMY[entry.autonomy.toUpperCase()]
        ? entry.autonomy.toUpperCase()
        : EXERCISE_AUTONOMY.BLOCKED;
    const initialCount = Math.max(0, Number.isFinite(Number(entry.count)) ? Math.round(Number(entry.count)) : Math.max(0, countDelta));
    nextList = [
      ...existing,
      {
        id: newId,
        name,
        autonomy,
        count: initialCount,
        lastPracticedAt: initialCount > 0 ? stamp : null
      }
    ];
  }

  const normalized = normalizeExerciseTypes(nextList);
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s && s.id === sfidaId ? { ...s, exerciseTypes: normalized } : s))
  );
}

export function handleDeleteExerciseType(state, action) {
  const { materiaId, sfidaId, exerciseTypeId } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !sfidaId || !exerciseTypeId) return state;
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) =>
      s && s.id === sfidaId
        ? {
            ...s,
            exerciseTypes: (Array.isArray(s.exerciseTypes) ? s.exerciseTypes : []).filter(
              (e) => e && e.id !== exerciseTypeId
            )
          }
        : s
    )
  );
}

export function handleLogIgnitionComplete(state, action) {
  const p = action.payload || {};
  const minutes = Math.max(1, Math.min(60, Math.round(Number(p.minutes) || 5)));
  const materiaId = typeof p.materiaId === 'string' && p.materiaId ? p.materiaId : null;
  const sfidaId = typeof p.sfidaId === 'string' && p.sfidaId ? p.sfidaId : null;
  const note = typeof p.note === 'string' ? p.note.trim().slice(0, 160) : '';
  const todayKey = getDateKey();
  const stamp = nowIso();
  const xpGain = minutes * 2;

  let profile = applyXpDeltaWithTokens(state.profile, xpGain);
  profile = {
    ...profile,
    lastIgnitionDateKey: todayKey,
    ignitionsCompleted: (Number(profile.ignitionsCompleted) || 0) + 1
  };

  const starLog = [...(Array.isArray(state.starLog) ? state.starLog : [])];
  const todayIdx = starLog.findIndex((e) => e && e.type === 'FOCUS_MINUTES' && e.dateKey === todayKey);
  if (todayIdx >= 0) {
    starLog[todayIdx] = {
      ...starLog[todayIdx],
      minutes: (Number(starLog[todayIdx].minutes) || 0) + minutes,
      xp: (Number(starLog[todayIdx].xp) || 0) + xpGain
    };
  } else {
    starLog.push({
      id: `fm_${todayKey}`,
      type: 'FOCUS_MINUTES',
      dateKey: todayKey,
      minutes,
      xp: xpGain,
      timestamp: stamp
    });
  }
  starLog.push({
    id: `ign_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: 'FOCUS_SESSION',
    dateKey: todayKey,
    minutes,
    xp: xpGain,
    materiaId,
    sfidaId,
    workMode: p.workMode || 'STUDIO',
    ignition: true,
    note,
    timestamp: stamp
  });

  const totalTodayMin = todayFocusMinutes(starLog, todayKey);
  const streakOut = applyStudyDayStreak(profile, state.combatLog, {
    todayMinutes: totalTodayMin,
    settings: state.settings
  });
  profile = streakOut.profile;
  const combatLog = pushLog(
    streakOut.combatLog,
    `Avvio 5 Minuti completato (${minutes} min, +${xpGain} XP): Momentum protetto senza sensi di colpa.`,
    'SUCCESS'
  );

  let materie = state.materie;
  if (materiaId && sfidaId) {
    materie = state.materie.map((m) => {
      if (!m || m.id !== materiaId) return m;
      return {
        ...m,
        sfide: (Array.isArray(m.sfide) ? m.sfide : []).map((s) =>
          s && s.id === sfidaId ? { ...s, focusMinutes: (Number(s.focusMinutes) || 0) + minutes } : s
        )
      };
    });
  }

  return {
    ...state,
    profile,
    materie,
    starLog,
    combatLog
  };
}
