import React, { Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useArachnoForge, useFocusTimerContext } from '../context/ArachnoForgeContext.jsx';
import { Icon } from '../components/Icons.jsx';
import StaminaBar from '../components/StaminaBar.jsx';
import { useKarenBrain } from '../context/KarenBrainContext.jsx';
import DoomsdayClock from '../components/DoomsdayClock.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { useOverlayLayer } from '../components/Modal.jsx';
import { CampusStrip, NowCard, SessionCard } from '../components/mission/MissionHeroCards.jsx';
import CalendarAgendaStrip from '../components/mission/CalendarAgendaStrip.jsx';
import PageHeader, { HeaderStat } from '../components/PageHeader.jsx';
import TodayPanel from '../components/mission/TodayPanel.jsx';
import StreakCard from '../components/mission/StreakCard.jsx';
import DailyPatrolCard from '../components/mission/DailyPatrolCard.jsx';
import DailyProtocolsCard from '../components/mission/DailyProtocolsCard.jsx';
import AppelloEsitoCard from '../components/mission/AppelloEsitoCard.jsx';
import SensoryZeroOverlay from '../components/mission/SensoryZeroOverlay.jsx';
import TacticalTimerCard from '../components/mission/TacticalTimerCard.jsx';
import { MissionStatusStrip, MissionIdleNudges } from '../components/mission/MissionAlertsBar.jsx';
import MissionDetailsPanels from '../components/mission/MissionDetailsPanels.jsx';
import QuickQuestModal from '../components/mission/QuickQuestModal.jsx';
import IgnitionHeroCard from './today/IgnitionHeroCard.jsx';
import FrictionTriageModal from './today/FrictionTriageModal.jsx';
import EveningShutdownModal from './today/EveningShutdownModal.jsx';
import { lazyPage } from '../utils/lazyPage.js';

const DebriefModal = lazyPage(() => import('../components/DebriefModal.jsx'));
const FocusZenOverlay = lazyPage(() => import('../components/mission/FocusZenOverlay.jsx'));
const CloseDayModal = lazyPage(() => import('../components/mission/CloseDayModal.jsx'));
const ManualSessionModal = lazyPage(() => import('../components/ManualSessionModal.jsx'));
const IntelligenceBridgeModal = lazyPage(() => import('../components/IntelligenceBridgeModal.jsx'));
import { WORK_MODE, WORK_MODE_META, suggestedWorkMode } from '../utils/sintesiEngine.js';
import { resolveEffectiveSources } from '../utils/nodeGraph.js';
import { collectMateriaReminders } from '../utils/errorNotebook.js';
import { resolveZeroDecisionTarget } from '../utils/antiProcrastination.js';
import { decomposeSfidaWithKaren } from '../utils/karenDecomposer.js';
import { haProvaScritta } from '../utils/appelli.js';
import WebSlingChest from '../components/WebSlingChest.jsx';
import { daysUntilDateOnly, getDateKey, todayDateOnlyKey } from '../utils/dateUtils.js';
import { getBriefingForToday } from '../data/briefings.js';
import { deriveNodeStatus, NODE_STATUS } from '../utils/skillTree.js';
import { resolveLiveStudyFocus } from '../utils/studyFocusLive.js';
import { liveTopicSecondsMap, mergeTopicSeconds } from '../utils/multiTopicSession.js';
import { computeFocusStaminaCost, DIFFICULTY, DIFFICULTY_META } from '../utils/xpEngine.js';
import { computeTodaySequence, tomorrowPlanDraft } from '../utils/nowTarget.js';
import { evaluateLateNightGuard } from '../utils/lateNightGuard.js';
import { ESITO_APPELLO, nextAppelloAfter } from '../utils/appelli.js';
import { formatInt, minutiLabel } from '../utils/format.js';
import { INTENT, useIntent } from '../utils/uiIntents.js';
import { techniqueOfAdvice } from '../data/studyTechniques.js';
import { CARD, BTN_SECONDARY, BTN_SM } from '../utils/designSystem.js';

export default function MissionControl() {
  const { state, actions, gcalSync, audio, derived, sensoryZero, setSensoryZero, TIMER_STATUS, spiderSenseSurgeAt, pushToast, storageMode } = useArachnoForge();
  // V37.0 — il Tactical Timer arriva da un contesto dedicato: cambia una
  // volta al secondo, e prima quel tick rirenderizzava anche Web-Matrix,
  // Star Log e Sidebar, che del countdown non sanno nulla.
  const timer = useFocusTimerContext();

  // Fase 2 — Biometric Suit HUD: il Readiness Score calcolato da K.A.R.E.N.
  // (karen-oracle) sostituisce la vecchia lettura statica della Stamina
  // SOLO nella card qui sotto — il costo/recupero di state.profile.stamina
  // che governa Fatigue e XP dimezzati (xpEngine.js) resta invariato e
  // indipendente da questo hook.
  // V35.0 — Daily Brain: un solo Provider condiviso (App.jsx) al posto del
  // montaggio diretto di useSuitTelemetry — stesso identico shape di
  // ritorno, più `directives` (mission_control/focus_timer/study_window),
  // il payload esteso della stessa, unica chiamata Claude giornaliera.
  const karen = useKarenBrain();
  const { readinessScore } = karen;
  const [zenNoiseActive, setZenNoiseActive] = useState(false);
  const [selectedMateriaId, setSelectedMateriaId] = useState('');
  const [selectedSfidaId, setSelectedSfidaId] = useState('');
  // V50 — Coda multi-argomento pre-sessione + UI inline di aggiunta durante il timer
  const [selectedTopicQueue, setSelectedTopicQueue] = useState([]);
  const [topicQueuePickerOpen, setTopicQueuePickerOpen] = useState(false);
  const [topicQueueFilter, setTopicQueueFilter] = useState('');
  const [liveAddTopicOpen, setLiveAddTopicOpen] = useState(false);
  const [manualWorkModeOverride, setManualWorkModeOverride] = useState(null);
  const [quickDurationMin, setQuickDurationMin] = useState(null);
  const [lateNightDismissed, setLateNightDismissed] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [bridgeModalOpen, setBridgeModalOpen] = useState(false);
  const [zenOpen, setZenOpen] = useState(false);
  const [remindersBarOpen, setRemindersBarOpen] = useState(false);
  // V60 — Anti-procrastination modals & Ignition state
  const [triageOpen, setTriageOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [isIgnitionSession, setIsIgnitionSession] = useState(false);
  const sensoryZeroRef = useRef(null);
  useOverlayLayer({
    open: sensoryZero,
    onClose: () => setSensoryZero(false),
    panelRef: sensoryZeroRef,
    priority: 10
  });

  // Precarica DebriefModal e FocusZenOverlay appena un blocco è attivo,
  // così la chiusura sessione funziona istantaneamente anche offline.
  useEffect(() => {
    if (timer.status !== TIMER_STATUS.IDLE || timer.awaitingDebrief) {
      DebriefModal.preload();
      FocusZenOverlay.preload();
    }
  }, [timer.status, timer.awaitingDebrief, TIMER_STATUS]);
  const [confirmInterruptOpen, setConfirmInterruptOpen] = useState(false);
  // V35.0 — guardia "sessione non salvata": se l'utente prova ad avviare
  // un nuovo Focus mentre `timer.awaitingDebrief` è true (blocco
  // precedente concluso ma non ancora Debriefato), chiede conferma invece
  // di lasciare che il nuovo Focus si sovrapponga silenziosamente.
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [questModalOpen, setQuestModalOpen] = useState(false);
  const [deleteQuestTarget, setDeleteQuestTarget] = useState(null);

  // V36.0 — "Una cosa alla volta": briefing, piano completo, Quota Odierna
  // e Daily Patrol partono collassati quando `settings.focusFirstHome` è
  // attivo (default). Non spariscono — sono a un click — ma smettono di
  // competere con la decisione del momento. Stato volutamente LOCALE alla
  // pagina: è una preferenza di sessione, non un dato da sincronizzare.
  const [detailsOpen, setDetailsOpen] = useState(() => state.settings.focusFirstHome === false);

  // Tactical Debriefing: "Sessione Completata. Valuta il tuo Focus." si
  // apre quando l'utente chiude volontariamente la sessione in sospeso
  // (Termina Sessione e Salva / Avvia Pausa). `pendingAction` ricorda cosa
  // fare DOPO che l'utente ha scelto una valutazione: nessuna azione per
  // "Termina", avviare la pausa (breve/lunga) per "Avvia Pausa".
  const [debriefOpen, setDebriefOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);

  // V35.4 — "Aggiorna piano": feedback locale (mai persistito) sull'ultima
  // rigenerazione manuale del piano — stesso pattern già in uso in
  // SuitTelemetryView.handleScan, qui isolato per non confondersi con
  // un'eventuale Diagnostica Neurale lanciata da quella pagina.
  const [planRefreshFeedback, setPlanRefreshFeedback] = useState(null);
  const [planRefreshMessage, setPlanRefreshMessage] = useState(null);
  const planRefreshFeedbackTimeoutRef = useRef(null);
  useEffect(() => () => clearTimeout(planRefreshFeedbackTimeoutRef.current), []);

  // V35.0 — Daily Brain: la citazione statica a rotazione resta come
  // fallback elegante — mai rimossa, solo declassata — quando K.A.R.E.N.
  // non ha ancora generato (o non può generare) il briefing di oggi.
  const staticBriefing = useMemo(() => getBriefingForToday(), []);
  const karenBriefingToday = karen.briefing && karen.briefing.date === karen.todayStr ? karen.briefing : null;
  const karenDirectivesToday = karenBriefingToday ? karen.directives : null;

  // Daily Patrol Engine (V23.0, Modulo 2): le quest vivono direttamente in
  // `state.dailyPatrols.quests` — nessuna derivazione, il Context le tiene
  // già aggiornate in tempo reale (auto-tracking event-driven nel reducer).
  const dailyQuests = useMemo(
    () => (Array.isArray(state.dailyPatrols?.quests) ? state.dailyPatrols.quests : []),
    [state.dailyPatrols]
  );

  // "Burst" di completamento: rileva localmente le transizioni
  // isCompleted false -> true per applicare l'animazione `af-quest-pop`
  // SOLO per un breve istante (mai un'animazione permanente sulla card).
  // V41 — parte dalle missioni già a schermo: aprire la pagina con una
  // missione completata stamattina non deve rifarle l'animazione.
  const prevQuestsRef = useRef(dailyQuests);
  const [celebratingIds, setCelebratingIds] = useState(() => new Set());
  useEffect(() => {
    const prev = prevQuestsRef.current;
    const justCompleted = dailyQuests.filter((q) => {
      const prevQ = prev.find((p) => p.id === q.id);
      return q.isCompleted && (!prevQ || !prevQ.isCompleted);
    });
    if (justCompleted.length > 0) {
      setCelebratingIds((current) => {
        const next = new Set(current);
        justCompleted.forEach((q) => next.add(q.id));
        return next;
      });
      const timeoutId = setTimeout(() => {
        setCelebratingIds((current) => {
          const next = new Set(current);
          justCompleted.forEach((q) => next.delete(q.id));
          return next;
        });
      }, 550);
      prevQuestsRef.current = dailyQuests;
      return () => clearTimeout(timeoutId);
    }
    prevQuestsRef.current = dailyQuests;
  }, [dailyQuests]);

  // V28.1 — Pillar 3 (Spider-Sense Focus Surge): l'animazione di sblocco è
  // "one-shot" — si accende per ~1.1s ad ogni nuovo `spiderSenseSurgeAt`
  // (timestamp aggiornato dal Context solo al completamento pulito di una
  // sessione su una Materia) e si spegne da sola, mai un loop permanente.
  const [spiderSenseUnlockActive, setSpiderSenseUnlockActive] = useState(false);
  useEffect(() => {
    if (!spiderSenseSurgeAt) return undefined;
    setSpiderSenseUnlockActive(true);
    const id = setTimeout(() => setSpiderSenseUnlockActive(false), 1100);
    return () => clearTimeout(id);
  }, [spiderSenseSurgeAt]);

  const materie = useMemo(() => (Array.isArray(state.materie) ? state.materie : []), [state.materie]);

  // V35.4 — Riconciliazione live del "Piano Argomenti di Oggi": lo
  // study_focus ricevuto oggi da K.A.R.E.N. resta invariato in cache, ma
  // qui viene proiettato sullo stato VIVO di `materie` ad ogni render —
  // appena l'utente completa il nodo suggerito, la prossima opzione già
  // pronta nel payload viene promossa istantaneamente, zero chiamate di
  // rete (vedi src/utils/studyFocusLive.js per il motivo esteso).
  const liveStudyFocus = useMemo(
    () => resolveLiveStudyFocus(karenDirectivesToday?.study_focus, materie),
    [karenDirectivesToday, materie]
  );

  const handleRefreshStudyPlan = useCallback(async () => {
    // V42 — con il piano di oggi: K.A.R.E.N. sceglie dentro le materie del piano.
    // Su un piano di ripiego è un nuovo tentativo, non una rigenerazione.
    const { data: refreshData, error: refreshError } = await karen.triggerOracleScan({ force: !karen.briefingFallback, planContext: derived.karenPlanContext });
    setPlanRefreshFeedback(refreshError ? 'error' : refreshData?.fallback ? 'fallback' : 'success');
    setPlanRefreshMessage(refreshError ? null : refreshData?.warning || null);
    clearTimeout(planRefreshFeedbackTimeoutRef.current);
    planRefreshFeedbackTimeoutRef.current = setTimeout(() => setPlanRefreshFeedback(null), 3200);
  }, [karen, derived.karenPlanContext]);

  const selectedMateria = useMemo(
    () => materie.find((m) => m.id === selectedMateriaId) || null,
    [materie, selectedMateriaId]
  );

  const { studiableNodes, completedNodes } = useMemo(() => {
    if (!selectedMateria || !Array.isArray(selectedMateria.sfide)) return { studiableNodes: [], completedNodes: [] };
    // V35.5 — "In Corso": un nodo su cui è già stato investito tempo di
    // Focus resta scelto come target valido per la sessione successiva.
    // V45 — anche i nodi COMPLETED restano selezionabili nel picker per i ripassi brevi.
    const open = [];
    const done = [];
    selectedMateria.sfide.forEach((s) => {
      if (!s) return;
      if (s.status === 'COMPLETED') {
        done.push(s);
        return;
      }
      const status = deriveNodeStatus(s, selectedMateria.sfide);
      if (status === NODE_STATUS.AVAILABLE || status === NODE_STATUS.IN_PROGRESS) open.push(s);
    });
    return { studiableNodes: open, completedNodes: done };
  }, [selectedMateria]);

  const selectedSfida = useMemo(
    () => studiableNodes.find((s) => s.id === selectedSfidaId) || completedNodes.find((s) => s.id === selectedSfidaId) || null,
    [studiableNodes, completedNodes, selectedSfidaId]
  );

  const previewDifficulty = selectedSfida ? selectedSfida.difficulty : DIFFICULTY.MEDIUM;

  // V35.0 — Focus Timer Adattivo: quando K.A.R.E.N. ha emesso una
  // direttiva `focus_timer` per oggi (e `settings.karenAdaptiveTimer` non
  // è disattivato — vedi `derived.karenAdaptiveTimerActive`), i minuti mostrati
  // seguono la stessa fonte di verità.
  const effectiveFocusMinutes = derived.karenAdaptiveTimerActive
    ? derived.karenFocusDirective.focus_minutes
    : state.settings.focusTime;
  const effectiveShortBreakMinutes = derived.karenAdaptiveTimerActive
    ? derived.karenFocusDirective.break_minutes
    : state.settings.shortBreakTime;
  const calibratedReviewMinutes = Math.max(5, Math.min(45, Math.round(Number(derived.calibration?.reviewMinutes) || 15)));

  // V45 — Distinzione automatica Studio vs Ripasso:
  // nodo completato -> RIPASSO (blocco breve calibrato);
  // nodo aperto -> SINTESI se ci sono fonti residue, altrimenti STUDIO.
  const autoWorkMode = useMemo(() => {
    if (!selectedSfida) return WORK_MODE.STUDIO;
    if (selectedSfida.status === 'COMPLETED') return WORK_MODE.RIPASSO;
    const src = resolveEffectiveSources(selectedSfida, selectedMateria?.sfide || []);
    return src.residue > 0 && !src.conclusa ? WORK_MODE.SINTESI : WORK_MODE.STUDIO;
  }, [selectedSfida, selectedMateria]);

  const effectiveWorkMode = manualWorkModeOverride || autoWorkMode;
  const effectiveBlockMinutes = effectiveWorkMode === WORK_MODE.RIPASSO ? calibratedReviewMinutes : effectiveFocusMinutes;
  const displayedBlockMinutes = quickDurationMin ?? effectiveBlockMinutes;
  const quickDurationPresets = useMemo(() => {
    const base = [15, 25, 45, 60];
    const def = Math.round(Number(effectiveBlockMinutes) || 25);
    if (!base.includes(def)) base.push(def);
    return base.sort((a, b) => a - b);
  }, [effectiveBlockMinutes]);
  useEffect(() => {
    setQuickDurationMin(null);
  }, [effectiveWorkMode]);
  // V40.3 — minuti che verrebbero salvati chiudendo adesso: quelli già in
  // sospeso più i minuti interi del blocco in corso.
  // V41 — solo un blocco di FOCUS: una pausa sospesa è PAUSED anche lei.
  const focusInPausa = timer.status === TIMER_STATUS.PAUSED && timer.blockMode !== 'BREAK';
  const minutiBloccoInCorso =
    timer.status === TIMER_STATUS.FOCUS || focusInPausa ? Math.max(0, Math.floor((timer.totalSeconds - timer.remainingSeconds) / 60)) : 0;
  const minutiSalvabili = timer.pendingFocusMinutes + minutiBloccoInCorso;
  const staminaCapacityHours = Number(derived.calibration?.hoursPerDay) > 0 ? Number(derived.calibration.hoursPerDay) : 4.5;
  const staminaReadiness = karenBriefingToday && karen.readinessKnown && Number.isFinite(Number(readinessScore)) ? Number(readinessScore) : null;
  const previewStaminaCost = computeFocusStaminaCost(
    displayedBlockMinutes,
    previewDifficulty,
    derived.skillEffects.staminaCostMultiplier,
    derived.isMaxCarnageActive,
    staminaCapacityHours,
    staminaReadiness
  );

  // V34.5 — "Timer pulito": le Materie già superate (esame passato,
  // `examPassed`) non hanno più nulla da studiare, quindi spariscono dal
  // picker del Timer — restano solo quelle in corso o ancora da dare.
  // Le Materie "congelate" (propedeuticità mancante, vedi
  // useKarenAutoRouter.js) NON vengono nascoste — sono comunque
  // preparabili a mano — ma vengono segnalate con 🧊 + etichetta "Congelata"
  // per non farle sembrare identiche a una Materia pienamente attiva.
  const activeMaterie = useMemo(() => materie.filter((m) => !m.examPassed), [materie]);

  const materiaOptions = useMemo(
    () => [
      { value: '', label: 'Focus generico (nessuna materia)' },
      ...activeMaterie.map((m) => {
        const isFrozen = derived.karenQuotaByMateriaId.get(m.id)?.status === 'CONGELATA';
        return {
          value: m.id,
          label: isFrozen ? `${m.nome} (${m.cfu} CFU) · Congelata` : `${m.nome} (${m.cfu} CFU)`
        };
      })
    ],
    [activeMaterie, derived.karenQuotaByMateriaId]
  );

  // Blindatura: se la Materia selezionata viene segnata come superata (o
  // eliminata) mentre il Timer la puntava ancora, il picker torna a "Focus
  // generico" invece di restare agganciato a un valore non più nell'elenco.
  useEffect(() => {
    if (selectedMateriaId && !activeMaterie.some((m) => m.id === selectedMateriaId)) {
      setSelectedMateriaId('');
      setSelectedSfidaId('');
    }
  }, [selectedMateriaId, activeMaterie]);

  const sfidaOptions = useMemo(
    () => [
      { value: '', label: 'Focus sul Quadrante (nessun nodo specifico)' },
      ...studiableNodes.map((s) => ({ value: s.id, label: `${s.nome} · ${DIFFICULTY_META[s.difficulty].label}` })),
      ...completedNodes.map((s) => ({
        value: s.id,
        label: `${s.nome} · Ripasso`,
        hint: `Completato · blocco breve ${calibratedReviewMinutes}′`
      }))
    ],
    [studiableNodes, completedNodes, calibratedReviewMinutes]
  );

  const handleMateriaChange = useCallback((id) => {
    setSelectedMateriaId(id);
    setSelectedSfidaId('');
    setSelectedTopicQueue([]);
    setTopicQueuePickerOpen(false);
    setTopicQueueFilter('');
    setManualWorkModeOverride(null);
  }, []);

  const handleSfidaChange = useCallback((id) => {
    setSelectedSfidaId(id);
    setSelectedTopicQueue((prev) => {
      if (!id) return prev;
      return prev.includes(id) ? prev : [id, ...prev.filter((x) => x !== id)];
    });
    setManualWorkModeOverride(null);
  }, []);

  const toggleTopicInQueue = useCallback(
    (id) => {
      if (!id) return;
      setSelectedTopicQueue((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
        if (!exists && !selectedSfidaId) setSelectedSfidaId(id);
        else if (exists && selectedSfidaId === id) setSelectedSfidaId(next[0] || '');
        return next;
      });
    },
    [selectedSfidaId]
  );

  // V40.2 — intento della prossima partenza dopo la conferma "Avvia
  // Comunque": resta 'SINTESI' se la partenza era dalla card di una lezione.
  // V42 — con l'intento viaggiano anche la durata forzata e l'eventuale
  // "blocco deciso ieri sera" da segnare come avviato.
  const intentoInAttesaRef = useRef(null);
  const partenzaInAttesaRef = useRef(null);
  const doStartFocus = useCallback(() => {
    const intento = intentoInAttesaRef.current;
    const extra = partenzaInAttesaRef.current;
    intentoInAttesaRef.current = null;
    partenzaInAttesaRef.current = null;
    if (extra?.pianoIeri) actions.markTomorrowPlanStarted();
    const resolvedIntent = intento || effectiveWorkMode;
    const forcedMinutes =
      extra?.minuti ||
      quickDurationMin ||
      (resolvedIntent === WORK_MODE.RIPASSO ? calibratedReviewMinutes : null);
    setQuickDurationMin(null);
    const opts = {
      ...(forcedMinutes ? { minutes: forcedMinutes } : {}),
      ...(selectedTopicQueue.length > 0 ? { topicQueue: selectedTopicQueue } : {})
    };
    timer.startFocus(
      selectedMateriaId || null,
      selectedSfidaId || selectedTopicQueue[0] || null,
      false,
      resolvedIntent,
      Object.keys(opts).length > 0 ? opts : null
    );
  }, [timer, selectedMateriaId, selectedSfidaId, selectedTopicQueue, actions, effectiveWorkMode, calibratedReviewMinutes, quickDurationMin]);

  // V35.0 — guardia "sessione non salvata": `timer.awaitingDebrief` è ora
  // derivato direttamente dall'hook (mai una copia locale che si perde a
  // cambio pagina) — se true, un nuovo Focus concatenerebbe silenziosamente
  // minuti su una materia/nodo potenzialmente diversi da quelli in sospeso.
  // Si chiede conferma esplicita invece di permetterlo senza preavviso.
  const handleStartFocus = useCallback(() => {
    intentoInAttesaRef.current = effectiveWorkMode;
    const forcedMin = quickDurationMin || (effectiveWorkMode === WORK_MODE.RIPASSO ? calibratedReviewMinutes : null);
    partenzaInAttesaRef.current = forcedMin ? { minuti: forcedMin } : null;
    if (timer.awaitingDebrief) {
      setConfirmRestartOpen(true);
      return;
    }
    doStartFocus();
  }, [timer.awaitingDebrief, doStartFocus, effectiveWorkMode, calibratedReviewMinutes, quickDurationMin]);

  const confirmRestartFocus = useCallback(() => {
    setConfirmRestartOpen(false);
    doStartFocus();
  }, [doStartFocus]);

  /**
   * V42 — la giornata come SEQUENZA (utils/nowTarget.js): il blocco deciso
   * ieri sera, la lezione appena finita (se il piano lo consente), i
   * ripassi dovuti, le materie del piano con l'argomento e il lavoro
   * giusti, poi la lezione col tempo che avanza. K.A.R.E.N. sceglie
   * argomento e metodo solo dentro le materie che il piano ha messo oggi.
   */
  const todayKey = getDateKey();
  const sequenza = useMemo(
    () =>
      computeTodaySequence({
        materie: derived.materiePiano,
        planToday: derived.planToday,
        dueReviews: derived.upcomingReviews,
        campus: derived.campus,
        karen: liveStudyFocus,
        tomorrowPlan: derived.tomorrowPlanToday,
        recentExerciseMinutesByMateria: derived.recentExerciseMinutesByMateria,
        reviewMinutes: derived.calibration?.reviewMinutes,
        todayKey
      }),
    [
      derived.materiePiano,
      derived.planToday,
      derived.upcomingReviews,
      derived.campus,
      liveStudyFocus,
      derived.tomorrowPlanToday,
      derived.recentExerciseMinutesByMateria,
      derived.calibration,
      todayKey
    ]
  );
  const nowTarget = sequenza.current;
  const zeroTarget = useMemo(
    () =>
      resolveZeroDecisionTarget({
        state,
        derived,
        sequenza,
        defaultFullMin: effectiveFocusMinutes,
        todayKey
      }),
    [state, derived, sequenza, effectiveFocusMinutes, todayKey]
  );
  const zeroTargetMateria = useMemo(
    () => (zeroTarget?.materiaId ? materie.find((m) => m.id === zeroTarget.materiaId) || null : null),
    [materie, zeroTarget?.materiaId]
  );
  const zeroTargetSfida = useMemo(
    () =>
      zeroTargetMateria && zeroTarget?.sfidaId && Array.isArray(zeroTargetMateria.sfide)
        ? zeroTargetMateria.sfide.find((s) => s.id === zeroTarget.sfidaId) || null
        : null,
    [zeroTargetMateria, zeroTarget?.sfidaId]
  );
  const lateNightGuard = useMemo(
    () => evaluateLateNightGuard({ studyWindowEnd: state.settings?.googleCalendar?.studyWindowEnd || '23:00' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.settings?.googleCalendar?.studyWindowEnd, todayKey]
  );

  // La bozza di domani: serve a "Chiudi la giornata" e ad "Anticipa".
  const bozzaDomani = useMemo(
    () => tomorrowPlanDraft({ timeline: derived.planTimeline, materie: derived.materiePiano, allTrackedReviews: derived.allTrackedReviews, todayKey }),
    [derived.planTimeline, derived.materiePiano, derived.allTrackedReviews, todayKey]
  );
  const anticipo = sequenza.doneForToday ? bozzaDomani.items[0] || null : null;

  // Il costo di Stamina del blocco proposto da "ADESSO" (durata e difficoltà vere).
  const nowStaminaCost = useMemo(() => {
    if (!nowTarget) return previewStaminaCost;
    const m = materie.find((x) => x.id === nowTarget.materiaId);
    const nodo = m && nowTarget.sfidaId ? (m.sfide || []).find((x) => x.id === nowTarget.sfidaId) : null;
    return computeFocusStaminaCost(
      nowTarget.minutes || effectiveFocusMinutes,
      nodo ? nodo.difficulty : DIFFICULTY.MEDIUM,
      derived.skillEffects.staminaCostMultiplier,
      derived.isMaxCarnageActive,
      staminaCapacityHours,
      staminaReadiness
    );
  }, [
    nowTarget,
    materie,
    effectiveFocusMinutes,
    derived.skillEffects.staminaCostMultiplier,
    derived.isMaxCarnageActive,
    staminaCapacityHours,
    staminaReadiness,
    previewStaminaCost
  ]);

  /** Avvio in un solo gesto dalla card "ADESSO": seleziona il bersaglio
   * (così i due Dropdown restano coerenti con ciò che sta girando) e fa
   * partire il blocco, passando comunque dalla stessa guardia "sessione
   * non salvata" di handleStartFocus. `minuti` forza la durata ("Solo 5
   * minuti", ripassi brevi, blocco deciso ieri sera). */
  const avviaVoce = useCallback(
    (voce, minutiForzati = null) => {
      const materiaId = voce?.materiaId || selectedMateriaId || null;
      const sfidaId = voce ? voce.sfidaId || null : selectedSfidaId || null;
      const intento = voce?.intent || null;
      const minuti = minutiForzati || voce?.minutes || null;
      setSelectedMateriaId(materiaId || '');
      setSelectedSfidaId(sfidaId || '');
      if (timer.awaitingDebrief) {
        intentoInAttesaRef.current = intento;
        partenzaInAttesaRef.current = { minuti, pianoIeri: voce?.kind === 'PIANO_IERI' };
        setConfirmRestartOpen(true);
        return;
      }
      if (voce?.kind === 'PIANO_IERI') actions.markTomorrowPlanStarted();
      timer.startFocus(materiaId, sfidaId, false, intento, minuti ? { minutes: minuti } : null);
    },
    [selectedMateriaId, selectedSfidaId, timer, actions]
  );
  const handleStartNow = useCallback(() => {
    setIsIgnitionSession(false);
    avviaVoce(nowTarget);
  }, [avviaVoce, nowTarget]);
  const handleStartShort = useCallback(() => {
    setIsIgnitionSession(true);
    avviaVoce(nowTarget, 5);
    setZenOpen(true);
  }, [avviaVoce, nowTarget]);
  const handleStartIgnition = useCallback(() => {
    const targetVoce = zeroTarget
      ? { materiaId: zeroTarget.materiaId, sfidaId: zeroTarget.sfidaId, intent: zeroTarget.workMode }
      : nowTarget;
    setIsIgnitionSession(true);
    avviaVoce(targetVoce, 5);
    setZenOpen(true);
  }, [zeroTarget, nowTarget, avviaVoce]);
  const handleStartZeroFull = useCallback(() => {
    const targetVoce = zeroTarget
      ? { materiaId: zeroTarget.materiaId, sfidaId: zeroTarget.sfidaId, intent: zeroTarget.workMode, minutes: zeroTarget.suggestedFullMin }
      : nowTarget;
    setIsIgnitionSession(false);
    avviaVoce(targetVoce);
  }, [zeroTarget, nowTarget, avviaVoce]);
  const handleApplyPrescription = useCallback(
    (prescription) => {
      if (!prescription) return;
      if (prescription.enableRecovery) {
        actions.setRecoveryDay(todayDateOnlyKey());
      }
      const targetVoce = zeroTarget
        ? { materiaId: zeroTarget.materiaId, sfidaId: zeroTarget.sfidaId, intent: prescription.workMode }
        : nowTarget;
      setIsIgnitionSession(!!prescription.isIgnition);
      avviaVoce(targetVoce, prescription.durationMin || 5);
      setZenOpen(true);
    },
    [actions, zeroTarget, nowTarget, avviaVoce]
  );
  const handleSaveEveningShutdown = useCallback(
    (payload) => {
      actions.saveEveningShutdown(payload);
      pushToast('Rituale serale salvato: domani la Home “Oggi” riparte da qui.', 'success');
    },
    [actions, pushToast]
  );
  const handleDecomposeInTunnel = useCallback(
    async (mat, sf) => {
      if (!mat || !sf) return;
      const res = await decomposeSfidaWithKaren({
        sfida: sf,
        materia: mat,
        haScritto: haProvaScritta(mat)
      });
      actions.setSfidaMicroSteps(mat.id, sf.id, res.steps);
      pushToast(`Micro-step salvati (${res.source === 'gemini' ? 'Gemini' : 'template STEM'}).`, 'success');
    },
    [actions, pushToast]
  );
  const handleFinishIgnition = useCallback(() => {
    const frozen = timer.freezeRunningBlock?.() || 0;
    const total = Math.max(5, (Number(timer.pendingFocusMinutes) || 0) + frozen);
    actions.logIgnitionComplete({
      minutes: total,
      materiaId: timer.activeFocusMateriaId || timer.pendingFocusMateriaId || null,
      sfidaId: timer.activeFocusSfidaId || timer.pendingFocusSfidaId || null,
      workMode: timer.activeFocusIntent || 'STUDIO'
    });
    timer.interruptFocus?.();
    setZenOpen(false);
    setIsIgnitionSession(false);
    pushToast('Avvio 5m completato: Momentum salvo senza sensi di colpa.', 'success');
  }, [timer, actions, pushToast]);
  const handleExtendIgnition = useCallback(() => {
    setIsIgnitionSession(false);
    timer.startFocus(
      timer.activeFocusMateriaId || timer.pendingFocusMateriaId || null,
      timer.activeFocusSfidaId || timer.pendingFocusSfidaId || null,
      false,
      timer.activeFocusIntent || timer.pendingFocusIntent || null,
      { minutes: 20 }
    );
  }, [timer]);
  const handleAnticipa = useCallback(() => {
    if (!anticipo) return;
    avviaVoce({ materiaId: anticipo.materiaId, sfidaId: anticipo.sfidaId, intent: anticipo.modo, kind: 'ANTICIPO' });
  }, [anticipo, avviaVoce]);

  // V42 — dopo "Solo 5 minuti": continuare sullo stesso bersaglio con un
  // blocco pieno, senza chiudere la sessione (i minuti si sommano).
  const handleContinue = useCallback(() => {
    timer.startFocus(timer.pendingFocusMateriaId || null, timer.pendingFocusSfidaId || null, false, timer.pendingFocusIntent || null);
  }, [timer]);

  // V42 — "Chiudi la giornata".
  const [closeDayOpen, setCloseDayOpen] = useState(false);
  const handleCloseDaySave = useCallback(
    (payload) => {
      actions.closeDay(payload);
      setCloseDayOpen(false);
      pushToast(
        payload.tomorrowPlan?.primoBlocco
          ? `Giornata chiusa. Domani si parte${payload.tomorrowPlan.oraInizio ? ` alle ${payload.tomorrowPlan.oraInizio}` : ''}: il primo blocco ti aspetta qui.`
          : 'Giornata chiusa. Buon riposo.',
        'success'
      );
    },
    [actions, pushToast]
  );
  const oraAttuale = new Date().getHours();
  const seraDiChiusura = oraAttuale >= (Number(state.settings.chiusuraOra) || 19) && !derived.dayClosedToday;

  // V42 — esito di un appello passato.
  const handleEsitoAppello = useCallback(
    (materia, appello, esito, extra) => {
      actions.setAppelloEsito(materia.id, appello.id, esito, extra);
      if (esito === ESITO_APPELLO.SUPERATO) {
        pushToast(`${materia.nome}: esame superato${Number.isFinite(extra?.voto) ? ` con ${extra.voto}${extra.lode ? ' e lode' : ''}` : ''}. Esce dal piano.`, 'success');
      } else if (esito === ESITO_APPELLO.NON_SUPERATO) {
        const prossimo = nextAppelloAfter(materia, appello, todayKey);
        pushToast(
          prossimo
            ? `${materia.nome}: si punta al prossimo appello (${prossimo.scritto || prossimo.orale}). Il piano è già ricalcolato.`
            : `${materia.nome}: nessun altro appello in calendario. Aggiungine uno nel Web-Matrix per riattivare il piano.`,
          'info'
        );
      } else {
        pushToast(`${materia.nome}: te lo richiedo fra qualche giorno.`, 'info');
      }
    },
    [actions, pushToast, todayKey]
  );

  /**
   * V36.0 — Scorciatoie da tastiera. Tre soli tasti, quelli che si usano
   * davvero durante una sessione:
   *   Spazio  avvia / mette in pausa / riprende il blocco corrente
   *   Esc     entra ed esce da Sensory Zero
   *   D       apre/chiude i pannelli informativi
   * Ignorate quando il fuoco è su un campo di testo o è aperto un modal:
   * premere spazio mentre si scrive un appunto non deve mai far partire
   * un pomodoro.
   */
  useEffect(() => {
    const isTypingTarget = (el) =>
      !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

    // V39 — un pulsante, un link o un controllo col focus reagisce già da
    // solo a Spazio: prima partiva ANCHE il timer (doppia azione).
    const INTERACTIVE =
      'button, a[href], input, textarea, select, summary, [role="button"], [role="option"], [role="switch"], [role="tab"], [role="radio"], [role="checkbox"], [role="menuitem"], [contenteditable="true"]';

    const onKeyDown = (e) => {
      // V39 — un livello sovrapposto (modale, drawer, menu) ha già usato
      // questo tasto: la sua chiusura toglie il dialogo dal DOM prima che
      // questo listener giri, e il controllo sul DOM qui sotto non basta
      // più — Esc chiudeva la conferma E attivava Sensory Zero.
      if (e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space' && e.target instanceof Element && e.target.closest(INTERACTIVE)) return;
      if (debriefOpen || questModalOpen || confirmInterruptOpen || confirmRestartOpen || closeDayOpen || manualModalOpen || bridgeModalOpen || triageOpen || shutdownOpen) return;
      // V37.0 — Escape è anche il tasto standard per chiudere una
      // modale o un menu. L'elenco esplicito di stati qui sopra copriva
      // solo i quattro modali di QUESTA pagina: un Dropdown aperto o un
      // dialogo montato altrove restava scoperto, e premere Esc usciva
      // da Sensory Zero invece di chiudere ciò che era aperto. Si
      // interroga il DOM, che sa sempre la verità.
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="listbox"]')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (timer.status === TIMER_STATUS.IDLE && !timer.awaitingDebrief) handleStartNow();
        else if (timer.status === TIMER_STATUS.PAUSED) timer.resume();
        else if (timer.status === TIMER_STATUS.FOCUS || timer.status === TIMER_STATUS.BREAK) timer.pause();
      } else if (e.key === 'Escape' && !sensoryZero) {
        if (zenOpen) setZenOpen(false);
        else setSensoryZero(true);
      } else if (e.key === 'd' || e.key === 'D') {
        setDetailsOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [timer, handleStartNow, debriefOpen, questModalOpen, confirmInterruptOpen, confirmRestartOpen, closeDayOpen, manualModalOpen, bridgeModalOpen, triageOpen, shutdownOpen, zenOpen, sensoryZero, setSensoryZero, TIMER_STATUS]);

  // V45 — Apre la modale di registrazione manuale dalla palette comandi.
  useIntent(INTENT.OPEN_MANUAL_SESSION, () => {
    setManualModalOpen(true);
  });

  // V45 — Apre K.A.R.E.N. Intelligence Bridge dalla palette comandi.
  useIntent(INTENT.OPEN_INTELLIGENCE_BRIDGE, () => {
    setBridgeModalOpen(true);
  });

  // V54 — Apre "Chiudi la giornata" dalla palette comandi.
  useIntent(INTENT.OPEN_CLOSE_DAY, () => {
    setCloseDayOpen(true);
  });

  // V41 — "Avvia Focus" dalla palette comandi (Ctrl K).
  useIntent(INTENT.TIMER_START_NOW, () => {
    if (timer.status === TIMER_STATUS.IDLE && !timer.awaitingDebrief) handleStartNow();
  });

  // V41 — "Avvia Focus" dal dettaglio di un argomento nel Web-Matrix: si
  // arriva qui con materia e argomento già scelti e il blocco parte. Con
  // una sessione ancora da valutare passa dalla stessa conferma di sempre.
  useIntent(INTENT.TIMER_FOCUS_ON, (payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (timer.status !== TIMER_STATUS.IDLE) return;
    const materiaId = payload.materiaId || null;
    const sfidaId = payload.sfidaId || null;
    setSelectedMateriaId(materiaId || '');
    setSelectedSfidaId(sfidaId || '');
    setManualWorkModeOverride(null);
    const mat = materie.find((m) => m.id === materiaId);
    const node = mat && sfidaId ? (mat.sfide || []).find((s) => s.id === sfidaId) : null;
    const resolvedIntent = payload.intent || (node?.status === 'COMPLETED' ? WORK_MODE.RIPASSO : null);
    const forcedMinutes = payload.minutes || (resolvedIntent === WORK_MODE.RIPASSO ? calibratedReviewMinutes : null);
    intentoInAttesaRef.current = resolvedIntent;
    partenzaInAttesaRef.current = forcedMinutes ? { minuti: forcedMinutes } : null;
    if (timer.awaitingDebrief) {
      setConfirmRestartOpen(true);
      return;
    }
    timer.startFocus(materiaId, sfidaId, false, resolvedIntent, forcedMinutes ? { minutes: forcedMinutes } : null);
  });

  const handleInterrupt = useCallback(() => setConfirmInterruptOpen(true), []);

  const confirmInterrupt = useCallback(() => {
    timer.interruptFocus();
  }, [timer]);

  const handleOverdrive = useCallback(() => {
    timer.overdrive();
  }, [timer]);

  // Avviare una pausa chiude comunque la sessione: prima si passa dal
  // Tactical Debriefing (Fase 1), poi si registrano XP/Stamina/minuti
  // accumulati (incluse eventuali fasi Overdrive) e infine parte la pausa.
  // V40.3 — prima di aprire il Debriefing si FERMA il blocco in corso e i
  // suoi minuti interi entrano nella sessione: "termina e salva" lasciava
  // il countdown in corsa (tipico dopo un Overdrive) e l'unico modo per
  // fermarlo era il Blood Pact, cioè perdere XP.
  const handleTakeBreak = useCallback((long) => {
    timer.freezeRunningBlock();
    setPendingAction({ type: 'break', long });
    setDebriefOpen(true);
  }, [timer]);

  const handleEndAndSave = useCallback(() => {
    timer.freezeRunningBlock();
    setPendingAction({ type: 'end' });
    setDebriefOpen(true);
  }, [timer]);

  // V37.0 — FIX CRITICO: qui viveva una chiamata a `setAwaitingPostFocus`,
  // rimasta orfana dal refactor V35.0 che aveva sostituito quello stato
  // locale con `timer.awaitingDebrief`. Essendo una funzione inesistente,
  // OGNI conferma del Debriefing lanciava un ReferenceError PRIMA di
  // arrivare alle due righe sottostanti: il pulsante "PAUSA" salvava la
  // sessione ma non avviava mai la pausa, e `pendingAction` restava
  // sporco. Gli errori lanciati da un event handler non passano da un
  // Error Boundary, quindi il guasto era invisibile in UI.
  // V38.0 — `forgia` (modo della sessione + pagine coperte/prodotte)
  // arriva dal Debriefing e viene passato pari pari al timer, che lo
  // gira al reducer. Può essere `null`: in quel caso si registra solo
  // il tempo, come prima.
  const handleDebriefSubmit = useCallback((quality, forgia = null) => {
    // V40.2 — "Argomento terminato" dal Debriefing: prima si registra la
    // sessione, poi si completa il nodo (stesso percorso del Web-Matrix).
    const materiaDaChiudere = timer.pendingFocusMateriaId;
    const nodoDaChiudere =
      forgia && forgia.sfidaId !== undefined ? forgia.sfidaId || null : timer.pendingFocusSfidaId;
    timer.endFocusSession(quality, forgia);
    if (materiaDaChiudere && Array.isArray(forgia?.completeSfidaIds) && forgia.completeSfidaIds.length > 0) {
      forgia.completeSfidaIds.forEach((id) => actions.completeSfida(materiaDaChiudere, id));
    } else if (forgia?.completaNodo && materiaDaChiudere && nodoDaChiudere) {
      actions.completeSfida(materiaDaChiudere, nodoDaChiudere);
    }
    setDebriefOpen(false);
    // V49 — Sync non-bloccante del carico cognitivo giornaliero verso Vitruvian / Personal OS Hub
    if (typeof karen.syncCognitiveLoad === 'function') {
      const nextExam = derived.nextExam || null;
      const nextExamDays = nextExam?.examDate ? daysUntilDateOnly(nextExam.examDate) : null;
      karen.syncCognitiveLoad({
        study_minutes: Math.round((Number(derived.todayMinutes) || 0) + (Number(timer.pendingFocusMinutes) || 0)),
        study_sessions: (state.starLog || []).filter((e) => e && e.type === 'FOCUS_SESSION' && e.dateKey === todayKey).length + 1,
        next_exam_label: nextExam?.nome || null,
        next_exam_days: Number.isFinite(nextExamDays) ? nextExamDays : null,
        post_study_state: forgia?.mentalState || null,
        recovery_day_active: Boolean(derived.recoveryDayActive),
        rumination_events: Array.isArray(karen.parkedThoughts) ? karen.parkedThoughts.length : 0
      });
    }
    if (pendingAction && pendingAction.type === 'break') {
      timer.startBreak(pendingAction.long);
    }
    setPendingAction(null);
  }, [timer, pendingAction, actions, karen, derived.nextExam, derived.todayMinutes, derived.recoveryDayActive, state.starLog, todayKey]);

  // Chiudere il Debriefing senza valutare (Esc/click fuori) è non
  // distruttivo: i minuti restano "in sospeso" e l'utente torna al
  // pannello di decisione post-Focus, senza perdere nulla.
  const handleDebriefClose = useCallback(() => {
    setDebriefOpen(false);
    setPendingAction(null);
  }, []);

  // Daily Hero Duties: click pulito e diretto sul protocollo. Il pulsante è
  // già `disabled` quando il protocollo risulta "fatto oggi" (i browser non
  // emettono onClick su elementi disabled), ma la guardia esplicita qui
  // rende l'azione sicura anche se chiamata programmaticamente altrove, e
  // impedisce qualunque doppio-invio accidentale (es. tap rapido ripetuto).
  const handleQuickQuest = useCallback((questId, alreadyUsedToday) => {
    if (alreadyUsedToday) return;
    actions.applyQuickQuest(questId);
  }, [actions]);

  const handleOpenQuestModal = useCallback(() => setQuestModalOpen(true), []);
  const handleSyncGcalNow = useCallback(() => gcalSync?.syncNow({ silent: false }), [gcalSync]);
  const handleToggleDetails = useCallback(() => setDetailsOpen((v) => !v), []);
  const handleToggleRemindersBar = useCallback(() => setRemindersBarOpen((v) => !v), []);
  const handleOpenCloseDay = useCallback(() => setCloseDayOpen(true), []);
  const handleDismissLateNight = useCallback(() => setLateNightDismissed(true), []);
  const handleOpenManualModal = useCallback(() => setManualModalOpen(true), []);
  const handleOpenBridgeModal = useCallback(() => setBridgeModalOpen(true), []);
  const handleOpenZen = useCallback(() => setZenOpen(true), []);
  const handleOpenSensoryZero = useCallback(() => setSensoryZero(true), [setSensoryZero]);
  const handleCloseSensoryZero = useCallback(() => setSensoryZero(false), [setSensoryZero]);
  const handleStartPracticeNudge = useCallback(() => {
    const nudge = sequenza.practiceNudge;
    if (!nudge) return;
    setManualWorkModeOverride(WORK_MODE.ESERCIZI);
    avviaVoce(
      {
        materiaId: nudge.materiaId,
        sfidaId: nudge.sfidaId || null,
        intent: WORK_MODE.ESERCIZI
      },
      30
    );
  }, [sequenza.practiceNudge, avviaVoce]);
  const completedProtocolIds = useMemo(
    () => (Array.isArray(state.profile.dailyProtocolsCompletedToday) ? state.profile.dailyProtocolsCompletedToday : []),
    [state.profile.dailyProtocolsCompletedToday]
  );

  const activeMateria = useMemo(
    () => materie.find((m) => m.id === timer.activeFocusMateriaId) || null,
    [materie, timer.activeFocusMateriaId]
  );
  // V38.0 — quale dei due lavori ha senso fare su questo argomento
  // adesso (vedi utils/sintesiEngine.js). `null` quando il nodo non ha
  // fonti: lì non c'è una scelta da suggerire.
  const activeSfida = useMemo(
    () => (activeMateria && Array.isArray(activeMateria.sfide) ? activeMateria.sfide.find((s) => s.id === timer.activeFocusSfidaId) : null) || null,
    [activeMateria, timer.activeFocusSfidaId]
  );

  // V50 — Stato live multi-argomento durante la sessione attiva (ricalcolato al tick 1 Hz del timer).
  const activeMateriaNodes = useMemo(
    () => (activeMateria && Array.isArray(activeMateria.sfide) ? activeMateria.sfide.filter(Boolean) : []),
    [activeMateria]
  );
  const activeMateriaNodesById = useMemo(
    () => new Map(activeMateriaNodes.map((n) => [n.id, n])),
    [activeMateriaNodes]
  );
  const liveTopicSeconds = useMemo(
    () =>
      mergeTopicSeconds(
        timer.pendingTopicSecondsBySfida || {},
        liveTopicSecondsMap(timer.topicTiming, Date.now())
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timer.pendingTopicSecondsBySfida, timer.topicTiming, timer.remainingSeconds, timer.status]
  );
  const multiTopicEnabled = state.settings.multiTopicQuickSwitch !== false;
  const activeTopicQueueDisplay = useMemo(() => {
    const q = Array.isArray(timer.activeTopicQueue) ? timer.activeTopicQueue : [];
    const base = activeSfida?.id && !q.includes(activeSfida.id) ? [activeSfida.id, ...q] : q;
    return base.filter((id) => activeMateriaNodesById.has(id));
  }, [timer.activeTopicQueue, activeSfida?.id, activeMateriaNodesById]);
  const liveRemainingNodesToAdd = useMemo(
    () => activeMateriaNodes.filter((n) => !activeTopicQueueDisplay.includes(n.id)),
    [activeMateriaNodes, activeTopicQueueDisplay]
  );
  const handleSwitchTopicLive = useCallback(
    (nextId) => {
      if (!nextId) return;
      timer.switchActiveTopic?.(nextId);
      audio.playWebClick?.();
    },
    [timer, audio]
  );
  const handleAddAndSwitchTopicLive = useCallback(
    (nextId) => {
      if (!nextId) return;
      timer.addTopicToSession?.(nextId);
      timer.switchActiveTopic?.(nextId);
      setLiveAddTopicOpen(false);
      audio.playWebClick?.();
    },
    [timer, audio]
  );

  // V50 — Auto-cleanup del Brown Noise quando il timer si ferma o smonta MissionControl.
  useEffect(() => {
    if (zenNoiseActive && timer.status !== TIMER_STATUS.FOCUS && !focusInPausa) {
      audio.stopAmbientNoise?.();
      setZenNoiseActive(false);
    }
  }, [zenNoiseActive, timer.status, focusInPausa, TIMER_STATUS, audio]);
  useEffect(() => {
    return () => {
      audio.stopAmbientNoise?.();
    };
  }, [audio]);

  // V38.0 — il nodo della sessione DA VALUTARE, che dopo "Avvia
  // Comunque" non è quello attualmente attivo: il Debriefing deve
  // chiedere e accreditare le pagine sull'argomento giusto.
  const debriefMateria = useMemo(
    () => materie.find((m) => m.id === timer.pendingFocusMateriaId) || null,
    [materie, timer.pendingFocusMateriaId]
  );
  const debriefSfida = useMemo(() => {
    if (!debriefMateria || !Array.isArray(debriefMateria.sfide)) return null;
    return debriefMateria.sfide.find((s) => s.id === timer.pendingFocusSfidaId) || null;
  }, [debriefMateria, timer.pendingFocusSfidaId]);

  // V43 — la tecnica che K.A.R.E.N. ha consigliato oggi per QUESTO argomento:
  // il Debriefing la propone già selezionata (la cambi con un tocco).
  const debriefTecnicaConsigliata = useMemo(() => {
    const ap = karenDirectivesToday?.study_focus?.argomento_principale;
    if (!ap || !debriefSfida || ap.sfidaId !== debriefSfida.id) return null;
    return techniqueOfAdvice(ap);
  }, [karenDirectivesToday, debriefSfida]);

  // V42 — il lavoro dichiarato alla partenza vince sul suggerito.
  const modoConsigliato = useMemo(() => {
    if (timer.activeFocusIntent && WORK_MODE_META[timer.activeFocusIntent]) return timer.activeFocusIntent;
    if (!activeSfida) return null;
    const src = resolveEffectiveSources(activeSfida, activeMateria?.sfide || []);
    if (activeSfida.status !== 'COMPLETED' && src.residue > 0 && !src.conclusa) return WORK_MODE.SINTESI;
    if (src.totali === 0 && activeSfida.status !== 'COMPLETED') return null;
    return suggestedWorkMode(activeSfida);
  }, [activeSfida, activeMateria, timer.activeFocusIntent]);

  // V46 — Exam Sprint Shield (<= 7 giorni) & promemoria fissati di oggi
  const sprintShieldDays = useMemo(() => {
    if (!derived.nextExam?.examDate) return null;
    const d = daysUntilDateOnly(derived.nextExam.examDate);
    return d != null && d >= 0 && d <= 7 ? d : null;
  }, [derived.nextExam]);

  const pinnedRemindersToday = useMemo(() => {
    const focusM = activeMateria || derived.primaryTarget?.materia || derived.nextExam || null;
    if (!focusM) return [];
    const list = collectMateriaReminders(focusM).filter((r) => !r.done && r.pinned);
    return list.slice(0, 6).map((r) => ({ ...r, materiaNome: focusM.nome }));
  }, [activeMateria, derived.primaryTarget, derived.nextExam]);

  const toggleRecoveryDay = useCallback(() => {
    const nextKey = derived.recoveryDayActive ? null : todayDateOnlyKey();
    actions.setRecoveryDay(nextKey);
    pushToast(
      nextKey
        ? 'Giornata No attiva: carico di oggi ridotto al 35% per proteggere la costanza.'
        : 'Giornata No disattivata: capacità giornaliera normale ripristinata.',
      'info'
    );
  }, [derived.recoveryDayActive, actions, pushToast]);

  // V28.1 — Pillar 3 (Spider-Sense Focus Surge): la pulsazione di tensione
  // HUD è attiva SOLO durante una sessione di Focus reale (non in pausa)
  // agganciata a una Materia — mai su Focus generico (nessuna Materia
  // selezionata, quindi nessuna Difficoltà su cui basare il bonus).
  const spiderSenseTensionActive = timer.status === TIMER_STATUS.FOCUS && !!activeMateria;

  // V31.3 — Feedback loop chiuso: le skill passive dello Skill Tree
  // modificano la matematica della sessione ma finora restavano invisibili
  // fuori dalla tab Skill Tree della Suit Lab. Mostra qui SOLO i bonus
  // realmente in gioco nella sessione corrente (mai un elenco statico di
  // "tutto ciò che hai sbloccato" — quello vive già in Armory).
  const activeSkillChips = [];
  if (timer.status === TIMER_STATUS.FOCUS) {
    const eff = derived.skillEffects;
    if (eff.xpBonusPct > 0) activeSkillChips.push(`+${Math.round(eff.xpBonusPct * 100)}% XP`);
    if (eff.staminaCostMultiplier < 1) activeSkillChips.push(`-${Math.round((1 - eff.staminaCostMultiplier) * 100)}% Stamina`);
    if (eff.streakThresholdBonus > 0) activeSkillChips.push(`Streak soglie -${eff.streakThresholdBonus}gg`);
    if (timer.isOverdriveActive) activeSkillChips.push(`Overdrive x${eff.overdriveMultiplier.toFixed(2)}`);
  }

  const todayXp = useMemo(
    () =>
      (Array.isArray(state.starLog) ? state.starLog : [])
        .filter((e) => e && e.type === 'FOCUS_MINUTES' && e.dateKey === todayKey)
        .reduce((sum, e) => sum + (Number(e.xp) || 0), 0),
    [state.starLog, todayKey]
  );
  const questsDone = useMemo(() => dailyQuests.filter((q) => q.isCompleted).length, [dailyQuests]);
  const oggiLabel = useMemo(() => new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }), []);

  if (sensoryZero) {
    return (
      <SensoryZeroOverlay
        sensoryZeroRef={sensoryZeroRef}
        onClose={handleCloseSensoryZero}
        timer={timer}
        TIMER_STATUS={TIMER_STATUS}
        displayedBlockMinutes={displayedBlockMinutes}
        activeMateria={activeMateria}
        activeSfida={activeSfida}
        onInterrupt={handleInterrupt}
        confirmInterruptOpen={confirmInterruptOpen}
        setConfirmInterruptOpen={setConfirmInterruptOpen}
        confirmInterrupt={confirmInterrupt}
        effectiveBloodPactPenalty={derived.effectiveBloodPactPenalty}
        minutiSalvabili={minutiSalvabili}
      />
    );
  }

  const idle = timer.status === TIMER_STATUS.IDLE && !timer.awaitingDebrief;

  const timerCard = (
    <TacticalTimerCard
      timer={timer}
      TIMER_STATUS={TIMER_STATUS}
      idle={idle}
      focusInPausa={focusInPausa}
      spiderSenseTensionActive={spiderSenseTensionActive}
      spiderSenseUnlockActive={spiderSenseUnlockActive}
      activeSkillChips={activeSkillChips}
      displayedBlockMinutes={displayedBlockMinutes}
      effectiveWorkMode={effectiveWorkMode}
      autoWorkMode={autoWorkMode}
      effectiveFocusMinutes={effectiveFocusMinutes}
      effectiveShortBreakMinutes={effectiveShortBreakMinutes}
      effectiveBlockMinutes={effectiveBlockMinutes}
      calibratedReviewMinutes={calibratedReviewMinutes}
      karenAdaptiveTimerActive={derived.karenAdaptiveTimerActive}
      karenFocusDirective={derived.karenFocusDirective}
      onOpenSensoryZero={handleOpenSensoryZero}
      selectedMateriaId={selectedMateriaId}
      onMateriaChange={handleMateriaChange}
      materiaOptions={materiaOptions}
      selectedMateria={selectedMateria}
      selectedSfidaId={selectedSfidaId}
      onSfidaChange={handleSfidaChange}
      sfidaOptions={sfidaOptions}
      selectedSfida={selectedSfida}
      multiTopicEnabled={multiTopicEnabled}
      studiableNodes={studiableNodes}
      completedNodes={completedNodes}
      topicQueuePickerOpen={topicQueuePickerOpen}
      setTopicQueuePickerOpen={setTopicQueuePickerOpen}
      selectedTopicQueue={selectedTopicQueue}
      setSelectedTopicQueue={setSelectedTopicQueue}
      topicQueueFilter={topicQueueFilter}
      setTopicQueueFilter={setTopicQueueFilter}
      toggleTopicInQueue={toggleTopicInQueue}
      setManualWorkModeOverride={setManualWorkModeOverride}
      quickDurationPresets={quickDurationPresets}
      quickDurationMin={quickDurationMin}
      setQuickDurationMin={setQuickDurationMin}
      onStartFocus={handleStartFocus}
      previewStaminaCost={previewStaminaCost}
      onOpenManualModal={handleOpenManualModal}
      onOpenBridgeModal={handleOpenBridgeModal}
      onContinue={handleContinue}
      onEndAndSave={handleEndAndSave}
      onOverdrive={handleOverdrive}
      onTakeBreak={handleTakeBreak}
      activeMateria={activeMateria}
      activeSfida={activeSfida}
      activeTopicQueueDisplay={activeTopicQueueDisplay}
      activeMateriaNodesById={activeMateriaNodesById}
      liveTopicSeconds={liveTopicSeconds}
      liveRemainingNodesToAdd={liveRemainingNodesToAdd}
      liveAddTopicOpen={liveAddTopicOpen}
      setLiveAddTopicOpen={setLiveAddTopicOpen}
      onSwitchTopicLive={handleSwitchTopicLive}
      onAddAndSwitchTopicLive={handleAddAndSwitchTopicLive}
      onInterrupt={handleInterrupt}
      minutiSalvabili={minutiSalvabili}
      onOpenZen={handleOpenZen}
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={oggiLabel.charAt(0).toUpperCase() + oggiLabel.slice(1)}
        icon="calendar"
        title="Oggi"
        subtitle="Un solo passo chiaro alla volta: avvia in 5 minuti o sblocca subito l’attrito."
        actions={
          <>
            <HeaderStat icon="clock" label="studio oggi" value={minutiLabel(derived.todayMinutes)} tone="text-secondary" />
            <HeaderStat icon="star" label="XP oggi" value={`+${formatInt(todayXp)}`} tone="text-accent" />
            <HeaderStat icon="flag" label="missioni" value={`${questsDone}/${dailyQuests.length || 3}`} tone={questsDone === dailyQuests.length && questsDone > 0 ? 'text-emerald-300' : 'text-slate-100'} />
          </>
        }
      />

      <CampusStrip campus={derived.campus} />

      <CalendarAgendaStrip
        gcalSettings={state.settings?.googleCalendar}
        todayEvents={derived.googleCalendarTodayEvents}
        tomorrowCount={(derived.googleCalendarTomorrowEvents || []).length}
        deductionHours={derived.planToday?.calendarDeductionHours || 0}
        syncing={gcalSync?.syncing}
        onSyncNow={handleSyncGcalNow}
        canSync={storageMode === 'cloud'}
      />

      {/* V42 — appelli passati: l'esito in un gesto. */}
      <AppelloEsitoCard voci={derived.appelliDaChiudere} todayKey={todayKey} onEsito={handleEsitoAppello} />

      {/* V46 — Autopilot Anti-Burnout, Exam Sprint Shield & Promemoria d'esame */}
      <MissionStatusStrip
        recoveryDayActive={derived.recoveryDayActive}
        onToggleRecoveryDay={toggleRecoveryDay}
        sprintShieldDays={sprintShieldDays}
        nextExam={derived.nextExam}
        pinnedRemindersToday={pinnedRemindersToday}
        remindersBarOpen={remindersBarOpen}
        onToggleRemindersBar={handleToggleRemindersBar}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6 min-w-0">
          {idle && (
            <MissionIdleNudges
              lateNightGuard={lateNightGuard}
              lateNightDismissed={lateNightDismissed}
              onCloseDay={handleOpenCloseDay}
              onDismissLateNight={handleDismissLateNight}
              practiceNudge={sequenza.practiceNudge}
              onStartPracticeNudge={handleStartPracticeNudge}
            />
          )}

          {idle ? (
            <IgnitionHeroCard
              target={zeroTarget}
              streak={derived.streak}
              plan={derived.planToday}
              todayMinutes={derived.todayMinutes}
              onStartIgnition={handleStartIgnition}
              onStartFull={handleStartZeroFull}
              onOpenTriage={() => setTriageOpen(true)}
              onOpenShutdown={() => setShutdownOpen(true)}
              onSavePointer={(mId, sId, ptr) => {
                actions.updateSfidaPointer(mId, sId, ptr);
                pushToast('Puntatore risorsa salvato.', 'success');
              }}
              onToggleDetails={handleToggleDetails}
              detailsOpen={detailsOpen}
            />
          ) : (
            <SessionCard
              timer={timer}
              TIMER_STATUS={TIMER_STATUS}
              activeMateria={activeMateria}
              activeSfida={activeSfida}
              modoConsigliato={modoConsigliato}
              minutiSalvabili={minutiSalvabili}
              onOpenDetails={handleToggleDetails}
              detailsOpen={detailsOpen}
              topicQueue={multiTopicEnabled ? activeTopicQueueDisplay : []}
              allMateriaNodes={activeMateriaNodes}
              liveTopicSeconds={liveTopicSeconds}
              onSwitchTopic={multiTopicEnabled ? handleSwitchTopicLive : null}
            />
          )}

          {/* La timer card: a destra su schermi larghi, qui sotto altrimenti. */}
          <div className="xl:hidden">{timerCard}</div>

          {detailsOpen && (
            <>
              {idle && (
                <NowCard
                  seq={sequenza}
                  minutes={effectiveFocusMinutes}
                  plan={derived.planToday}
                  todayMinutesByMode={derived.todayMinutesByMode}
                  onStart={handleStartNow}
                  onStartShort={handleStartShort}
                  onOpenDetails={handleToggleDetails}
                  detailsOpen={detailsOpen}
                  staminaCost={nowStaminaCost}
                  onCloseDay={handleOpenCloseDay}
                  dayClosed={derived.dayClosedToday}
                  anticipo={anticipo}
                  onAnticipa={handleAnticipa}
                />
              )}

              <MissionDetailsPanels
                karenBriefingToday={karenBriefingToday}
                karenDirectivesToday={karenDirectivesToday}
                karenBriefingFallback={karen.briefingFallback}
                karenScanning={karen.scanning}
                karenError={karen.error}
                staticBriefing={staticBriefing}
                liveStudyFocus={liveStudyFocus}
                planRefreshFeedback={planRefreshFeedback}
                planRefreshMessage={planRefreshMessage}
                onRefreshStudyPlan={handleRefreshStudyPlan}
              />

              {/* V42 — il piano di oggi, materia per materia (fatto / previsto,
                  minimo e anticipo, ripassi, lezioni, le altre materie). */}
              <TodayPanel
                plan={derived.planToday}
                quotas={derived.karenQuotas}
                calibration={derived.calibration}
                monotask={derived.karenMonotaskActive}
                todayMinutesByMode={derived.todayMinutesByMode}
                onCloseDay={handleOpenCloseDay}
                dayClosed={derived.dayClosedToday}
                todayKey={todayKey}
              />
            </>
          )}

          {/* V42 — la sera: chiudere la giornata e decidere il primo blocco di domani. */}
          {idle && seraDiChiusura && (
            <div className="rounded-xl border border-violet-400/25 bg-violet-400/[0.05] px-4 py-3.5 flex items-center gap-3.5 flex-wrap">
              <span className="ds-icon-tile text-violet-300">
                <Icon name="moon" className="w-[18px] h-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">È sera: chiudi la giornata</p>
                <p className="text-xs text-slate-400 mt-0.5">Un minuto: il bilancio di oggi e il primo blocco di domani, con l’ora di partenza. Domattina basta un click.</p>
              </div>
              <button type="button" onClick={handleOpenCloseDay} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <Icon name="moon" className="w-3.5 h-3.5" />
                Chiudi la giornata
              </button>
            </div>
          )}

          {/* Daily Patrol — sempre in vista: la gamification resta in primo piano. */}
          <div className="af-cv-section">
            <DailyPatrolCard
              dailyQuests={dailyQuests}
              questsDone={questsDone}
              celebratingIds={celebratingIds}
              dailyPatrolsCompleted={state.profile.dailyPatrolsCompleted || 0}
            />
          </div>

          {/* Griglia bilanciata 2 colonne: elimina il vuoto verticale sotto Doomsday Clock. */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch af-cv-section">
            <DoomsdayClock nextExam={derived.nextExam} trajectory={derived.trajectory} />
            <StreakCard
              streak={derived.streak}
              profile={state.profile}
              todayKey={todayKey}
              carnageActive={derived.isMaxCarnageActive}
              onActivateCarnage={actions.activateMaxCarnage}
            />
          </div>
        </div>

        <div className="xl:col-span-5 space-y-6 min-w-0">
          <div className="hidden xl:block">{timerCard}</div>

          <div className={derived.fatigued ? 'ds-card ds-card-alert' : CARD}>
            <StaminaBar
              stamina={state.profile.stamina}
              readinessScore={
                karen.hasSession && karen.briefing && karen.readinessKnown && karen.briefing.date === karen.todayStr ? readinessScore : null
              }
              readinessBand={karen.readinessBand}
            />
          </div>

          <div className="af-cv-section">
            <DailyProtocolsCard
              quickQuests={state.quickQuests}
              completedTodayIds={completedProtocolIds}
              onTrigger={handleQuickQuest}
              onAddOpen={handleOpenQuestModal}
              onDeleteTarget={setDeleteQuestTarget}
            />
          </div>

          <div className="af-cv-section">
            <WebSlingChest />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmInterruptOpen}
        onClose={() => setConfirmInterruptOpen(false)}
        onConfirm={confirmInterrupt}
        title="Interrompere la sessione?"
        message={`Chiudere ora senza salvare scarta ${
          minutiSalvabili > 0 ? `i ${minutiSalvabili} minuti già fatti` : 'il blocco in corso'
        }. Per conservarli usa "Termina e salva" oppure l’uscita per sovraccarico dalla Modalità Tunnel.`}
        confirmLabel="Chiudi senza salvare"
      />

      {/* V39 — eliminare un protocollo passa da una conferma. */}
      <ConfirmDialog
        open={!!deleteQuestTarget}
        onClose={() => setDeleteQuestTarget(null)}
        onConfirm={() => {
          if (deleteQuestTarget) actions.deleteQuickQuest(deleteQuestTarget.id);
          setDeleteQuestTarget(null);
        }}
        title="Elimina protocollo"
        message={`Eliminare "${deleteQuestTarget?.nome || ''}" dai Daily Protocols?`}
        confirmLabel="Elimina"
      />

      {/* V35.0 — guardia "sessione non salvata". */}
      <ConfirmDialog
        open={confirmRestartOpen}
        onClose={() => setConfirmRestartOpen(false)}
        onConfirm={confirmRestartFocus}
        title="Sessione non salvata"
        message={`Hai una sessione da ${timer.pendingFocusMinutes} minuti non ancora salvata. Avviarne una nuova la lascia in sospeso: confermi comunque?`}
        confirmLabel="Avvia comunque"
      />

      <Suspense fallback={null}>
        {debriefOpen && (
          <DebriefModal
            open={debriefOpen}
            onClose={handleDebriefClose}
            onSubmit={handleDebriefSubmit}
            minutes={timer.pendingFocusMinutes}
            overdrive={timer.pendingFocusOverdrive}
            sfida={debriefSfida}
            materia={debriefMateria}
            intent={timer.pendingFocusIntent}
            calibration={derived.calibration}
            tecnicaConsigliata={debriefTecnicaConsigliata}
            parkedThoughts={karen.parkedThoughts || []}
            topicSecondsBySfida={timer.pendingTopicSecondsBySfida}
            topicQueue={timer.pendingTopicQueue}
            onReleaseThoughts={(ids) => {
              ids.forEach((id) => karen.resolveThought?.(id, 'released'));
              pushToast('Pensieri rilasciati.', 'success');
            }}
          />
        )}

        {closeDayOpen && (
          <CloseDayModal
            open={closeDayOpen}
            onClose={() => setCloseDayOpen(false)}
            onSave={handleCloseDaySave}
            todayKey={todayKey}
            todayMinutes={derived.todayMinutes}
            plan={derived.planToday}
            draft={bozzaDomani}
            materie={derived.materiePiano}
            streak={derived.streak}
            existingPlan={state.tomorrowPlan && state.tomorrowPlan.dateKey === bozzaDomani.dateKey ? state.tomorrowPlan : null}
            defaultFocusMinutes={Number(effectiveFocusMinutes) || 25}
            defaultOraInizio={state.tomorrowPlan?.oraInizio || '09:00'}
            alreadyClosed={derived.dayClosedToday}
          />
        )}

        {manualModalOpen && (
          <ManualSessionModal
            open={manualModalOpen}
            onClose={() => setManualModalOpen(false)}
            defaultMateriaId={selectedMateriaId}
            defaultSfidaId={selectedSfidaId}
            defaultWorkMode={effectiveWorkMode}
          />
        )}

        {bridgeModalOpen && <IntelligenceBridgeModal open={bridgeModalOpen} onClose={() => setBridgeModalOpen(false)} />}

        {zenOpen && (timer.status === TIMER_STATUS.FOCUS || focusInPausa || (isIgnitionSession && timer.awaitingDebrief)) && (
          <FocusZenOverlay
            open={zenOpen && (timer.status === TIMER_STATUS.FOCUS || focusInPausa || (isIgnitionSession && timer.awaitingDebrief))}
            onClose={() => setZenOpen(false)}
            remainingSeconds={timer.remainingSeconds}
            totalSeconds={timer.totalSeconds}
            isPaused={focusInPausa}
            isOverdrive={timer.isOverdriveActive}
            materia={activeMateria || zeroTargetMateria}
            sfida={activeSfida || zeroTargetSfida}
            minutiSalvabili={minutiSalvabili}
            isIgnition={isIgnitionSession}
            onExtendIgnition={handleExtendIgnition}
            onFinishIgnition={handleFinishIgnition}
            onToggleMicroStep={(mId, sId, stepId) => actions.toggleSfidaMicroStep(mId, sId, stepId)}
            onDecomposeNode={handleDecomposeInTunnel}
            onPause={timer.pause}
            onResume={timer.resume}
            onFinishAndSave={() => {
              setZenOpen(false);
              setIsIgnitionSession(false);
              handleEndAndSave();
            }}
            onQuickExercise={() => {
              if (activeMateria && activeSfida) actions.logEsercizi(activeMateria.id, activeSfida.id, 1, 1, []);
            }}
            onQuickStudyPage={() => {
              if (!activeMateria || !activeSfida) return;
              const tot = Math.max(0, Math.round(Number(activeSfida.pagineAppunti || activeSfida.pagine) || 0));
              const cur = Math.max(0, Math.round(Number(activeSfida.pagineStudiate) || 0));
              if (tot > 0 && cur >= tot) return;
              actions.updateSfida(activeMateria.id, activeSfida.id, {
                pagineStudiate: tot > 0 ? Math.min(tot, cur + 1) : cur + 1
              });
            }}
            onQuickPage={(ownerId, ownerFonti, fonteId) => {
              if (!activeMateria || !activeSfida) return;
              const nextFonti = (ownerFonti || []).map((f) => {
                if (f.id !== fonteId) return f;
                const maxP = Math.max(0, Math.round(Number(f.pagine) || 0));
                const curP = Math.max(0, Math.round(Number(f.pagineFatte) || 0));
                return { ...f, pagineFatte: Math.min(maxP, curP + 1) };
              });
              actions.updateInheritedFonti({
                materiaId: activeMateria.id,
                ownerSfidaId: ownerId,
                childSfidaId: activeSfida.id,
                fonti: nextFonti
              });
            }}
            onAddReminder={(text) => {
              if (activeMateria && activeSfida) actions.addExamReminder(activeMateria.id, activeSfida.id, text, true);
            }}
            onParkThought={(entry) => {
              karen.parkThought?.(entry);
            }}
            noiseActive={zenNoiseActive}
            onToggleNoise={() => {
              setZenNoiseActive((cur) => {
                const next = !cur;
                if (next) audio.startAmbientNoise?.('brown');
                else audio.stopAmbientNoise?.();
                return next;
              });
            }}
            onCompassionateExit={() => {
              setZenOpen(false);
              if (zenNoiseActive) {
                setZenNoiseActive(false);
                audio.stopAmbientNoise?.();
              }
              const frozenMin = timer.freezeRunningBlock?.() || 0;
              const totalSavedMin = (Number(timer.pendingFocusMinutes) || 0) + frozenMin;
              timer.endFocusSession('DISTRACTED', { mentalState: 'sovraccarico' });
              karen.syncCognitiveLoad?.({
                study_minutes: Math.round((Number(derived.todayMinutes) || 0) + totalSavedMin),
                post_study_state: 'sovraccarico',
                recovery_day_active: true
              });
              pushToast('Sessione chiusa senza penalità XP: riposa e riprendi quando vuoi.', 'info');
            }}
            topicQueue={multiTopicEnabled ? activeTopicQueueDisplay : []}
            allMateriaNodes={activeMateriaNodes}
            liveTopicSeconds={liveTopicSeconds}
            onSwitchTopic={multiTopicEnabled ? handleSwitchTopicLive : null}
            onAddAndSwitchTopic={multiTopicEnabled ? handleAddAndSwitchTopicLive : null}
          />
        )}
      </Suspense>

      <QuickQuestModal
        open={questModalOpen}
        onClose={() => setQuestModalOpen(false)}
        onAddQuickQuest={actions.addQuickQuest}
      />

      <FrictionTriageModal
        open={triageOpen}
        onClose={() => setTriageOpen(false)}
        target={zeroTarget}
        materia={zeroTargetMateria}
        sfida={zeroTargetSfida}
        hasScritto={zeroTargetMateria ? haProvaScritta(zeroTargetMateria) : true}
        onApplyPrescription={handleApplyPrescription}
        onSaveDecomposedSteps={(mId, sId, steps) => {
          actions.setSfidaMicroSteps(mId, sId, steps);
          pushToast('Micro-step salvati sul capitolo.', 'success');
        }}
      />

      <EveningShutdownModal
        open={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
        todayKey={todayKey}
        todayMinutes={derived.todayMinutes}
        streak={derived.streak}
        materie={derived.materiePiano}
        existingShutdown={state.profile?.eveningShutdown}
        defaultTarget={zeroTarget}
        onSave={handleSaveEveningShutdown}
      />
    </div>
  );
}
