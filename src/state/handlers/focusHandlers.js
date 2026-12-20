// =====================================================================
// ArachnoForge — src/state/handlers/focusHandlers.js (V46)
// Gestori puri per FOCUS_COMPLETED (con supporto fonti ereditate dal
// Boss, errorTags esercizi e nota rapida d'esame), BREAK_COMPLETED e
// BLOOD_PACT_INTERRUPT.
// =====================================================================
import {
  computeFocusXp,
  computeFocusStaminaCost,
  computeBreakStaminaRestore,
  applyXpDelta,
  applyXpDeltaWithTokens,
  computeBloodPactPenalty,
  FATIGUE_STAMINA_THRESHOLD,
  DIFFICULTY,
  FOCUS_QUALITY_META,
  DEFAULT_FOCUS_QUALITY,
  computeSpiderSenseSurgeXp
} from '../../utils/xpEngine.js';
import { computeSkillEffects } from '../../data/techTree.js';
import { REVIEW_RATING } from '../../utils/spiderSense.js';
import { WORK_MODE, isWorkMode, applySintesiProgress } from '../../utils/sintesiEngine.js';
import { allocateSessionAcrossChildren } from '../../utils/nodeGraph.js';
import { nowIso, getDateKey } from '../../utils/dateUtils.js';
import { QUEST_EVENTS } from '../../utils/dailyPatrol.js';
import { isMaxCarnageActive } from '../../utils/maxCarnage.js';
import { computePrimaryTarget } from '../../utils/karenSuggestor.js';
import { computeCalibration } from '../../utils/calibration.js';
import { computeDailyPlan } from '../../utils/quotaEngine.js';
import { withPlanningDates } from '../../utils/appelli.js';
import { isStudyTechnique } from '../../data/studyTechniques.js';
import { MAX_TECNICHE_PER_NODO } from '../../utils/techniqueMemory.js';
import {
  CRITICAL_OVERDRIVE_MIN_MINUTES,
  MAX_ESERCIZI_LOG,
  pushLog,
  findMateria,
  updateMateriaSfide,
  appendCapped,
  todayFocusMinutes,
  applyCriticalAction,
  applyStudyDayStreak,
  applyQuestProgressAndProfile,
  applyReviewSfida,
  sanitizeErrorTagsList
} from '../reducerShared.js';

export function handleFocusCompleted(state, action) {
  const p = action.payload || {};
  const { wasOverdrive, materiaId, sfidaId } = p;
  const focusMinutes = Math.max(0, Math.round(Number(p.focusMinutes != null ? p.focusMinutes : state.settings.focusTime) || 0));
  if (focusMinutes <= 0) return state;

  const baseMinutes = Number.isFinite(Number(p.baseMinutes)) ? Math.max(0, Math.min(focusMinutes, Number(p.baseMinutes))) : focusMinutes;
  const quality = p.quality || DEFAULT_FOCUS_QUALITY;
  const qualityMeta = FOCUS_QUALITY_META[quality] || FOCUS_QUALITY_META[DEFAULT_FOCUS_QUALITY];
  const workMode = isWorkMode(p.workMode) ? p.workMode : null;
  let pagineFonte = Math.max(0, Math.round(Number(p.pagineFonte) || 0));
  const pagineAppuntiProdotte = workMode === WORK_MODE.SINTESI ? Math.max(0, Math.round(Number(p.pagineAppuntiProdotte) || 0)) : 0;
  const pagineStudiate = workMode === WORK_MODE.STUDIO ? Math.max(0, Math.round(Number(p.pagineStudiate) || 0)) : 0;
  const eserciziFatti = workMode === WORK_MODE.ESERCIZI ? Math.max(0, Math.min(200, Math.round(Number(p.eserciziFatti) || 0))) : 0;
  const eserciziCorretti = Math.max(0, Math.min(eserciziFatti, Math.round(Number(p.eserciziCorretti) || 0)));
  const cleanErrorTags = workMode === WORK_MODE.ESERCIZI && eserciziCorretti < eserciziFatti ? sanitizeErrorTagsList(p.errorTags) : [];
  const reminderText = typeof p.examReminderText === 'string' ? p.examReminderText.trim().slice(0, 280) : '';
  const tecnica = isStudyTechnique(p.tecnica) ? p.tecnica : null;
  const tecnicaConsigliata = isStudyTechnique(p.tecnicaConsigliata) ? p.tecnicaConsigliata : null;

  const materia = materiaId ? findMateria(state, materiaId) : null;
  const targetNode = materia && sfidaId ? materia.sfide.find((s) => s.id === sfidaId) : null;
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
  // V46 — Se il sotto-argomento usa le fonti del Boss padre (`sourceOwnerId`),
  // le pagine snellite/prodotte aggiornano il Boss mantenendo i minuti Focus sul figlio.
  const sourceOwnerId =
    typeof p.sourceOwnerId === 'string' && p.sourceOwnerId && p.sourceOwnerId !== sfidaId && materia
      ? p.sourceOwnerId
      : null;
  const sourceOwnerNode =
    sourceOwnerId && materia ? materia.sfide.find((s) => s.id === sourceOwnerId) || targetNode : targetNode;
  const inheritedFromBoss = !!(sourceOwnerId && sourceOwnerNode && targetNode && sourceOwnerNode.id !== targetNode.id);

  let fontiPerFonte = null;
  const pagineFontePerTipo = {};
  const perFonte = p.pagineFontePer;
  if (workMode === WORK_MODE.SINTESI && sourceOwnerNode && perFonte && typeof perFonte === 'object') {
    let applicate = 0;
    fontiPerFonte = (Array.isArray(sourceOwnerNode.fonti) ? sourceOwnerNode.fonti : []).map((f) => {
      const richieste = Math.max(0, Math.round(Number(perFonte[f?.id]) || 0));
      if (!f || richieste <= 0) return f;
      const totali = Math.max(0, Math.round(Number(f.pagine) || 0));
      const fatte = Math.min(totali, Math.max(0, Math.round(Number(f.pagineFatte) || 0)));
      const quota = Math.min(richieste, totali - fatte);
      if (quota <= 0) return f;
      applicate += quota;
      const tipo = f.tipo || 'ALTRO';
      pagineFontePerTipo[tipo] = (pagineFontePerTipo[tipo] || 0) + quota;
      return { ...f, pagineFatte: fatte + quota };
    });
    pagineFonte = applicate;
  }
  if (workMode !== WORK_MODE.SINTESI) pagineFonte = 0;

  const difficulty = targetNode ? targetNode.difficulty : DIFFICULTY.MEDIUM;
  const isFatigued = state.profile.stamina < FATIGUE_STAMINA_THRESHOLD;
  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const isMaxCarnage = isMaxCarnageActive(state.profile);

  const xpGain = computeFocusXp({
    focusMinutes,
    baseMinutes,
    cfu: materia ? materia.cfu : 0,
    isOverdrive: wasOverdrive,
    isFatigued,
    difficulty,
    streak: state.profile.streak,
    quality,
    xpBonusPct: skillEffects.xpBonusPct,
    overdriveMultiplier: skillEffects.overdriveMultiplier,
    streakThresholdBonus: skillEffects.streakThresholdBonus,
    isMaxCarnage
  });
  const capacityHours = Number(p.capacityHours) > 0 ? Number(p.capacityHours) : 4.5;
  const readinessScore = Number.isFinite(Number(p.readinessScore)) && p.readinessScore !== null ? Number(p.readinessScore) : null;
  const staminaCost = computeFocusStaminaCost(focusMinutes, difficulty, skillEffects.staminaCostMultiplier, false, capacityHours, readinessScore);
  const spiderSenseBonus = materia ? computeSpiderSenseSurgeXp(materia.perceivedDifficulty, focusMinutes) : 0;

  let profile = applyXpDeltaWithTokens(state.profile, xpGain);
  profile = {
    ...profile,
    stamina: Math.max(0, profile.stamina - staminaCost),
    overdriveCount: profile.overdriveCount + (wasOverdrive ? 1 : 0)
  };

  const key = getDateKey();
  const starLog = [...state.starLog];
  const todayIdx = starLog.findIndex((e) => e.type === 'FOCUS_MINUTES' && e.dateKey === key);
  if (todayIdx >= 0) {
    starLog[todayIdx] = {
      ...starLog[todayIdx],
      minutes: starLog[todayIdx].minutes + focusMinutes,
      xp: (starLog[todayIdx].xp || 0) + xpGain
    };
  } else {
    starLog.push({ type: 'FOCUS_MINUTES', dateKey: key, minutes: focusMinutes, xp: xpGain });
  }
  starLog.push({
    type: 'FOCUS_SESSION',
    dateKey: key,
    minutes: focusMinutes,
    baseMinutes,
    xp: xpGain,
    surgeXp: spiderSenseBonus,
    hour: new Date().getHours(),
    timestamp: nowIso(),
    quality,
    materiaId: materiaId || null,
    sfidaId: targetNode ? targetNode.id : null,
    workMode,
    pagineFonte,
    pagineFontePerTipo: Object.keys(pagineFontePerTipo).length > 0 ? pagineFontePerTipo : null,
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
    eserciziFatti,
    eserciziCorretti,
    tecnica,
    tecnicaConsigliata,
    mentalState: action.payload?.mentalState || null
  });

  let nextState = { ...state, profile, starLog };
  if (materia && allocated.length > 0) {
    const reminderEntry = reminderText
      ? {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: reminderText,
          createdAt: nowIso(),
          pinned: true,
          done: false
        }
      : null;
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
        const aggiornato = {
          ...s,
          focusMinutes: (Number(s.focusMinutes) || 0) + mins,
          focusMinutesSintesi: (Number(s.focusMinutesSintesi) || 0) + (workMode === WORK_MODE.SINTESI ? mins : 0),
          focusMinutesStudio: (Number(s.focusMinutesStudio) || 0) + (workMode === WORK_MODE.STUDIO ? mins : 0),
          minutiEsercizi: (Number(s.minutiEsercizi) || 0) + (workMode === WORK_MODE.ESERCIZI ? mins : 0),
          minutiRipasso: (Number(s.minutiRipasso) || 0) + (workMode === WORK_MODE.RIPASSO ? mins : 0),
          ...(workMode === WORK_MODE.STUDIO && alloc.pagineStudiate > 0
            ? { pagineStudiate: nextPagineStudiate(s, alloc.pagineStudiate) }
            : {})
        };
        if (tecnica) {
          aggiornato.tecniche = appendCapped(s.tecniche, { at: key, tecnica, minuti: mins, modo: workMode }, MAX_TECNICHE_PER_NODO);
        }
        if (reminderEntry && s.id === reminderTargetId) {
          aggiornato.examReminders = appendCapped(s.examReminders, reminderEntry, 30);
        }
        return aggiornato;
      })
    );
  } else if (materia && targetNode) {
    const reminderEntry = reminderText
      ? {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: reminderText,
          createdAt: nowIso(),
          pinned: true,
          done: false
        }
      : null;

    nextState = updateMateriaSfide(nextState, materiaId, (sfide) =>
      sfide.map((s) => {
        if (s.id === sfidaId) {
          let aggiornato = {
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
          if (tecnica) {
            aggiornato.tecniche = appendCapped(s.tecniche, { at: key, tecnica, minuti: focusMinutes, modo: workMode }, MAX_TECNICHE_PER_NODO);
          }
          if (workMode === WORK_MODE.ESERCIZI && eserciziFatti > 0) {
            aggiornato.esercizi = appendCapped(
              s.esercizi,
              {
                at: key,
                fatti: eserciziFatti,
                corretti: eserciziCorretti,
                minuti: focusMinutes,
                ...(cleanErrorTags.length > 0 ? { errorTags: cleanErrorTags } : {})
              },
              MAX_ESERCIZI_LOG
            );
          }
          if (reminderEntry) {
            aggiornato.examReminders = appendCapped(s.examReminders, reminderEntry, 30);
          }
          if (workMode === WORK_MODE.SINTESI && !inheritedFromBoss) {
            aggiornato = {
              ...aggiornato,
              fonti: fontiPerFonte || applySintesiProgress(aggiornato.fonti, pagineFonte),
              pagineAppunti: (Number(aggiornato.pagineAppunti) || 0) + pagineAppuntiProdotte
            };
          }
          return aggiornato;
        }
        // Aggiorna le fonti sul Boss padre se il figlio ha lavorato sulle fonti del capitolo
        if (inheritedFromBoss && workMode === WORK_MODE.SINTESI && s.id === sourceOwnerNode.id) {
          return {
            ...s,
            fonti: fontiPerFonte || applySintesiProgress(s.fonti, pagineFonte),
            pagineAppunti: (Number(s.pagineAppunti) || 0) + pagineAppuntiProdotte
          };
        }
        return s;
      })
    );
  } else if (materia && workMode !== WORK_MODE.RIPASSO) {
    nextState = {
      ...nextState,
      materie: nextState.materie.map((m) => (m.id === materia.id ? { ...m, focusMinutesLibere: (Number(m.focusMinutesLibere) || 0) + focusMinutes } : m))
    };
  }

  const modoLabel = workMode ? ` [${workMode.charAt(0)}${workMode.slice(1).toLowerCase()}]` : '';
  let combatLog = pushLog(
    nextState.combatLog,
    `Sessione Focus completata${modoLabel}${wasOverdrive ? ' [OVERDRIVE]' : ''}${isMaxCarnage ? ' [MAXIMUM CARNAGE x2]' : ''}${targetNode ? ` su "${targetNode.nome}"` : ''} — ${qualityMeta.shortLabel}. +${xpGain} XP, -${staminaCost} Stamina (${focusMinutes} min).`,
    wasOverdrive ? 'OVERDRIVE' : 'FOCUS'
  );
  if (workMode === WORK_MODE.SINTESI && sourceOwnerNode && (pagineFonte > 0 || pagineAppuntiProdotte > 0)) {
    const pezzi = [];
    if (pagineFonte > 0) pezzi.push(`${pagineFonte} pagine di fonte snellite`);
    if (pagineAppuntiProdotte > 0) pezzi.push(`+${pagineAppuntiProdotte} pagine dei tuoi appunti`);
    combatLog = pushLog(
      combatLog,
      `Forgia degli Appunti — "${sourceOwnerNode.nome}"${inheritedFromBoss ? ` (da ${targetNode.nome})` : ''}: ${pezzi.join(', ')}.`,
      'SYSTEM'
    );
  }
  if (workMode === WORK_MODE.ESERCIZI && eserciziFatti > 0) {
    combatLog = pushLog(combatLog, `Esercizi${targetNode ? ` su "${targetNode.nome}"` : ''}: ${eserciziCorretti}/${eserciziFatti} corretti.`, 'SYSTEM');
  }
  if (allocated.length > 0 && materia) {
    const byId = new Map((materia.sfide || []).map((s) => [s.id, s.nome]));
    const summary = allocated
      .map((a) => `${byId.get(a.sfidaId) || a.sfidaId}: ${a.minutes}′${workMode === WORK_MODE.STUDIO && a.pagineStudiate > 0 ? ` (+${a.pagineStudiate} pag.)` : ''}`)
      .join(' · ');
    combatLog = pushLog(
      combatLog,
      `Ripartizione capitolo${targetNode ? ` "${targetNode.nome}"` : ''}: ${summary}.`,
      'SYSTEM'
    );
  } else if (workMode === WORK_MODE.STUDIO && targetNode && pagineStudiate > 0) {
    combatLog = pushLog(
      combatLog,
      `Teoria — "${targetNode.nome}": +${pagineStudiate} ${pagineStudiate === 1 ? 'pagina studiata' : 'pagine studiate'}.`,
      'SYSTEM'
    );
  }
  if (p.recovered) {
    combatLog = pushLog(
      combatLog,
      'K.A.R.E.N. — Sessione Focus recuperata automaticamente dopo una chiusura imprevista (tab chiusa/crash prima del Tactical Debriefing).',
      'SYSTEM'
    );
  }

  {
    const streakUpdate = applyStudyDayStreak(nextState.profile, combatLog, { todayMinutes: todayFocusMinutes(starLog, key), settings: state.settings });
    profile = streakUpdate.profile;
    combatLog = streakUpdate.combatLog;
  }

  {
    const carnageUpdate = applyCriticalAction(profile, combatLog, !!wasOverdrive && focusMinutes >= CRITICAL_OVERDRIVE_MIN_MINUTES);
    profile = carnageUpdate.profile;
    combatLog = carnageUpdate.combatLog;
  }

  if (spiderSenseBonus > 0) {
    profile = applyXpDeltaWithTokens(profile, spiderSenseBonus);
    combatLog = pushLog(
      combatLog,
      `Spider-Sense Surge — ${focusMinutes} minuti puliti su "${materia.nome}": +${spiderSenseBonus} XP (difficoltà ${Number.isFinite(materia.perceivedDifficulty) ? materia.perceivedDifficulty : 3}/5).`,
      'SPIDERSENSE'
    );
  }
  nextState = { ...nextState, profile, combatLog };

  if (workMode === WORK_MODE.RIPASSO && targetNode && REVIEW_RATING[p.reviewRating]) {
    nextState = applyReviewSfida(nextState, { materiaId, sfidaId, rating: p.reviewRating, source: 'FOCUS' });
    profile = nextState.profile;
    combatLog = nextState.combatLog;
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
    wasOverdrive,
    quality,
    hour: new Date().getHours(),
    materiaId: materiaId || null,
    primaryTargetMateriaId: primaryTargetMateriaId || null,
    workMode,
    pagineAppuntiProdotte,
    lessonMateriaIds: Array.isArray(p.lessonMateriaIds) ? p.lessonMateriaIds : []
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

export function handleBreakCompleted(state, action) {
  const minutes = Math.max(0, Math.min(60, Number(action.payload?.minutes) || 0));
  if (minutes <= 0) return state;
  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const gain = computeBreakStaminaRestore(minutes, skillEffects.breakStaminaBonus);
  const stamina = Math.min(100, (Number(state.profile.stamina) || 0) + gain);
  if (stamina === state.profile.stamina) return state;
  return {
    ...state,
    profile: { ...state.profile, stamina },
    combatLog: pushLog(state.combatLog, `Pausa di ${minutes} min completata: +${stamina - state.profile.stamina} Stamina.`, 'REFUEL')
  };
}

export function handleBloodPactInterrupt(state) {
  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const penalty = computeBloodPactPenalty(skillEffects.bloodPactReduction);
  let profile = applyXpDelta(state.profile, -penalty);
  profile = { ...profile, bloodPactCount: profile.bloodPactCount + 1 };
  return {
    ...state,
    profile,
    combatLog: pushLog(state.combatLog, `Blood Pact invocato: Focus interrotto. -${penalty} XP.`, 'DANGER')
  };
}
