// =====================================================================
// ArachnoForge — src/state/handlers/campusHandlers.js
// Gestori puri per semestri, orario e coda lezioni ("Empire State University").
// =====================================================================
import { createSemestre, createLezione, normalizeCampus, esitoKey, ESITO_LEZIONE } from '../../utils/campusEngine.js';
import { pushLog } from '../reducerShared.js';

export function handleCampusAddSemestre(state, action) {
  const sem = createSemestre(action.payload || {});
  const campus = normalizeCampus(
    { ...state.campus, semestri: [...(state.campus?.semestri || []), sem] },
    state.materie.map((m) => m.id)
  );
  return {
    ...state,
    campus,
    combatLog: pushLog(state.combatLog, `Empire State University — semestre aggiunto: ${sem.nome}.`, 'HUB')
  };
}

export function handleCampusUpdateSemestre(state, action) {
  const { id, patch } = action.payload || {};
  const campus = normalizeCampus(
    {
      ...state.campus,
      semestri: (state.campus?.semestri || []).map((s) =>
        s.id === id ? { ...s, ...patch, id: s.id, lezioni: patch?.lezioni ?? s.lezioni } : s
      )
    },
    state.materie.map((m) => m.id)
  );
  return { ...state, campus };
}

export function handleCampusDeleteSemestre(state, action) {
  const sem = (state.campus?.semestri || []).find((s) => s.id === action.payload?.id);
  return {
    ...state,
    campus: { ...state.campus, semestri: (state.campus?.semestri || []).filter((s) => s.id !== action.payload?.id) },
    combatLog: sem ? pushLog(state.combatLog, `Empire State University — semestre eliminato: ${sem.nome}.`, 'HUB') : state.combatLog
  };
}

export function handleCampusSaveLezione(state, action) {
  const { semestreId, lezione } = action.payload || {};
  const materieIds = state.materie.map((m) => m.id);
  const campus = normalizeCampus(
    {
      ...state.campus,
      semestri: (state.campus?.semestri || []).map((s) => {
        if (s.id !== semestreId) return s;
        const exists = s.lezioni.some((l) => l.id === lezione?.id);
        const next = exists
          ? s.lezioni.map((l) => (l.id === lezione.id ? { ...l, ...lezione } : l))
          : [...s.lezioni, lezione?.id ? lezione : createLezione(lezione)];
        return { ...s, lezioni: next };
      })
    },
    materieIds
  );
  return { ...state, campus };
}

export function handleCampusDeleteLezione(state, action) {
  const { semestreId, id } = action.payload || {};
  return {
    ...state,
    campus: {
      ...state.campus,
      semestri: (state.campus?.semestri || []).map((s) =>
        s.id === semestreId ? { ...s, lezioni: s.lezioni.filter((l) => l.id !== id) } : s
      )
    }
  };
}

export function handleCampusToggleSospensione(state, action) {
  const { semestreId, dateKey } = action.payload || {};
  const campus = normalizeCampus(
    {
      ...state.campus,
      semestri: (state.campus?.semestri || []).map((s) => {
        if (s.id !== semestreId) return s;
        const has = s.sospensioni.includes(dateKey);
        return { ...s, sospensioni: has ? s.sospensioni.filter((d) => d !== dateKey) : [...s.sospensioni, dateKey] };
      })
    },
    state.materie.map((m) => m.id)
  );
  return { ...state, campus };
}

export function handleCampusSetOverride(state, action) {
  const payload = action.payload;
  const campus = normalizeCampus(
    { ...state.campus, override: payload && payload.fase ? { fase: payload.fase, finoA: payload.finoA } : null },
    state.materie.map((m) => m.id)
  );
  const msg = campus.override
    ? `Empire State University — modalità ${campus.override.fase === 'LEZIONI' ? 'Lezioni' : 'Sessione'} forzata fino al ${campus.override.finoA}.`
    : 'Empire State University — modalità di nuovo automatica.';
  return { ...state, campus, combatLog: pushLog(state.combatLog, msg, 'SYSTEM') };
}

export function handleCampusSetRapporto(state, action) {
  const campus = normalizeCampus(
    { ...state.campus, rapportoSintesi: action.payload?.value },
    state.materie.map((m) => m.id)
  );
  return { ...state, campus };
}

export function handleCampusSetEsito(state, action) {
  const { lezioni, esito } = action.payload || {};
  if (!Array.isArray(lezioni) || lezioni.length === 0) return state;
  if (esito != null && !ESITO_LEZIONE[esito]) return state;
  const esiti = { ...(state.campus?.esiti || {}) };
  lezioni.forEach((l) => {
    if (!l || typeof l.id !== 'string' || typeof l.dateKey !== 'string') return;
    const k = esitoKey(l.id, l.dateKey);
    if (esito == null) delete esiti[k];
    else esiti[k] = esito;
  });
  const campus = normalizeCampus({ ...state.campus, esiti }, state.materie.map((m) => m.id));
  return { ...state, campus };
}
