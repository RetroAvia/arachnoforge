// =====================================================================
// ArachnoForge — src/context/useCloudSync.js (V47.1)
// Gestisce boot fetch (Cloud/Guest/Sandbox), optimistic locking,
// checkpoint locali, autosave con debounce, flush su uscita, controllo
// conflitti multi-dispositivo, retry offline e snapshot giornalieri.
// =====================================================================
import { useState, useEffect, useCallback, useRef } from 'react';
import { hydrateState, createDefaultState } from '../data/defaultSchema.js';
import { supabase, USER_DATA_TABLE } from '../utils/supabaseClient.js';
import { getDateKey } from '../utils/dateUtils.js';
import { sandboxStorageKey, guestStorageKey, loadLocalState, saveLocalState } from '../utils/adminOverride.js';
import { saveCloudCheckpoint, loadCloudCheckpoint, clearCloudCheckpoint } from '../utils/cloudCheckpoint.js';
import { saveCloudMirror, loadCloudMirror } from '../utils/cloudMirror.js';
import { maybeDailySnapshot } from '../utils/localBackups.js';
import { createSessionId, getDeviceId, classifyRemoteWrite } from '../utils/syncIdentity.js';

/** V39 — nessuna richiesta di salvataggio può bloccare la coda per sempre. */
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

/** V41 — "offline" quando il browser sa di non avere rete, "error" altrimenti. */
function failureStatus() {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error';
}

export function useCloudSync({
  user,
  storageMode,
  state,
  hydrate,
  karenBrain,
  pushToast,
  cloudSnapshotRef
}) {
  const [syncStatus, setSyncStatus] = useState('loading');
  const cloudReadyRef = useRef(false);
  const skipNextSaveRef = useRef(true);
  const saveTimeoutRef = useRef(null);
  const recoveredCheckpointRef = useRef(false);

  const sessionIdRef = useRef(null);
  if (!sessionIdRef.current) sessionIdRef.current = createSessionId();
  const deviceIdRef = useRef(null);
  if (!deviceIdRef.current) deviceIdRef.current = getDeviceId();

  const lastPersistedRef = useRef(null);
  const lastSentRef = useRef(null);
  const baseRemoteStateRef = useRef(null);
  const recoveredWriterRef = useRef(null);
  const storageModeRef = useRef(storageMode);
  storageModeRef.current = storageMode;

  const pendingStateRef = useRef(state);

  const remoteVersionRef = useRef(null);
  const lockingSupportedRef = useRef(true);
  const [cloudConflict, setCloudConflict] = useState(null);
  const conflictActiveRef = useRef(false);
  const cloudConflictRef = useRef(null);
  useEffect(() => {
    conflictActiveRef.current = !!cloudConflict;
    cloudConflictRef.current = cloudConflict;
  }, [cloudConflict]);

  const [bootError, setBootError] = useState(null);
  const [bootAttempt, setBootAttempt] = useState(0);
  const retryBoot = useCallback(() => setBootAttempt((n) => n + 1), []);

  // Boot fetch (Cloud, Guest o Sandbox Admin)
  useEffect(() => {
    let cancelled = false;
    setSyncStatus('loading');
    setBootError(null);
    cloudReadyRef.current = false;
    recoveredCheckpointRef.current = false;
    (async () => {
      try {
        const pendingCheckpoint = loadCloudCheckpoint(user.id, storageMode);

        if (storageMode === 'cloud') {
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
            const metaUsername =
              user.user_metadata && typeof user.user_metadata.username === 'string'
                ? user.user_metadata.username.trim()
                : '';
            if (metaUsername) fresh.profile.username = metaUsername;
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
            const metaUsername =
              user.user_metadata && typeof user.user_metadata.username === 'string'
                ? user.user_metadata.username.trim()
                : '';
            if (metaUsername) fresh.profile.username = metaUsername;
            hydrate(fresh);
          }
        }

        if (cancelled) return;
        cloudReadyRef.current = true;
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

  // Riprova automatica dell'avvio al ritorno della rete.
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

  const settleCheckpoint = useCallback(
    (snapshot) => {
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
          lockingSupportedRef.current = false;
        } else if (error) {
          throw error;
        } else if (!data) {
          return { ok: false, conflict: true };
        } else {
          remoteVersionRef.current = data.updated_at;
          lastSentRef.current = payload;
          lastPersistedRef.current = snapshot;
          settleCheckpoint(snapshot);
          return { ok: true };
        }
      }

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
    const key = storageMode === 'guest' ? guestStorageKey() : sandboxStorageKey(user.id);
    saveLocalState(key, snapshot);
    lastPersistedRef.current = snapshot;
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

  const saveChainRef = useRef(Promise.resolve());
  const runPersist = useCallback(
    ({ force = false } = {}) => {
      const queuedMode = storageMode;
      const job = saveChainRef.current
        .catch(() => undefined)
        .then(async () => {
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

  // Debounced Auto-Save
  useEffect(() => {
    pendingStateRef.current = state;
    if (!cloudReadyRef.current) return undefined;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return undefined;
    }
    const checkpointMeta = { baseVersion: remoteVersionRef.current, writer: sessionIdRef.current };
    if (conflictActiveRef.current) {
      saveCloudCheckpoint(user.id, storageMode, state, checkpointMeta);
      return undefined;
    }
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

  // Flush prima delle chiamate K.A.R.E.N.
  const registerBeforeAiCall = karenBrain.registerBeforeAiCall;
  useEffect(() => {
    if (typeof registerBeforeAiCall !== 'function' || storageMode !== 'cloud') return undefined;
    return registerBeforeAiCall(flushSave);
  }, [registerBeforeAiCall, flushSave, storageMode]);

  // Flush su uscita/background (con keepalive fetch per sopravvivere alla chiusura scheda)
  useEffect(() => {
    const keepaliveFlush = () => {
      if (storageMode !== 'cloud' || !cloudReadyRef.current || conflictActiveRef.current) return;
      if (pendingStateRef.current === lastPersistedRef.current || !pendingStateRef.current) return;
      const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL;
      const anonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !anonKey) {
        flushSave();
        return;
      }
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      const baseVersion = remoteVersionRef.current;
      const payload = {
        ...pendingStateRef.current,
        _sync: { writer: sessionIdRef.current, device: deviceIdRef.current, at: new Date().toISOString() }
      };
      const bodyStr = JSON.stringify({ app_state: payload });
      if (bodyStr.length > 60_000) {
        // Oltre il limite keepalive (~64KB) affidiamo il flush al client standard + checkpoint locale.
        flushSave();
        return;
      }
      supabase.auth
        .getSession()
        .then(({ data }) => {
          const token = data?.session?.access_token;
          if (!token) return;
          const query = baseVersion
            ? `user_id=eq.${encodeURIComponent(user.id)}&updated_at=eq.${encodeURIComponent(baseVersion)}`
            : `user_id=eq.${encodeURIComponent(user.id)}`;
          fetch(`${supabaseUrl}/rest/v1/${USER_DATA_TABLE}?${query}`, {
            method: 'PATCH',
            keepalive: true,
            headers: {
              'Content-Type': 'application/json',
              apikey: anonKey,
              Authorization: `Bearer ${token}`,
              Prefer: 'return=minimal'
            },
            body: bodyStr
          }).catch(() => {});
        })
        .catch(() => {});
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') keepaliveFlush();
    };
    const onPageHide = () => keepaliveFlush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushSave, storageMode, user.id]);

  // Controllo aggiornamenti da altri dispositivi al rientro
  const lastRemoteCheckRef = useRef(0);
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

  // Nuovi tentativi dopo un salvataggio fallito o avvio offline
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

  // Stato offline immediato
  useEffect(() => {
    if (storageMode !== 'cloud') return undefined;
    const onOffline = () => setSyncStatus((s) => (s === 'loading' || s === 'conflict' ? s : 'offline'));
    window.addEventListener('offline', onOffline);
    return () => window.removeEventListener('offline', onOffline);
  }, [storageMode]);

  // Avviso one-shot di recupero checkpoint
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

  // Punto di ripristino automatico del giorno (IndexedDB)
  const todayKeyForSnapshot = getDateKey();
  const dataReady = syncStatus !== 'loading' && !bootError;
  useEffect(() => {
    if (!dataReady || !cloudReadyRef.current) return undefined;
    const t = setTimeout(() => {
      maybeDailySnapshot(user.id, pendingStateRef.current);
    }, 4000);
    return () => clearTimeout(t);
  }, [dataReady, todayKeyForSnapshot, user.id]);

  return {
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
  };
}
