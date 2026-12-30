/**
 * ArachnoForge — src/state/reducer.js (V46)
 * =====================================================================
 * IL REDUCER: dispatcher puro e modulare. I gestori per dominio vivono in
 * `src/state/handlers/`, `src/state/v45Handlers.js` e `src/state/v46Handlers.js`;
 * questo file orchestra la dispatch table e mantiene tutte le esportazioni
 * storiche immutate.
 */
import { normalizeTomorrowPlan } from '../data/defaultSchema.js';
import { nowIso } from '../utils/dateUtils.js';
import {
  MAX_COMBAT_LOG,
  BURNOUT_MINUTES_THRESHOLD,
  PROTOCOL_STAMINA_DAY_CAP,
  PROTOCOL_XP_DAY_CAP,
  PROTOCOL_MAX_XP,
  PROTOCOL_MAX_STAMINA,
  SIMULATION_MIN_MINUTES,
  MAX_NOTE_LOG,
  STREAK_TOKEN_MILESTONES,
  STREAK_SHIELD_CAP,
  pushLog,
  findMateria,
  updateMateriaSfide,
  appendCapped,
  todayFocusMinutes,
  applyStudyDayStreak,
  applyQuestProgressAndProfile,
  applyReviewSfida
} from './reducerShared.js';
import {
  handleAddMateria,
  handleUpdateMateria,
  handleSetAppelloEsito,
  handleReplaceMateria,
  handleRicostruisciMateria,
  handleAddSimulazione,
  handleLogEsercizi,
  handleDeleteMateria,
  handleRestoreMateria
} from './handlers/materieHandlers.js';
import {
  handleAddSfida,
  handleUpdateSfida,
  handleImportNoteIa,
  handleRestoreNoteIa,
  handleDeleteSfida,
  handleBulkDeleteSfide,
  handleRestoreSfide,
  handleCompleteSfida,
  handleReopenSfida,
  handleQuizResult,
  handleBulkImportSfide
} from './handlers/sfideHandlers.js';
import {
  handleCampusAddSemestre,
  handleCampusUpdateSemestre,
  handleCampusDeleteSemestre,
  handleCampusSaveLezione,
  handleCampusDeleteLezione,
  handleCampusToggleSospensione,
  handleCampusSetOverride,
  handleCampusSetRapporto,
  handleCampusSetEsito
} from './handlers/campusHandlers.js';
import {
  handleFocusCompleted,
  handleBreakCompleted,
  handleBloodPactInterrupt
} from './handlers/focusHandlers.js';
import {
  handleUpdateSettings,
  handleApplyQuickQuest,
  handleAddQuickQuest,
  handleResetStamina,
  handleAddShopReward,
  handleRedeemShopReward,
  handleConsumeInventoryItem,
  handleBossFightResult,
  handleUnlockTrophies,
  handleUnlockSkill,
  handleActivateMaxCarnage,
  handleDeactivateMaxCarnage,
  handleCloseDay,
  handleWebSlingClaim,
  handleResetProfile,
  handleLogReadinessSnapshot,
  handleSaveKarenWeekly,
  handleLastStandSacrifice
} from './handlers/profileHandlers.js';
import {
  handleLogManualSession,
  handleUndoManualSession,
  handleDeleteManualSession,
  handleApplyIntelligencePatch,
  handleRestoreIntelligencePatch,
  handleEnrichSfideIa,
  handleRestoreEnrichSfideIa
} from './v45Handlers.js';
import {
  handleUpdateInheritedFonti,
  handleTransferBossResources,
  handleRestoreBossTransfer,
  handleLinkRelatedNode,
  handleUnlinkRelatedNode,
  handleAddExamReminder,
  handleToggleExamReminderPin,
  handleToggleExamReminderDone,
  handleDeleteExamReminder,
  handleSetRecoveryDay
} from './v46Handlers.js';
import {
  handleUpdateGoogleCalendarSettings,
  handleSaveGoogleCalendarSync,
  handleClearGoogleCalendarCache
} from './v47Handlers.js';
import {
  handleUpdateAnkiSettings,
  handleSaveAnkiTelemetry,
  handleLinkSfidaAnkiDecks,
  handleAutoLinkAnkiDecks,
  handleImportAnkiReviews
} from './v51AnkiHandlers.js';
import {
  handleSaveEveningShutdown,
  handleSetSfidaMicroSteps,
  handleToggleSfidaMicroStep,
  handleUpdateSfidaPointer,
  handleUpsertExerciseType,
  handleDeleteExerciseType,
  handleLogIgnitionComplete
} from './v60Handlers.js';

export {
  MAX_COMBAT_LOG,
  BURNOUT_MINUTES_THRESHOLD,
  PROTOCOL_STAMINA_DAY_CAP,
  PROTOCOL_XP_DAY_CAP,
  PROTOCOL_MAX_XP,
  PROTOCOL_MAX_STAMINA,
  SIMULATION_MIN_MINUTES,
  MAX_NOTE_LOG,
  STREAK_TOKEN_MILESTONES,
  STREAK_SHIELD_CAP,
  pushLog,
  findMateria
};

const V45_DEPS = {
  pushLog,
  findMateria,
  updateMateriaSfide,
  appendCapped,
  todayFocusMinutes,
  applyStudyDayStreak,
  applyQuestProgressAndProfile,
  applyReviewSfida
};

export function reducer(state, action) {
  switch (action.type) {
    case 'HYDRATE':
      return action.payload;
    case 'UPDATE_PROFILE':
      return { ...state, profile: { ...state.profile, ...action.payload } };
    case 'UPDATE_SETTINGS':
      return handleUpdateSettings(state, action);

    case 'ADD_MATERIA':
      return handleAddMateria(state, action);
    case 'UPDATE_MATERIA':
      return handleUpdateMateria(state, action);
    case 'SET_APPELLO_ESITO':
      return handleSetAppelloEsito(state, action);
    case 'REPLACE_MATERIA':
      return handleReplaceMateria(state, action);
    case 'RICOSTRUISCI_MATERIA':
      return handleRicostruisciMateria(state, action);
    case 'ADD_SIMULAZIONE':
      return handleAddSimulazione(state, action);
    case 'LOG_ESERCIZI':
      return handleLogEsercizi(state, action);
    case 'DELETE_MATERIA':
      return handleDeleteMateria(state, action);
    case 'RESTORE_MATERIA':
      return handleRestoreMateria(state, action);

    case 'CAMPUS_ADD_SEMESTRE':
      return handleCampusAddSemestre(state, action);
    case 'CAMPUS_UPDATE_SEMESTRE':
      return handleCampusUpdateSemestre(state, action);
    case 'CAMPUS_DELETE_SEMESTRE':
      return handleCampusDeleteSemestre(state, action);
    case 'CAMPUS_SAVE_LEZIONE':
      return handleCampusSaveLezione(state, action);
    case 'CAMPUS_DELETE_LEZIONE':
      return handleCampusDeleteLezione(state, action);
    case 'CAMPUS_TOGGLE_SOSPENSIONE':
      return handleCampusToggleSospensione(state, action);
    case 'CAMPUS_SET_OVERRIDE':
      return handleCampusSetOverride(state, action);
    case 'CAMPUS_SET_RAPPORTO':
      return handleCampusSetRapporto(state, action);
    case 'CAMPUS_SET_ESITO':
      return handleCampusSetEsito(state, action);

    case 'ADD_SFIDA':
      return handleAddSfida(state, action);
    case 'UPDATE_SFIDA':
      return handleUpdateSfida(state, action);
    case 'IMPORT_NOTE_IA':
      return handleImportNoteIa(state, action);
    case 'RESTORE_NOTE_IA':
      return handleRestoreNoteIa(state, action);
    case 'DELETE_SFIDA':
      return handleDeleteSfida(state, action);
    case 'BULK_DELETE_SFIDE':
      return handleBulkDeleteSfide(state, action);
    case 'RESTORE_SFIDE':
      return handleRestoreSfide(state, action);
    case 'COMPLETE_SFIDA':
      return handleCompleteSfida(state, action);
    case 'REOPEN_SFIDA':
      return handleReopenSfida(state, action);
    case 'REVIEW_SFIDA':
      return applyReviewSfida(state, action.payload || {});
    case 'QUIZ_RESULT':
      return handleQuizResult(state, action);
    case 'BULK_IMPORT_SFIDE':
      return handleBulkImportSfide(state, action);

    case 'FOCUS_COMPLETED':
      return handleFocusCompleted(state, action);
    case 'LOG_MANUAL_SESSION':
      return handleLogManualSession(state, action, V45_DEPS);
    case 'UNDO_MANUAL_SESSION':
      return handleUndoManualSession(state, action, V45_DEPS);
    case 'DELETE_MANUAL_SESSION':
      return handleDeleteManualSession(state, action, V45_DEPS);
    case 'BREAK_COMPLETED':
      return handleBreakCompleted(state, action);
    case 'BLOOD_PACT_INTERRUPT':
      return handleBloodPactInterrupt(state);

    case 'APPLY_QUICK_QUEST':
      return handleApplyQuickQuest(state, action);
    case 'ADD_QUICK_QUEST':
      return handleAddQuickQuest(state, action);
    case 'DELETE_QUICK_QUEST':
      return { ...state, quickQuests: state.quickQuests.filter((q) => q.id !== action.payload.id) };
    case 'RESET_STAMINA':
      return handleResetStamina(state);

    case 'ADD_SHOP_REWARD':
      return handleAddShopReward(state, action);
    case 'DELETE_SHOP_REWARD':
      return { ...state, shopRewards: state.shopRewards.filter((r) => r.id !== action.payload.id) };
    case 'REDEEM_SHOP_REWARD':
      return handleRedeemShopReward(state, action);
    case 'CONSUME_INVENTORY_ITEM':
      return handleConsumeInventoryItem(state, action);

    case 'BOSS_FIGHT_RESULT':
      return handleBossFightResult(state, action);
    case 'GAUNTLET_CLEARED':
      return {
        ...state,
        profile: { ...state.profile, gauntletsCleared: (state.profile.gauntletsCleared || 0) + 1 },
        combatLog: pushLog(state.combatLog, 'SINISTER SIX GAUNTLET COMPLETATA — tutti e 6 i Villain abbattuti in fila.', 'SUCCESS')
      };
    case 'LAST_STAND_SACRIFICE':
      return handleLastStandSacrifice(state);
    case 'UNLOCK_TROPHIES':
      return handleUnlockTrophies(state, action);
    case 'UNLOCK_SKILL':
      return handleUnlockSkill(state, action);
    case 'GENERATE_DAILY_PATROLS':
      return { ...state, dailyPatrols: action.payload };
    case 'DEACTIVATE_MAX_CARNAGE':
      return handleDeactivateMaxCarnage(state);
    case 'ACTIVATE_MAX_CARNAGE':
      return handleActivateMaxCarnage(state);
    case 'CLOSE_DAY':
      return handleCloseDay(state, action);
    case 'SAVE_TOMORROW_PLAN':
      return { ...state, tomorrowPlan: action.payload?.plan ? normalizeTomorrowPlan({ ...action.payload.plan, createdAt: nowIso() }) : null };
    case 'MARK_TOMORROW_PLAN_STARTED':
      return state.tomorrowPlan ? { ...state, tomorrowPlan: { ...state.tomorrowPlan, avviatoAt: nowIso() } } : state;
    case 'SAVE_KAREN_WEEKLY':
      return handleSaveKarenWeekly(state, action);
    case 'WEB_SLING_CLAIM':
      return handleWebSlingClaim(state, action);
    case 'LOG_EVENT':
      return { ...state, combatLog: pushLog(state.combatLog, action.payload.message, action.payload.tag) };
    case 'IMPORT_PROFILE':
      return { ...action.payload, combatLog: pushLog(action.payload.combatLog || [], 'Profilo importato dal Data Ledger.', 'SYSTEM') };
    case 'RESET_PROFILE':
      return handleResetProfile();
    case 'LOG_READINESS_SNAPSHOT':
      return handleLogReadinessSnapshot(state, action);

    case 'APPLY_INTELLIGENCE_PATCH':
      return handleApplyIntelligencePatch(state, action, V45_DEPS);
    case 'RESTORE_INTELLIGENCE_PATCH':
      return handleRestoreIntelligencePatch(state, action, V45_DEPS);
    case 'ENRICH_SFIDE_IA':
      return handleEnrichSfideIa(state, action, V45_DEPS);
    case 'RESTORE_ENRICH_SFIDE_IA':
      return handleRestoreEnrichSfideIa(state, action, V45_DEPS);

    case 'UPDATE_INHERITED_FONTI':
      return handleUpdateInheritedFonti(state, action);
    case 'TRANSFER_BOSS_RESOURCES':
      return handleTransferBossResources(state, action);
    case 'RESTORE_BOSS_TRANSFER':
      return handleRestoreBossTransfer(state, action);
    case 'LINK_RELATED_NODE':
      return handleLinkRelatedNode(state, action);
    case 'UNLINK_RELATED_NODE':
      return handleUnlinkRelatedNode(state, action);
    case 'ADD_EXAM_REMINDER':
      return handleAddExamReminder(state, action);
    case 'TOGGLE_EXAM_REMINDER_PIN':
      return handleToggleExamReminderPin(state, action);
    case 'TOGGLE_EXAM_REMINDER_DONE':
      return handleToggleExamReminderDone(state, action);
    case 'DELETE_EXAM_REMINDER':
      return handleDeleteExamReminder(state, action);
    case 'SET_RECOVERY_DAY':
      return handleSetRecoveryDay(state, action);

    case 'UPDATE_GCAL_SETTINGS':
      return handleUpdateGoogleCalendarSettings(state, action);
    case 'SAVE_GCAL_SYNC':
      return handleSaveGoogleCalendarSync(state, action);
    case 'CLEAR_GCAL_CACHE':
      return handleClearGoogleCalendarCache(state);

    case 'UPDATE_ANKI_SETTINGS':
      return handleUpdateAnkiSettings(state, action);
    case 'SAVE_ANKI_TELEMETRY':
      return handleSaveAnkiTelemetry(state, action);
    case 'LINK_SFIDA_ANKI_DECKS':
      return handleLinkSfidaAnkiDecks(state, action, { updateMateriaSfide, pushLog });
    case 'AUTO_LINK_ANKI_DECKS':
      return handleAutoLinkAnkiDecks(state, action, { pushLog });
    case 'IMPORT_ANKI_REVIEWS':
      return handleImportAnkiReviews(state, action, {
        pushLog,
        appendCapped,
        todayFocusMinutes,
        applyStudyDayStreak
      });

    case 'SAVE_EVENING_SHUTDOWN':
      return handleSaveEveningShutdown(state, action);
    case 'SET_SFIDA_MICRO_STEPS':
      return handleSetSfidaMicroSteps(state, action);
    case 'TOGGLE_SFIDA_MICRO_STEP':
      return handleToggleSfidaMicroStep(state, action);
    case 'UPDATE_SFIDA_POINTER':
      return handleUpdateSfidaPointer(state, action);
    case 'UPSERT_EXERCISE_TYPE':
      return handleUpsertExerciseType(state, action);
    case 'DELETE_EXERCISE_TYPE':
      return handleDeleteExerciseType(state, action);
    case 'LOG_IGNITION_COMPLETE':
      return handleLogIgnitionComplete(state, action);

    default:
      return state;
  }
}

export default reducer;
