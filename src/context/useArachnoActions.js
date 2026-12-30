import { useMemo } from 'react';
import { hydrateState } from '../data/defaultSchema.js';
import { supabase, USER_DATA_TABLE } from '../utils/supabaseClient.js';
import { reducer, findMateria } from '../state/reducer.js';
import { validateImportedProfile } from '../utils/storage.js';
import { computeTotalBankedXp } from '../utils/xpEngine.js';
import { getSkillDef, canUnlockSkill } from '../data/techTree.js';
import { findDuplicateMateria } from '../data/vanvitelliCourseMap.js';
import { isCarnageHour } from '../utils/maxCarnage.js';
import { canClaimWebSling, rollWebSlingRewardWithPity } from '../utils/webSling.js';
import { createSfideTreeFromAiIndex } from '../utils/aiIndexParser.js';
import { deriveNodeStatus, NODE_STATUS } from '../utils/skillTree.js';
import { validateAdminPassphrase } from '../utils/adminOverride.js';
import { clearCloudCheckpoint } from '../utils/cloudCheckpoint.js';
import {
  saveSnapshot,
  listSnapshots as listLocalSnapshots,
  readSnapshot as readLocalSnapshot,
  deleteSnapshot as deleteLocalSnapshot,
  SNAPSHOT_REASON
} from '../utils/localBackups.js';
import { mergeNote, NOTE_MODE } from '../utils/aiNotes.js';

const BULK_DELETE_SNAPSHOT_MIN = 5;

function captureSfideRemoval(state, materiaId, sfidaIds) {
  const materia = (Array.isArray(state?.materie) ? state.materie : []).find((m) => m && m.id === materiaId);
  const sfide = Array.isArray(materia?.sfide) ? materia.sfide : [];
  const del = new Set(Array.isArray(sfidaIds) ? sfidaIds : []);
  const removed = [];
  sfide.forEach((sfida, index) => {
    if (sfida && del.has(sfida.id)) removed.push({ sfida, index });
  });
  if (removed.length === 0) return null;
  const reparent = sfide
    .filter((s) => s && !del.has(s.id) && del.has(s.parentId))
    .map((s) => ({ id: s.id, parentId: s.parentId }));
  return { materiaId, removed, reparent };
}

/**
 * V46.1 — Azioni stabili del contesto ArachnoForge estratte da ArachnoForgeContext.jsx.
 */
export function useArachnoActions({
  dispatch,
  stateRef,
  timerCtxRef,
  pushToast,
  audio,
  authSignOut,
  storageMode,
  userId,
  flushSave,
  runPersist,
  enterConflictState,
  hydrate,
  cloudReadyRef,
  pendingStateRef,
  conflictActiveRef,
  cloudConflictRef,
  cloudSnapshotRef,
  remoteVersionRef,
  baseRemoteStateRef,
  lastPersistedRef,
  skipNextSaveRef,
  setSandboxActive,
  setCloudConflict,
  setSyncStatus
}) {
  return useMemo(
    () => ({
      updateProfile: (patch) => dispatch({ type: 'UPDATE_PROFILE', payload: patch }),
      updateSettings: (patch) => dispatch({ type: 'UPDATE_SETTINGS', payload: patch }),
      addMateria: (payload) => {
        const doppione = findDuplicateMateria(stateRef.current.materie, { courseId: payload?.courseId || null, nome: payload?.nome || '' });
        if (doppione) {
          pushToast(`"${doppione.nome}" è già nel Web-Matrix.`, 'danger');
          return { ok: false, duplicate: doppione };
        }
        dispatch({ type: 'ADD_MATERIA', payload });
        return { ok: true };
      },
      setAppelloEsito: (materiaId, appelloId, esito, extra = {}) =>
        dispatch({ type: 'SET_APPELLO_ESITO', payload: { materiaId, appelloId, esito, ...extra } }),
      addSimulazione: (materiaId, simulazione) => dispatch({ type: 'ADD_SIMULAZIONE', payload: { materiaId, simulazione } }),
      logEsercizi: (materiaId, sfidaId, fatti, corretti, errorTags = []) =>
        dispatch({ type: 'LOG_ESERCIZI', payload: { materiaId, sfidaId, fatti, corretti, errorTags } }),
      updateInheritedFonti: (payload) => dispatch({ type: 'UPDATE_INHERITED_FONTI', payload }),
      transferBossResources: (materiaId, nextSfide, summary, direction = 'distribute') => {
        const materia = findMateria(stateRef.current, materiaId);
        if (!materia || !Array.isArray(nextSfide)) return;
        const previousSfide = materia.sfide;
        dispatch({ type: 'TRANSFER_BOSS_RESOURCES', payload: { materiaId, nextSfide, summary, direction } });
        pushToast(
          direction === 'consolidate'
            ? `Risorse accorpate sul capitolo in ${materia.nome}.`
            : `Risorse distribuite sui sotto-argomenti in ${materia.nome}.`,
          'info',
          {
            duration: 10000,
            action: {
              label: 'Annulla',
              onClick: () => dispatch({ type: 'RESTORE_BOSS_TRANSFER', payload: { materiaId, previousSfide } })
            }
          }
        );
      },
      linkRelatedNode: (payload) => dispatch({ type: 'LINK_RELATED_NODE', payload }),
      unlinkRelatedNode: (payload) => dispatch({ type: 'UNLINK_RELATED_NODE', payload }),
      addExamReminder: (materiaId, sfidaId, text, pinned = true) =>
        dispatch({ type: 'ADD_EXAM_REMINDER', payload: { materiaId, sfidaId, text, pinned } }),
      toggleExamReminderPin: (materiaId, sfidaId, reminderId) =>
        dispatch({ type: 'TOGGLE_EXAM_REMINDER_PIN', payload: { materiaId, sfidaId, reminderId } }),
      toggleExamReminderDone: (materiaId, sfidaId, reminderId) =>
        dispatch({ type: 'TOGGLE_EXAM_REMINDER_DONE', payload: { materiaId, sfidaId, reminderId } }),
      deleteExamReminder: (materiaId, sfidaId, reminderId) =>
        dispatch({ type: 'DELETE_EXAM_REMINDER', payload: { materiaId, sfidaId, reminderId } }),
      setRecoveryDay: (dateKey) => dispatch({ type: 'SET_RECOVERY_DAY', payload: { dateKey } }),
      saveEveningShutdown: (payload) => dispatch({ type: 'SAVE_EVENING_SHUTDOWN', payload }),
      setSfidaMicroSteps: (materiaId, sfidaId, microSteps) =>
        dispatch({ type: 'SET_SFIDA_MICRO_STEPS', payload: { materiaId, sfidaId, microSteps } }),
      toggleSfidaMicroStep: (materiaId, sfidaId, stepId) =>
        dispatch({ type: 'TOGGLE_SFIDA_MICRO_STEP', payload: { materiaId, sfidaId, stepId } }),
      updateSfidaPointer: (materiaId, sfidaId, { nextStepHint, resourceRef } = {}) =>
        dispatch({ type: 'UPDATE_SFIDA_POINTER', payload: { materiaId, sfidaId, nextStepHint, resourceRef } }),
      upsertExerciseType: (materiaId, sfidaId, entry) =>
        dispatch({ type: 'UPSERT_EXERCISE_TYPE', payload: { materiaId, sfidaId, entry } }),
      deleteExerciseType: (materiaId, sfidaId, exerciseTypeId) =>
        dispatch({ type: 'DELETE_EXERCISE_TYPE', payload: { materiaId, sfidaId, exerciseTypeId } }),
      logIgnitionComplete: (payload) => {
        dispatch({ type: 'LOG_IGNITION_COMPLETE', payload });
        audio.playSuccessChime();
      },
      updateGoogleCalendarSettings: (patch) => dispatch({ type: 'UPDATE_GCAL_SETTINGS', payload: patch }),
      saveGoogleCalendarSync: (payload) => dispatch({ type: 'SAVE_GCAL_SYNC', payload }),
      clearGoogleCalendarCache: () => dispatch({ type: 'CLEAR_GCAL_CACHE' }),
      updateAnkiSettings: (patch) => dispatch({ type: 'UPDATE_ANKI_SETTINGS', payload: patch }),
      saveAnkiTelemetry: (payload) => dispatch({ type: 'SAVE_ANKI_TELEMETRY', payload }),
      linkSfidaAnkiDecks: (materiaId, sfidaId, decks, silent = false) =>
        dispatch({ type: 'LINK_SFIDA_ANKI_DECKS', payload: { materiaId, sfidaId, decks, silent } }),
      autoLinkAnkiDecks: (deckNames) =>
        dispatch({ type: 'AUTO_LINK_ANKI_DECKS', payload: { deckNames } }),
      importAnkiReviews: (deltas) =>
        dispatch({ type: 'IMPORT_ANKI_REVIEWS', payload: { deltas } }),
      quizResult: (materiaId, sfidaId, esito) => {
        dispatch({ type: 'QUIZ_RESULT', payload: { materiaId, sfidaId, ...esito } });
        audio.playSuccessChime();
      },
      closeDay: (payload) => dispatch({ type: 'CLOSE_DAY', payload }),
      logManualSession: (payload) => {
        const cur = stateRef.current;
        const snap = {
          profile: cur.profile,
          materie: cur.materie,
          starLog: cur.starLog,
          dailyPatrols: cur.dailyPatrols
        };
        const ctx = timerCtxRef.current || {};
        const enriched = {
          ...payload,
          capacityHours: ctx.capacityHours ?? 4.5,
          readinessScore: ctx.readinessScore ?? null,
          primaryTargetMateriaId: ctx.primaryTargetMateriaId
        };
        dispatch({ type: 'LOG_MANUAL_SESSION', payload: enriched });
        pushToast(`Sessione manuale registrata (${Math.round(Number(payload?.focusMinutes) || 0)} min).`, 'success', {
          duration: 9000,
          action: { label: 'Annulla', onClick: () => dispatch({ type: 'UNDO_MANUAL_SESSION', payload: { previousStateSnapshot: snap } }) }
        });
        audio.playSuccessChime();
      },
      deleteManualSession: (entry) => {
        if (!entry || entry.manual !== true) return;
        const cur = stateRef.current;
        const snap = {
          profile: cur.profile,
          materie: cur.materie,
          starLog: cur.starLog,
          dailyPatrols: cur.dailyPatrols
        };
        dispatch({
          type: 'DELETE_MANUAL_SESSION',
          payload: {
            sessionId: entry.id || null,
            timestamp: entry.timestamp || null,
            dateKey: entry.dateKey || null,
            minutes: entry.minutes
          }
        });
        pushToast(`Sessione manuale rimossa (${Math.round(Number(entry.minutes) || 0)} min).`, 'info', {
          duration: 9000,
          action: { label: 'Annulla', onClick: () => dispatch({ type: 'UNDO_MANUAL_SESSION', payload: { previousStateSnapshot: snap } }) }
        });
      },
      saveTomorrowPlan: (plan) => dispatch({ type: 'SAVE_TOMORROW_PLAN', payload: { plan } }),
      markTomorrowPlanStarted: () => dispatch({ type: 'MARK_TOMORROW_PLAN_STARTED' }),
      saveKarenWeekly: (weekKey, payload, meta = {}) =>
        dispatch({ type: 'SAVE_KAREN_WEEKLY', payload: { weekKey, payload, generatedAt: meta.generatedAt, weekClosed: meta.weekClosed } }),
      activateMaxCarnage: () => {
        const p = stateRef.current.profile;
        if (!(Number(p.carnageCharges) > 0)) {
          pushToast('Nessuna carica: servono 5 azioni critiche nella stessa giornata.', 'info');
          return false;
        }
        if (!isCarnageHour()) {
          pushToast('Il simbionte dorme fra le 23 e le 6: attivalo di giorno.', 'info');
          return false;
        }
        dispatch({ type: 'ACTIVATE_MAX_CARNAGE' });
        return true;
      },
      ricostruisciMateria: (materiaId, opzioni = {}) => {
        const prima = findMateria(stateRef.current, materiaId);
        if (!prima) return;
        dispatch({ type: 'RICOSTRUISCI_MATERIA', payload: { materiaId, rifaiAppunti: !!opzioni.rifaiAppunti } });
        pushToast(`${prima.nome}: ricostruzione da zero avviata.`, 'info', {
          duration: 10000,
          action: { label: 'Annulla', onClick: () => dispatch({ type: 'REPLACE_MATERIA', payload: { materia: prima } }) }
        });
      },
      updateMateria: (id, patch) => dispatch({ type: 'UPDATE_MATERIA', payload: { id, patch } }),
      deleteMateria: (id) => {
        const prev = stateRef.current;
        const list = Array.isArray(prev.materie) ? prev.materie : [];
        const index = list.findIndex((m) => m && m.id === id);
        if (index < 0) return;
        const materia = list[index];
        const lezioni = [];
        (Array.isArray(prev.campus?.semestri) ? prev.campus.semestri : []).forEach((sem) => {
          (Array.isArray(sem?.lezioni) ? sem.lezioni : []).forEach((lezione) => {
            if (lezione && lezione.materiaId === id) lezioni.push({ semestreId: sem.id, lezione });
          });
        });
        saveSnapshot(userId, prev, { reason: SNAPSHOT_REASON.PRE_DELETE, label: materia.nome }).catch(() => undefined);
        dispatch({ type: 'DELETE_MATERIA', payload: { id } });
        pushToast(`"${materia.nome}" eliminata.`, 'info', {
          duration: 9000,
          action: {
            label: 'Annulla',
            onClick: () => dispatch({ type: 'RESTORE_MATERIA', payload: { materia, index, lezioni } })
          }
        });
      },
      addSfida: (materiaId, payload) => dispatch({ type: 'ADD_SFIDA', payload: { materiaId, ...payload } }),
      updateSfida: (materiaId, sfidaId, patch) => dispatch({ type: 'UPDATE_SFIDA', payload: { materiaId, sfidaId, patch } }),
      updateSfidaAndSync: async (materiaId, sfidaId, patch, opts = {}) => {
        const action = { type: 'UPDATE_SFIDA', payload: { materiaId, sfidaId, patch, noteFonte: opts && opts.noteFonte === 'IA' ? 'IA' : null } };
        dispatch(action);
        const nextState = reducer(stateRef.current, action);
        if (!cloudReadyRef.current) return { success: true };
        pendingStateRef.current = nextState;
        const ok = await flushSave();
        return ok
          ? { success: true }
          : { success: false, error: new Error(conflictActiveRef.current ? 'Conflitto di sincronizzazione' : 'Salvataggio non riuscito') };
      },
      deleteSfida: (materiaId, sfidaId) => {
        const undo = captureSfideRemoval(stateRef.current, materiaId, [sfidaId]);
        dispatch({ type: 'DELETE_SFIDA', payload: { materiaId, sfidaId } });
        if (undo) {
          pushToast(`"${undo.removed[0].sfida.nome}" eliminato.`, 'info', {
            duration: 9000,
            action: { label: 'Annulla', onClick: () => dispatch({ type: 'RESTORE_SFIDE', payload: undo }) }
          });
        }
      },
      campusAddSemestre: (payload) => dispatch({ type: 'CAMPUS_ADD_SEMESTRE', payload }),
      campusUpdateSemestre: (id, patch) => dispatch({ type: 'CAMPUS_UPDATE_SEMESTRE', payload: { id, patch } }),
      campusDeleteSemestre: (id) => dispatch({ type: 'CAMPUS_DELETE_SEMESTRE', payload: { id } }),
      campusSaveLezione: (semestreId, lezione) => dispatch({ type: 'CAMPUS_SAVE_LEZIONE', payload: { semestreId, lezione } }),
      campusDeleteLezione: (semestreId, id) => dispatch({ type: 'CAMPUS_DELETE_LEZIONE', payload: { semestreId, id } }),
      campusToggleSospensione: (semestreId, dateKey) =>
        dispatch({ type: 'CAMPUS_TOGGLE_SOSPENSIONE', payload: { semestreId, dateKey } }),
      campusSetOverride: (fase, finoA) => dispatch({ type: 'CAMPUS_SET_OVERRIDE', payload: fase ? { fase, finoA } : null }),
      campusSetRapporto: (value) => dispatch({ type: 'CAMPUS_SET_RAPPORTO', payload: { value } }),
      campusSetEsito: (lezioni, esito) => dispatch({ type: 'CAMPUS_SET_ESITO', payload: { lezioni, esito } }),
      bulkDeleteSfide: (materiaId, sfidaIds) => {
        const undo = captureSfideRemoval(stateRef.current, materiaId, sfidaIds);
        if (undo && undo.removed.length >= BULK_DELETE_SNAPSHOT_MIN) {
          const m = findMateria(stateRef.current, materiaId);
          saveSnapshot(userId, stateRef.current, {
            reason: SNAPSHOT_REASON.PRE_DELETE,
            label: `${undo.removed.length} argomenti${m ? ` · ${m.nome}` : ''}`
          }).catch(() => undefined);
        }
        dispatch({ type: 'BULK_DELETE_SFIDE', payload: { materiaId, sfidaIds } });
        if (undo) {
          const n = undo.removed.length;
          pushToast(n === 1 ? `"${undo.removed[0].sfida.nome}" eliminato.` : `${n} argomenti eliminati.`, 'info', {
            duration: 9000,
            action: { label: 'Annulla', onClick: () => dispatch({ type: 'RESTORE_SFIDE', payload: undo }) }
          });
        }
      },
      completeSfida: (materiaId, sfidaId) => {
        const materia = findMateria(stateRef.current, materiaId);
        const target = materia ? materia.sfide.find((s) => s.id === sfidaId) : null;
        const status = target ? deriveNodeStatus(target, materia.sfide) : null;
        if (status !== NODE_STATUS.AVAILABLE && status !== NODE_STATUS.IN_PROGRESS) return false;
        const isBossNode = materia.sfide.some((s) => s.parentId === sfidaId);
        dispatch({ type: 'COMPLETE_SFIDA', payload: { materiaId, sfidaId } });
        if (isBossNode) audio.playLevelUpChime();
        else audio.playSuccessChime();
        return true;
      },
      reviewSfida: (materiaId, sfidaId, rating, source = 'MANUALE') => {
        dispatch({ type: 'REVIEW_SFIDA', payload: { materiaId, sfidaId, rating, source } });
        audio.playSuccessChime();
      },
      reopenSfida: (materiaId, sfidaId) => {
        dispatch({ type: 'REOPEN_SFIDA', payload: { materiaId, sfidaId } });
        audio.playWebClick();
      },
      applyQuickQuest: (questId) => dispatch({ type: 'APPLY_QUICK_QUEST', payload: { questId } }),
      addQuickQuest: (nome, staminaReward, xpReward) => dispatch({ type: 'ADD_QUICK_QUEST', payload: { nome, staminaReward, xpReward } }),
      deleteQuickQuest: (id) => dispatch({ type: 'DELETE_QUICK_QUEST', payload: { id } }),
      addShopReward: (nome, costoXp) => dispatch({ type: 'ADD_SHOP_REWARD', payload: { nome, costoXp } }),
      deleteShopReward: (id) => dispatch({ type: 'DELETE_SHOP_REWARD', payload: { id } }),
      redeemShopReward: (id, nome) => {
        const reward = (Array.isArray(stateRef.current.shopRewards) ? stateRef.current.shopRewards : []).find((r) => r.id === id);
        if (!reward) return false;
        if (computeTotalBankedXp(stateRef.current.profile) < reward.costoXp) {
          pushToast(`XP insufficienti per "${reward.nome || nome}".`, 'danger');
          return false;
        }
        dispatch({ type: 'REDEEM_SHOP_REWARD', payload: { id } });
        pushToast(`Riscattata: ${reward.nome || nome}. La trovi nell'inventario.`, 'success');
        return true;
      },
      consumeInventoryItem: (id) => dispatch({ type: 'CONSUME_INVENTORY_ITEM', payload: { id } }),
      unlockSkill: (skillId) => {
        const def = getSkillDef(skillId);
        const unlockedSkills = Array.isArray(stateRef.current.profile.unlockedSkills) ? stateRef.current.profile.unlockedSkills : [];
        if (!def || !canUnlockSkill(def, unlockedSkills, stateRef.current.profile.techTokens || 0)) return;
        dispatch({ type: 'UNLOCK_SKILL', payload: { skillId } });
        pushToast(`Abilità sbloccata: ${def.title}.`, 'success');
        audio.playSkillUnlock();
      },
      bossFightResult: (payload) => {
        dispatch({ type: 'BOSS_FIGHT_RESULT', payload });
        pushToast(payload.win ? 'Supercriminale sconfitto: XP accreditati.' : 'Game over: nessun XP questa volta.', payload.win ? 'success' : 'danger');
        if (payload.win) audio.playLevelUpChime();
      },
      completeGauntlet: () => dispatch({ type: 'GAUNTLET_CLEARED' }),
      lastStandSacrifice: () => {
        dispatch({ type: 'LAST_STAND_SACRIFICE' });
        pushToast('Last Stand: sei sopravvissuto con 1 HP.', 'danger');
      },
      logEvent: (message, tag) => dispatch({ type: 'LOG_EVENT', payload: { message, tag } }),
      importProfile: (rawObj) => {
        const validation = validateImportedProfile(rawObj);
        if (!validation.valid) return validation;
        saveSnapshot(userId, stateRef.current, { reason: SNAPSHOT_REASON.PRE_IMPORT });
        const next = reducer(stateRef.current, { type: 'IMPORT_PROFILE', payload: hydrateState(rawObj) });
        hydrate(next);
        return { valid: true };
      },
      resetProfile: () => {
        saveSnapshot(userId, stateRef.current, { reason: SNAPSHOT_REASON.PRE_RESET });
        hydrate(reducer(stateRef.current, { type: 'RESET_PROFILE' }));
      },
      createSnapshot: (label = '') => saveSnapshot(userId, stateRef.current, { reason: SNAPSHOT_REASON.MANUAL, label }),
      listSnapshots: () => listLocalSnapshots(userId),
      readSnapshot: (id) => readLocalSnapshot(id),
      deleteSnapshot: (id) => deleteLocalSnapshot(id),
      restoreSnapshot: async (snapshotState) => {
        const validation = validateImportedProfile(snapshotState);
        if (!validation.valid) return validation;
        await saveSnapshot(userId, stateRef.current, { reason: SNAPSHOT_REASON.PRE_RESTORE });
        const next = reducer(stateRef.current, { type: 'IMPORT_PROFILE', payload: hydrateState(snapshotState) });
        hydrate({ ...next, combatLog: next.combatLog.map((e, i, arr) => (i === arr.length - 1 ? { ...e, message: 'Profilo ripristinato da un punto di ripristino locale.' } : e)) });
        return { valid: true };
      },
      claimWebSling: () => {
        if (!canClaimWebSling(stateRef.current.profile)) return null;
        const pityCounter = Number.isFinite(stateRef.current.profile.webSlingPityCounter) ? stateRef.current.profile.webSlingPityCounter : 0;
        const { tier, pityTriggered } = rollWebSlingRewardWithPity(pityCounter);
        dispatch({ type: 'WEB_SLING_CLAIM', payload: { tier, pityTriggered } });
        audio.playChestOpen();
        return tier;
      },
      importAiNotes: (materiaId, blocchi, mode = NOTE_MODE.SOSTITUISCI) => {
        const materia = findMateria(stateRef.current, materiaId);
        if (!materia || !Array.isArray(blocchi) || blocchi.length === 0) return { count: 0 };
        const byId = new Map(materia.sfide.map((s) => [s.id, s]));
        const entries = [];
        const prima = [];
        blocchi.forEach((b) => {
          const s = b && byId.get(b.sfidaId);
          if (!s) return;
          const note = mergeNote(s.note, b.note, mode);
          if (note === (typeof s.note === 'string' ? s.note.trim() : '')) return;
          entries.push({ sfidaId: s.id, note });
          prima.push({ sfidaId: s.id, note: typeof s.note === 'string' ? s.note : '', noteAggiornataAt: s.noteAggiornataAt || null });
        });
        if (entries.length === 0) {
          pushToast('Niente da aggiornare: gli appunti sono già questi.', 'info');
          return { count: 0 };
        }
        if (prima.some((p) => p.note.trim())) {
          saveSnapshot(userId, stateRef.current, { reason: SNAPSHOT_REASON.PRE_IMPORT, label: `Appunti IA · ${materia.nome}` }).catch(() => undefined);
        }
        const at = new Date().toISOString();
        dispatch({ type: 'IMPORT_NOTE_IA', payload: { materiaId, entries, at } });
        pushToast(`Appunti salvati in ${entries.length} ${entries.length === 1 ? 'argomento' : 'argomenti'}.`, 'success', {
          duration: 9000,
          action: { label: 'Annulla', onClick: () => dispatch({ type: 'RESTORE_NOTE_IA', payload: { materiaId, entries: prima, at } }) }
        });
        audio.playDataImport();
        return { count: entries.length };
      },
      applyAiEnrichNodes: (materiaId, items) => {
        const materia = findMateria(stateRef.current, materiaId);
        if (!materia || !Array.isArray(items) || items.length === 0) return { count: 0 };
        const previousSfide = materia.sfide;
        saveSnapshot(userId, stateRef.current, {
          reason: SNAPSHOT_REASON.PRE_PATCH,
          label: `Arricchisci nodi IA · ${materia.nome}`
        }).catch(() => undefined);
        dispatch({ type: 'ENRICH_SFIDE_IA', payload: { materiaId, items } });
        pushToast(`Aggiornati ${items.length} ${items.length === 1 ? 'argomento' : 'argomenti'} con l’IA.`, 'success', {
          duration: 10000,
          action: {
            label: 'Annulla',
            onClick: () => dispatch({ type: 'RESTORE_ENRICH_SFIDE_IA', payload: { materiaId, previousSfide } })
          }
        });
        audio.playDataImport();
        return { count: items.length };
      },
      applyIntelligencePatch: (operations, summary = '') => {
        if (!Array.isArray(operations) || operations.length === 0) return { appliedCount: 0 };
        const cur = stateRef.current;
        saveSnapshot(userId, cur, {
          reason: SNAPSHOT_REASON.PRE_PATCH,
          label: summary ? summary.slice(0, 60) : `${operations.length} correttivi Bridge`
        }).catch(() => undefined);
        const rollbackSnapshot = {
          materie: cur.materie,
          settings: cur.settings,
          tomorrowPlan: cur.tomorrowPlan
        };
        dispatch({ type: 'APPLY_INTELLIGENCE_PATCH', payload: { operations } });
        pushToast(`Intelligence Bridge: ${operations.length} ${operations.length === 1 ? 'modifica applicata' : 'modifiche applicate'}.`, 'success', {
          duration: 10000,
          action: {
            label: 'Annulla',
            onClick: () => dispatch({ type: 'RESTORE_INTELLIGENCE_PATCH', payload: { rollbackSnapshot } })
          }
        });
        audio.playDataImport();
        return { appliedCount: operations.length };
      },
      bulkImportSkillTree: (materiaId, parsedNodes) => {
        const result = createSfideTreeFromAiIndex(parsedNodes);
        if (!result.valid) return result;
        dispatch({ type: 'BULK_IMPORT_SFIDE', payload: { materiaId, sfide: result.sfide } });
        const importedIds = result.sfide.map((sf) => sf.id);
        pushToast(
          `AI Index Matrix: ${result.sfide.length} ${result.sfide.length === 1 ? 'argomento importato' : 'argomenti importati'}.`,
          'success',
          {
            duration: 9000,
            action: {
              label: 'Annulla',
              onClick: () => dispatch({ type: 'BULK_DELETE_SFIDE', payload: { materiaId, sfidaIds: importedIds } })
            }
          }
        );
        audio.playDataImport();
        return { valid: true, count: result.sfide.length };
      },
      activateSandbox: (password) => {
        if (!validateAdminPassphrase(password)) {
          pushToast('Karen: passphrase di override non riconosciuta. Accesso Admin negato.', 'danger');
          audio.playAccessDenied();
          return { valid: false };
        }
        cloudSnapshotRef.current = stateRef.current;
        setSandboxActive(true);
        pushToast('Protocollo Admin attivo: stai usando la Sandbox.', 'info');
        audio.playAccessGranted();
        return { valid: true };
      },
      deactivateSandbox: () => {
        setSandboxActive(false);
        pushToast('Sandbox disattivata: profilo Cloud ripristinato.', 'info');
        audio.playWebClick();
      },
      logReadinessSnapshot: (dateKey, band) => dispatch({ type: 'LOG_READINESS_SNAPSHOT', payload: { dateKey, band } }),
      resolveConflictKeepLocal: async () => {
        if (cloudConflictRef.current?.remoteState) {
          saveSnapshot(userId, cloudConflictRef.current.remoteState, {
            reason: SNAPSHOT_REASON.PRE_CONFLICT,
            label: 'Versione dell’altro dispositivo'
          });
        }
        conflictActiveRef.current = false;
        setCloudConflict(null);
        setSyncStatus('syncing');
        try {
          const { data } = await supabase
            .from(USER_DATA_TABLE)
            .select('updated_at')
            .eq('user_id', userId)
            .maybeSingle();
          remoteVersionRef.current = data?.updated_at || null;
          const result = await runPersist({ force: true });
          if (result && result.conflict) {
            await enterConflictState(result.remote);
            return;
          }
          setSyncStatus('synced');
        } catch (err) {
          console.error('[ArachnoForge] Sovrascrittura del conflitto fallita.', err);
          setSyncStatus('error');
        }
      },
      resolveConflictTakeRemote: (remoteState, remoteUpdatedAt) => {
        saveSnapshot(userId, stateRef.current, {
          reason: SNAPSHOT_REASON.PRE_CONFLICT,
          label: 'Versione di questo dispositivo'
        });
        conflictActiveRef.current = false;
        remoteVersionRef.current = remoteUpdatedAt || null;
        clearCloudCheckpoint(userId, storageMode);
        if (remoteState) {
          const hydrated = hydrateState(remoteState);
          baseRemoteStateRef.current = remoteState;
          lastPersistedRef.current = hydrated;
          skipNextSaveRef.current = true;
          hydrate(hydrated);
        }
        setCloudConflict(null);
        setSyncStatus('synced');
      },
      signOut: async () => {
        await flushSave();
        setSandboxActive(false);
        await authSignOut();
      }
    }),
    [
      dispatch,
      stateRef,
      timerCtxRef,
      pushToast,
      audio,
      authSignOut,
      storageMode,
      userId,
      flushSave,
      runPersist,
      enterConflictState,
      hydrate,
      cloudReadyRef,
      pendingStateRef,
      conflictActiveRef,
      cloudConflictRef,
      cloudSnapshotRef,
      remoteVersionRef,
      baseRemoteStateRef,
      lastPersistedRef,
      skipNextSaveRef,
      setSandboxActive,
      setCloudConflict,
      setSyncStatus
    ]
  );
}
