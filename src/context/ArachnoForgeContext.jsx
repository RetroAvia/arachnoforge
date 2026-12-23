import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useMemo,
  useCallback,
  useState,
  useRef
} from 'react';
import { createDefaultState } from '../data/defaultSchema.js';
import { useAuthContext } from './AuthContext.jsx';
import BootScreen from '../components/BootScreen.jsx';
import CloudConflictDialog from '../components/CloudConflictDialog.jsx';
// V37.0 — la macchina a stati vive in src/state/reducer.js: qui resta
// solo il Provider (effetti, azioni e TimerProvider isolato).
import { reducer } from '../state/reducer.js';
import { computeBloodPactPenalty, FOCUS_QUALITY, FOCUS_QUALITY_META } from '../utils/xpEngine.js';
import { computeSkillEffects } from '../data/techTree.js';
import { sintesiMateria } from '../utils/campusEngine.js';
import { haProvaScritta } from '../utils/appelli.js';
import { getDateKey, crossedThreeAM, daysUntilDateOnly } from '../utils/dateUtils.js';
import { TIMER_STATUS } from '../hooks/useTimerEngine.js';
import { useFocusTimer } from '../hooks/useFocusTimer.js';
import { useAudioEngine } from '../hooks/useAudioEngine.js';
import { generateDailyQuests } from '../utils/dailyPatrol.js';
import { isMaxCarnageActive } from '../utils/maxCarnage.js';
import { useKarenBrain } from './KarenBrainContext.jsx';
import { useArachnoDerived } from './useArachnoDerived.js';
import { useArachnoActions } from './useArachnoActions.js';
import { useCloudSync } from './useCloudSync.js';
import { useGoogleCalendarSync } from '../hooks/useGoogleCalendarSync.js';
import { useAnkiSync } from '../hooks/useAnkiSync.js';

const ArachnoForgeContext = createContext(null);

const TimerContext = createContext(null);

export function useFocusTimerContext() {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useFocusTimerContext deve essere usato dentro <ArachnoForgeProvider>.');
  return ctx;
}

/**
 * V47.1 — Isola il tick a 1 Hz di `useFocusTimer` in un Provider figlio dedicato:
 * durante un blocco Focus/Pausa ri-renderizzano solo `TimerProvider` e i
 * consumatori di `useFocusTimerContext()`, mai `ArachnoForgeProvider` né le
 * pagine che leggono solo `useArachnoForge()`.
 */
function TimerProvider({
  state,
  karenFocusDirective,
  dispatch,
  timerCtxRef,
  audio,
  pushToast,
  userId,
  ready,
  children
}) {
  const effectiveFocusTime =
    karenFocusDirective && Number.isFinite(karenFocusDirective.focus_minutes) && karenFocusDirective.focus_minutes > 0
      ? karenFocusDirective.focus_minutes
      : state.settings.focusTime;
  const effectiveShortBreakTime =
    karenFocusDirective && Number.isFinite(karenFocusDirective.break_minutes) && karenFocusDirective.break_minutes > 0
      ? karenFocusDirective.break_minutes
      : state.settings.shortBreakTime;

  const timerDispatch = useCallback(
    (action) => {
      if (action && action.type === 'FOCUS_COMPLETED') {
        const c = timerCtxRef.current;
        dispatch({
          ...action,
          payload: {
            primaryTargetMateriaId: c.primaryTargetMateriaId,
            capacityHours: c.capacityHours,
            readinessScore: c.readinessScore,
            lessonMateriaIds: c.lessonMateriaIds,
            ...action.payload
          }
        });
        return;
      }
      dispatch(action);
    },
    [dispatch, timerCtxRef]
  );

  const bloodPactPenaltyNow = computeBloodPactPenalty(
    computeSkillEffects(state.profile.unlockedSkills).bloodPactReduction
  );

  const timer = useFocusTimer({
    focusTime: effectiveFocusTime,
    shortBreakTime: effectiveShortBreakTime,
    longBreakTime: state.settings.longBreakTime,
    dispatch: timerDispatch,
    bloodPactPenalty: bloodPactPenaltyNow,
    audio,
    pushToast,
    userId,
    notificationsEnabled: state.settings.systemNotifications === true,
    keepScreenAwake: state.settings.keepScreenAwake !== false,
    focusReminderEnabled: state.settings.focusReminder !== false,
    ready
  });

  return <TimerContext.Provider value={timer}>{children}</TimerContext.Provider>;
}

export function ArachnoForgeProvider({ children }) {
  const { user, signOut: authSignOut, isGuest } = useAuthContext();
  const karenBrain = useKarenBrain();
  const [state, dispatch] = useReducer(reducer, undefined, createDefaultState);

  const [hydrationEpoch, setHydrationEpoch] = useState(0);
  const hydrate = useCallback((payload) => {
    setHydrationEpoch((e) => e + 1);
    dispatch({ type: 'HYDRATE', payload });
  }, []);

  const [sensoryZero, setSensoryZero] = useState(false);
  const [toasts, setToasts] = useState([]);

  const [sandboxActive, setSandboxActive] = useState(false);
  const storageMode = isGuest ? 'guest' : sandboxActive ? 'sandbox' : 'cloud';
  const cloudSnapshotRef = useRef(null);

  const pushToast = useCallback((message, type = 'info', options = null) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const hasAction = !!(options && options.action);
    setToasts((prev) => {
      if (!hasAction && prev.some((t) => t.message === message && t.type === type && !t.action)) return prev;
      return [
        ...prev,
        {
          id,
          message,
          type,
          ...(options && options.action ? { action: options.action } : {}),
          ...(options && Number.isFinite(options.duration) ? { duration: options.duration } : {})
        }
      ];
    });
    return id;
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const audio = useAudioEngine({ enabled: state.settings.soundEffects !== false && !sensoryZero });

  // Web-Click app-wide
  useEffect(() => {
    const handleClick = (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      audio.playWebClick();
    };
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [audio]);

  // Sensory Web Audio Engine — Hover Blip
  const lastHoveredRef = useRef(null);
  useEffect(() => {
    const MAIN_BUTTON_CLASSES = ['ds-btn-primary', 'ds-btn-secondary', 'ds-btn-success', 'ds-btn-amber'];
    const isPrimaryButton = (btn) => MAIN_BUTTON_CLASSES.some((c) => btn.classList.contains(c));
    const handlePointerOver = (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled || !isPrimaryButton(btn)) {
        lastHoveredRef.current = null;
        return;
      }
      if (lastHoveredRef.current === btn) return;
      lastHoveredRef.current = btn;
      audio.playHoverBlip();
    };
    const handlePointerOut = (e) => {
      const btn = e.target.closest('button');
      if (btn && lastHoveredRef.current === btn) lastHoveredRef.current = null;
    };
    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    return () => {
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
    };
  }, [audio]);

  const karenFocusDirective =
    state.settings.karenAdaptiveTimer !== false && karenBrain.directives && karenBrain.directives.focus_timer
      ? karenBrain.directives.focus_timer
      : null;

  const timerCtxRef = useRef({
    primaryTargetMateriaId: undefined,
    capacityHours: 4.5,
    readinessScore: null,
    lessonMateriaIds: []
  });

  const {
    syncStatus,
    setSyncStatus,
    bootError,
    retryBoot,
    startOffline,
    dataReady,
    cloudConflict,
    setCloudConflict,
    flushSave,
    runPersist,
    enterConflictState,
    cloudReadyRef,
    pendingStateRef,
    conflictActiveRef,
    cloudConflictRef,
    remoteVersionRef,
    baseRemoteStateRef,
    lastPersistedRef,
    skipNextSaveRef
  } = useCloudSync({
    user,
    storageMode,
    state,
    hydrate,
    karenBrain,
    pushToast,
    cloudSnapshotRef
  });

  // Snapshot sempre aggiornato dello stato letto dentro `actions`.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Reset giornaliero automatico (Stamina + Daily Protocols) alle 03:00 AM.
  useEffect(() => {
    const check = () => {
      if (crossedThreeAM(state.profile.lastStaminaResetDate)) {
        dispatch({ type: 'RESET_STAMINA' });
      }
    };
    check();
    const id = setInterval(check, 60000);
    return () => clearInterval(id);
  }, [state.profile.lastStaminaResetDate]);

  // Scadenza naturale di Maximum Carnage Mode (2 ore).
  const carnageActive = state.profile.maxCarnageActive;
  const carnageExpiresAt = state.profile.maxCarnageExpiresAt;
  useEffect(() => {
    if (!carnageActive) return undefined;
    const check = () => {
      if (!isMaxCarnageActive({ maxCarnageActive: carnageActive, maxCarnageExpiresAt: carnageExpiresAt })) {
        dispatch({ type: 'DEACTIVATE_MAX_CARNAGE' });
      }
    };
    check();
    const id = setInterval(check, 15000);
    return () => clearInterval(id);
  }, [carnageActive, carnageExpiresAt]);

  // Feedback sensoriale edge-triggered su Maximum Carnage.
  const prevMaxCarnageRef = useRef(state.profile.maxCarnageActive);
  const carnageEpochRef = useRef(0);
  useEffect(() => {
    const wasActive = prevMaxCarnageRef.current;
    const isActive = state.profile.maxCarnageActive;
    if (carnageEpochRef.current !== hydrationEpoch) {
      carnageEpochRef.current = hydrationEpoch;
      prevMaxCarnageRef.current = isActive;
      return;
    }
    if (!wasActive && isActive) {
      pushToast('Maximum Carnage: il simbionte prende il sopravvento. XP ×2 per 2 ore — la Stamina scende come sempre.', 'danger');
      audio.playMaxCarnageActivate();
      if (state.settings.carnageDrone !== false) audio.startMaxCarnageDrone();
    } else if (wasActive && !isActive) {
      pushToast('Maximum Carnage Mode esaurita. Il simbionte si ritira.', 'info');
      audio.stopMaxCarnageDrone();
    }
    prevMaxCarnageRef.current = isActive;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.profile.maxCarnageActive, pushToast, audio, hydrationEpoch]);

  useEffect(() => {
    if (!isMaxCarnageActive(state.profile)) return;
    if (state.settings.carnageDrone === false) audio.stopMaxCarnageDrone();
    else audio.startMaxCarnageDrone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.settings.carnageDrone, state.profile.maxCarnageActive, state.profile.maxCarnageExpiresAt, audio]);

  // Edge-trigger sblocco Symbiote Suit.
  const prevSymbioteUnlockRef = useRef(state.profile.symbioteSuitUnlocked);
  const symbioteEpochRef = useRef(0);
  useEffect(() => {
    const was = prevSymbioteUnlockRef.current;
    const is = state.profile.symbioteSuitUnlocked;
    if (symbioteEpochRef.current !== hydrationEpoch) {
      symbioteEpochRef.current = hydrationEpoch;
      prevSymbioteUnlockRef.current = is;
      return;
    }
    if (!was && is) {
      pushToast('Costume Symbiote sbloccato: lo trovi in Karen OS Settings.', 'success');
    }
    prevSymbioteUnlockRef.current = is;
  }, [state.profile.symbioteSuitUnlocked, pushToast, hydrationEpoch]);

  // Edge-trigger Spider-Sense Focus Surge.
  const lastSeenLogIdRef = useRef(state.combatLog.length > 0 ? state.combatLog[state.combatLog.length - 1].id : null);
  const [spiderSenseSurgeAt, setSpiderSenseSurgeAt] = useState(0);
  const surgeEpochRef = useRef(0);
  useEffect(() => {
    const log = state.combatLog;
    if (log.length === 0) {
      lastSeenLogIdRef.current = null;
      return;
    }
    if (surgeEpochRef.current !== hydrationEpoch) {
      surgeEpochRef.current = hydrationEpoch;
      lastSeenLogIdRef.current = log[log.length - 1].id;
      return;
    }
    const lastSeenId = lastSeenLogIdRef.current;
    const seenIdx = lastSeenId == null ? -1 : log.findIndex((e) => e.id === lastSeenId);
    const newEntries = seenIdx >= 0 ? log.slice(seenIdx + 1) : log.slice(-1);
    const surgeEntry = newEntries.find((e) => e.tag === 'SPIDERSENSE');
    if (surgeEntry) {
      pushToast(surgeEntry.message, 'success');
      audio.playSpiderSenseUnlock();
      setSpiderSenseSurgeAt(Date.now());
    }
    lastSeenLogIdRef.current = log[log.length - 1].id;
  }, [state.combatLog, pushToast, audio, hydrationEpoch]);

  const {
    derived,
    dayKey,
    campusSnapshot,
    spiderSense,
    karenAutoRouter,
    primaryTarget,
    materiePiano
  } = useArachnoDerived({
    state,
    karenBrain,
    karenFocusDirective,
    hydrationEpoch,
    dispatch,
    pushToast,
    audio,
    timerCtxRef
  });

  // Daily Patrol Engine — Rigenerazione giornaliera.
  const patrolCtx = useMemo(
    () => ({
      fase: campusSnapshot.fase,
      upcomingReviewsCount: spiderSense.upcomingReviews.length,
      reviewTargetCount: karenAutoRouter.reviews?.targetCount ?? spiderSense.upcomingReviews.length,
      hasLessonsToProcess: (campusSnapshot.coda || []).length > 0,
      hasSintesiWork: state.materie.some((m) => m && !m.examPassed && sintesiMateria(m).aperta),
      hasWrittenExam: materiePiano.some(
        (m) =>
          m &&
          !m.examPassed &&
          m.examDate &&
          haProvaScritta(m) &&
          (daysUntilDateOnly(m.examDate) ?? -1) >= 0 &&
          daysUntilDateOnly(m.examDate) <= 60
      ),
      hasUpcomingExam: materiePiano.some(
        (m) => m && !m.examPassed && m.examDate && (daysUntilDateOnly(m.examDate) ?? -1) >= 0
      ),
      hasPrimaryTarget: !!primaryTarget,
      todayTargetMinutes: Math.round((karenAutoRouter.today?.targetHours || 0) * 60)
    }),
    [campusSnapshot, spiderSense.upcomingReviews.length, karenAutoRouter, state.materie, materiePiano, primaryTarget]
  );

  useEffect(() => {
    const todayKey = getDateKey();
    if (!dataReady) return;
    if (!state.dailyPatrols || state.dailyPatrols.dateKey !== todayKey) {
      const quests = generateDailyQuests(todayKey, patrolCtx);
      dispatch({ type: 'GENERATE_DAILY_PATROLS', payload: { dateKey: todayKey, quests } });
    }
  }, [state.dailyPatrols, dayKey, dataReady, patrolCtx, dispatch]);

  // Daily Patrol Engine — Celebrazione.
  const prevDailyQuestsRef = useRef(null);
  const patrolEpochRef = useRef(0);
  useEffect(() => {
    const quests = state.dailyPatrols?.quests;
    if (!Array.isArray(quests)) return;
    const prevQuests = prevDailyQuestsRef.current;
    if (patrolEpochRef.current !== hydrationEpoch || prevQuests === null) {
      patrolEpochRef.current = hydrationEpoch;
      prevDailyQuestsRef.current = quests;
      return;
    }

    quests.forEach((q) => {
      const prevQ = Array.isArray(prevQuests) ? prevQuests.find((p) => p.id === q.id) : null;
      if (q.isCompleted && (!prevQ || !prevQ.isCompleted)) {
        pushToast(`Daily Patrol completata: ${q.title} · +${q.xpReward} XP`, 'success');
        audio.playQuestComplete();
      }
    });

    const allDoneNow = quests.length > 0 && quests.every((q) => q.isCompleted);
    const wasAllDoneBefore =
      Array.isArray(prevQuests) && prevQuests.length > 0 && prevQuests.every((q) => q.isCompleted);
    if (allDoneNow && !wasAllDoneBefore) {
      pushToast('Karen: Patrol perfetta. Prenditi un caffè, te lo sei guadagnato.', 'success');
      audio.playLevelUpChime();
    }

    prevDailyQuestsRef.current = quests;
  }, [state.dailyPatrols, pushToast, audio, hydrationEpoch]);

  const actions = useArachnoActions({
    dispatch,
    stateRef,
    timerCtxRef,
    pushToast,
    audio,
    authSignOut,
    storageMode,
    userId: user.id,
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
  });

  const gcalSync = useGoogleCalendarSync({
    state,
    derived,
    actions,
    storageMode,
    cloudReady: dataReady,
    pushToast
  });

  const ankiSync = useAnkiSync({
    state,
    actions,
    userId: user?.id || null,
    storageMode,
    cloudReady: dataReady,
    pushToast
  });

  const value = useMemo(
    () => ({
      state,
      actions,
      gcalSync,
      ankiSync,
      audio,
      sensoryZero,
      setSensoryZero,
      derived,
      toasts,
      pushToast,
      dismissToast,
      TIMER_STATUS,
      FOCUS_QUALITY,
      FOCUS_QUALITY_META,
      syncStatus,
      storageMode,
      spiderSenseSurgeAt
    }),
    [state, actions, gcalSync, ankiSync, audio, sensoryZero, derived, toasts, pushToast, dismissToast, syncStatus, storageMode, spiderSenseSurgeAt]
  );

  if (syncStatus === 'loading') {
    return <BootScreen message="Sincronizzazione del Web-Matrix in corso…" />;
  }
  if (bootError) {
    const when = bootError.savedAt
      ? new Date(bootError.savedAt).toLocaleString('it-IT', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        })
      : null;
    return (
      <BootScreen
        error={bootError.message}
        onRetry={retryBoot}
        onOffline={bootError.canOffline ? startOffline : null}
        offlineLabel={when ? `Continua offline (copia del ${when})` : 'Continua offline'}
      />
    );
  }

  return (
    <ArachnoForgeContext.Provider value={value}>
      <TimerProvider
        state={state}
        karenFocusDirective={karenFocusDirective}
        dispatch={dispatch}
        timerCtxRef={timerCtxRef}
        audio={audio}
        pushToast={pushToast}
        userId={user.id}
        ready={dataReady && cloudReadyRef.current}
      >
        {children}
      </TimerProvider>
      <CloudConflictDialog
        conflict={cloudConflict}
        localState={state}
        onKeepLocal={actions.resolveConflictKeepLocal}
        onTakeRemote={actions.resolveConflictTakeRemote}
      />
    </ArachnoForgeContext.Provider>
  );
}

export function useArachnoForge() {
  const ctx = useContext(ArachnoForgeContext);
  if (!ctx) throw new Error('useArachnoForge deve essere usato dentro <ArachnoForgeProvider>.');
  return ctx;
}
