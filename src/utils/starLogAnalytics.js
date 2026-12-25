// =====================================================================
// ArachnoForge — src/utils/starLogAnalytics.js (V55)
// Analytics puri per Daily Bugle Archives (bilancio S/T/E/R, filtri
// cronologia) e orizzonte dinamico di Web-Swing Route.
// Modulo PURO: zero React, zero side-effect, immutabile.
// =====================================================================
import { daysBetweenDateKeys, isValidDateKey } from './dateUtils.js';

export const WORK_MODE_ORDER = ['SINTESI', 'STUDIO', 'ESERCIZI', 'RIPASSO'];

export const LOW_PRACTICE_MIN_CLASSIFIED = 120;
export const LOW_PRACTICE_RATIO_THRESHOLD = 0.2;

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Aggrega i minuti e le sessioni `FOCUS_SESSION` per modalità di lavoro
 * (`SINTESI`, `STUDIO`, `ESERCIZI`, `RIPASSO`, più `UNSPECIFIED` per le
 * sessioni storiche prive di `workMode`).
 */
export function computeWorkModeBreakdown(
  starLog,
  { fromDateKey = null, toDateKey = null, hasUpcomingWrittenExam = false } = {}
) {
  const entries = Array.isArray(starLog) ? starLog : [];
  const byMode = {
    SINTESI: { minutes: 0, sessions: 0, share: 0, pct: 0 },
    STUDIO: { minutes: 0, sessions: 0, share: 0, pct: 0 },
    ESERCIZI: { minutes: 0, sessions: 0, share: 0, pct: 0 },
    RIPASSO: { minutes: 0, sessions: 0, share: 0, pct: 0 },
    UNSPECIFIED: { minutes: 0, sessions: 0, share: 0, pct: 0 }
  };

  let totalMinutes = 0;
  let totalClassifiedMinutes = 0;

  entries.forEach((entry) => {
    if (!entry || entry.type !== 'FOCUS_SESSION') return;
    const minutes = Number(entry.minutes) || 0;
    if (minutes <= 0) return;
    const dk = typeof entry.dateKey === 'string' ? entry.dateKey : '';
    if (fromDateKey && dk < fromDateKey) return;
    if (toDateKey && dk > toDateKey) return;

    const rawMode = typeof entry.workMode === 'string' ? entry.workMode.toUpperCase() : '';
    const key = WORK_MODE_ORDER.includes(rawMode) ? rawMode : 'UNSPECIFIED';
    byMode[key].minutes += minutes;
    byMode[key].sessions += 1;
    totalMinutes += minutes;
    if (key !== 'UNSPECIFIED') totalClassifiedMinutes += minutes;
  });

  if (totalClassifiedMinutes > 0) {
    WORK_MODE_ORDER.forEach((mode) => {
      const share = byMode[mode].minutes / totalClassifiedMinutes;
      byMode[mode].share = share;
      byMode[mode].pct = Math.round(share * 100);
    });
  }
  if (totalMinutes > 0) {
    byMode.UNSPECIFIED.share = byMode.UNSPECIFIED.minutes / totalMinutes;
    byMode.UNSPECIFIED.pct = Math.round(byMode.UNSPECIFIED.share * 100);
  }

  const lowPracticeWarning = Boolean(
    hasUpcomingWrittenExam &&
      totalClassifiedMinutes >= LOW_PRACTICE_MIN_CLASSIFIED &&
      byMode.ESERCIZI.minutes / totalClassifiedMinutes < LOW_PRACTICE_RATIO_THRESHOLD
  );

  return {
    byMode,
    totalMinutes,
    totalClassifiedMinutes,
    lowPracticeWarning
  };
}

/**
 * Filtra le voci di cronologia (FOCUS_SESSION, BOSS_WIN, BOSS_LOSS) per
 * modalità/tipo e ricerca testuale insensibile a maiuscole e accenti.
 */
export function filterStarLogEntries(
  entries,
  { modeFilter = 'ALL', query = '', materiaNameById = null, sfidaNameById = null } = {}
) {
  const list = Array.isArray(entries) ? entries : [];
  const normFilter = typeof modeFilter === 'string' ? modeFilter.toUpperCase() : 'ALL';
  const normQuery = normalizeText(String(query || '').trim());
  const terms = normQuery ? normQuery.split(/\s+/).filter(Boolean) : [];

  return list.filter((entry) => {
    if (!entry) return false;

    if (normFilter === 'SIMULAZIONI') {
      if (entry.type !== 'BOSS_WIN' && entry.type !== 'BOSS_LOSS') return false;
    } else if (normFilter === 'MANUALI') {
      if (entry.type !== 'FOCUS_SESSION' || entry.manual !== true) return false;
    } else if (WORK_MODE_ORDER.includes(normFilter)) {
      if (entry.type !== 'FOCUS_SESSION') return false;
      const entryMode = typeof entry.workMode === 'string' ? entry.workMode.toUpperCase() : '';
      if (entryMode !== normFilter) return false;
    }

    if (terms.length === 0) return true;

    const allocNames = Array.isArray(entry.allocations)
      ? entry.allocations
          .map((a) => (a?.sfidaId && sfidaNameById?.get ? sfidaNameById.get(a.sfidaId) || '' : ''))
          .join(' ')
      : '';
    const resolvedMateria = entry.materiaId && materiaNameById?.get ? materiaNameById.get(entry.materiaId) || '' : '';
    const resolvedSfida = entry.sfidaId && sfidaNameById?.get ? sfidaNameById.get(entry.sfidaId) || '' : '';
    const haystack = normalizeText(
      [entry.nota, entry.materiaNome, resolvedMateria, resolvedSfida, allocNames].filter(Boolean).join(' ')
    );

    return terms.every((t) => haystack.includes(t));
  });
}

/**
 * Calcola il numero di giorni mostrati in Web-Swing Route per le modalità
 * '7', '21' o 'ALL' (fino agli esami, compreso tra 21 e 120 giorni).
 */
export function resolveRouteHorizonDays(quotas, todayKey, mode = '21') {
  if (mode === '7') return 7;
  if (mode === '21') return 21;
  if (mode !== 'ALL') return 21;

  const list = Array.isArray(quotas) ? quotas : [];
  let maxDays = 0;
  let found = false;

  list.forEach((q) => {
    if (!q || q.frozen || !isValidDateKey(q.examDate)) return;
    if (isValidDateKey(todayKey) && q.examDate < todayKey) return;
    const diff = daysBetweenDateKeys(todayKey, q.examDate);
    if (!Number.isFinite(diff)) return;
    found = true;
    const span = diff + 2;
    if (span > maxDays) maxDays = span;
  });

  if (!found) return 35;
  return Math.max(21, Math.min(120, maxDays));
}
