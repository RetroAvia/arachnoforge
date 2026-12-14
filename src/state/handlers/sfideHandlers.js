// =====================================================================
// ArachnoForge — src/state/handlers/sfideHandlers.js
// Gestori puri per creazione, modifica, completamento, ripassi e quiz dei nodi.
// =====================================================================
import { computeNodeCompletionXp, NODE_COMPLETION_MIN_MINUTES, DIFFICULTY, applyXpDelta, applyXpDeltaWithTokens } from '../../utils/xpEngine.js';
import { NODE_STATUS, PERSISTED_STATUS, deriveNodeStatus, orphanChildren, createSfida, markFirstCompletion } from '../../utils/skillTree.js';
import { computeSkillEffects } from '../../data/techTree.js';
import { REVIEW_RATING, reviewLoadByDate } from '../../utils/spiderSense.js';
import { isGoblinProtocol } from '../../utils/materiaMeta.js';
import { nodeSources, nodeNotes } from '../../utils/sintesiEngine.js';
import { nowIso, todayDateOnlyKey } from '../../utils/dateUtils.js';
import { QUEST_EVENTS } from '../../utils/dailyPatrol.js';
import { isMaxCarnageActive } from '../../utils/maxCarnage.js';
import { planningExamDate } from '../../utils/appelli.js';
import {
  pushLog,
  findMateria,
  updateMateriaSfide,
  appendCapped,
  trackedMinutes,
  sintesiAvanzata,
  conRegistroAppunti,
  applyCriticalAction,
  applyQuestProgressAndProfile,
  applyReviewSfida,
  MAX_QUIZ_LOG,
  MAX_SINTESI_MANUALE
} from '../reducerShared.js';

export function handleAddSfida(state, action) {
  const materia = findMateria(state, action.payload.materiaId);
  if (!materia) return state;
  if (isGoblinProtocol(materia)) return state;
  const sfida = createSfida(action.payload);
  return {
    ...updateMateriaSfide(state, action.payload.materiaId, (sfide) => [...sfide, sfida]),
    combatLog: pushLog(state.combatLog, `Nodo aggiunto a ${materia.nome}: ${sfida.nome}.`, 'HUB')
  };
}

export function handleUpdateSfida(state, action) {
  return updateMateriaSfide(state, action.payload.materiaId, (sfide) =>
    sfide.map((s) => {
      if (s.id !== action.payload.sfidaId) return s;
      let next = { ...s, ...action.payload.patch };
      if (action.payload.patch && 'note' in action.payload.patch) next = conRegistroAppunti(s, next, action.payload.noteFonte, nowIso());
      if (!sintesiAvanzata(s, next)) return next;
      const pagine = Math.max(0, nodeSources(next).fatte - nodeSources(s).fatte);
      const appunti = Math.max(0, nodeNotes(next).attuali - nodeNotes(s).attuali);
      const at = nowIso();
      return {
        ...next,
        sintesiAggiornataAt: at,
        sintesiManuale: pagine + appunti > 0 ? appendCapped(s.sintesiManuale, { at, pagine, appunti }, MAX_SINTESI_MANUALE) : s.sintesiManuale || []
      };
    })
  );
}

export function handleImportNoteIa(state, action) {
  const { materiaId, entries, at } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(entries) || entries.length === 0) return state;
  const byId = new Map(entries.filter((e) => e && typeof e.sfidaId === 'string' && typeof e.note === 'string').map((e) => [e.sfidaId, e.note]));
  const quando = typeof at === 'string' ? at : nowIso();
  let toccati = 0;
  const next = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => {
      if (!byId.has(s.id)) return s;
      const dopo = conRegistroAppunti(s, { ...s, note: byId.get(s.id) }, 'IA', quando);
      if (dopo !== s && dopo.note !== s.note) toccati += 1;
      return dopo;
    })
  );
  if (toccati === 0) return state;
  return {
    ...next,
    combatLog: pushLog(state.combatLog, `Appunti dall'IA: ${toccati} ${toccati === 1 ? 'argomento aggiornato' : 'argomenti aggiornati'} in ${materia.nome}.`, 'HUB')
  };
}

export function handleRestoreNoteIa(state, action) {
  const { materiaId, entries, at } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(entries) || entries.length === 0) return state;
  const byId = new Map(entries.filter((e) => e && typeof e.sfidaId === 'string').map((e) => [e.sfidaId, e]));
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => {
      const e = byId.get(s.id);
      if (!e) return s;
      return {
        ...s,
        note: typeof e.note === 'string' ? e.note : '',
        noteAggiornataAt: typeof e.noteAggiornataAt === 'string' ? e.noteAggiornataAt : null,
        noteLog: (Array.isArray(s.noteLog) ? s.noteLog : []).filter((x) => !(x && x.at === at && x.fonte === 'IA'))
      };
    })
  );
}

export function handleDeleteSfida(state, action) {
  const materia = findMateria(state, action.payload.materiaId);
  if (!materia) return state;
  const filtered = materia.sfide.filter((s) => s.id !== action.payload.sfidaId);
  const orphaned = orphanChildren(filtered, action.payload.sfidaId);
  return {
    ...updateMateriaSfide(state, action.payload.materiaId, () => orphaned),
    combatLog: pushLog(state.combatLog, `Nodo rimosso da ${materia.nome}. Eventuali nodi figli promossi a radice.`, 'HUB')
  };
}

export function handleBulkDeleteSfide(state, action) {
  const { materiaId, sfidaIds } = action.payload;
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(sfidaIds) || sfidaIds.length === 0) return state;
  const deleteSet = new Set(sfidaIds);
  const remaining = materia.sfide.filter((s) => !deleteSet.has(s.id));
  const orphaned = remaining.map((s) => (deleteSet.has(s.parentId) ? { ...s, parentId: null } : s));
  const deletedCount = materia.sfide.length - remaining.length;
  if (deletedCount === 0) return state;
  return {
    ...updateMateriaSfide(state, materiaId, () => orphaned),
    combatLog: pushLog(
      state.combatLog,
      `${deletedCount} nodo/i rimossi in blocco da ${materia.nome}. Eventuali nodi figli promossi a radice.`,
      'HUB'
    )
  };
}

export function handleRestoreSfide(state, action) {
  const { materiaId, removed, reparent } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(removed) || removed.length === 0) return state;
  const sfide = [...(Array.isArray(materia.sfide) ? materia.sfide : [])];
  const ids = new Set(sfide.map((s) => s && s.id));
  let restored = 0;
  [...removed]
    .filter((r) => r && r.sfida && r.sfida.id)
    .sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0))
    .forEach(({ sfida, index }) => {
      if (ids.has(sfida.id)) return;
      const at = Math.max(0, Math.min(sfide.length, Number(index) || 0));
      sfide.splice(at, 0, sfida);
      ids.add(sfida.id);
      restored += 1;
    });
  if (restored === 0) return state;
  const parentById = new Map((Array.isArray(reparent) ? reparent : []).filter((r) => r && r.id).map((r) => [r.id, r.parentId]));
  const relinked = sfide.map((s) =>
    s && parentById.has(s.id) && (s.parentId == null || s.parentId === '') && ids.has(parentById.get(s.id))
      ? { ...s, parentId: parentById.get(s.id) }
      : s
  );
  return {
    ...updateMateriaSfide(state, materiaId, () => relinked),
    combatLog: pushLog(
      state.combatLog,
      restored === 1 ? `Eliminazione annullata in ${materia.nome}: argomento ripristinato.` : `Eliminazione annullata in ${materia.nome}: ${restored} argomenti ripristinati.`,
      'HUB'
    )
  };
}

export function handleCompleteSfida(state, action) {
  const { materiaId, sfidaId } = action.payload;
  const materia = findMateria(state, materiaId);
  if (!materia) return state;
  const target = materia.sfide.find((s) => s.id === sfidaId);
  if (!target) return state;
  const displayStatus = deriveNodeStatus(target, materia.sfide);
  if (displayStatus !== NODE_STATUS.AVAILABLE && displayStatus !== NODE_STATUS.IN_PROGRESS) return state;
  const isHard = target.difficulty === DIFFICULTY.HARD;
  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const isMaxCarnage = isMaxCarnageActive(state.profile);
  const tracked = trackedMinutes(target);
  const conStudio = tracked >= NODE_COMPLETION_MIN_MINUTES;

  const xpGain =
    target.xpLegacyPaid === true
      ? 0
      : computeNodeCompletionXp({
          difficulty: target.difficulty,
          cfu: materia.cfu,
          trackedMinutes: tracked,
          streak: state.profile.streak,
          streakThresholdBonus: skillEffects.streakThresholdBonus,
          xpBonusPct: skillEffects.xpBonusPct,
          isMaxCarnage
        });

  const now = nowIso();
  const oggi = todayDateOnlyKey();
  const completato = markFirstCompletion(target, planningExamDate(materia, oggi), {
    load: reviewLoadByDate(materia.sfide, sfidaId),
    todayKey: oggi,
    nowIso: now
  });
  const { xpLegacyPaid: _legacy, ...pulito } = completato;
  const minutiTeoria =
    Number.isFinite(Number(target.focusMinutesStudio)) && target.focusMinutesStudio > 0
      ? Number(target.focusMinutesStudio)
      : (Number(target.focusMinutesSintesi) || 0) === 0 && (Number(target.minutiEsercizi) || 0) === 0
      ? Math.max(0, Number(target.focusMinutes) || 0)
      : 0;
  const oreEffettiveStudio =
    minutiTeoria > 0
      ? Math.round((minutiTeoria / 60) * 100) / 100
      : Number.isFinite(Number(target.oreEffettiveStudio)) && Number(target.oreEffettiveStudio) > 0
      ? Number(target.oreEffettiveStudio)
      : null;
  const appuntiTarget = Math.max(Math.round(Number(target.pagineAppunti) || 0), Math.round(Number(target.pagine) || 0));
  const completedSfide = materia.sfide.map((s) =>
    s.id === sfidaId
      ? {
          ...pulito,
          oreEffettiveStudio,
          ...(appuntiTarget > 0
            ? { pagineStudiate: Math.max(Math.round(Number(target.pagineStudiate) || 0), appuntiTarget) }
            : {}),
          xpAwarded: xpGain,
          xpAwardedAt: now
        }
      : s
  );
  const firstReviewDate = pulito.nextReviewDate;

  let profile = xpGain > 0 ? applyXpDeltaWithTokens(state.profile, xpGain) : state.profile;
  profile = { ...profile, hardNodesCompleted: (profile.hardNodesCompleted || 0) + (isHard && conStudio ? 1 : 0) };

  let combatLog = pushLog(
    state.combatLog,
    `Argomento "${target.nome}" completato in ${materia.nome}. +${xpGain} XP${isMaxCarnage && xpGain > 0 ? ' [MAXIMUM CARNAGE x2]' : ''}${
      conStudio ? '' : ' (nessuno studio tracciato: premio minimo)'
    }. Primo ripasso il ${firstReviewDate}.`,
    'SUCCESS'
  );

  const carnageUpdate = applyCriticalAction(profile, combatLog, isHard && conStudio);
  profile = carnageUpdate.profile;
  combatLog = carnageUpdate.combatLog;

  const isBossNode = materia.sfide.some((s) => s.parentId === sfidaId);
  const questUpdate = applyQuestProgressAndProfile(state, profile, combatLog, QUEST_EVENTS.NODE_COMPLETED, { isBoss: isBossNode, tracked: conStudio });

  return {
    ...updateMateriaSfide(state, materiaId, () => completedSfide),
    profile: questUpdate.profile,
    combatLog: questUpdate.combatLog,
    dailyPatrols: questUpdate.dailyPatrols
  };
}

export function handleReopenSfida(state, action) {
  const { materiaId, sfidaId } = action.payload;
  const materia = findMateria(state, materiaId);
  if (!materia) return state;
  const target = materia.sfide.find((s) => s.id === sfidaId);
  if (!target) return state;
  if (target.status !== PERSISTED_STATUS.COMPLETED) return state;

  const pagato = Number(target.xpAwarded);
  const revoca = target.xpAwarded != null && Number.isFinite(pagato) && pagato > 0 ? pagato : 0;
  const legacy = target.xpAwarded == null && target.chiusoDaVerbale !== true;
  const reopenedSfide = materia.sfide.map((s) =>
    s.id === sfidaId
      ? {
          ...s,
          status: PERSISTED_STATUS.PENDING,
          completionTimestamp: null,
          nextReviewDate: null,
          lastReviewRating: null,
          srsIntervalDays: 0,
          xpAwarded: 0,
          xpAwardedAt: null,
          ...(legacy || s.xpLegacyPaid ? { xpLegacyPaid: true } : {})
        }
      : s
  );

  let profile = state.profile;
  if (revoca > 0) profile = applyXpDelta(profile, -revoca);
  const eraHardStudiato = target.difficulty === DIFFICULTY.HARD && revoca > 0 && trackedMinutes(target) >= NODE_COMPLETION_MIN_MINUTES;
  if (eraHardStudiato) profile = { ...profile, hardNodesCompleted: Math.max(0, (profile.hardNodesCompleted || 0) - 1) };

  return {
    ...updateMateriaSfide(state, materiaId, () => reopenedSfide),
    profile,
    combatLog: pushLog(
      state.combatLog,
      revoca > 0
        ? `Argomento "${target.nome}" riportato a "da completare" in ${materia.nome}: −${revoca} XP del completamento.`
        : `Argomento "${target.nome}" riportato a "da completare" in ${materia.nome}.`,
      'HUB'
    )
  };
}

export function handleQuizResult(state, action) {
  const { materiaId, sfidaId, sapevo = 0, parziale = 0, no = 0, modo = 'QUIZ' } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia) return state;
  const target = materia.sfide.find((s) => s.id === sfidaId);
  if (!target) return state;
  const sv = Math.max(0, Math.round(Number(sapevo) || 0));
  const pz = Math.max(0, Math.round(Number(parziale) || 0));
  const nn = Math.max(0, Math.round(Number(no) || 0));
  const tot = sv + pz + nn;
  if (tot === 0) return state;
  const esito = { at: nowIso(), sapevo: sv, parziale: pz, no: nn, modo: modo === 'ORALE' ? 'ORALE' : 'QUIZ' };
  let next = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s.id === sfidaId ? { ...s, quizEsiti: appendCapped(s.quizEsiti, esito, MAX_QUIZ_LOG) } : s))
  );
  const ratio = (sv + pz * 0.5) / tot;
  if (target.status === PERSISTED_STATUS.COMPLETED) {
    const rating = ratio >= 0.85 ? REVIEW_RATING.EASY : ratio >= 0.6 ? REVIEW_RATING.MEDIUM : ratio >= 0.35 ? REVIEW_RATING.HARD : REVIEW_RATING.AGAIN;
    next = applyReviewSfida(next, { materiaId, sfidaId, rating, source: esito.modo });
  } else {
    next = {
      ...next,
      combatLog: pushLog(next.combatLog, `Interrogazione su "${target.nome}": ${sv} sapute, ${pz} a metà, ${nn} da rivedere.`, 'HUB')
    };
  }
  return next;
}

export function handleBulkImportSfide(state, action) {
  const { materiaId, sfide } = action.payload;
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(sfide) || sfide.length === 0) return state;
  const parentCount = sfide.filter((s) => !s.parentId).length;
  return {
    ...updateMateriaSfide(state, materiaId, (existing) => [...existing, ...sfide]),
    combatLog: pushLog(
      state.combatLog,
      `AI Index Matrix — importati ${sfide.length} nodi (${parentCount} Nodo/i Padre) in ${materia.nome}.`,
      'HUB'
    )
  };
}
