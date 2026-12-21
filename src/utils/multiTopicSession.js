// =====================================================================
// ArachnoForge — src/utils/multiTopicSession.js (V50)
// Motore puro per sessioni multi-argomento nel Tactical Timer:
//  - coda ordinata di argomenti della stessa materia
//  - tracciamento al secondo per argomento con switch live e pause
//  - merge tra blocchi Overdrive / checkpoint di recupero
//  - riconciliazione intera (Hamilton / largest-remainder) così la somma
//    dei minuti coincide ESATTAMENTE coi minuti totali della sessione.
//
// Modulo PURO: nessun React, nessun accesso a window/localStorage.
// =====================================================================

export const GENERIC_TOPIC_KEY = '__GENERIC__';
export const MIN_WORKED_SECONDS_GUARANTEE = 15;
export const DEFAULT_MAX_SEGMENT_SECONDS = 4 * 3600;
export const DEFAULT_MAX_QUEUE_ITEMS = 12;

/**
 * Normalizza e deduplica la coda degli argomenti di una sessione,
 * anteponendo `primarySfidaId` se valido e non già presente.
 */
export function normalizeTopicQueue(queue = [], primarySfidaId = null, maxItems = DEFAULT_MAX_QUEUE_ITEMS) {
  const limit = Math.max(1, Math.round(Number(maxItems) || DEFAULT_MAX_QUEUE_ITEMS));
  const out = [];
  const seen = new Set();

  const push = (id) => {
    if (typeof id !== 'string') return;
    const clean = id.trim();
    if (!clean || clean === GENERIC_TOPIC_KEY || seen.has(clean)) return;
    if (out.length >= limit) return;
    seen.add(clean);
    out.push(clean);
  };

  if (primarySfidaId) push(primarySfidaId);
  if (Array.isArray(queue)) queue.forEach(push);
  return out;
}

/**
 * Crea lo stato iniziale del cronometro multi-argomento.
 */
export function createTopicTiming(activeSfidaId = null, nowMs = Date.now(), running = false) {
  const cleanId = typeof activeSfidaId === 'string' && activeSfidaId.trim() ? activeSfidaId.trim() : null;
  const safeNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  return {
    activeSfidaId: cleanId,
    accumulatedSecondsBySfida: {},
    segmentStartedAt: running ? safeNow : null
  };
}

/**
 * Normalizza una mappa `{ [sfidaId]: seconds }` mantenendo solo numeri finiti > 0.
 */
function sanitizeSecondsMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.entries(raw).forEach(([k, v]) => {
    const n = Number(v);
    if (typeof k === 'string' && k && Number.isFinite(n) && n > 0) {
      out[k] = n;
    }
  });
  return out;
}

/**
 * Chiude il segmento attualmente in corso accreditando i secondi trascorsi
 * all'argomento attivo (con protezione contro skew di orologio / sleep lunghi).
 */
export function flushTopicTiming(timing, nowMs = Date.now(), maxSpanSeconds = DEFAULT_MAX_SEGMENT_SECONDS) {
  const base = timing && typeof timing === 'object' ? timing : createTopicTiming(null, nowMs, false);
  const acc = sanitizeSecondsMap(base.accumulatedSecondsBySfida);
  const startedAt = Number(base.segmentStartedAt);
  const safeNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const maxSpan = Math.max(1, Number(maxSpanSeconds) || DEFAULT_MAX_SEGMENT_SECONDS);

  if (base.segmentStartedAt != null && Number.isFinite(startedAt) && startedAt >= 0 && safeNow > startedAt) {
    const deltaSec = Math.min(maxSpan, Math.max(0, (safeNow - startedAt) / 1000));
    if (deltaSec > 0) {
      const key = base.activeSfidaId || GENERIC_TOPIC_KEY;
      acc[key] = (acc[key] || 0) + deltaSec;
    }
  }

  return {
    activeSfidaId: base.activeSfidaId || null,
    accumulatedSecondsBySfida: acc,
    segmentStartedAt: null
  };
}

/**
 * Cambia l'argomento attivo chiudendo il segmento precedente e aprendo
 * immediatamente il successivo se il timer è in corsa.
 */
export function switchTopicTiming(timing, nextSfidaId, nowMs = Date.now(), isRunning = true) {
  const flushed = flushTopicTiming(timing, nowMs);
  const cleanNext = typeof nextSfidaId === 'string' && nextSfidaId.trim() ? nextSfidaId.trim() : null;
  const safeNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  return {
    activeSfidaId: cleanNext,
    accumulatedSecondsBySfida: flushed.accumulatedSecondsBySfida,
    segmentStartedAt: isRunning ? safeNow : null
  };
}

/**
 * Riprende il conteggio sul segmento dell'argomento attivo dopo una pausa.
 */
export function resumeTopicTiming(timing, nowMs = Date.now()) {
  const base = timing && typeof timing === 'object' ? timing : createTopicTiming(null, nowMs, false);
  const safeNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  return {
    activeSfidaId: base.activeSfidaId || null,
    accumulatedSecondsBySfida: sanitizeSecondsMap(base.accumulatedSecondsBySfida),
    segmentStartedAt: safeNow
  };
}

/**
 * Ritorna una mappa live `{ [key]: seconds }` che include anche il segmento
 * attualmente in corsa, senza mutare `timing`.
 */
export function liveTopicSecondsMap(timing, nowMs = Date.now(), maxSpanSeconds = DEFAULT_MAX_SEGMENT_SECONDS) {
  return flushTopicTiming(timing, nowMs, maxSpanSeconds).accumulatedSecondsBySfida;
}

/**
 * Somma due mappe `{ [sfidaId]: seconds }` (es. blocchi Overdrive consecutivi).
 */
export function mergeTopicSeconds(a = {}, b = {}) {
  const out = sanitizeSecondsMap(a);
  const right = sanitizeSecondsMap(b);
  Object.entries(right).forEach(([k, v]) => {
    out[k] = (out[k] || 0) + v;
  });
  return out;
}

/**
 * Riconcilia i secondi tracciati per argomento sui minuti interi totali
 * della sessione usando l'algoritmo di Hamilton (maggiori resti).
 *
 * Invarianti:
 *  - se esistono argomenti reali, `'__GENERIC__'` viene escluso;
 *  - la somma di `minutes` è ESATTAMENTE `Math.round(totalMinutes)`;
 *  - ogni argomento lavorato con `>= 15s` riceve almeno 1 minuto se
 *    `totalMinutes >= numeroArgomentiLavorati`;
 *  - l'ordine rispetta `queueOrder` prima, poi i restanti per secondi decrescenti.
 */
export function reconcileTopicMinutes(totalMinutes, secondsBySfida = {}, queueOrder = []) {
  const total = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (total <= 0) return [];

  const clean = sanitizeSecondsMap(secondsBySfida);
  const allEntries = Object.entries(clean).filter(([, sec]) => sec > 0);
  if (allEntries.length === 0) return [];

  const realEntries = allEntries.filter(([key]) => key !== GENERIC_TOPIC_KEY);
  const chosenEntries = realEntries.length > 0 ? realEntries : [];
  if (chosenEntries.length === 0) return [];

  const orderIndex = new Map();
  if (Array.isArray(queueOrder)) {
    queueOrder.forEach((id, idx) => {
      if (typeof id === 'string' && id && !orderIndex.has(id)) orderIndex.set(id, idx);
    });
  }

  chosenEntries.sort((a, b) => {
    const ia = orderIndex.has(a[0]) ? orderIndex.get(a[0]) : Number.MAX_SAFE_INTEGER;
    const ib = orderIndex.has(b[0]) ? orderIndex.get(b[0]) : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return b[1] - a[1];
  });

  const sumSeconds = chosenEntries.reduce((acc, [, sec]) => acc + sec, 0);
  if (sumSeconds <= 0) return [];

  // Calcolo Hamilton / largest-remainder
  const items = chosenEntries.map(([sfidaId, seconds], idx) => {
    const exact = (total * seconds) / sumSeconds;
    const floor = Math.floor(exact);
    return { sfidaId, seconds, idx, minutes: floor, rem: exact - floor };
  });

  let remaining = total - items.reduce((acc, it) => acc + it.minutes, 0);
  if (remaining > 0) {
    const byRem = [...items].sort((a, b) => (b.rem !== a.rem ? b.rem - a.rem : b.seconds - a.seconds));
    for (let i = 0; i < byRem.length && remaining > 0; i += 1) {
      byRem[i].minutes += 1;
      remaining -= 1;
    }
  }

  // Garanzia minimo 1 minuto per ogni argomento lavorato >= 15s (quando possibile)
  const guaranteed = items.filter((it) => it.seconds >= MIN_WORKED_SECONDS_GUARANTEE);
  if (total >= guaranteed.length) {
    guaranteed.forEach((it) => {
      if (it.minutes === 0) {
        const donor = [...items].sort((a, b) => (b.minutes !== a.minutes ? b.minutes - a.minutes : a.rem - b.rem))[0];
        if (donor && donor.minutes > 1) {
          donor.minutes -= 1;
          it.minutes += 1;
        }
      }
    });
  }

  return items.map(({ sfidaId, minutes, seconds }) => ({
    sfidaId,
    minutes,
    seconds: Math.round(seconds)
  }));
}

/**
 * Formatta una durata in secondi in `MM:SS` (o `H:MM:SS` oltre l'ora) per i badge live.
 */
export function formatTopicElapsed(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
