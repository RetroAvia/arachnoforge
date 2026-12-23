// =====================================================================
// ArachnoForge — src/state/v51AnkiHandlers.js
// Gestori puri V51 — Integrazione 100% Anki FSRS <-> ArachnoForge:
//  - UPDATE_ANKI_SETTINGS: aggiorna preferenze AnkiConnect / auto-sync
//  - SAVE_ANKI_TELEMETRY: salva telemetria mazzi & dailyReviews (live/cloud)
//  - LINK_SFIDA_ANKI_DECKS: associa manualmente 1+ mazzi a una sfida
//  - AUTO_LINK_ANKI_DECKS: collega automaticamente gli argomenti non ancora mappati
//  - IMPORT_ANKI_REVIEWS: accredita delta minuti/XP/ripassi in modo 100% idempotente
// =====================================================================
import { sanitizeSettings } from '../data/defaultSchema.js';
import {
  sanitizeAnkiSettings,
  normalizeAnkiState,
  createDefaultAnkiState,
  sanitizeSfidaAnkiDecks,
  buildAutoLinkPlan
} from '../utils/ankiBridge.js';
import { computeFocusXp, applyXpDeltaWithTokens, DEFAULT_FOCUS_QUALITY } from '../utils/xpEngine.js';
import { nowIso, getDateKey } from '../utils/dateUtils.js';
import { MAX_RIPASSI_LOG } from './reducerShared.js';

export function handleUpdateAnkiSettings(state, action) {
  const patch = action.payload && typeof action.payload === 'object' ? action.payload : {};
  const nextAnki = sanitizeAnkiSettings({
    ...(state.settings?.anki || {}),
    ...patch
  });
  return {
    ...state,
    settings: sanitizeSettings({
      ...state.settings,
      anki: nextAnki
    })
  };
}

export function handleSaveAnkiTelemetry(state, action) {
  const p = action.payload && typeof action.payload === 'object' ? action.payload : {};
  const prev = state.anki || createDefaultAnkiState();
  const syncedAt = typeof p.syncedAt === 'string' && Number.isFinite(Date.parse(p.syncedAt)) ? p.syncedAt : nowIso();
  const nextAnki = normalizeAnkiState({
    ...prev,
    deckTelemetry: Array.isArray(p.deckTelemetry) ? p.deckTelemetry : prev.deckTelemetry,
    dailyReviews: Array.isArray(p.dailyReviews) ? p.dailyReviews : prev.dailyReviews,
    lastSyncedAt: syncedAt,
    lastSyncSource: p.source === 'live' || p.source === 'cloud' ? p.source : prev.lastSyncSource
  });
  return {
    ...state,
    anki: nextAnki
  };
}

export function handleLinkSfidaAnkiDecks(state, action, { updateMateriaSfide, pushLog }) {
  const { materiaId, sfidaId, decks, silent } = action.payload || {};
  if (!materiaId || !sfidaId) return state;
  const cleanDecks = sanitizeSfidaAnkiDecks(decks);
  const nextState = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s.id === sfidaId ? { ...s, ankiDecks: cleanDecks } : s))
  );
  if (silent) return nextState;
  return {
    ...nextState,
    combatLog: pushLog(
      nextState.combatLog,
      cleanDecks.length > 0
        ? `Anki: collegati ${cleanDecks.length} mazz${cleanDecks.length === 1 ? 'o' : 'i'} all'argomento.`
        : 'Anki: collegamento mazzi rimosso dall’argomento.',
      'SYSTEM'
    )
  };
}

export function handleAutoLinkAnkiDecks(state, action, { pushLog }) {
  const p = action.payload && typeof action.payload === 'object' ? action.payload : {};
  const deckNames = Array.isArray(p.deckNames) && p.deckNames.length > 0
    ? p.deckNames
    : (state.anki?.deckTelemetry || []).map((d) => d.deckName);
  const plan = buildAutoLinkPlan(state.materie, deckNames);
  if (plan.length === 0) return state;

  const byMateria = new Map();
  for (const item of plan) {
    const map = byMateria.get(item.materiaId) || new Map();
    map.set(item.sfidaId, item.decks);
    byMateria.set(item.materiaId, map);
  }

  const materie = state.materie.map((m) => {
    const map = byMateria.get(m.id);
    if (!map) return m;
    return {
      ...m,
      sfide: (m.sfide || []).map((s) => (map.has(s.id) ? { ...s, ankiDecks: map.get(s.id) } : s))
    };
  });

  return {
    ...state,
    materie,
    combatLog: pushLog(
      state.combatLog,
      `Anki Auto-Link: collegati automaticamente ${plan.length} argoment${plan.length === 1 ? 'o' : 'i'} ai rispettivi mazzi.`,
      'SYSTEM'
    )
  };
}

export function handleImportAnkiReviews(state, action, deps) {
  const { pushLog, appendCapped, todayFocusMinutes, applyStudyDayStreak } = deps;
  const deltas = Array.isArray(action.payload?.deltas) ? action.payload.deltas : [];
  if (deltas.length === 0) return state;

  const prevAnki = state.anki || createDefaultAnkiState();
  const nextImported = { ...(prevAnki.importedByDaySfida || {}) };
  let nextMaxRevlogId = Number(prevAnki.lastImportedRevlogId) || 0;

  let nextMaterie = state.materie;
  let nextProfile = state.profile;
  const nextStarLog = Array.isArray(state.starLog) ? [...state.starLog] : [];
  let nextLog = state.combatLog;
  let totalDeltaMin = 0;
  let totalDeltaReviews = 0;
  let totalXp = 0;

  const byDayMinutes = new Map();

  for (const item of deltas) {
    if (!item || !item.key || !item.materiaId || !item.sfidaId) continue;
    const dMin = Math.max(0, Math.round(Number(item.deltaMinutes) || 0));
    const dRev = Math.max(0, Math.round(Number(item.deltaReviews) || 0));
    if (dMin === 0 && dRev === 0) continue;

    nextImported[item.key] = {
      minutes: Math.max(0, Number(item.totalMinutes) || 0),
      reviews: Math.max(0, Math.round(Number(item.totalReviews) || 0)),
      maxRevlogId: Math.max(0, Math.round(Number(item.maxRevlogId) || 0))
    };
    if ((Number(item.maxRevlogId) || 0) > nextMaxRevlogId) {
      nextMaxRevlogId = Math.round(Number(item.maxRevlogId));
    }

    totalDeltaMin += dMin;
    totalDeltaReviews += dRev;
    if (dMin > 0) {
      byDayMinutes.set(item.day, (byDayMinutes.get(item.day) || 0) + dMin);
    }

    const atIso = nowIso();
    nextMaterie = nextMaterie.map((m) => {
      if (m.id !== item.materiaId) return m;
      return {
        ...m,
        sfide: (m.sfide || []).map((s) => {
          if (s.id !== item.sfidaId) return s;
          const prevRip = Array.isArray(s.ripassi) ? s.ripassi : [];
          return {
            ...s,
            focusMinutes: (Number(s.focusMinutes) || 0) + dMin,
            minutiRipasso: (Number(s.minutiRipasso) || 0) + dMin,
            ripassi: appendCapped(
              prevRip,
              {
                r: prevRip.length + 1,
                at: `${item.day}T12:00:00.000Z`,
                voto: item.rating || 'MEDIUM',
                fonte: 'ANKI',
                minuti: dMin,
                carte: dRev,
                retentionPct: item.retentionPct ?? null
              },
              MAX_RIPASSI_LOG
            )
          };
        })
      };
    });

    if (dMin > 0) {
      const matObj = nextMaterie.find((m) => m.id === item.materiaId);
      const xp = computeFocusXp({
        focusMinutes: dMin,
        cfu: Number(matObj?.cfu) || 0,
        isOverdrive: false,
        isFatigued: false,
        quality: DEFAULT_FOCUS_QUALITY,
        streak: Number(nextProfile?.streak) || 0,
        isMaxCarnage: false
      });
      totalXp += xp;
      nextStarLog.push({
        type: 'FOCUS_SESSION',
        source: 'ANKI',
        dateKey: item.day,
        timestamp: atIso,
        hour: new Date().getHours(),
        minutes: dMin,
        xp,
        quality: DEFAULT_FOCUS_QUALITY,
        workMode: 'RIPASSO',
        tecnica: 'RICHIAMO_ATTIVO',
        materiaId: item.materiaId,
        sfidaId: item.sfidaId,
        ankiReviews: dRev,
        ankiRetentionPct: item.retentionPct ?? null
      });
    }
  }

  if (totalDeltaMin === 0 && totalDeltaReviews === 0) return state;

  // Aggiorna aggregato giornaliero FOCUS_MINUTES senza duplicare righe
  for (const [dayKey, addMin] of byDayMinutes.entries()) {
    const addXp = computeFocusXp({
      focusMinutes: addMin,
      isOverdrive: false,
      isFatigued: false,
      quality: DEFAULT_FOCUS_QUALITY,
      isMaxCarnage: false
    });
    const idx = nextStarLog.findIndex((e) => e && e.type === 'FOCUS_MINUTES' && e.dateKey === dayKey);
    if (idx >= 0) {
      nextStarLog[idx] = {
        ...nextStarLog[idx],
        minutes: (Number(nextStarLog[idx].minutes) || 0) + addMin,
        xp: (Number(nextStarLog[idx].xp) || 0) + addXp
      };
    } else {
      nextStarLog.push({ type: 'FOCUS_MINUTES', dateKey: dayKey, minutes: addMin, xp: addXp });
    }
  }

  if (totalXp > 0) {
    nextProfile = applyXpDeltaWithTokens(nextProfile, totalXp);
  }

  const todayKey = getDateKey();
  if (byDayMinutes.has(todayKey) && applyStudyDayStreak) {
    const todayMins = todayFocusMinutes(nextStarLog);
    const streakRes = applyStudyDayStreak(nextProfile, nextLog, { todayMinutes: todayMins, settings: state.settings });
    nextProfile = streakRes.profile;
    nextLog = streakRes.combatLog;
  }

  const msg = `Anki Sync: +${totalDeltaMin} min ripasso (${totalDeltaReviews} carte${totalXp > 0 ? `, +${totalXp} XP` : ''}) accreditati automaticamente.`;
  nextLog = pushLog(nextLog, msg, 'SUCCESS');

  return {
    ...state,
    profile: nextProfile,
    materie: nextMaterie,
    starLog: nextStarLog,
    combatLog: nextLog,
    anki: normalizeAnkiState({
      ...prevAnki,
      lastImportedRevlogId: nextMaxRevlogId,
      importedByDaySfida: nextImported
    })
  };
}
