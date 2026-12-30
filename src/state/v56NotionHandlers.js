import { NOTION_COURSE_META, NOTION_EXAM_SNAPSHOT } from '../data/notionUniversitySeed.js';
import { todayDateOnlyKey } from '../utils/dateUtils.js';

/**
 * V56 — Gestori reducer puri per le integrazioni Notion:
 *  - `compiti`: Bacheca Compiti & Esercizi (pre-popolata da Notion)
 *  - `customFormulas`: Formule KaTeX personalizzate aggiunte al Formulario Aerospaziale
 *  - `SYNC_NOTION_METADATA`: arricchimento 100% non-distruttivo di `professore`, `schedaUrl`
 *    ed esami superati mancanti da Notion senza mai sovrascrivere i progressi esistenti.
 */

export function handleAddCustomFormula(state, action) {
  const f = action.payload;
  if (!f || !f.title || !f.latex) return state;
  const prev = Array.isArray(state.customFormulas) ? state.customFormulas : [];
  return {
    ...state,
    customFormulas: [{ ...f, custom: true }, ...prev.filter((x) => x && x.id !== f.id)],
  };
}

export function handleDeleteCustomFormula(state, action) {
  const id = action.payload?.id;
  if (!id) return state;
  const prev = Array.isArray(state.customFormulas) ? state.customFormulas : [];
  return { ...state, customFormulas: prev.filter((x) => x && x.id !== id) };
}

export function handleAddCompito(state, action) {
  const c = action.payload;
  if (!c || !c.title) return state;
  const prev = Array.isArray(state.compiti) ? state.compiti : [];
  const next = {
    id: c.id || `compito-${Date.now().toString(36)}`,
    title: String(c.title).trim(),
    materiaLabel: String(c.materiaLabel || 'Generale').trim(),
    done: Boolean(c.done),
    dueDate: typeof c.dueDate === 'string' ? c.dueDate : '',
  };
  return { ...state, compiti: [next, ...prev] };
}

export function handleToggleCompito(state, action) {
  const id = action.payload?.id;
  if (!id) return state;
  const prev = Array.isArray(state.compiti) ? state.compiti : [];
  return {
    ...state,
    compiti: prev.map((c) => (c && c.id === id ? { ...c, done: !c.done } : c)),
  };
}

export function handleDeleteCompito(state, action) {
  const id = action.payload?.id;
  if (!id) return state;
  const prev = Array.isArray(state.compiti) ? state.compiti : [];
  return { ...state, compiti: prev.filter((c) => c && c.id !== id) };
}

export function handleSyncNotionMetadata(state, action, { pushLog }) {
  const includePassedExams = Boolean(action.payload?.includePassedExams);
  const materie = Array.isArray(state.materie) ? state.materie : [];
  let enrichedCount = 0;
  let examsUpdated = 0;

  const snapByCourse = new Map(NOTION_EXAM_SNAPSHOT.map((s) => [s.courseId, s]));

  const nextMaterie = materie.map((m) => {
    if (!m || !m.courseId) return m;
    const meta = NOTION_COURSE_META[m.courseId];
    const snap = includePassedExams ? snapByCourse.get(m.courseId) : null;
    let changed = false;
    const updated = { ...m };

    if (meta) {
      if (!updated.professore && meta.professore) {
        updated.professore = meta.professore;
        changed = true;
      }
      if (!updated.schedaUrl && meta.schedaUrl) {
        updated.schedaUrl = meta.schedaUrl;
        changed = true;
      }
      if (changed) enrichedCount++;
    }

    if (snap && snap.stato === 'Superato' && !updated.examPassed) {
      updated.examPassed = true;
      if (!updated.examPassedDate) updated.examPassedDate = todayDateOnlyKey();
      if (!snap.ungraded && Number.isFinite(snap.voto) && !Number.isFinite(updated.voto)) {
        updated.voto = snap.voto;
      }
      examsUpdated++;
    }

    return updated;
  });

  if (enrichedCount === 0 && examsUpdated === 0) return state;

  const msg = examsUpdated > 0
    ? `Notion sync: ${enrichedCount} materie arricchite, ${examsUpdated} esami superati allineati.`
    : `Notion sync: ${enrichedCount} materie arricchite con docenti e link schede.`;

  return {
    ...state,
    materie: nextMaterie,
    combatLog: pushLog(state.combatLog, msg, 'SYSTEM'),
  };
}
