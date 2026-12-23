import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useArachnoForge, useFocusTimerContext } from '../context/ArachnoForgeContext.jsx';
import { Icon } from '../components/Icons.jsx';
import StaminaBar from '../components/StaminaBar.jsx';
import { useKarenBrain } from '../context/KarenBrainContext.jsx';
import DoomsdayClock from '../components/DoomsdayClock.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import Dropdown from '../components/Dropdown.jsx';
import DebriefModal from '../components/DebriefModal.jsx';
import FocusZenOverlay from '../components/mission/FocusZenOverlay.jsx';
import { CampusStrip, NowCard, SessionCard } from '../components/mission/MissionHeroCards.jsx';
import CalendarAgendaStrip from '../components/mission/CalendarAgendaStrip.jsx';
import PageHeader, { HeaderStat } from '../components/PageHeader.jsx';
import TodayPanel from '../components/mission/TodayPanel.jsx';
import CloseDayModal from '../components/mission/CloseDayModal.jsx';
import ManualSessionModal from '../components/ManualSessionModal.jsx';
import IntelligenceBridgeModal from '../components/IntelligenceBridgeModal.jsx';
import StreakCard from '../components/mission/StreakCard.jsx';
import AppelloEsitoCard from '../components/mission/AppelloEsitoCard.jsx';
import { WORK_MODE, WORK_MODE_META, suggestedWorkMode } from '../utils/sintesiEngine.js';
import { resolveEffectiveSources } from '../utils/nodeGraph.js';
import { collectMateriaReminders } from '../utils/errorNotebook.js';
import { goTo, ROUTES } from '../hooks/useArachnoForgeRouter.js';
import WebSlingChest from '../components/WebSlingChest.jsx';
import { daysUntilDateOnly, formatClock, getDateKey, todayDateOnlyKey } from '../utils/dateUtils.js';
import { getBriefingForToday } from '../data/briefings.js';
import { deriveNodeStatus, NODE_STATUS } from '../utils/skillTree.js';
import { resolveLiveStudyFocus } from '../utils/studyFocusLive.js';
import { liveTopicSecondsMap, mergeTopicSeconds, formatTopicElapsed } from '../utils/multiTopicSession.js';
import { computeFocusStaminaCost, DIFFICULTY, DIFFICULTY_META } from '../utils/xpEngine.js';
import { QUEST_DIFFICULTY_META } from '../utils/dailyPatrol.js';
import { computeTodaySequence, tomorrowPlanDraft } from '../utils/nowTarget.js';
import { evaluateLateNightGuard } from '../utils/lateNightGuard.js';
import { ESITO_APPELLO, nextAppelloAfter } from '../utils/appelli.js';
import { PROTOCOL_MAX_STAMINA, PROTOCOL_MAX_XP, PROTOCOL_STAMINA_DAY_CAP, PROTOCOL_XP_DAY_CAP } from '../state/reducer.js';
import { formatInt, minutiLabel } from '../utils/format.js';
import { INTENT, useIntent } from '../utils/uiIntents.js';
import { techniqueOfAdvice } from '../data/studyTechniques.js';
import { CARD, BTN_PRIMARY, BTN_SECONDARY, BTN_AMBER, BTN_GHOST, BTN_DANGER, BTN_SM, INPUT, LABEL, BADGE } from '../utils/designSystem.js';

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
  const [lateNightDismissed, setLateNightDismissed] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [bridgeModalOpen, setBridgeModalOpen] = useState(false);
  const [zenOpen, setZenOpen] = useState(false);
  const [remindersBarOpen, setRemindersBarOpen] = useState(false);
  const [confirmInterruptOpen, setConfirmInterruptOpen] = useState(false);
  // V35.0 — guardia "sessione non salvata": se l'utente prova ad avviare
  // un nuovo Focus mentre `timer.awaitingDebrief` è true (blocco
  // precedente concluso ma non ancora Debriefato), chiede conferma invece
  // di lasciare che il nuovo Focus si sovrapponga silenziosamente.
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [questModalOpen, setQuestModalOpen] = useState(false);
  const [deleteQuestTarget, setDeleteQuestTarget] = useState(null);
  const [questNome, setQuestNome] = useState('');
  const [questReward, setQuestReward] = useState(20);
  const [questXpReward, setQuestXpReward] = useState(0);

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

  const progressPct = timer.totalSeconds > 0 ? ((timer.totalSeconds - timer.remainingSeconds) / timer.totalSeconds) * 100 : 0;

  const ringColor =
    timer.status === TIMER_STATUS.FOCUS
      ? 'text-primary'
      : timer.status === TIMER_STATUS.BREAK
      ? 'text-secondary'
      : 'text-slate-500';

  // Anello HUD del Tactical Timer — gradiente reattivo al costume attivo
  // (mai due colori fissi): Focus va da Attacco a Decay (energia che si
  // consuma), Pausa va da Refuel a Refuel scuro, Idle resta neutro/slate.
  // Le `<stop>` leggono direttamente le CSS custom properties del True
  // Theme Engine, quindi cambiano costume istantaneamente come ogni altro
  // colore dell'app.
  const timerHaloColor =
    timer.status === TIMER_STATUS.FOCUS
      ? 'rgb(var(--af-attack-rgb) / 0.14)'
      : timer.status === TIMER_STATUS.BREAK
      ? 'rgb(var(--af-refuel-rgb) / 0.14)'
      : 'rgb(100 116 139 / 0.12)';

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
    effectiveBlockMinutes,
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
          label: isFrozen ? `🧊 ${m.nome} (${m.cfu} CFU) · Congelata` : `${m.nome} (${m.cfu} CFU)`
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
    const forcedMinutes = extra?.minuti || (resolvedIntent === WORK_MODE.RIPASSO ? calibratedReviewMinutes : null);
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
  }, [timer, selectedMateriaId, selectedSfidaId, selectedTopicQueue, actions, effectiveWorkMode, calibratedReviewMinutes]);

  // V35.0 — guardia "sessione non salvata": `timer.awaitingDebrief` è ora
  // derivato direttamente dall'hook (mai una copia locale che si perde a
  // cambio pagina) — se true, un nuovo Focus concatenerebbe silenziosamente
  // minuti su una materia/nodo potenzialmente diversi da quelli in sospeso.
  // Si chiede conferma esplicita invece di permetterlo senza preavviso.
  const handleStartFocus = useCallback(() => {
    intentoInAttesaRef.current = effectiveWorkMode;
    partenzaInAttesaRef.current = effectiveWorkMode === WORK_MODE.RIPASSO ? { minuti: calibratedReviewMinutes } : null;
    if (timer.awaitingDebrief) {
      setConfirmRestartOpen(true);
      return;
    }
    doStartFocus();
  }, [timer.awaitingDebrief, doStartFocus, effectiveWorkMode, calibratedReviewMinutes]);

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
  const handleStartNow = useCallback(() => avviaVoce(nowTarget), [avviaVoce, nowTarget]);
  const handleStartShort = useCallback(() => avviaVoce(nowTarget, 5), [avviaVoce, nowTarget]);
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
      if (debriefOpen || questModalOpen || confirmInterruptOpen || confirmRestartOpen || closeDayOpen || manualModalOpen || bridgeModalOpen) return;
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
      } else if (e.key === 'Escape') {
        if (zenOpen) setZenOpen(false);
        else setSensoryZero((v) => !v);
      } else if (e.key === 'd' || e.key === 'D') {
        setDetailsOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [timer, handleStartNow, debriefOpen, questModalOpen, confirmInterruptOpen, confirmRestartOpen, closeDayOpen, manualModalOpen, bridgeModalOpen, zenOpen, setSensoryZero, TIMER_STATUS]);

  // V45 — Apre la modale di registrazione manuale dalla palette comandi.
  useIntent(INTENT.OPEN_MANUAL_SESSION, () => {
    setManualModalOpen(true);
  });

  // V45 — Apre K.A.R.E.N. Intelligence Bridge dalla palette comandi.
  useIntent(INTENT.OPEN_INTELLIGENCE_BRIDGE, () => {
    setBridgeModalOpen(true);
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

  const timerGradientStops =
    timer.status === TIMER_STATUS.FOCUS
      ? ['rgb(var(--af-attack-rgb))', 'rgb(var(--af-decay-rgb))']
      : timer.status === TIMER_STATUS.BREAK
      ? ['rgb(var(--af-refuel-rgb))', 'rgb(var(--af-refuel-dark-rgb))']
      : ['rgb(100 116 139)', 'rgb(51 65 85)'];

  // Active SVG Progress Ring — cerchio reale che si svuota in tempo reale
  // con glowing head-cap dot che segue l'arco.
  const circumference = 2 * Math.PI * 118;
  const dashOffset = circumference - (progressPct / 100) * circumference;
  const ringAngleRad = (Math.min(100, Math.max(0, progressPct)) / 100) * 2 * Math.PI;
  const capX = 130 + 118 * Math.cos(ringAngleRad);
  const capY = 130 + 118 * Math.sin(ringAngleRad);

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

  if (sensoryZero) {
    // V39 — portal su document.body e z-[60] come le modali: la conferma
    // "Blood Pact" (anch'essa in un portal, montata dopo) compare SOPRA
    // l'isolamento. Nessun role="dialog": Esc/Spazio della pagina devono
    // continuare a funzionare dentro Sensory Zero.
    if (typeof document === 'undefined') return null;
    return createPortal(
      <div className="fixed inset-0 z-[60] px-4 bg-app flex flex-col items-center justify-center">
        <div className="absolute inset-0 bg-[radial-gradient(600px_360px_at_50%_45%,rgb(var(--af-attack-rgb)/0.06),transparent_70%)] pointer-events-none" />
        <button
          type="button"
          onClick={() => setSensoryZero(false)}
          className="absolute top-4 right-4 sm:top-6 sm:right-6 ds-icon-btn !w-11 !h-11"
          aria-label="Esci da Sensory Zero"
        >
          <Icon name="close" className="w-6 h-6" />
        </button>
        <p className="relative ds-eyebrow !text-sm mb-6">
          {timer.status === TIMER_STATUS.FOCUS
            ? 'Focus attivo'
            : timer.status === TIMER_STATUS.BREAK
            ? 'Pausa'
            : timer.status === TIMER_STATUS.PAUSED
            ? timer.blockMode === 'BREAK'
              ? 'Pausa sospesa'
              : 'In pausa'
            : 'Isolamento sensoriale'}
        </p>
        <p className={`relative text-[4rem] sm:text-[6rem] md:text-[8rem] leading-none font-mono font-semibold ds-num ${ringColor}`}>
          {timer.status === TIMER_STATUS.IDLE && !timer.awaitingDebrief
            ? formatClock(Math.round((Number(effectiveBlockMinutes) || 25) * 60))
            : formatClock(timer.remainingSeconds)}
        </p>
        {activeMateria && timer.status !== TIMER_STATUS.IDLE && (
          <p className="relative text-sm text-slate-500 mt-5">
            {activeMateria.nome}
            {activeSfida ? ` · ${activeSfida.nome}` : ''}
          </p>
        )}
        <div className="relative mt-10 flex items-center gap-3">
          {timer.status === TIMER_STATUS.FOCUS && (
            <button type="button" onClick={timer.pause} className={BTN_GHOST}>
              <Icon name="pause" className="w-4 h-4" />
              Pausa
            </button>
          )}
          {timer.status === TIMER_STATUS.PAUSED && (
            <button type="button" onClick={timer.resume} className={BTN_SECONDARY}>
              <Icon name="play" className="w-4 h-4" />
              Riprendi
            </button>
          )}
          {timer.status === TIMER_STATUS.FOCUS && (
            <button type="button" onClick={handleInterrupt} className={BTN_DANGER}>
              Interrompi (Blood Pact)
            </button>
          )}
        </div>
        <p className="relative mt-8 text-xs text-slate-600 flex items-center gap-1.5">
          <span className="ds-kbd">Spazio</span> pausa / riprendi · <span className="ds-kbd">Esc</span> esci
        </p>
        <ConfirmDialog
          open={confirmInterruptOpen}
          onClose={() => setConfirmInterruptOpen(false)}
          onConfirm={confirmInterrupt}
          title="Blood Pact"
          message={`Interrompere ora la sessione di Focus costa ${derived.effectiveBloodPactPenalty} XP${
            minutiSalvabili > 0 ? ` e butta via ${minutiSalvabili} minuti già fatti — per tenerli usa "Termina e salva"` : ''
          }. Confermi il sacrificio?`}
          confirmLabel="Sacrifica XP"
        />
      </div>,
      document.body
    );
  }

  const idle = timer.status === TIMER_STATUS.IDLE && !timer.awaitingDebrief;
  const todayXp = (Array.isArray(state.starLog) ? state.starLog : [])
    .filter((e) => e && e.type === 'FOCUS_MINUTES' && e.dateKey === getDateKey())
    .reduce((sum, e) => sum + (Number(e.xp) || 0), 0);
  const questsDone = dailyQuests.filter((q) => q.isCompleted).length;
  const oggiLabel = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  const timerCard = (
    <div
      className={`ds-card-hero flex flex-col items-center ${spiderSenseTensionActive ? 'af-spidersense-pulse' : ''} ${
        spiderSenseUnlockActive ? 'af-spidersense-unlock' : ''
      }`}
    >
      <div className="flex items-center justify-between w-full mb-2">
        <span className="flex items-center gap-2">
          <span className="ds-eyebrow">Tactical Timer</span>
          {spiderSenseTensionActive && (
            <span className={BADGE.blue}>
              <Icon name="radar" className="w-3 h-3" />
              Spider-Sense
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => setSensoryZero(true)}
          className="ds-btn ds-btn-quiet ds-btn-sm !px-2"
          title="Sensory Zero: solo il countdown, a tutto schermo (Esc)"
        >
          <Icon name="eye" className="w-4 h-4" />
          Sensory Zero
        </button>
      </div>

      {activeSkillChips.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
          {activeSkillChips.map((label) => (
            <span key={label} className={BADGE.violet}>
              <Icon name="chip" className="w-3 h-3" />
              {label}
            </span>
          ))}
        </div>
      )}

      <div className="relative w-56 h-56 sm:w-60 sm:h-60 flex items-center justify-center my-2">
        <div
          className="pointer-events-none absolute inset-4 rounded-full opacity-55"
          style={{
            background: `radial-gradient(circle, ${timerHaloColor} 0%, transparent 68%)`,
          }}
          aria-hidden="true"
        />
        <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
          <defs>
            <linearGradient id="timerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={timerGradientStops[0]} />
              <stop offset="100%" stopColor={timerGradientStops[1]} />
            </linearGradient>
          </defs>
          <circle
            cx="130"
            cy="130"
            r="125"
            fill="none"
            className="af-timer-ticks"
            strokeWidth="2"
            strokeDasharray="1.5 11.5"
          />
          <circle cx="130" cy="130" r="118" fill="none" className="af-timer-track" strokeWidth="9" />
          <circle
            cx="130"
            cy="130"
            r="118"
            fill="none"
            stroke="url(#timerGrad)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={ringColor}
            style={{ transition: 'stroke-dashoffset 0.35s linear' }}
          />
          {!idle && progressPct > 0.5 && (
            <g>
              <circle cx={capX} cy={capY} r="7" fill={timerGradientStops[1]} opacity="0.28" />
              <circle cx={capX} cy={capY} r="3.8" className="af-timer-cap" />
            </g>
          )}
        </svg>
        <div className="absolute flex flex-col items-center">
          <p className="text-[44px] sm:text-5xl font-mono font-semibold ds-num text-white leading-none">
            {idle ? formatClock(Math.round((Number(effectiveBlockMinutes) || 25) * 60)) : formatClock(timer.remainingSeconds)}
          </p>
          <p className="text-xs font-semibold text-slate-400 mt-3 uppercase tracking-[0.12em]">
            {timer.status === TIMER_STATUS.FOCUS && (timer.isOverdriveActive ? 'Overdrive' : 'Focus')}
            {timer.status === TIMER_STATUS.BREAK && 'Pausa'}
            {timer.status === TIMER_STATUS.PAUSED && (timer.blockMode === 'BREAK' ? 'Pausa sospesa' : 'In pausa')}
            {timer.status === TIMER_STATUS.IDLE && (timer.awaitingDebrief ? 'Blocco finito' : effectiveWorkMode === WORK_MODE.RIPASSO ? 'Ripasso breve' : 'Pronto')}
          </p>
          {!idle && activeTopicQueueDisplay.length >= 2 && (
            <span className="mt-1.5 text-[10px] font-medium text-secondary ds-num">
              {Math.max(1, activeTopicQueueDisplay.indexOf(activeSfida?.id || '') + 1)}/{activeTopicQueueDisplay.length} argomenti
            </span>
          )}
        </div>
      </div>

      {derived.karenAdaptiveTimerActive && timer.status === TIMER_STATUS.IDLE && effectiveWorkMode !== WORK_MODE.RIPASSO && (
        <span className={`${BADGE.blue} mb-1`}>
          <Icon name="chip" className="w-3 h-3" />
          Preset K.A.R.E.N.: {derived.karenFocusDirective.preset_label || `${effectiveFocusMinutes}/${effectiveShortBreakMinutes}`}
        </span>
      )}

      {idle && (
        <div className="w-full mt-3 space-y-2.5">
          {/* V41 — la sessione vive in un'altra finestra (PWA e browser
              insieme, o due schede): meglio saperlo prima di avviarne una
              seconda. Chiudendo l'altra, il blocco riprende qui da solo. */}
          {timer.sessionElsewhere && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-secondary/30 bg-secondary/[0.07] px-3 py-2.5 text-[13px] text-slate-300 leading-relaxed">
              <Icon name="layers" className="w-4 h-4 shrink-0 mt-0.5 text-secondary" />
              <span>
                Hai una sessione di Focus aperta in un’altra finestra di ArachnoForge. Continua lì, oppure chiudila: qui riprendo il blocco da
                solo.
              </span>
            </p>
          )}
          <Dropdown value={selectedMateriaId} onChange={handleMateriaChange} options={materiaOptions} placeholder="Focus generico (nessuna materia)" ariaLabel="Materia" />
          {selectedMateria && (
            <div className="space-y-2">
              <Dropdown
                value={selectedSfidaId}
                onChange={handleSfidaChange}
                options={sfidaOptions}
                placeholder="Tutta la materia (nessun nodo specifico)"
                ariaLabel="Argomento"
              />
              {multiTopicEnabled && studiableNodes.length + completedNodes.length >= 2 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setTopicQueuePickerOpen((v) => !v)}
                      aria-expanded={topicQueuePickerOpen}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        selectedTopicQueue.length >= 2
                          ? 'border-secondary/50 bg-secondary/10 text-secondary font-medium'
                          : 'border-line bg-surface text-slate-300 hover:border-line-strong hover:text-white'
                      }`}
                    >
                      <Icon name="swap" className="w-3.5 h-3.5" />
                      {selectedTopicQueue.length >= 2 ? `Coda: ${selectedTopicQueue.length} argomenti` : 'Più argomenti nella sessione'}
                    </button>
                    {selectedTopicQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedTopicQueue([])}
                        className="text-[11px] text-slate-500 hover:text-slate-300"
                      >
                        Svuota coda
                      </button>
                    )}
                  </div>
                  {topicQueuePickerOpen && (() => {
                    const allPickable = [...studiableNodes, ...completedNodes];
                    const qFilter = topicQueueFilter.trim().toLowerCase();
                    const visible = qFilter
                      ? allPickable.filter((n) => (n.nome || '').toLowerCase().includes(qFilter))
                      : allPickable;
                    return (
                      <div className="rounded-xl border border-line bg-surface p-2.5 space-y-2">
                        {allPickable.length > 8 && (
                          <input
                            type="text"
                            value={topicQueueFilter}
                            onChange={(e) => setTopicQueueFilter(e.target.value)}
                            placeholder="Filtra argomenti…"
                            className={`${INPUT} ds-input-sm !py-1.5 !text-xs`}
                          />
                        )}
                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto af-scroll">
                          {visible.map((n) => {
                            const idx = selectedTopicQueue.indexOf(n.id);
                            const checked = idx >= 0;
                            const isDone = n.status === 'COMPLETED';
                            return (
                              <button
                                key={n.id}
                                type="button"
                                aria-pressed={checked}
                                onClick={() => toggleTopicInQueue(n.id)}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                                  checked
                                    ? 'border-secondary/60 bg-secondary/15 text-white font-medium'
                                    : 'border-line bg-panel text-slate-300 hover:border-line-strong'
                                }`}
                              >
                                {checked && (
                                  <span className="w-4 h-4 rounded-full bg-secondary text-slate-950 text-[10px] font-bold flex items-center justify-center ds-num">
                                    {idx + 1}
                                  </span>
                                )}
                                <span className="truncate max-w-[170px]">{n.nome}</span>
                                {isDone && <span className="text-[10px] text-emerald-300">Ripasso</span>}
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Seleziona 2 o più argomenti: li cambierai con un clic mentre scorre il timer, e K.A.R.E.N. misurerà i minuti esatti di ciascuno.
                        </p>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
          <div className="ds-segmented w-full !grid grid-cols-2 sm:grid-cols-4 gap-1" role="group" aria-label="Modalità blocco">
            {[WORK_MODE.SINTESI, WORK_MODE.STUDIO, WORK_MODE.ESERCIZI, WORK_MODE.RIPASSO].map((m) => {
              const meta = WORK_MODE_META[m];
              const active = effectiveWorkMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setManualWorkModeOverride(m === autoWorkMode ? null : m)}
                  className={`ds-segmented-btn !px-1.5 !py-1.5 !text-[11px] ${active ? 'is-active' : ''}`}
                  title={meta.full}
                >
                  <Icon name={meta.icon} className={`w-3 h-3 shrink-0 ${active ? meta.color : 'text-slate-500'}`} />
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
          <button type="button" onClick={handleStartFocus} className={`w-full ${BTN_PRIMARY}`}>
            <Icon name="play" className="w-4 h-4" />
            {effectiveWorkMode === WORK_MODE.RIPASSO ? `Avvia Ripasso · ${effectiveBlockMinutes} min` : `Avvia Focus · ${effectiveBlockMinutes} min`}
            <span className="opacity-75 font-medium">· −{previewStaminaCost} Stamina</span>
          </button>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="ds-btn ds-btn-ghost ds-btn-sm !text-xs justify-center"
              title="Registra a posteriori una sessione sui libri o senza timer"
            >
              <Icon name="clock" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Sessione manuale</span>
            </button>
            <button
              type="button"
              onClick={() => setBridgeModalOpen(true)}
              className="ds-btn ds-btn-ghost ds-btn-sm !text-xs justify-center"
              title="Esporta Dossier accademico per Claude/ChatGPT/Gemini o analizza con BYOK"
            >
              <Icon name="sparkles" className="w-3.5 h-3.5 text-secondary shrink-0" />
              <span className="truncate">Intelligence Bridge</span>
            </button>
          </div>
          {selectedSfida && (
            <p className={`text-xs text-center ${selectedSfida.status === 'COMPLETED' ? 'text-emerald-300' : DIFFICULTY_META[selectedSfida.difficulty].color}`}>
              {selectedSfida.status === 'COMPLETED'
                ? `Argomento già completato · ripasso breve calibrato (${calibratedReviewMinutes} min)`
                : `Nodo ${DIFFICULTY_META[selectedSfida.difficulty].label}${selectedSfida.difficulty === DIFFICULTY.HARD ? ' — più Stamina, +30% XP' : ''}`}
            </p>
          )}
        </div>
      )}

      {timer.awaitingDebrief && (
        <div className="w-full mt-3 space-y-2.5">
          <p className="text-xs text-center text-slate-400">
            Sessione in sospeso: <span className="font-semibold text-white ds-num">{timer.pendingFocusMinutes} min</span>
            {timer.pendingFocusOverdrive ? ' · Overdrive' : ''} — non ancora salvata
          </p>
          {timer.status !== TIMER_STATUS.IDLE && (
            <p className="text-xs text-center text-slate-500">Un blocco è ancora in corso: “Termina e salva” lo ferma e aggiunge i suoi minuti interi.</p>
          )}
          {/* V42 — dopo un avvio da "Solo 5 minuti" la cosa più utile è
              continuare: un blocco pieno sullo stesso argomento, i minuti si
              sommano alla sessione. */}
          {timer.status === TIMER_STATUS.IDLE && timer.pendingFocusMinutes > 0 && timer.pendingFocusMinutes <= 10 && (
            <button type="button" onClick={handleContinue} className={`w-full ${BTN_PRIMARY}`}>
              <Icon name="play" className="w-4 h-4" />
              Il difficile è fatto: continua · {effectiveFocusMinutes} min
            </button>
          )}
          <button
            type="button"
            onClick={handleEndAndSave}
            className={`w-full ${timer.status === TIMER_STATUS.IDLE && timer.pendingFocusMinutes > 0 && timer.pendingFocusMinutes <= 10 ? BTN_GHOST : BTN_PRIMARY}`}
          >
            <Icon name="check" className="w-4 h-4" />
            Termina sessione e salva
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={handleOverdrive} className={BTN_AMBER}>
              <Icon name="bolt" className="w-4 h-4" />
              Overdrive ×1,5
            </button>
            <button type="button" onClick={() => handleTakeBreak(false)} className={BTN_SECONDARY}>
              <Icon name="pause" className="w-4 h-4" />
              Pausa {effectiveShortBreakMinutes}′
            </button>
          </div>
        </div>
      )}

      {(timer.status === TIMER_STATUS.FOCUS || focusInPausa) && (
        <div className="w-full mt-3 space-y-2.5">
          {multiTopicEnabled && activeMateria && (activeTopicQueueDisplay.length >= 2 || liveRemainingNodesToAdd.length > 0) && (
            <div className="rounded-xl border border-line bg-surface/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="ds-eyebrow flex items-center gap-1.5">
                  <Icon name="swap" className="w-3.5 h-3.5 text-secondary" />
                  Argomento attivo
                </p>
                {liveRemainingNodesToAdd.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLiveAddTopicOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-secondary hover:text-white transition-colors"
                  >
                    <Icon name="plusCircle" className="w-3.5 h-3.5" />
                    Aggiungi
                  </button>
                )}
              </div>
              {activeTopicQueueDisplay.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTopicQueueDisplay.map((id) => {
                    const node = activeMateriaNodesById.get(id);
                    if (!node) return null;
                    const isActive = activeSfida?.id === id;
                    const elapsed = Number(liveTopicSeconds?.[id]) || 0;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSwitchTopicLive(id)}
                        className={`af-topic-pill ${isActive ? 'af-topic-pill-active' : ''}`}
                      >
                        {isActive && (
                          <span className={`w-1.5 h-1.5 rounded-full bg-primary shrink-0 ${timer.status === TIMER_STATUS.FOCUS ? 'animate-pulse' : ''}`} />
                        )}
                        <span className="truncate max-w-[140px]">{node.nome}</span>
                        <span className="font-mono text-[10px] opacity-80 ds-num shrink-0">{formatTopicElapsed(elapsed)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {activeTopicQueueDisplay.length >= 2 && (() => {
                const segs = activeTopicQueueDisplay.map((id, i) => ({
                  id,
                  sec: Math.max(0, Number(liveTopicSeconds?.[id]) || 0),
                  color: i % 3 === 0 ? 'bg-primary' : i % 3 === 1 ? 'bg-secondary' : 'bg-accent'
                }));
                const totalSec = segs.reduce((s, x) => s + x.sec, 0);
                if (totalSec <= 0) return null;
                return (
                  <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06]" aria-hidden="true">
                    {segs.map((seg) => (
                      <span
                        key={seg.id}
                        className={`${seg.color} h-full transition-all duration-500`}
                        style={{ width: `${(seg.sec / totalSec) * 100}%` }}
                      />
                    ))}
                  </div>
                );
              })()}
              {liveAddTopicOpen && liveRemainingNodesToAdd.length > 0 && (
                <div className="pt-1.5 border-t border-line flex flex-wrap gap-1.5 max-h-32 overflow-y-auto af-scroll">
                  {liveRemainingNodesToAdd.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleAddAndSwitchTopicLive(n.id)}
                      className="rounded-full border border-line bg-panel px-2.5 py-1 text-[11px] text-slate-200 hover:border-secondary/60 hover:text-secondary transition-colors"
                    >
                      {n.nome}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {timer.status === TIMER_STATUS.FOCUS ? (
              <button type="button" onClick={timer.pause} className={BTN_GHOST}>
                <Icon name="pause" className="w-4 h-4" />
                Pausa
              </button>
            ) : (
              <button type="button" onClick={timer.resume} className={BTN_SECONDARY}>
                <Icon name="play" className="w-4 h-4" />
                Riprendi
              </button>
            )}
            <button type="button" onClick={handleInterrupt} className={BTN_DANGER}>
              <Icon name="stop" className="w-4 h-4" />
              Interrompi
            </button>
            {!timer.awaitingDebrief && minutiSalvabili > 0 && (
              <button type="button" onClick={handleEndAndSave} className={`${BTN_GHOST} col-span-2`}>
                <Icon name="check" className="w-4 h-4 text-emerald-400" />
                Termina e salva ({minutiSalvabili} min)
              </button>
            )}
            <button type="button" onClick={() => setZenOpen(true)} className={`${BTN_GHOST} col-span-2`}>
              <Icon name="maximize" className="w-4 h-4 text-secondary" />
              Modalità Zen (leggio iPad)
            </button>
          </div>
        </div>
      )}

      {/* V41 — la pausa si può sospendere e anche saltare: tornare a
          studiare prima non costa niente (nessun Blood Pact su una pausa). */}
      {(timer.status === TIMER_STATUS.BREAK || (timer.status === TIMER_STATUS.PAUSED && timer.blockMode === 'BREAK')) && (
        <div className="w-full mt-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            {timer.status === TIMER_STATUS.BREAK ? (
              <button type="button" onClick={timer.pause} className={BTN_GHOST}>
                <Icon name="pause" className="w-4 h-4" />
                Sospendi
              </button>
            ) : (
              <button type="button" onClick={timer.resume} className={BTN_SECONDARY}>
                <Icon name="play" className="w-4 h-4" />
                Riprendi
              </button>
            )}
            <button type="button" onClick={timer.interruptFocus} className={BTN_GHOST}>
              <Icon name="arrowRight" className="w-4 h-4" />
              Salta la pausa
            </button>
          </div>
          {timer.status === TIMER_STATUS.BREAK && <p className="text-xs text-slate-500 text-center">La pausa termina da sola, con un rintocco.</p>}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={oggiLabel.charAt(0).toUpperCase() + oggiLabel.slice(1)}
        icon="calendar"
        title="Stark-Web Terminal"
        subtitle="Il centro di comando della giornata: cosa studiare adesso, per quanto, e come sta andando."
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
        onSyncNow={() => gcalSync?.syncNow({ silent: false })}
        canSync={storageMode === 'cloud'}
      />

      {/* V42 — appelli passati: l'esito in un gesto. */}
      <AppelloEsitoCard voci={derived.appelliDaChiudere} todayKey={todayKey} onEsito={handleEsitoAppello} />

      {/* V46 — Autopilot Anti-Burnout, Exam Sprint Shield & Promemoria d'esame */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={derived.recoveryDayActive}
            onClick={toggleRecoveryDay}
            className={`ds-btn ds-btn-sm ${derived.recoveryDayActive ? 'ds-btn-secondary' : 'ds-btn-ghost'}`}
            title="Riduce la capacità di oggi al 35% senza farti sentire in ritardo"
          >
            <Icon name="heart" className={`w-3.5 h-3.5 ${derived.recoveryDayActive ? 'text-secondary' : 'text-slate-400'}`} />
            {derived.recoveryDayActive ? 'Giornata No attiva (35%)' : 'Giornata No / Ricalibra'}
          </button>

          {sprintShieldDays !== null && derived.nextExam && (
            <button
              type="button"
              onClick={() => goTo(ROUTES.QUADRANT_HUB)}
              className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/15 transition-colors"
            >
              <Icon name="shield" className="w-3.5 h-3.5 shrink-0" />
              <span className="font-semibold">
                Exam Sprint Shield · {derived.nextExam.nome} ({sprintShieldDays === 0 ? 'OGGI' : sprintShieldDays === 1 ? 'domani' : `−${sprintShieldDays}g`})
              </span>
            </button>
          )}

          {pinnedRemindersToday.length > 0 && (
            <button
              type="button"
              aria-expanded={remindersBarOpen}
              onClick={() => setRemindersBarOpen((v) => !v)}
              className="ds-btn ds-btn-ghost ds-btn-sm ml-auto"
            >
              <Icon name="pin" className="w-3.5 h-3.5 text-accent" />
              Da ricordare oggi ({pinnedRemindersToday.length})
              <Icon name="chevronDown" className={`w-3.5 h-3.5 transition-transform ${remindersBarOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>

        {remindersBarOpen && pinnedRemindersToday.length > 0 && (
          <div className="ds-well p-3.5 space-y-2">
            <p className="ds-eyebrow text-accent flex items-center gap-1.5">
              <Icon name="pin" className="w-3.5 h-3.5" />
              Promemoria fissati · {pinnedRemindersToday[0].materiaNome}
            </p>
            <ul className="space-y-1.5 text-xs text-slate-200">
              {pinnedRemindersToday.map((rem) => (
                <li key={rem.id} className="flex items-start gap-2">
                  <span className="text-accent font-bold">·</span>
                  <span>
                    <strong className="text-slate-100">{rem.sfidaNome}:</strong> {rem.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6 min-w-0">
          {idle && lateNightGuard.active && !lateNightDismissed && (
            <div
              className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                lateNightGuard.severity === 'hard'
                  ? 'border-primary/50 bg-primary/10'
                  : 'border-accent/40 bg-accent/10'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <p className={`text-xs font-semibold flex items-center gap-1.5 ${lateNightGuard.severity === 'hard' ? 'text-primary' : 'text-accent'}`}>
                  <Icon name="moon" className="w-3.5 h-3.5 shrink-0" />
                  {lateNightGuard.title}
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">{lateNightGuard.message}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button type="button" onClick={() => setCloseDayOpen(true)} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                  Chiudi la giornata
                </button>
                <button type="button" onClick={() => setLateNightDismissed(true)} className={`${BTN_GHOST} ${BTN_SM}`}>
                  Continua comunque
                </button>
              </div>
            </div>
          )}

          {idle && sequenza.practiceNudge && (
            <div className="rounded-xl border border-secondary/35 bg-secondary/[0.07] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-semibold text-secondary flex items-center gap-1.5">
                  <Icon name="target" className="w-3.5 h-3.5 shrink-0" />
                  Richiamo Esercizi · {sequenza.practiceNudge.materiaNome}
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">{sequenza.practiceNudge.message}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nudge = sequenza.practiceNudge;
                  setSelectedMateriaId(nudge.materiaId);
                  setSelectedSfidaId(nudge.sfidaId || '');
                  setManualWorkModeOverride(WORK_MODE.ESERCIZI);
                  setDetailsOpen(true);
                  pushToast(`Pronto per 30m di esercizi su ${nudge.materiaNome}.`, 'info');
                }}
                className={`${BTN_SECONDARY} ${BTN_SM} shrink-0`}
              >
                <Icon name="play" className="w-3 h-3" />
                Avvia 30m Esercizi
              </button>
            </div>
          )}

          {idle ? (
            <NowCard
              seq={sequenza}
              minutes={effectiveFocusMinutes}
              plan={derived.planToday}
              onStart={handleStartNow}
              onStartShort={handleStartShort}
              onOpenDetails={() => setDetailsOpen((v) => !v)}
              detailsOpen={detailsOpen}
              staminaCost={nowStaminaCost}
              onCloseDay={() => setCloseDayOpen(true)}
              dayClosed={derived.dayClosedToday}
              anticipo={anticipo}
              onAnticipa={handleAnticipa}
            />
          ) : (
            <SessionCard
              timer={timer}
              TIMER_STATUS={TIMER_STATUS}
              activeMateria={activeMateria}
              activeSfida={activeSfida}
              modoConsigliato={modoConsigliato}
              minutiSalvabili={minutiSalvabili}
              onOpenDetails={() => setDetailsOpen((v) => !v)}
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
              {/* V35.0 — Daily Brain: briefing generato da K.A.R.E.N. quando
                  c'è, altrimenti la citazione a rotazione. */}
              <div className={`${CARD} flex items-start gap-3.5`}>
                <span className="ds-icon-tile text-secondary">
                  <Icon name="radar" className="w-[18px] h-[18px]" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                    <p className="ds-eyebrow">{karenBriefingToday ? 'K.A.R.E.N. · Daily Briefing' : 'Daily Briefing'}</p>
                    {karenBriefingToday && karen.briefingFallback && (
                      <span className={BADGE.amber} title="Karen non era raggiungibile: direttive calcolate dall’app. Rigenera dalla Suit Telemetry.">
                        Piano di ripiego
                      </span>
                    )}
                    {karenDirectivesToday?.study_window?.label && (
                      <span className={BADGE.blue}>
                        <Icon name="clock" className="w-3 h-3" />
                        Picco cognitivo: {karenDirectivesToday.study_window.label}
                      </span>
                    )}
                  </div>
                  {karenBriefingToday ? (
                    <>
                      <p className="text-[15px] text-slate-200 leading-relaxed">“{karenBriefingToday.briefing_text}”</p>
                      {karenBriefingToday.tactical_advice && (
                        <p className="text-sm text-secondary mt-2 leading-relaxed">{karenBriefingToday.tactical_advice}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-[15px] text-slate-300 leading-relaxed italic">“{staticBriefing}”</p>
                  )}
                </div>
              </div>

              {karenDirectivesToday?.mission_control?.load_adjustment_pct < 0 && (
                <div className="rounded-xl border border-accent/30 bg-accent/[0.06] px-4 py-3 flex items-start gap-3">
                  <Icon name="bolt" className="w-4 h-4 text-accent mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-accent">
                      Karen consiglia {karenDirectivesToday.mission_control.load_adjustment_pct}% di carico oggi
                    </p>
                    {karenDirectivesToday.mission_control.rationale && (
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{karenDirectivesToday.mission_control.rationale}</p>
                    )}
                  </div>
                </div>
              )}

              {/* V35.3/V35.4 — Piano Argomenti del Giorno, riconciliato live
                  con l'albero (src/utils/studyFocusLive.js). */}
              {karenDirectivesToday?.study_focus && (liveStudyFocus.primary || liveStudyFocus.exhausted) && (
                <div className={`${CARD} flex items-start gap-3.5`}>
                  <span className="ds-icon-tile text-secondary">
                    <Icon name="target" className="w-[18px] h-[18px]" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                      <p className="ds-eyebrow">Piano argomenti di oggi</p>
                      <button
                        type="button"
                        onClick={handleRefreshStudyPlan}
                        disabled={karen.scanning}
                        className="ds-btn ds-btn-quiet ds-btn-sm !px-2"
                        title="Chiede a K.A.R.E.N. una nuova valutazione completa del piano di oggi"
                      >
                        <Icon name="refresh" className={`w-3.5 h-3.5 ${karen.scanning ? 'animate-spin' : ''}`} />
                        {karen.scanning ? 'Aggiornamento…' : 'Aggiorna piano'}
                      </button>
                    </div>
                    {planRefreshFeedback === 'success' && <p className="text-xs text-emerald-300 mb-1.5">Piano rivalutato da K.A.R.E.N.</p>}
                    {planRefreshFeedback === 'fallback' && (
                      <p className="text-xs text-accent mb-1.5">{planRefreshMessage || 'K.A.R.E.N. non ha risposto: piano di ripiego sulle materie di oggi. Riprova fra qualche minuto.'}</p>
                    )}
                    {planRefreshFeedback === 'error' && (
                      <p className="text-xs text-primary mb-1.5">{karen.error || 'Rigenerazione non riuscita — riprova.'}</p>
                    )}
                    {liveStudyFocus.primary ? (
                      <>
                        {liveStudyFocus.promoted && (
                          <p className="text-xs text-accent mb-1 flex items-center gap-1">
                            <Icon name="bolt" className="w-3 h-3" />
                            Argomento precedente completato: promossa la prossima opzione
                          </p>
                        )}
                        <p className="text-sm font-semibold text-white">
                          {liveStudyFocus.primary.argomento}
                          <span className="text-slate-500 font-normal"> — {liveStudyFocus.primary.materia}</span>
                        </p>
                        {liveStudyFocus.primary.rationale && (
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">{liveStudyFocus.primary.rationale}</p>
                        )}
                        {liveStudyFocus.primary.metodo && (
                          <p className="text-sm text-secondary mt-2 leading-relaxed">{liveStudyFocus.primary.metodo}</p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-slate-300 leading-relaxed">
                        Piano di oggi completato: nessun altro argomento o ripasso in sospeso fra quelli proposti. “Aggiorna piano” per una nuova valutazione.
                      </p>
                    )}
                    {liveStudyFocus.otherOpenOptions.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-line space-y-1.5">
                        <p className="ds-eyebrow">Altre opzioni</p>
                        {liveStudyFocus.otherOpenOptions.map((o, i) => (
                          <p key={o.sfidaId || `${o.materiaId || 'opt'}-${i}`} className="text-xs text-slate-400 leading-relaxed">
                            <span className="text-slate-200 font-medium">{o.argomento}</span> · {o.materia}
                          </p>
                        ))}
                      </div>
                    )}
                    {liveStudyFocus.ripassiDaNonSaltare.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-line space-y-1.5">
                        <p className="ds-eyebrow">Ripassi da non saltare</p>
                        {liveStudyFocus.ripassiDaNonSaltare.map((r, idx) => (
                          <p key={`${r.sfidaId || r.materia}-${r.argomento}-${idx}`} className="text-xs text-slate-400 leading-relaxed">
                            <span className="text-slate-200 font-medium">{r.argomento}</span> ({r.materia}): {r.nota}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* V42 — il piano di oggi, materia per materia (fatto / previsto,
                  minimo e anticipo, ripassi, lezioni, le altre materie). */}
              <TodayPanel
                plan={derived.planToday}
                quotas={derived.karenQuotas}
                calibration={derived.calibration}
                monotask={derived.karenMonotaskActive}
                onCloseDay={() => setCloseDayOpen(true)}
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
              <button type="button" onClick={() => setCloseDayOpen(true)} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <Icon name="moon" className="w-3.5 h-3.5" />
                Chiudi la giornata
              </button>
            </div>
          )}

          {/* Daily Patrol — sempre in vista: la gamification resta in primo piano. */}
          <div className={CARD}>
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <div className="flex items-center gap-3">
                <span className="ds-icon-tile text-secondary">
                  <Icon name="flag" className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <p className="ds-eyebrow">Daily Patrol</p>
                  <h2 className="ds-h2">Missioni di oggi</h2>
                </div>
              </div>
              <span className="flex items-center gap-2">
                <span className={questsDone === dailyQuests.length && questsDone > 0 ? BADGE.green : BADGE.slate}>
                  {questsDone}/{dailyQuests.length} completate
                </span>
                {state.profile.dailyPatrolsCompleted > 0 && (
                  <span className="hidden sm:inline text-xs text-slate-500 ds-num">{formatInt(state.profile.dailyPatrolsCompleted)} a vita</span>
                )}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {dailyQuests.map((q) => {
                const diffMeta = QUEST_DIFFICULTY_META[q.difficulty] || QUEST_DIFFICULTY_META.EASY;
                const pct = Math.min(100, Math.round((q.currentProgress / Math.max(1, q.targetAmount)) * 100));
                const celebrating = celebratingIds.has(q.id);
                return (
                  <div
                    key={q.id}
                    className={`relative rounded-xl border p-3.5 flex flex-col gap-3 ${
                      q.isCompleted ? 'border-emerald-400/30 bg-emerald-400/[0.05]' : 'border-line bg-surface'
                    } ${celebrating ? 'af-quest-pop' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${q.isCompleted ? 'border-emerald-400/40 text-emerald-300' : `${diffMeta.border} ${diffMeta.color}`}`}>
                        <Icon name={q.isCompleted ? 'check' : q.icon} className="w-4 h-4" />
                      </span>
                      <span className={q.isCompleted ? BADGE.green : BADGE.amber}>+{q.xpReward} XP</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 leading-snug">{q.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{q.description}</p>
                    </div>
                    <div className="mt-auto">
                      <div className="ds-progress relative">
                        <span
                          className={`${q.isCompleted ? 'bg-emerald-400 af-quest-bar-complete relative' : diffMeta.solid || 'bg-secondary'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5 ds-num">
                        <span className={diffMeta.color}>{diffMeta.label}</span>
                        <span>
                          {Math.min(q.currentProgress, q.targetAmount)}/{q.targetAmount}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <DoomsdayClock nextExam={derived.nextExam} trajectory={derived.trajectory} />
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

          {/* V42 — serie di studio con i riposi, e la carica del simbionte. */}
          <StreakCard
            streak={derived.streak}
            profile={state.profile}
            todayKey={todayKey}
            carnageActive={derived.isMaxCarnageActive}
            onActivateCarnage={actions.activateMaxCarnage}
          />

          <WebSlingChest />

          <div className={CARD}>
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-3">
                <span className="ds-icon-tile text-secondary">
                  <Icon name="bolt" className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <p className="ds-eyebrow">Ricarica Stamina</p>
                  <h2 className="ds-h2">Daily Protocols</h2>
                </div>
              </div>
              <button type="button" onClick={() => setQuestModalOpen(true)} className="ds-icon-btn" aria-label="Aggiungi Daily Protocol" title="Aggiungi un protocollo">
                <Icon name="plus" className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2">
              {(Array.isArray(state.quickQuests) ? state.quickQuests : []).map((q) => {
                const usedToday = (Array.isArray(state.profile.dailyProtocolsCompletedToday) ? state.profile.dailyProtocolsCompletedToday : []).includes(q.id);
                return (
                  <div key={q.id} className="group flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickQuest(q.id, usedToday)}
                      disabled={usedToday}
                      aria-disabled={usedToday}
                      className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm hover:border-secondary/40 hover:bg-panel-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-line disabled:hover:bg-surface"
                    >
                      <span className="flex items-center gap-2.5 min-w-0 flex-1 basis-[150px]">
                        <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${usedToday ? 'border-emerald-400 bg-emerald-400/20 text-emerald-300' : 'border-slate-600'}`}>
                          {usedToday && <Icon name="check" className="w-3 h-3" strokeWidth={2.4} />}
                        </span>
                        <span className={`text-left min-w-0 leading-snug ${usedToday ? 'text-slate-400 line-through decoration-slate-600' : 'text-slate-200'}`}>{q.nome}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0 text-xs font-semibold ds-num">
                        <span className="text-secondary">+{q.staminaReward} Stamina</span>
                        {q.xpReward > 0 && <span className="text-accent">+{q.xpReward} XP</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteQuestTarget(q)}
                      className="ds-icon-btn opacity-60 group-hover:opacity-100 hover:!text-primary"
                      aria-label={`Elimina protocollo ${q.nome}`}
                    >
                      <Icon name="trash" className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmInterruptOpen}
        onClose={() => setConfirmInterruptOpen(false)}
        onConfirm={confirmInterrupt}
        title="Blood Pact"
        message={`Interrompere ora la sessione di Focus costa ${derived.effectiveBloodPactPenalty} XP${
          minutiSalvabili > 0 ? ` e butta via ${minutiSalvabili} minuti già fatti — per tenerli usa "Termina e salva"` : ''
        }. Confermi il sacrificio?`}
        confirmLabel="Sacrifica XP"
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

      <ManualSessionModal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        defaultMateriaId={selectedMateriaId}
        defaultSfidaId={selectedSfidaId}
        defaultWorkMode={effectiveWorkMode}
      />

      <IntelligenceBridgeModal open={bridgeModalOpen} onClose={() => setBridgeModalOpen(false)} />

      <FocusZenOverlay
        open={zenOpen && (timer.status === TIMER_STATUS.FOCUS || focusInPausa)}
        onClose={() => setZenOpen(false)}
        remainingSeconds={timer.remainingSeconds}
        totalSeconds={timer.totalSeconds}
        isPaused={focusInPausa}
        isOverdrive={timer.isOverdriveActive}
        materia={activeMateria}
        sfida={activeSfida}
        minutiSalvabili={minutiSalvabili}
        onPause={timer.pause}
        onResume={timer.resume}
        onFinishAndSave={() => {
          setZenOpen(false);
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

      <Modal open={questModalOpen} onClose={() => setQuestModalOpen(false)} title="Nuovo Daily Protocol">
        <div className="space-y-4">
          <div>
            <label className={LABEL} htmlFor="af-quest-nome">
              Nome attività
            </label>
            <input
              id="af-quest-nome"
              type="text"
              value={questNome}
              onChange={(e) => setQuestNome(e.target.value)}
              className={INPUT}
              placeholder="Es. Doccia fredda"
              maxLength={60}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL} htmlFor="af-quest-stamina">
                Ricarica Stamina
              </label>
              <input
                id="af-quest-stamina"
                type="number"
                min={1}
                max={PROTOCOL_MAX_STAMINA}
                value={questReward}
                onChange={(e) => setQuestReward(e.target.value)}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="af-quest-xp">
                Bonus XP (facoltativo)
              </label>
              <input
                id="af-quest-xp"
                type="number"
                min={0}
                max={PROTOCOL_MAX_XP}
                value={questXpReward}
                onChange={(e) => setQuestXpReward(e.target.value)}
                className={INPUT}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Stamina da 1 a {PROTOCOL_MAX_STAMINA}, bonus XP da 0 a {PROTOCOL_MAX_XP}. Ogni protocollo vale una volta al giorno; in tutto, i protocolli ricaricano al
            massimo {PROTOCOL_STAMINA_DAY_CAP} Stamina e {PROTOCOL_XP_DAY_CAP} XP al giorno: gli XP veri arrivano dallo studio.
          </p>
          <button
            type="button"
            disabled={!questNome.trim()}
            onClick={() => {
              // V41 — valori sempre validi: prima un campo svuotato arrivava
              // al reducer come NaN e rendeva la Stamina "NaN%" per sempre.
              const stamina = Math.min(PROTOCOL_MAX_STAMINA, Math.max(1, Math.round(Number(questReward) || 0)));
              const xp = Math.min(PROTOCOL_MAX_XP, Math.max(0, Math.round(Number(questXpReward) || 0)));
              actions.addQuickQuest(questNome.trim(), stamina, xp);
              setQuestNome('');
              setQuestReward(20);
              setQuestXpReward(0);
              setQuestModalOpen(false);
            }}
            className={`w-full ${BTN_SECONDARY}`}
          >
            <Icon name="plus" className="w-4 h-4" />
            Aggiungi protocollo
          </button>
        </div>
      </Modal>
    </div>
  );
}
