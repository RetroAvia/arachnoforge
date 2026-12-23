// =====================================================================
// ArachnoForge — src/hooks/useAnkiSync.js (V51)
// Sync ibrido automatico AnkiConnect (live PC) <-> Supabase Cloud (mobile).
// Si attiva all'avvio e al rientro sulla scheda (window focus / visibility)
// così quando studi su Anki Desktop i minuti & XP si accreditano da soli.
// =====================================================================
import { useState, useCallback, useEffect, useRef } from 'react';
import {
  pingAnkiConnect,
  fetchAnkiLiveSnapshot,
  pushAnkiSnapshotToCloud,
  fetchAnkiSnapshotFromCloud,
  syncAnkiWeb
} from '../services/ankiClient.js';
import {
  aggregateAnkiReviewsForImport,
  buildAutoLinkPlan,
  DEFAULT_ANKI_SETTINGS
} from '../utils/ankiBridge.js';

const FOCUS_COOLDOWN_MS = 90 * 1000;

export function useAnkiSync({
  state,
  actions,
  userId,
  storageMode,
  cloudReady,
  pushToast
}) {
  const [syncing, setSyncing] = useState(false);
  const [syncingWeb, setSyncingWeb] = useState(false);
  const [connectionMode, setConnectionMode] = useState('offline'); // 'live' | 'cloud' | 'offline'
  const [ankiVersion, setAnkiVersion] = useState(null);
  const [lastError, setLastError] = useState(null);
  const inFlightRef = useRef(false);
  const lastAttemptRef = useRef(0);

  const stateRef = useRef(state);
  stateRef.current = state;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const testConnection = useCallback(async () => {
    const cfg = stateRef.current?.settings?.anki || DEFAULT_ANKI_SETTINGS;
    const res = await pingAnkiConnect(cfg.ankiconnectUrl);
    if (res.ok) {
      setConnectionMode('live');
      setAnkiVersion(res.version);
      setLastError(null);
      pushToast(`AnkiConnect v${res.version} collegato in diretta.`, 'success');
    } else {
      setLastError(res.error);
      if (stateRef.current?.anki?.lastSyncSource === 'cloud') setConnectionMode('cloud');
      else setConnectionMode('offline');
      pushToast('AnkiConnect non rilevato su questo dispositivo (controlla che Anki sia aperto).', 'info');
    }
    return res;
  }, [pushToast]);

  const applyImportedDeltas = useCallback(
    (dailyReviews, cfg) => {
      if (cfg.autoCreditSessions === false) return 0;
      const s = stateRef.current;
      const deltas = aggregateAnkiReviewsForImport({
        dailyReviews,
        materie: s?.materie || [],
        importedByDaySfida: s?.anki?.importedByDaySfida || {},
        autoMatchFallback: cfg.autoMatchFallback !== false
      });
      if (deltas.length === 0) return 0;
      actionsRef.current.importAnkiReviews(deltas);
      const mins = deltas.reduce((acc, d) => acc + (d.deltaMinutes || 0), 0);
      const revs = deltas.reduce((acc, d) => acc + (d.deltaReviews || 0), 0);
      if (mins > 0 || revs > 0) {
        const first = deltas[0];
        const extra = deltas.length > 1 ? ` + altri ${deltas.length - 1}` : '';
        pushToast(
          `Anki rilevato: +${mins} min (${revs} carte) su ${first.sfidaNome}${extra}.`,
          'success'
        );
      }
      return mins;
    },
    [pushToast]
  );

  const syncNow = useCallback(
    async ({ interactive = false } = {}) => {
      const s = stateRef.current;
      const cfg = s?.settings?.anki || DEFAULT_ANKI_SETTINGS;
      if (!cfg.enabled) return { ok: false, skipped: true };
      if (inFlightRef.current) return { ok: false, skipped: true };
      inFlightRef.current = true;
      lastAttemptRef.current = Date.now();
      setSyncing(true);
      if (interactive) setLastError(null);

      try {
        // 1) Tenta AnkiConnect locale (PC Desktop live)
        const ping = await pingAnkiConnect(cfg.ankiconnectUrl);
        if (ping.ok) {
          setAnkiVersion(ping.version);
          setConnectionMode('live');
          setLastError(null);
          const snap = await fetchAnkiLiveSnapshot(cfg.ankiconnectUrl, {
            daysDaily: 14,
            prevDeckTelemetry: s?.anki?.deckTelemetry || []
          });
          const syncedAt = new Date().toISOString();
          actionsRef.current.saveAnkiTelemetry({
            deckTelemetry: snap.deckTelemetry,
            dailyReviews: snap.dailyReviews,
            syncedAt,
            source: 'live'
          });

          // Auto-link silenzioso alla prima connessione se non ci sono ancora mazzi collegati
          const hasAnyLink = (s?.materie || []).some((m) => (m?.sfide || []).some((sf) => Array.isArray(sf?.ankiDecks) && sf.ankiDecks.length > 0));
          if (!hasAnyLink && snap.deckTelemetry.length > 0) {
            const deckNames = snap.deckTelemetry.map((d) => d.deckName);
            const plan = buildAutoLinkPlan(s?.materie || [], deckNames);
            if (plan.length > 0) {
              actionsRef.current.autoLinkAnkiDecks(deckNames);
            }
          }

          const creditedMin = applyImportedDeltas(snap.dailyReviews, cfg);
          if (storageMode === 'cloud' && userId) {
            await pushAnkiSnapshotToCloud(userId, snap.deckTelemetry, snap.dailyReviews);
          }
          if (interactive) {
            pushToast(
              `Anki Live sincronizzato: ${snap.deckTelemetry.length} mazzi${creditedMin > 0 ? ` (+${creditedMin} min)` : ''}.`,
              'success'
            );
          }
          return { ok: true, source: 'live', deckCount: snap.deckTelemetry.length, creditedMin };
        }

        // 2) Fallback: Supabase Cloud Mirror (mobile o Anki chiuso)
        if (storageMode === 'cloud' && userId) {
          const cloud = await fetchAnkiSnapshotFromCloud(userId, { daysDaily: 14 });
          if (cloud.ok) {
            setConnectionMode('cloud');
            setLastError(null);
            actionsRef.current.saveAnkiTelemetry({
              deckTelemetry: cloud.deckTelemetry,
              dailyReviews: cloud.dailyReviews,
              syncedAt: cloud.syncedAt || new Date().toISOString(),
              source: 'cloud'
            });
            const creditedMin = applyImportedDeltas(cloud.dailyReviews, cfg);
            if (interactive) {
              pushToast(
                `Anki Cloud caricato: ${cloud.deckTelemetry.length} mazzi (AnkiConnect non aperto su questo dispositivo).`,
                'info'
              );
            }
            return { ok: true, source: 'cloud', deckCount: cloud.deckTelemetry.length, creditedMin };
          }
          if (interactive) setLastError(cloud.error || 'Impossibile leggere Anki Cloud.');
        }

        setConnectionMode('offline');
        if (interactive) {
          setLastError(ping.error || 'AnkiConnect offline');
          pushToast('Anki non raggiungibile ora. Apri Anki Desktop con AnkiConnect (2055492159).', 'info');
        }
        return { ok: false, error: ping.error };
      } catch (err) {
        const msg = err?.message || 'Errore sincronizzazione Anki';
        setLastError(msg);
        if (interactive) pushToast(`Errore sync Anki: ${msg}`, 'danger');
        return { ok: false, error: msg };
      } finally {
        inFlightRef.current = false;
        setSyncing(false);
      }
    },
    [storageMode, userId, applyImportedDeltas, pushToast]
  );

  // Sync automatico all'avvio (una volta pronto lo stato)
  const bootedRef = useRef(false);
  useEffect(() => {
    if (!cloudReady || bootedRef.current) return;
    const cfg = stateRef.current?.settings?.anki || DEFAULT_ANKI_SETTINGS;
    if (!cfg.enabled) return;
    bootedRef.current = true;
    const t = setTimeout(() => {
      syncNow({ interactive: false });
    }, 1500);
    return () => clearTimeout(t);
  }, [cloudReady, syncNow]);

  // Rilevamento automatico quando rientri in ArachnoForge dopo aver studiato su Anki Desktop
  useEffect(() => {
    if (!cloudReady) return undefined;
    const onResume = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const cfg = stateRef.current?.settings?.anki || DEFAULT_ANKI_SETTINGS;
      if (!cfg.enabled || cfg.autoSyncOnFocus === false) return;
      if (Date.now() - lastAttemptRef.current < FOCUS_COOLDOWN_MS) return;
      syncNow({ interactive: false });
    };
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [cloudReady, syncNow]);

  const syncAnkiWebNow = useCallback(async () => {
    const cfg = stateRef.current?.settings?.anki || DEFAULT_ANKI_SETTINGS;
    if (!cfg.enabled || syncingWeb) return { ok: false, skipped: true };
    setSyncingWeb(true);
    try {
      await syncAnkiWeb(cfg.ankiconnectUrl);
      await syncNow({ interactive: false });
      pushToast('AnkiWeb sincronizzato con Anki Desktop.', 'success');
      return { ok: true };
    } catch (err) {
      const msg = err?.message || 'Impossibile avviare il sync AnkiWeb.';
      pushToast(`Sync AnkiWeb non riuscito: ${msg}`, 'danger');
      return { ok: false, error: msg };
    } finally {
      setSyncingWeb(false);
    }
  }, [syncingWeb, syncNow, pushToast]);

  return {
    syncing,
    syncingWeb,
    connectionMode,
    ankiVersion,
    lastError,
    syncNow,
    syncAnkiWebNow,
    testConnection
  };
}
