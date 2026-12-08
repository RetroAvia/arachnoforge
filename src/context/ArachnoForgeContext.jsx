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
import { hydrateState, createDefaultState } from '../data/defaultSchema.js';
import { supabase, USER_DATA_TABLE } from '../utils/supabaseClient.js';
import { useAuthContext } from './AuthContext.jsx';
import BootScreen from '../components/BootScreen.jsx';
import CloudConflictDialog from '../components/CloudConflictDialog.jsx';
// V37.0 — la macchina a stati vive in src/state/reducer.js: qui resta
// solo il Provider (effetti, sincronizzazione, azioni). Vedi il commento
// in testa a quel file per il motivo dell'estrazione.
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
import { sandboxStorageKey, guestStorageKey, loadLocalState, saveLocalState } from '../utils/adminOverride.js';
import { saveCloudCheckpoint, loadCloudCheckpoint, clearCloudCheckpoint } from '../utils/cloudCheckpoint.js';
import { saveCloudMirror, loadCloudMirror } from '../utils/cloudMirror.js';
import { maybeDailySnapshot } from '../utils/localBackups.js';
import { createSessionId, getDeviceId, classifyRemoteWrite } from '../utils/syncIdentity.js';
import { useKarenBrain } from './KarenBrainContext.jsx';
import { useArachnoDerived } from './useArachnoDerived.js';
import { useArachnoActions } from './useArachnoActions.js';
import { useGoogleCalendarSync } from '../hooks/useGoogleCalendarSync.js';

const ArachnoForgeContext = createContext(null);

const TimerContext = createContext(null);

export function useFocusTimerContext() {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useFocusTimerContext deve essere usato dentro <ArachnoForgeProvider>.');
  return ctx;
}


/** V39 — nessuna richiesta di salvataggio può bloccare la coda per
 * sempre (rete mobile appesa, tunnel, captive portal): oltre il limite
 * la scrittura conta come fallita e la coda riparte. */
const SAVE_TIMEOUT_MS = 20000;
/** V41 — tetto di attesa della lettura iniziale del profilo. */
const BOOT_TIMEOUT_MS = 15000;
function withTimeout(promise, ms = SAVE_TIMEOUT_MS) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timeout della sincronizzazione')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function ArachnoForgeProvider({ children }) {
  // V26.0 — "The Nexus Gate" (Pillar 3: Cloud State Sync). ArachnoForgeProvider
  // viene montato SOLO quando esiste una sessione valida (vedi App.jsx),
  // quindi `user` qui è garantito non-nullo. Lo stato in memoria parte
  // sempre dallo schema di default (sincrono, come richiesto da useReducer):
  // il caricamento reale arriva subito dopo, in modo asincrono, dal boot
  // effect qui sotto, che sostituisce lo stato con HYDRATE non appena la
  // query Supabase risolve.
  const { user, signOut: authSignOut, isGuest } = useAuthContext();
  // V35.0 — K.A.R.E.N. Daily Brain: unica dipendenza da KarenBrainContext,
  // montato come antenato in App.jsx. Lettura sola andata (nessuna
  // scrittura verso le tabelle biometriche da qui) — usata solo per
  // calcolare gli "effective" minuti del Focus Timer Adattivo più sotto.
  const karenBrain = useKarenBrain();
  const [state, dispatch] = useReducer(reducer, undefined, createDefaultState);
  // V41 — ogni sostituzione INTERA dello stato (boot, aggiornamento da un
  // altro dispositivo, conflitto, import, reset) passa da qui. Ricordare
  // l'oggetto esatto permette agli effetti "a fronte di salita" (nuovo
  // rango, Symbiote sbloccata, missioni completate, Spider-Sense Surge,
  // Maximum Carnage) di riconoscere il render dell'idratazione e di
  // riallinearsi SENZA festeggiare: prima, a ogni avvio, ripartivano dallo
  // stato di default e al caricamento dei dati veri suonavano e
  // mostravano notifiche per traguardi raggiunti giorni prima.
  // Un contatore ("epoca") cresce a ogni idratazione; ogni effetto ricorda
  // l'ultima epoca vista e, se è cambiata, si riallinea invece di
  // reagire. Funziona anche quando React raggruppa l'idratazione con altre
  // azioni nello stesso render (per esempio la rigenerazione delle
  // missioni del giorno all'avvio).
  const [hydrationEpoch, setHydrationEpoch] = useState(0);
  const hydrate = useCallback((payload) => {
    setHydrationEpoch((e) => e + 1);
    dispatch({ type: 'HYDRATE', payload });
  }, []);
  const [sensoryZero, setSensoryZero] = useState(false);
  const [toasts, setToasts] = useState([]);

  // V28.1 — Pillar 2 (Secure Admin Override): terzo backend di
  // persistenza, attivabile SOLO per utenti reali (mai in Modalità
  // Ospite, che è già interamente locale). `storageMode` è la singola
  // fonte di verità letta da boot fetch + autosave qui sotto — mai due
  // rami di codice che decidono la destinazione di lettura/scrittura in
  // modo indipendente e potenzialmente disallineato.
  const [sandboxActive, setSandboxActive] = useState(false);
  const storageMode = isGuest ? 'guest' : sandboxActive ? 'sandbox' : 'cloud';
  // Snapshot dello stato Cloud reale, congelato nell'istante esatto in cui
  // si entra in Sandbox — permette un ritorno ISTANTANEO al profilo
  // standard (nessun secondo round-trip di rete) e, se la Sandbox non ha
  // ancora un proprio salvataggio locale, serve anche da punto di partenza
  // realistico ("una copia da cui sperimentare", mai uno stato vuoto).
  const cloudSnapshotRef = useRef(null);

  // Cloud Sync status — micro-HUD (Pillar 4): 'loading' (boot iniziale,
  // blocca il render dei children), 'syncing' (upsert in corso),
  // 'synced' (tutto scritto), 'error' (fetch o upsert falliti).
  const [syncStatus, setSyncStatus] = useState('loading');
  const cloudReadyRef = useRef(false);
  const skipNextSaveRef = useRef(true);
  const saveTimeoutRef = useRef(null);
  // V37.0 — true quando il boot ha ripescato del lavoro non confermato da
  // un checkpoint locale: serve sia a forzarne il ri-salvataggio sia ad
  // avvisare il Cadetto una sola volta (vedi l'effetto più in basso).
  const recoveredCheckpointRef = useRef(false);
  // V39.0 — Identità di sincronizzazione (vedi utils/syncIdentity.js):
  // chi sta scrivendo (questa scheda) e da dove (questo browser), più le
  // ultime versioni che sappiamo essere "nostre". Servono a distinguere un
  // conflitto vero (un altro dispositivo ha salvato) da un falso allarme
  // (una nostra scrittura precedente, un doppio salvataggio).
  const sessionIdRef = useRef(null);
  if (!sessionIdRef.current) sessionIdRef.current = createSessionId();
  const deviceIdRef = useRef(null);
  if (!deviceIdRef.current) deviceIdRef.current = getDeviceId();
  /** Oggetto di stato confermato dal backend per ultimo (identità, non contenuto). */
  const lastPersistedRef = useRef(null);
  /** Ultimo `app_state` grezzo scritto da questa scheda. */
  const lastSentRef = useRef(null);
  /** `app_state` grezzo letto dal backend al boot / all'ultimo aggiornamento. */
  const baseRemoteStateRef = useRef(null);
  /** Sessione che aveva scritto il checkpoint recuperato al boot (pagina ricaricata). */
  const recoveredWriterRef = useRef(null);
  /** Modalità di salvataggio corrente, leggibile da un job già in coda. */
  const storageModeRef = useRef(storageMode);
  storageModeRef.current = storageMode;

  // V41 — `options` facoltativo: `{ action: { label, onClick }, duration }`
  // (es. "Annulla" dopo un'eliminazione). Un messaggio identico già a
  // schermo non viene ripetuto: due eventi gemelli ravvicinati non
  // impilano due card uguali. Mai però un toast con un'azione: ogni
  // "Annulla" annulla la SUA operazione, e scartarlo la renderebbe
  // irrecuperabile.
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

  // Motore Audio Procedurale (Web Audio API, nessun asset esterno). Muto
  // forzatamente quando Sensory Zero è attivo, oltre al toggle manuale in
  // Core Config — coerente con la richiesta "isolamento sensoriale totale".
  const audio = useAudioEngine({ enabled: state.settings.soundEffects !== false && !sensoryZero });

  // Web-Click app-wide: un solo listener delegato a livello di documento,
  // invece di instrumentare manualmente ogni singolo pulsante di ogni
  // pagina. Suono deliberatamente cortissimo/discreto (~90ms, gain basso).
  useEffect(() => {
    const handleClick = (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      audio.playWebClick();
    };
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [audio]);

  // Sensory Web Audio Engine — Hover Blip: un solo listener delegato per
  // TUTTA l'app (stesso pattern del Web-Click) invece di instrumentare
  // manualmente ogni bottone. Riconosce i "bottoni principali" dalla loro
  // firma di classi Design System (font-bold + uppercase, esclusiva di
  // BTN_PRIMARY/SECONDARY/SUCCESS/AMBER — mai BTN_GHOST, deliberatamente
  // silenzioso per le azioni terziarie). `lastHoveredRef` evita di
  // ri-suonare più volte durante lo stesso hover continuo (solo un
  // pointerover per elemento, mai un blip per micro-movimento del mouse).
  const lastHoveredRef = useRef(null);
  useEffect(() => {
    // V41 — i bottoni principali si riconoscono dalla loro ricetta del
    // design system (classi `ds-btn-*` "piene"), non più da maiuscolo +
    // grassetto: il nuovo stile non usa più il maiuscolo spaziato.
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

  // "Il Cervello" del Tactical Timer, isolato in un custom hook dedicato
  // (Fase 2 — Custom Hooks & State Split). Comunica col reducer solo via
  // `dispatch`, che useReducer garantisce stabile fra i render.
  // V35.0 — Focus Timer Adattivo: quando `settings.karenAdaptiveTimer` è
  // attivo (default true, disattivabile in Karen OS Settings — mai un
  // override silenzioso e non disattivabile) e il Daily Brain di oggi ha
  // prodotto una direttiva `focus_timer`, i minuti effettivi di
  // Focus/Pausa Breve vengono presi da lì invece che dalle impostazioni
  // manuali. La Pausa Lunga resta SEMPRE una scelta manuale dell'utente
  // (mai automatizzata: è un blocco deliberato, non un ciclo ricorrente).
  // Fallback totale alle impostazioni manuali se karen-oracle non ha
  // ancora girato oggi (`directives` null) — mai un valore assente.
  const karenFocusDirective =
    state.settings.karenAdaptiveTimer !== false && karenBrain.directives && karenBrain.directives.focus_timer
      ? karenBrain.directives.focus_timer
      : null;
  const effectiveFocusTime =
    karenFocusDirective && Number.isFinite(karenFocusDirective.focus_minutes) && karenFocusDirective.focus_minutes > 0
      ? karenFocusDirective.focus_minutes
      : state.settings.focusTime;
  const effectiveShortBreakTime =
    karenFocusDirective && Number.isFinite(karenFocusDirective.break_minutes) && karenFocusDirective.break_minutes > 0
      ? karenFocusDirective.break_minutes
      : state.settings.shortBreakTime;

  // V42 — la chiusura di una sessione porta con sé il contesto del piano
  // che l'utente vedeva (bersaglio di oggi, capacità, lezioni in coda):
  // missioni e Stamina usano gli stessi numeri della UI, senza che il
  // reducer debba ricalcolarli (e magari diversamente).
  const timerCtxRef = useRef({ primaryTargetMateriaId: undefined, capacityHours: 4.5, readinessScore: null, lessonMateriaIds: [] });
  const timerDispatch = useCallback((action) => {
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
  }, []);
  const bloodPactPenaltyNow = computeBloodPactPenalty(computeSkillEffects(state.profile.unlockedSkills).bloodPactReduction);

  const timer = useFocusTimer({
    focusTime: effectiveFocusTime,
    shortBreakTime: effectiveShortBreakTime,
    longBreakTime: state.settings.longBreakTime,
    dispatch: timerDispatch,
    bloodPactPenalty: bloodPactPenaltyNow,
    audio,
    pushToast,
    userId: user.id,
    // V36.0 — notifiche di sistema e Wake Lock, governati da Karen OS
    // Settings. Entrambi best effort dentro l'hook: un permesso negato o
    // un browser senza le API non cambia nulla del resto del timer.
    notificationsEnabled: state.settings.systemNotifications === true,
    keepScreenAwake: state.settings.keepScreenAwake !== false,
    // V40.3 — il rintocco ogni 30 minuti di Focus accumulato.
    focusReminderEnabled: state.settings.focusReminder !== false,
    // V41 — il recupero di una sessione orfana aspetta i dati veri: prima
    // veniva applicato allo stato di DEFAULT del primo render e poi
    // cancellato dall'idratazione, perdendo i minuti che annunciava.
    ready: syncStatus !== 'loading' && cloudReadyRef.current
  });

  // V26.0 — Cloud State Sync (Pillar 3): boot fetch. Un'unica query alla
  // riga `user_data` dell'utente autenticato — se esiste già uno
  // `app_state`, sostituisce l'intero stato in memoria (K.A.R.E.N. Boot
  // Sequence: gli effetti già presenti più sotto — reset Stamina alle
  // 03:00, rigenerazione Daily Patrols — si auto-correggono da soli non
  // appena HYDRATE porta uno stato con timestamp "vecchi" rispetto ad
  // ORA, senza bisogno di logica di boot duplicata qui). Se la riga non
  // esiste ancora (nuovo utente), lo stato di default viene sia caricato
  // in memoria sia scritto immediatamente su Supabase con un INSERT, cosi'
  // che il prossimo autosave possa contare su una riga già presente
  // (upsert successivi diventano puri UPDATE).
  // V41 — un avvio non riuscito non mostra più un profilo vuoto come se
  // fosse vero: resta sulla schermata di avvio con "Riprova" e, se su
  // questo dispositivo c'è una copia dei tuoi dati (utils/cloudMirror.js o
  // un checkpoint non ancora salvato), con "Continua offline".
  const [bootError, setBootError] = useState(null);
  const [bootAttempt, setBootAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setSyncStatus('loading');
    setBootError(null);
    cloudReadyRef.current = false;
    recoveredCheckpointRef.current = false;
    (async () => {
      try {
        // V37.0 — Recupero del lavoro non confermato. Un checkpoint
        // locale esiste solo se l'ultima modifica NON ha mai raggiunto il
        // backend (chiusura improvvisa, crash, PWA uccisa in background,
        // rete caduta durante l'upsert). In quel caso è più recente della
        // riga remota per costruzione, quindi vince — e viene subito
        // ri-salvato dal normale ciclo di autosave.
        const pendingCheckpoint = loadCloudCheckpoint(user.id, storageMode);

        if (storageMode === 'cloud') {
          // V37.0 — si legge anche `updated_at`: è il token di versione
          // che rende condizionale ogni scrittura successiva. Se la
          // migrazione non è ancora stata eseguita Postgres risponde
          // 42703 e si ricade sulla vecchia query, senza locking.
          // V41 — con un tetto di tempo: una rete appesa non tiene più
          // l'app ferma sulla schermata di avvio per sempre.
          let { data, error } = await withTimeout(
            supabase.from(USER_DATA_TABLE).select('app_state, updated_at').eq('user_id', user.id).maybeSingle(),
            BOOT_TIMEOUT_MS
          );
          if (error && error.code === '42703') {
            lockingSupportedRef.current = false;
            ({ data, error } = await withTimeout(
              supabase.from(USER_DATA_TABLE).select('app_state').eq('user_id', user.id).maybeSingle(),
              BOOT_TIMEOUT_MS
            ));
          }
          if (cancelled) return;
          if (error) throw error;
          remoteVersionRef.current = data?.updated_at || null;
          baseRemoteStateRef.current = data?.app_state || null;
          if (data && data.app_state) saveCloudMirror(user.id, data.app_state, data.updated_at || null);

          if (pendingCheckpoint) {
            // V39 — il checkpoint riparte dal token su cui era stato fatto:
            // se nel frattempo un altro dispositivo ha salvato, la prima
            // scrittura fallisce e passa dal controllo dei conflitti
            // invece di cancellarne il lavoro in silenzio. Il contenuto
            // remoto attuale NON è la base di quel lavoro.
            if (pendingCheckpoint.baseVersion && pendingCheckpoint.baseVersion !== remoteVersionRef.current) {
              remoteVersionRef.current = pendingCheckpoint.baseVersion;
              baseRemoteStateRef.current = null;
            }
            recoveredWriterRef.current = pendingCheckpoint.writer || null;
            hydrate(hydrateState(pendingCheckpoint.state));
            recoveredCheckpointRef.current = true;
          } else if (data && data.app_state) {
            const hydrated = hydrateState(data.app_state);
            lastPersistedRef.current = hydrated;
            hydrate(hydrated);
          } else {
            const fresh = createDefaultState();
            const metaUsername = user.user_metadata && typeof user.user_metadata.username === 'string' ? user.user_metadata.username.trim() : '';
            if (metaUsername) fresh.profile.username = metaUsername;
            // V39 — prima la riga, poi l'HYDRATE: con l'HYDRATE durante
            // l'await il suo render trovava cloudReady ancora false, il
            // flag "salta il prossimo salvataggio" restava armato e si
            // mangiava la PRIMA modifica vera del nuovo utente.
            const { data: inserted, error: insertError } = await withTimeout(
              supabase
                .from(USER_DATA_TABLE)
                .insert({ user_id: user.id, app_state: fresh })
                .select(lockingSupportedRef.current ? 'updated_at' : 'user_id')
                .maybeSingle(),
              BOOT_TIMEOUT_MS
            );
            if (insertError) throw insertError;
            if (cancelled) return;
            remoteVersionRef.current = inserted?.updated_at || null;
            lastPersistedRef.current = fresh;
            baseRemoteStateRef.current = fresh;
            hydrate(fresh);
          }
        } else {
          // V28.1 — Pillar 2: backend locale (Guest o Sandbox Admin) — mai
          // una query di rete. La Sandbox, al primo ingresso (nessun
          // salvataggio locale ancora presente), riparte da una COPIA
          // dello stato Cloud reale appena congelato (`cloudSnapshotRef`),
          // cosi' l'admin sperimenta su dati realistici invece che su un
          // profilo vuoto — mai lo stato Cloud reale viene toccato da qui.
          const key = storageMode === 'guest' ? guestStorageKey() : sandboxStorageKey(user.id);
          const saved = loadLocalState(key);
          if (pendingCheckpoint) {
            hydrate(hydrateState(pendingCheckpoint.state));
            recoveredCheckpointRef.current = true;
          } else if (saved) {
            hydrate(hydrateState(saved));
          } else if (storageMode === 'sandbox' && cloudSnapshotRef.current) {
            hydrate(hydrateState(cloudSnapshotRef.current));
          } else {
            const fresh = createDefaultState();
            const metaUsername = user.user_metadata && typeof user.user_metadata.username === 'string' ? user.user_metadata.username.trim() : '';
            if (metaUsername) fresh.profile.username = metaUsername;
            hydrate(fresh);
          }
        }

        if (cancelled) return;
        cloudReadyRef.current = true;
        // V37.0 — un HYDRATE che viene dal backend non è una modifica
        // dell'utente e non va ri-salvato. Un HYDRATE che viene da un
        // checkpoint recuperato invece SÌ: quel lavoro non ha ancora
        // raggiunto il backend, e lasciare `skipNextSave` attivo lo
        // terrebbe ostaggio del prossimo dispatch qualunque esso sia.
        skipNextSaveRef.current = !recoveredCheckpointRef.current;
        setSyncStatus('synced');
      } catch (err) {
        console.error('[ArachnoForge] Boot dello stato fallito — impossibile leggere/creare i dati del profilo.', err);
        if (cancelled) return;
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        const localCopy = storageMode === 'cloud' ? loadCloudCheckpoint(user.id, 'cloud') || loadCloudMirror(user.id) : null;
        setBootError({
          message: offline
            ? 'Il dispositivo è offline. Appena torna la connessione riprova, oppure continua con la copia dei tuoi dati salvata qui.'
            : 'Il server del Nexus non risponde. Riprova tra qualche secondo, oppure continua con la copia dei tuoi dati salvata su questo dispositivo.',
          canOffline: !!localCopy,
          savedAt: localCopy?.savedAt || null
        });
        setSyncStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, storageMode, bootAttempt]);

  // V41 — Riprova automatica dell'avvio al ritorno della rete.
  useEffect(() => {
    if (!bootError) return undefined;
    const onOnline = () => setBootAttempt((n) => n + 1);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [bootError]);

  /** V41 — Avvio offline dalla copia locale (checkpoint o specchio del Cloud). */
  const startOffline = useCallback(() => {
    const cp = loadCloudCheckpoint(user.id, 'cloud');
    const mirror = loadCloudMirror(user.id);
    const source = cp?.state || mirror?.state;
    if (!source) return;
    // Il primo salvataggio al ritorno della rete parte dal token di
    // allora: se un altro dispositivo ha salvato nel frattempo, si passa
    // dal dialogo di conflitto invece di sovrascrivere.
    remoteVersionRef.current = cp?.baseVersion || mirror?.version || null;
    baseRemoteStateRef.current = cp ? null : mirror?.state || null;
    recoveredWriterRef.current = cp?.writer || null;
    const hydrated = hydrateState(source);
    recoveredCheckpointRef.current = !!cp;
    lastPersistedRef.current = cp ? null : hydrated;
    hydrate(hydrated);
    cloudReadyRef.current = true;
    skipNextSaveRef.current = !cp;
    setBootError(null);
    setSyncStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error');
  }, [user.id, hydrate]);

  // V26.0 — Cloud State Sync (Pillar 4): Debounced Auto-Save. Ogni
  // variazione di stato riavvia un timer di 2.5s; solo l'ULTIMA variazione
  // di una raffica sopravvive abbastanza da scatenare l'upsert reale —
  // esattamente come il pattern già in uso per il salvataggio dei
  // Blueprint in Armory.jsx, applicato qui all'intero stato dell'app.
  // `cloudReadyRef` blocca qualunque scrittura finché il boot fetch non è
  // completato (mai un upsert che sovrascrive dati cloud con lo stato
  // ancora "vuoto" di default in attesa dell'HYDRATE).
  // V37.0 — La scrittura reale vive ora in una funzione sola, che sia
  // chiamata dal debounce, da un flush d'uscita o dal logout: un solo
  // punto di verità, mai due percorsi che possono divergere. Legge SEMPRE
  // lo stato corrente da `pendingStateRef`, mai da una closure, così un
  // flush scatenato fuori dal ciclo di render salva davvero l'ultimo
  // stato e non quello del render in cui l'handler è stato registrato.
  const pendingStateRef = useRef(state);

  /**
   * V37.0 — Concorrenza fra dispositivi. `updated_at` (vedi
   * supabase/user_data_v6_optimistic_locking.sql) è il token di versione
   * della riga: si scrive solo se il valore è ancora quello letto al
   * boot. Se non lo è, un altro dispositivo ha scritto nel frattempo e
   * l'update tocca ZERO righe invece di cancellarne il lavoro.
   *
   * `lockingSupportedRef` rende la cosa retro-compatibile: finché la
   * migrazione non è stata eseguita, la colonna non esiste, Postgres
   * risponde 42703 e si ricade sul vecchio upsert incondizionato —
   * esattamente il comportamento V36, mai un'app che smette di salvare
   * perché manca una migrazione.
   */
  const remoteVersionRef = useRef(null);
  const lockingSupportedRef = useRef(true);
  const [cloudConflict, setCloudConflict] = useState(null);
  // Specchio in ref dello stato di conflitto: l'effetto di autosave deve
  // poterlo leggere senza entrare nelle proprie dipendenze.
  const conflictActiveRef = useRef(false);
  const cloudConflictRef = useRef(null);
  useEffect(() => {
    conflictActiveRef.current = !!cloudConflict;
    cloudConflictRef.current = cloudConflict;
  }, [cloudConflict]);

  /** Dopo una scrittura riuscita: se nel frattempo non è arrivato niente
   * di nuovo il checkpoint ha esaurito il suo scopo; altrimenti viene
   * riscritto con il token appena ricevuto (prima veniva cancellato
   * anche quando conteneva una modifica successiva ancora in attesa). */
  const settleCheckpoint = useCallback(
    (snapshot) => {
      // V41 — la versione appena confermata diventa anche la copia locale
      // di riserva per un eventuale avvio offline (utils/cloudMirror.js).
      if (storageMode === 'cloud') saveCloudMirror(user.id, snapshot, remoteVersionRef.current);
      if (pendingStateRef.current === snapshot) {
        clearCloudCheckpoint(user.id, storageMode);
      } else {
        saveCloudCheckpoint(user.id, storageMode, pendingStateRef.current, {
          baseVersion: remoteVersionRef.current,
          writer: sessionIdRef.current
        });
      }
    },
    [storageMode, user.id]
  );

  const persistState = useCallback(async () => {
    const snapshot = pendingStateRef.current;
    if (storageMode === 'cloud') {
      // V39 — firma di sincronizzazione dentro ogni scrittura: permette di
      // riconoscere le NOSTRE versioni quando una scrittura condizionale
      // fallisce (vedi runPersist).
      const payload = {
        ...snapshot,
        _sync: { writer: sessionIdRef.current, device: deviceIdRef.current, at: new Date().toISOString() }
      };
      const useLocking = lockingSupportedRef.current && remoteVersionRef.current;

      if (useLocking) {
        const { data, error } = await supabase
          .from(USER_DATA_TABLE)
          .update({ app_state: payload })
          .eq('user_id', user.id)
          .eq('updated_at', remoteVersionRef.current)
          .select('updated_at')
          .maybeSingle();
        if (error && error.code === '42703') {
          // Migrazione non ancora eseguita: si degrada una volta sola.
          lockingSupportedRef.current = false;
        } else if (error) {
          throw error;
        } else if (!data) {
          // Zero righe toccate a fronte di un user_id valido = la riga è
          // cambiata sotto di noi. Non si sovrascrive nulla.
          return { ok: false, conflict: true };
        } else {
          remoteVersionRef.current = data.updated_at;
          lastSentRef.current = payload;
          lastPersistedRef.current = snapshot;
          settleCheckpoint(snapshot);
          return { ok: true };
        }
      }

      // Primo salvataggio della sessione, oppure locking non disponibile.
      const columns = lockingSupportedRef.current ? 'updated_at' : 'user_id';
      const { data, error } = await supabase
        .from(USER_DATA_TABLE)
        .upsert({ user_id: user.id, app_state: payload }, { onConflict: 'user_id' })
        .select(columns)
        .maybeSingle();
      if (error) {
        if (error.code === '42703') {
          lockingSupportedRef.current = false;
          const { error: plainError } = await supabase
            .from(USER_DATA_TABLE)
            .upsert({ user_id: user.id, app_state: payload }, { onConflict: 'user_id' });
          if (plainError) throw plainError;
        } else {
          throw error;
        }
      } else if (data && data.updated_at) {
        remoteVersionRef.current = data.updated_at;
      }
      lastSentRef.current = payload;
      lastPersistedRef.current = snapshot;
      settleCheckpoint(snapshot);
      return { ok: true };
    }
    // V28.1 — Pillar 2: Guest/Sandbox scrivono SOLO in locale — mai
    // una riga Supabase creata/toccata per queste due modalità.
    const key = storageMode === 'guest' ? guestStorageKey() : sandboxStorageKey(user.id);
    saveLocalState(key, snapshot);
    lastPersistedRef.current = snapshot;
    // Confermato: il checkpoint locale ha esaurito il suo scopo.
    clearCloudCheckpoint(user.id, storageMode);
    return { ok: true };
  }, [storageMode, user.id, settleCheckpoint]);

  const readRemoteRow = useCallback(async () => {
    const { data, error } = await supabase
      .from(USER_DATA_TABLE)
      .select('app_state, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  }, [user.id]);

  /**
   * V39.0 — UNA sola coda di scrittura. Prima tre strade scrivevano sul
   * Cloud in modo indipendente — il debounce dell'autosave, il flush
   * d'uscita (scheda nascosta / chiusa) e il salvataggio immediato
   * dell'editor dei nodi — e potevano partire insieme con lo stesso
   * token di versione: la prima vinceva, la seconda trovava la riga
   * "cambiata da un altro dispositivo" e mostrava il conflitto. Con un
   * solo PC acceso. Il salvataggio dell'editor, in più, scriveva senza
   * condizione e senza aggiornare il token: il successivo autosave
   * falliva SEMPRE. Ora ogni scrittura si mette in fila dietro la
   * precedente e parte con il token che quella ha appena ricevuto.
   *
   * Se una scrittura condizionale fallisce lo stesso, si guarda chi ha
   * scritto: se la versione trovata è nostra (o ha lo stesso contenuto di
   * una versione che conoscevamo) si adotta il nuovo token e si riprova
   * in silenzio. Il dialogo di conflitto resta solo per i conflitti veri.
   */
  const saveChainRef = useRef(Promise.resolve());
  const runPersist = useCallback(
    ({ force = false } = {}) => {
      const queuedMode = storageMode;
      const job = saveChainRef.current
        .catch(() => undefined)
        .then(async () => {
          // Un job accodato prima di un cambio di modalità (ingresso in
          // Sandbox) non deve MAI scrivere lo stato della nuova modalità
          // nel backend della vecchia.
          if (storageModeRef.current !== queuedMode) return { ok: true, skipped: true };
          if (!force && pendingStateRef.current === lastPersistedRef.current) return { ok: true, skipped: true };
          let result = await withTimeout(persistState());
          if (!result || !result.conflict) return result;
          let remote;
          try {
            remote = await withTimeout(readRemoteRow());
          } catch {
            remote = null;
          }
          const kind = remote
            ? classifyRemoteWrite(remote.app_state, {
                sessionId: [sessionIdRef.current, recoveredWriterRef.current],
                deviceId: deviceIdRef.current,
                knownStates: [lastSentRef.current, baseRemoteStateRef.current]
              })
            : 'foreign';
          if (kind === 'own' && remote?.updated_at && storageModeRef.current === queuedMode) {
            remoteVersionRef.current = remote.updated_at;
            result = await withTimeout(persistState());
            if (!result || !result.conflict) return result;
            try {
              remote = await withTimeout(readRemoteRow());
            } catch {
              remote = null;
            }
          }
          return { ok: false, conflict: true, remote, kind };
        });
      saveChainRef.current = job;
      return job;
    },
    [persistState, readRemoteRow, storageMode]
  );

  /** Mostra la versione remota che ha causato il conflitto, così il
   * Cadetto può scegliere consapevolmente quale tenere invece di subire
   * una sovrascrittura decisa dall'app. */
  const enterConflictState = useCallback(
    async (prefetched = null) => {
      setSyncStatus('conflict');
      conflictActiveRef.current = true;
      try {
        const data = prefetched || (await readRemoteRow());
        const sig = data?.app_state?._sync || null;
        setCloudConflict({
          remoteState: data?.app_state || null,
          remoteUpdatedAt: data?.updated_at || null,
          sameDevice: !!(sig && sig.device === deviceIdRef.current),
          remoteSavedAt: sig?.at || data?.updated_at || null
        });
      } catch (err) {
        console.error('[ArachnoForge] Lettura della versione remota fallita.', err);
        setCloudConflict({ remoteState: null, remoteUpdatedAt: null, sameDevice: false, remoteSavedAt: null });
      }
    },
    [readRemoteRow]
  );

  /** V41 — "offline" quando il browser sa di non avere rete, "error" altrimenti. */
  const failureStatus = () => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error');

  /** Salva SUBITO, annullando il debounce in corso. Non lancia mai:
   * ritorna `true`/`false` così il chiamante (il logout, l'editor dei
   * nodi) può decidere. */
  const flushSave = useCallback(async () => {
    if (!cloudReadyRef.current) return true;
    if (conflictActiveRef.current) return false;
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    try {
      const result = await runPersist();
      if (result && result.conflict) {
        await enterConflictState(result.remote);
        return false;
      }
      setSyncStatus('synced');
      return true;
    } catch (err) {
      console.error('[ArachnoForge] Flush del salvataggio fallito.', err);
      setSyncStatus(failureStatus());
      return false;
    }
  }, [runPersist, enterConflictState]);

  useEffect(() => {
    pendingStateRef.current = state;
    if (!cloudReadyRef.current) return undefined;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return undefined;
    }
    // Conflitto aperto: il checkpoint locale continua ad aggiornarsi (il
    // lavoro non si perde) ma non si ritenta la scrittura finché il
    // Cadetto non ha scelto quale versione tenere — altrimenti ogni
    // dispatch rigenererebbe lo stesso conflitto in un ciclo infinito.
    const checkpointMeta = { baseVersion: remoteVersionRef.current, writer: sessionIdRef.current };
    if (conflictActiveRef.current) {
      saveCloudCheckpoint(user.id, storageMode, state, checkpointMeta);
      return undefined;
    }
    // V37.0 — Checkpoint locale SINCRONO, scritto prima ancora di
    // programmare l'upsert: da questo istante la modifica sopravvive a
    // una chiusura improvvisa, a un crash o a un kill della PWA in
    // background. Viene cancellato appena il Cloud conferma.
    saveCloudCheckpoint(user.id, storageMode, state, checkpointMeta);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setSyncStatus('syncing');
    saveTimeoutRef.current = setTimeout(async () => {
      saveTimeoutRef.current = null;
      try {
        const result = await runPersist();
        if (result && result.conflict) {
          await enterConflictState(result.remote);
          return;
        }
        // Un'altra modifica è arrivata mentre questa scrittura era in
        // volo: il suo debounce è già programmato, lo stato resta
        // "in sincronizzazione" finché non parte.
        if (!saveTimeoutRef.current) setSyncStatus('synced');
      } catch (err) {
        console.error('[ArachnoForge] Autosave fallito.', err);
        setSyncStatus(failureStatus());
      }
    }, 2500);
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [state, user.id, storageMode, runPersist, enterConflictState]);

  // V43 — Prima di ogni chiamata a K.A.R.E.N. il lavoro in attesa va sul
  // Cloud: l'IA legge gli appunti da lì (vedi useSuitTelemetry,
  // registerBeforeAiCall). Solo in modalità Cloud: Ospite e Sandbox non
  // scrivono su Supabase, e il loro flush non cambierebbe ciò che legge il
  // server.
  const registerBeforeAiCall = karenBrain.registerBeforeAiCall;
  useEffect(() => {
    if (typeof registerBeforeAiCall !== 'function' || storageMode !== 'cloud') return undefined;
    return registerBeforeAiCall(flushSave);
  }, [registerBeforeAiCall, flushSave, storageMode]);

  // V37.0 — Flush d'uscita. `visibilitychange -> hidden` è l'unico evento
  // su cui si può contare su mobile (iOS non garantisce `beforeunload`, e
  // una PWA messa in background può essere uccisa senza altro preavviso);
  // `pagehide` copre la chiusura vera della scheda su desktop. Entrambi
  // fanno partire la scrittura mentre la pagina è ancora viva.
  // V39 — con la coda unica, due eventi ravvicinati (hidden + pagehide)
  // non producono più due scritture: la seconda trova lo stato già
  // confermato e non fa nulla.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    const onPageHide = () => flushSave();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushSave]);

  /**
   * V39.0 — Aggiornamento al rientro. Tornando su questa scheda (o
   * riaprendo la PWA) si controlla se il profilo è cambiato altrove —
   * il telefono, un'altra finestra — e, se QUI non ci sono modifiche in
   * attesa, si carica in silenzio la versione più recente. È il caso
   * normale "studio sul PC, poi ripasso sul telefono, poi torno al PC":
   * prima finiva sempre nel dialogo di conflitto alla prima modifica.
   * Con modifiche locali in attesa non si tocca nulla: ci pensa la
   * scrittura condizionale, che in caso di conflitto vero chiede.
   */
  const lastRemoteCheckRef = useRef(0);
  // V41 — la stessa verifica è richiamabile dai nuovi tentativi dopo un
  // periodo offline (vedi l'effetto successivo): ritorna true se il Cloud
  // ha risposto.
  const remoteCheckRef = useRef(null);
  useEffect(() => {
    if (storageMode !== 'cloud') return undefined;
    let busy = false;
    const isClean = () =>
      cloudReadyRef.current &&
      !conflictActiveRef.current &&
      !saveTimeoutRef.current &&
      lastPersistedRef.current != null &&
      pendingStateRef.current === lastPersistedRef.current;
    const check = async ({ force = false } = {}) => {
      if (busy) return false;
      if (!force && document.visibilityState !== 'visible') return false;
      if (!lockingSupportedRef.current || !isClean()) return false;
      const now = Date.now();
      if (!force && now - lastRemoteCheckRef.current < 15000) return false;
      lastRemoteCheckRef.current = now;
      busy = true;
      try {
        await saveChainRef.current.catch(() => undefined);
        const { data, error } = await withTimeout(
          supabase.from(USER_DATA_TABLE).select('updated_at').eq('user_id', user.id).maybeSingle()
        );
        if (error) return false;
        if (!data?.updated_at || data.updated_at === remoteVersionRef.current || !isClean()) return true;
        const remote = await withTimeout(readRemoteRow());
        if (!remote?.app_state || !isClean()) return true;
        const kind = classifyRemoteWrite(remote.app_state, {
          sessionId: [sessionIdRef.current, recoveredWriterRef.current],
          deviceId: deviceIdRef.current,
          knownStates: [lastSentRef.current, baseRemoteStateRef.current]
        });
        remoteVersionRef.current = remote.updated_at;
        if (kind === 'own') return true;
        const hydrated = hydrateState(remote.app_state);
        baseRemoteStateRef.current = remote.app_state;
        lastPersistedRef.current = hydrated;
        skipNextSaveRef.current = true;
        saveCloudMirror(user.id, remote.app_state, remote.updated_at || null);
        hydrate(hydrated);
        pushToast(
          kind === 'sameDevice'
            ? 'Profilo aggiornato con le modifiche fatte in un’altra finestra.'
            : 'Profilo aggiornato con le modifiche fatte su un altro dispositivo.',
          'info'
        );
        return true;
      } catch (err) {
        console.warn('[ArachnoForge] Controllo della versione remota non riuscito.', err);
        return false;
      } finally {
        busy = false;
      }
    };
    remoteCheckRef.current = check;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check();
    };
    const onFocus = () => check();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      remoteCheckRef.current = null;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [storageMode, user.id, readRemoteRow, pushToast, hydrate]);

  // V41 — Nuovi tentativi dopo un salvataggio fallito o un avvio offline.
  // Prima, se l'autosave falliva (rete caduta) e poi non cambiava più
  // nulla, lo stato restava "non salvato" per sempre: il checkpoint locale
  // c'era, ma nessuno riprovava a mandarlo. Ora si riprova al ritorno
  // della rete e comunque ogni 30 secondi.
  useEffect(() => {
    if (storageMode !== 'cloud') return undefined;
    if (syncStatus !== 'error' && syncStatus !== 'offline') return undefined;
    let running = false;
    const retry = async () => {
      if (running || !cloudReadyRef.current || conflictActiveRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      running = true;
      try {
        if (pendingStateRef.current !== lastPersistedRef.current) {
          await flushSave();
        } else {
          const ok = remoteCheckRef.current ? await remoteCheckRef.current({ force: true }) : false;
          if (ok) setSyncStatus('synced');
        }
      } finally {
        running = false;
      }
    };
    const id = setInterval(retry, 30000);
    window.addEventListener('online', retry);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', retry);
    };
  }, [syncStatus, storageMode, flushSave]);

  // V41 — Il browser segnala la perdita di rete: lo si dice subito nella
  // barra laterale invece di aspettare il prossimo salvataggio fallito.
  useEffect(() => {
    if (storageMode !== 'cloud') return undefined;
    const onOffline = () => setSyncStatus((s) => (s === 'loading' || s === 'conflict' ? s : 'offline'));
    window.addEventListener('offline', onOffline);
    return () => window.removeEventListener('offline', onOffline);
  }, [storageMode]);

  // V37.0 — Avviso one-shot quando il boot ha recuperato del lavoro non
  // confermato: il Cadetto deve sapere che quei dati sono tornati, non
  // scoprirlo per caso. Il ref viene letto dopo che syncStatus esce da
  // 'loading', cioè quando l'HYDRATE è già avvenuto.
  const recoveryNoticeShownRef = useRef(false);
  useEffect(() => {
    if (syncStatus === 'loading') return;
    if (!recoveredCheckpointRef.current || recoveryNoticeShownRef.current) return;
    recoveryNoticeShownRef.current = true;
    pushToast(
      'Karen: ho recuperato modifiche della sessione precedente che non erano ancora salvate. Le sto salvando ora.',
      'info'
    );
  }, [syncStatus, pushToast]);

  // V41 — Punto di ripristino automatico del giorno (utils/localBackups.js):
  // al primo avvio della giornata, a dati caricati. Silenzioso e in
  // sottofondo: se IndexedDB non c'è, semplicemente non succede nulla.
  const todayKeyForSnapshot = getDateKey();
  const dataReady = syncStatus !== 'loading' && !bootError;
  useEffect(() => {
    if (!dataReady || !cloudReadyRef.current) return undefined;
    const t = setTimeout(() => {
      maybeDailySnapshot(user.id, pendingStateRef.current);
    }, 4000);
    return () => clearTimeout(t);
  }, [dataReady, todayKeyForSnapshot, user.id]);

  // Snapshot sempre aggiornato dello stato, letto (mai come dipendenza) da
  // funzioni dentro `actions` che hanno bisogno del valore CORRENTE senza
  // costringere l'intero oggetto `actions` a essere ricreato ad ogni
  // variazione di stato (ne romperebbe la stabilità di riferimento,
  // consumata altrove in useCallback/useEffect di più pagine).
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

  // V27.0 — Pillar 3 (Maximum Carnage Mode): scadenza naturale della
  // finestra da 2 ore. Poll ogni 15s (più fine del reset a 03:00: qui il
  // "momento esatto" in cui la furia si esaurisce merita un feedback
  // rapido, non un ritardo fino a un minuto) — appena il timestamp di
  // scadenza è superato, dispatcha la disattivazione una sola volta.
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

  // V27.0 — Pillar 3: Feedback Sensoriale Completo — transizione edge-
  // triggered (come i Trofei / Daily Patrol) su `maxCarnageActive`: al
  // fronte di salita si scatena il ruggito + si avvia il drone ambientale
  // continuo; al fronte di discesa (scadenza o disattivazione) il drone
  // si ferma esplicitamente. Mai un secondo avvio sovrapposto: il ref
  // interno di useAudioEngine (`carnageDroneRef`) è già blindato.
  const prevMaxCarnageRef = useRef(state.profile.maxCarnageActive);
  const carnageEpochRef = useRef(0);
  useEffect(() => {
    const wasActive = prevMaxCarnageRef.current;
    const isActive = state.profile.maxCarnageActive;
    // V41 — idratazione (avvio, altro dispositivo): nessun ruggito per una
    // finestra già in corso. Il drone ambientale, se va, lo riaccende
    // l'effetto qui sotto.
    if (carnageEpochRef.current !== hydrationEpoch) {
      carnageEpochRef.current = hydrationEpoch;
      prevMaxCarnageRef.current = isActive;
      return;
    }
    if (!wasActive && isActive) {
      pushToast('Maximum Carnage: il simbionte prende il sopravvento. XP ×2 per 2 ore — la Stamina scende come sempre.', 'danger');
      audio.playMaxCarnageActivate();
      // V40.3 — il drone ambientale si può spegnere da Karen OS Settings
      // senza rinunciare al resto degli effetti sonori.
      if (state.settings.carnageDrone !== false) audio.startMaxCarnageDrone();
    } else if (wasActive && !isActive) {
      pushToast('Maximum Carnage Mode esaurita. Il simbionte si ritira.', 'info');
      audio.stopMaxCarnageDrone();
    }
    prevMaxCarnageRef.current = isActive;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.profile.maxCarnageActive, pushToast, audio, hydrationEpoch]);

  // V40.3 — l'interruttore del drone agisce anche su un drone già in
  // corso: spegnerlo a metà finestra lo zittisce subito, riaccenderlo lo
  // fa ripartire. Prima il flag valeva solo al momento dell'attivazione.
  useEffect(() => {
    if (!isMaxCarnageActive(state.profile)) return;
    if (state.settings.carnageDrone === false) audio.stopMaxCarnageDrone();
    else audio.startMaxCarnageDrone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.settings.carnageDrone, state.profile.maxCarnageActive, state.profile.maxCarnageExpiresAt, audio]);

  // V33.1 — Suit Unlock Gating: prima d'ora lo sblocco della Symbiote
  // Suit era segnalato SOLO da una riga nel Combat Log (collassato di
  // default in Karen OS Settings dalla V28.1) — un traguardo lifetime
  // one-way che rischiava concretamente di passare inosservato. Stesso
  // pattern edge-trigger del Maximum Carnage qui sopra, ma
  // deliberatamente SENZA un suono dedicato: il flip di questo flag
  // avviene nello STESSO istante del primo trigger di Maximum Carnage
  // (vedi applyCriticalAction), che già riproduce il proprio ruggito —
  // un secondo effetto sonoro sovrapposto sarebbe rumore, non chiarezza.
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

  // V28.1 — Pillar 3 (Spider-Sense Focus Surge): edge-trigger sulle nuove
  // righe di Combat Log taggate 'SPIDERSENSE' (stesso pattern del Daily
  // Patrol/Max Carnage sopra) — tiene traccia SOLO delle voci aggiunte
  // dall'ultimo render, mai un doppio trigger se il log viene ritagliato
  // dal cap a 50 voci. `spiderSenseSurgeAt` è un timestamp "one-shot" letto
  // da Mission Control per l'animazione di sblocco sul Tactical Timer.
  // V37.0 — FIX: l'edge-trigger confrontava la LUNGHEZZA del combatLog
  // con quella del render precedente. Ma `pushLog` tiene il log a un cap
  // di 50 voci: superate le 50, la lunghezza non cresce più, `slice()`
  // restituisce sempre un array vuoto e il feedback dello Spider-Sense
  // Surge (toast + suono + animazione) smetteva di comparire PER SEMPRE.
  // Ora il confronto avviene sull'ID dell'ultima voce — un valore che
  // resta univoco anche quando l'array viene ritagliato in testa.
  const lastSeenLogIdRef = useRef(state.combatLog.length > 0 ? state.combatLog[state.combatLog.length - 1].id : null);
  const [spiderSenseSurgeAt, setSpiderSenseSurgeAt] = useState(0);
  const surgeEpochRef = useRef(0);
  useEffect(() => {
    const log = state.combatLog;
    if (log.length === 0) {
      lastSeenLogIdRef.current = null;
      return;
    }
    // V41 — le voci arrivate con un'idratazione sono storia, non eventi
    // nuovi: prima l'ultima voce del log caricato poteva far ripartire
    // toast, suono e animazione dello Spider-Sense Surge a ogni avvio.
    if (surgeEpochRef.current !== hydrationEpoch) {
      surgeEpochRef.current = hydrationEpoch;
      lastSeenLogIdRef.current = log[log.length - 1].id;
      return;
    }
    const lastSeenId = lastSeenLogIdRef.current;
    // Indice dell'ultima voce già vista: tutto ciò che viene dopo è nuovo.
    // Se quell'id non esiste più (voce uscita dal cap) consideriamo nuovo
    // solo l'ultimo blocco, mai l'intero log — niente raffiche di toast.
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

  // Daily Patrol Engine (V23.0, Modulo 2) — Rigenerazione giornaliera:
  // quando la dateKey persistita non corrisponde a "oggi" (primo avvio,
  // o giornata cambiata mentre l'app era chiusa/aperta a cavallo di
  // mezzanotte), genera un nuovo set di 3 missioni deterministico. Il
  // progresso da qui in poi è interamente event-driven (vedi reducer
  // sopra): questo effetto si occupa SOLO della rigenerazione giornaliera.
  // V42 — le missioni si scelgono sul contesto di OGGI: fase del
  // semestre, ripassi dovuti, lezioni da sistemare, esami con scritto,
  // obiettivo del piano (nessuna missione impossibile).
  const patrolCtx = useMemo(
    () => ({
      fase: campusSnapshot.fase,
      upcomingReviewsCount: spiderSense.upcomingReviews.length,
      reviewTargetCount: karenAutoRouter.reviews?.targetCount ?? spiderSense.upcomingReviews.length,
      hasLessonsToProcess: (campusSnapshot.coda || []).length > 0,
      hasSintesiWork: state.materie.some((m) => m && !m.examPassed && sintesiMateria(m).aperta),
      hasWrittenExam: materiePiano.some(
        (m) => m && !m.examPassed && m.examDate && haProvaScritta(m) && (daysUntilDateOnly(m.examDate) ?? -1) >= 0 && daysUntilDateOnly(m.examDate) <= 60
      ),
      hasUpcomingExam: materiePiano.some((m) => m && !m.examPassed && m.examDate && (daysUntilDateOnly(m.examDate) ?? -1) >= 0),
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

  // Daily Patrol Engine — Celebrazione: rileva le transizioni
  // isCompleted false -> true (edge-triggered, come i Trofei) per
  // scatenare la Toast + il suono di Quest Complete, e una "chicca"
  // narrativa extra quando TUTTE e 3 le missioni del giorno sono
  // completate nella stessa giornata ("Patrol Perfetta").
  const prevDailyQuestsRef = useRef(null);
  const patrolEpochRef = useRef(0);
  useEffect(() => {
    const quests = state.dailyPatrols?.quests;
    if (!Array.isArray(quests)) return;
    const prevQuests = prevDailyQuestsRef.current;
    // V41 — missioni già completate prima del caricamento: nessuna
    // fanfara a ogni riavvio dell'app.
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
    const wasAllDoneBefore = Array.isArray(prevQuests) && prevQuests.length > 0 && prevQuests.every((q) => q.isCompleted);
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

  const value = useMemo(
    () => ({
      state,
      actions,
      gcalSync,
      // V37.0 — `timer` NON vive più qui: ha un contesto suo
      // (useFocusTimerContext), perché cambiava una volta al secondo e
      // trascinava con sé il re-render di ogni pagina dell'app.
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
      // V26.0 — Pillar 4: stato del Cloud Sync, letto dal micro-HUD in Sidebar.
      syncStatus,
      // V28.1 — Pillar 2: 'cloud' | 'guest' | 'sandbox' — letto da
      // Sidebar/CoreConfig per adattare copy e badge senza duplicare la
      // logica di derivazione (isGuest || sandboxActive) altrove.
      storageMode,
      // V28.1 — Pillar 3: timestamp one-shot dell'ultimo Spider-Sense
      // Focus Surge, letto da Mission Control per l'animazione di sblocco.
      spiderSenseSurgeAt
    }),
    [state, actions, gcalSync, audio, sensoryZero, derived, toasts, pushToast, dismissToast, syncStatus, storageMode, spiderSenseSurgeAt]
  );

  // K.A.R.E.N. Boot Sequence: finché il fetch iniziale da Supabase non è
  // completato, nessuna pagina dell'app viene montata — evita sia il
  // flash dello stato di default (Livello 1, 0 XP) prima dell'HYDRATE
  // reale, sia qualunque azione utente che potrebbe scattare un autosave
  // prematuro con dati non ancora sincronizzati.
  if (syncStatus === 'loading') {
    return <BootScreen message="Sincronizzazione del Web-Matrix in corso…" />;
  }
  if (bootError) {
    const when = bootError.savedAt
      ? new Date(bootError.savedAt).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      : null;
    return (
      <BootScreen
        error={bootError.message}
        onRetry={() => setBootAttempt((n) => n + 1)}
        onOffline={bootError.canOffline ? startOffline : null}
        offlineLabel={when ? `Continua offline (copia del ${when})` : 'Continua offline'}
      />
    );
  }

  return (
    <ArachnoForgeContext.Provider value={value}>
      <TimerContext.Provider value={timer}>{children}</TimerContext.Provider>
      {/* V37.0 — vive qui, fuori dalle pagine: un conflitto di
          sincronizzazione riguarda l'intero profilo, non la schermata che
          per caso era aperta. */}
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
