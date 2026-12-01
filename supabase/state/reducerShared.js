// =====================================================================
// ArachnoForge — src/state/reducerShared.js (V46)
// Costanti, utilità pure e operazioni trasversali condivise dai domain
// handler del reducer (nessun side-effect, 100% deterministico).
// =====================================================================
import { applyXpDelta, applyXpDeltaWithTokens, computeReviewXp } from '../utils/xpEngine.js';
import { NODE_STATUS, PERSISTED_STATUS, deriveNodeStatus } from '../utils/skillTree.js';
import { computeSkillEffects } from '../data/techTree.js';
import {
  scheduleNextReview,
  REVIEW_RATING,
  REVIEW_RATING_META,
  reviewLoadByDate,
  reviewedToday
} from '../utils/spiderSense.js';
import { nodeSources, nodeNotes } from '../utils/sintesiEngine.js';
import { nowIso, getDateKey, currentMonthKey, todayDateOnlyKey, isValidDateKey, localDateKeyOf } from '../utils/dateUtils.js';
import { applyQuestEvent, QUEST_EVENTS } from '../utils/dailyPatrol.js';
import { bumpCriticalActionStreak } from '../utils/maxCarnage.js';
import { planningExamDate } from '../utils/appelli.js';
import { advanceStreak, restAllowance, STREAK_DAY_MIN_MINUTES } from '../utils/streakEngine.js';
import { ERROR_TAGS } from '../utils/errorNotebook.js';

export const MAX_COMBAT_LOG = 50;
export const BURNOUT_MINUTES_THRESHOLD = 300;
export const PROTOCOL_STAMINA_DAY_CAP = 40;
export const PROTOCOL_XP_DAY_CAP = 60;
export const PROTOCOL_MAX_XP = 30;
export const PROTOCOL_MAX_STAMINA = 40;
export const SIMULATION_MIN_MINUTES = 20;
export const CRITICAL_OVERDRIVE_MIN_MINUTES = 20;
export const MAX_RIPASSI_LOG = 12;
export const MAX_ESERCIZI_LOG = 30;
export const MAX_QUIZ_LOG = 12;
export const MAX_SINTESI_MANUALE = 20;
export const MAX_NOTE_LOG = 12;
export const STREAK_TOKEN_MILESTONES = [7, 14, 30, 60, 100];
export const STREAK_SHIELD_CAP = 2;

export { applyXpDelta, applyXpDeltaWithTokens };

export function sanitizeErrorTagsList(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out = [];
  raw.forEach((t) => {
    const k = typeof t === 'string' ? t.trim().toUpperCase() : '';
    if (ERROR_TAGS[k] && !out.includes(k)) out.push(k);
  });
  return out.slice(0, 5);
}

export function pushLog(combatLog, message, tag = 'INFO') {
  const entry = { id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, message, tag, timestamp: nowIso() };
  const next = [...combatLog, entry];
  if (next.length > MAX_COMBAT_LOG) next.splice(0, next.length - MAX_COMBAT_LOG);
  return next;
}

export function findMateria(state, materiaId) {
  return state.materie.find((m) => m.id === materiaId) || null;
}

export function updateMateriaSfide(state, materiaId, updater) {
  return {
    ...state,
    materie: state.materie.map((m) => (m.id === materiaId ? { ...m, sfide: updater(m.sfide) } : m))
  };
}

export function appendCapped(list, entry, max) {
  return [...(Array.isArray(list) ? list : []), entry].slice(-max);
}

export function trackedMinutes(s) {
  return (Number(s?.focusMinutesStudio) || 0) + (Number(s?.minutiEsercizi) || 0) + (Number(s?.focusMinutesSintesi) || 0);
}

export function sintesiAvanzata(prima, dopo) {
  const a = nodeSources(prima);
  const b = nodeSources(dopo);
  if (b.fatte > a.fatte) return true;
  if (!a.conclusa && b.conclusa && b.totali > 0) return true;
  return nodeNotes(dopo).attuali > nodeNotes(prima).attuali;
}

export function conRegistroAppunti(prima, dopo, fonte, at) {
  const a = typeof prima?.note === 'string' ? prima.note.trim() : '';
  const b = typeof dopo?.note === 'string' ? dopo.note.trim() : '';
  if (a === b) return dopo;
  return {
    ...dopo,
    noteAggiornataAt: at,
    noteLog: appendCapped(prima?.noteLog, { at, caratteri: b.length, fonte: fonte === 'IA' ? 'IA' : 'MANUALE' }, MAX_NOTE_LOG)
  };
}

export function applyCriticalAction(profile, combatLog, isCriticalAction) {
  if (!isCriticalAction) return { profile, combatLog };
  const { chargeEarned, justActivated: _ignored, ...patch } = bumpCriticalActionStreak(profile, 1);
  const nextProfile = { ...profile, ...patch };
  if (!chargeEarned) return { profile: nextProfile, combatLog };
  return {
    profile: nextProfile,
    combatLog: pushLog(
      combatLog,
      'Il simbionte è carico: Maximum Carnage pronta. Attivala quando vuoi (2 ore, XP ×2), fra le 6 e le 23.',
      'CARNAGE'
    )
  };
}

function applyStreakTokenMilestone(profile, combatLog) {
  const awarded = Array.isArray(profile.streakTokenMilestonesAwarded) ? profile.streakTokenMilestonesAwarded : [];
  const nextMilestone = STREAK_TOKEN_MILESTONES.find((m) => profile.streak >= m && !awarded.includes(m));
  if (!nextMilestone) return { profile, combatLog };
  const nextProfile = {
    ...profile,
    techTokens: (Number.isFinite(profile.techTokens) ? profile.techTokens : 0) + 1,
    streakTokenMilestonesAwarded: [...awarded, nextMilestone]
  };
  const nextLog = pushLog(combatLog, `Costanza Premiata — serie di ${nextMilestone} giorni di studio: +1 Tech Token bonus.`, 'SYSTEM');
  return { profile: nextProfile, combatLog: nextLog };
}

function grantMonthlyStreakShield(profile, combatLog) {
  const monthKey = currentMonthKey();
  if (profile.lastStreakShieldGrantMonthKey === monthKey) return { profile, combatLog };
  const current = Number.isFinite(profile.streakShields) ? profile.streakShields : 0;
  if (current >= STREAK_SHIELD_CAP) {
    return { profile: { ...profile, lastStreakShieldGrantMonthKey: monthKey }, combatLog };
  }
  const nextProfile = { ...profile, streakShields: current + 1, lastStreakShieldGrantMonthKey: monthKey };
  const nextLog = pushLog(
    combatLog,
    `K.A.R.E.N. — Nuovo Streak Shield (${current + 1}/${STREAK_SHIELD_CAP}): copre un giorno saltato oltre i riposi della settimana.`,
    'SYSTEM'
  );
  return { profile: nextProfile, combatLog: nextLog };
}

export function applyStudyDayStreak(profile, combatLog, { todayMinutes, settings }) {
  if (!(todayMinutes >= STREAK_DAY_MIN_MINUTES)) return { profile, combatLog };
  const { patch, event, shieldsUsed, missed } = advanceStreak(profile, getDateKey(), { restDaysPerWeek: restAllowance(settings) });
  if (event === 'GIA') return { profile, combatLog };
  let nextProfile = { ...profile, ...patch };
  let nextLog = combatLog;
  if (event === 'SCUDO') {
    nextLog = pushLog(nextLog, `K.A.R.E.N. — Streak Shield usato (${shieldsUsed}): serie salva a ${nextProfile.streak} giorni.`, 'SYSTEM');
  } else if (event === 'RIPOSO' && missed > 0) {
    nextLog = pushLog(nextLog, `Serie di studio: ${nextProfile.streak} giorni (${missed} di riposo, dentro la settimana).`, 'SYSTEM');
  } else if (event === 'RESET' && (Number(profile.streak) || 0) > 1) {
    nextLog = pushLog(nextLog, `Serie ripartita da oggi: la precedente era di ${profile.streak} giorni.`, 'SYSTEM');
  }
  const shieldGrant = grantMonthlyStreakShield(nextProfile, nextLog);
  const milestone = applyStreakTokenMilestone(shieldGrant.profile, shieldGrant.combatLog);
  nextProfile = milestone.profile;
  nextLog = milestone.combatLog;
  return { profile: nextProfile, combatLog: nextLog };
}

export function applyQuestProgressAndProfile(state, profile, combatLog, eventType, payload) {
  const dailyPatrols = state.dailyPatrols;
  if (!dailyPatrols || !Array.isArray(dailyPatrols.quests) || dailyPatrols.quests.length === 0) {
    return { dailyPatrols, profile, combatLog };
  }
  const before = dailyPatrols.quests;
  const after = applyQuestEvent(before, eventType, payload);
  let nextProfile = profile;
  let nextCombatLog = combatLog;
  after.forEach((q, i) => {
    if (q.isCompleted && !before[i].isCompleted) {
      nextProfile = applyXpDeltaWithTokens(nextProfile, q.xpReward);
      nextProfile = { ...nextProfile, dailyPatrolsCompleted: (nextProfile.dailyPatrolsCompleted || 0) + 1 };
      nextCombatLog = pushLog(nextCombatLog, `Daily Patrol completata: ${q.title}. +${q.xpReward} XP.`, 'SUCCESS');
    }
  });
  return { dailyPatrols: { ...dailyPatrols, quests: after }, profile: nextProfile, combatLog: nextCombatLog };
}

export function todayFocusMinutes(starLog, key = getDateKey()) {
  return (Array.isArray(starLog) ? starLog : [])
    .filter((e) => e && e.type === 'FOCUS_MINUTES' && e.dateKey === key)
    .reduce((sum, e) => sum + (Number(e.minutes) || 0), 0);
}

function reviewOutcome(materia, target, rating, { source = 'MANUALE', dateKey = null, reviewedAt = null } = {}) {
  if (!materia || !target || target.status !== PERSISTED_STATUS.COMPLETED) return null;
  const safeRating = REVIEW_RATING[rating] ? rating : REVIEW_RATING.MEDIUM;
  const oggi = todayDateOnlyKey();
  const reviewDateKey = dateKey && isValidDateKey(dateKey) && dateKey <= oggi ? dateKey : oggi;
  if (reviewDateKey < oggi) {
    const lastKey = localDateKeyOf(target.lastReviewedAt);
    if (lastKey && lastKey > reviewDateKey) return null;
  }
  const wasDue =
    reviewDateKey === oggi
      ? deriveNodeStatus(target, materia.sfide) === NODE_STATUS.NEEDS_REVIEW
      : !!(target.nextReviewDate && target.nextReviewDate <= reviewDateKey);
  const alreadyToday = reviewedToday(target, reviewDateKey);
  const examDate = planningExamDate(materia, reviewDateKey);
  const schedule = scheduleNextReview(target, safeRating, examDate, {
    todayKey: reviewDateKey,
    nowIso: reviewedAt || nowIso(),
    load: reviewLoadByDate(materia.sfide, target.id)
  });
  const failed = safeRating === REVIEW_RATING.AGAIN || safeRating === REVIEW_RATING.HARD;
  const sfide = materia.sfide.map((s) =>
    s.id === target.id
      ? {
          ...s,
          nextReviewDate: schedule.nextReviewDate,
          srsStability: schedule.srsStability,
          srsDifficulty: schedule.srsDifficulty,
          srsIntervalDays: schedule.srsIntervalDays,
          srsLapses: schedule.srsLapses,
          lastReviewedAt: schedule.lastReviewedAt,
          lastReviewRating: safeRating,
          reviewCount: (s.reviewCount || 0) + 1,
          ripassi: appendCapped(
            s.ripassi,
            { at: schedule.lastReviewedAt, voto: safeRating, r: schedule.retrievabilityAtReview, fonte: source },
            MAX_RIPASSI_LOG
          ),
          tentativiSuccessi: (s.tentativiSuccessi || 0) + (failed ? 0 : 1),
          tentativiFalliti: (s.tentativiFalliti || 0) + (failed ? 1 : 0)
        }
      : s
  );
  return { sfide, wasDue, alreadyToday, schedule, rating: safeRating, reviewDateKey };
}

export function applyReviewSfida(state, { materiaId, sfidaId, rating, source = 'MANUALE', dateKey = null, reviewedAt = null } = {}) {
  const materia = findMateria(state, materiaId);
  if (!materia) return state;
  const target = materia.sfide.find((s) => s.id === sfidaId);
  const out = reviewOutcome(materia, target, rating, { source, dateKey, reviewedAt });
  if (!out) return state;

  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const pagato = out.wasDue && !out.alreadyToday;
  const reviewXp = pagato ? computeReviewXp(skillEffects.reviewXpBonus) : 0;
  let profile = reviewXp > 0 ? applyXpDeltaWithTokens(state.profile, reviewXp) : state.profile;
  if (pagato) profile = { ...profile, reviewsCompleted: (profile.reviewsCompleted || 0) + 1 };

  const meta = REVIEW_RATING_META[out.rating] || REVIEW_RATING_META.MEDIUM;
  const giorni = Math.max(1, Math.round((Date.parse(out.schedule.nextReviewDate) - Date.parse(out.reviewDateKey)) / 86400000));
  let combatLog = pushLog(
    state.combatLog,
    pagato
      ? `Ripasso di "${target.nome}" (${meta.label}): prossimo fra ${giorni} gg (${out.schedule.nextReviewDate}). +${reviewXp} XP.`
      : `Ripasso ${out.alreadyToday ? 'ripetuto' : 'anticipato'} di "${target.nome}" (${meta.label}): memoria aggiornata, nessun XP. Prossimo il ${out.schedule.nextReviewDate}.`,
    'SUCCESS'
  );

  const isTodayReview = out.reviewDateKey === todayDateOnlyKey();
  const questUpdate = isTodayReview
    ? applyQuestProgressAndProfile(state, profile, combatLog, QUEST_EVENTS.REVIEW_DONE, { wasDue: pagato })
    : { dailyPatrols: state.dailyPatrols, profile, combatLog };
  profile = questUpdate.profile;
  combatLog = questUpdate.combatLog;

  return {
    ...updateMateriaSfide(state, materiaId, () => out.sfide),
    profile,
    combatLog,
    dailyPatrols: questUpdate.dailyPatrols
  };
}
