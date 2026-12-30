// =====================================================================
// ArachnoForge — src/state/handlers/materieHandlers.js
// Gestori puri per materie, appelli, simulazioni, esercizi e rebuild.
// =====================================================================
import { PERSISTED_STATUS } from '../../utils/skillTree.js';
import { rescheduleMateriaReviews } from '../../utils/spiderSense.js';
import { normalizeCampus } from '../../utils/campusEngine.js';
import { computeWeightedAverage, isGradedMateria } from '../../utils/gpaEngine.js';
import { nowIso, getDateKey, todayDateOnlyKey } from '../../utils/dateUtils.js';
import { QUEST_EVENTS } from '../../utils/dailyPatrol.js';
import { syncAppelli, planningExamDate, nextAppelloAfter, ESITO_APPELLO } from '../../utils/appelli.js';
import { findDuplicateMateria, isUngradedMateria, normalizeAnno, normalizeSemestre } from '../../data/vanvitelliCourseMap.js';
import {
  pushLog,
  findMateria,
  updateMateriaSfide,
  appendCapped,
  applyQuestProgressAndProfile,
  sanitizeErrorTagsList,
  MAX_ESERCIZI_LOG
} from '../reducerShared.js';

const MAX_SIMULAZIONI = 20;

export function handleAddMateria(state, action) {
  const p = action.payload || {};
  const nome = typeof p.nome === 'string' ? p.nome.trim().slice(0, 80) : '';
  if (!nome) return state;
  const doppione = findDuplicateMateria(state.materie, { courseId: p.courseId || null, nome });
  if (doppione) {
    return { ...state, combatLog: pushLog(state.combatLog, `"${doppione.nome}" è già nel Web-Matrix: nessuna materia aggiunta.`, 'HUB') };
  }
  const cfu = Number.isFinite(Number(p.cfu)) && Number(p.cfu) > 0 ? Math.min(30, Number(p.cfu)) : 6;
  const bozza = {
    id: `materia_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    nome,
    examDate: typeof p.examDate === 'string' && p.examDate ? p.examDate.slice(0, 10) : null,
    oralDate: typeof p.oralDate === 'string' && p.oralDate ? p.oralDate.slice(0, 10) : null,
    appelli: Array.isArray(p.appelli) ? p.appelli : [],
    appelloTargetId: typeof p.appelloTargetId === 'string' ? p.appelloTargetId : null,
    cfu,
    createdAt: nowIso(),
    sfide: [],
    courseId: p.courseId || null,
    anno: normalizeAnno(p.anno),
    semestre: normalizeSemestre(p.semestre),
    perceivedDifficulty: Number.isFinite(p.perceivedDifficulty) ? p.perceivedDifficulty : 3,
    urgency: Number.isFinite(p.urgency) ? p.urgency : 3,
    examPassed: !!p.examPassed,
    examPassedDate: p.examPassedDate || null,
    voto: null,
    lode: false,
    simulazioni: [],
    focusMinutesLibere: 0,
    ricostruzione: null,
    tipoPiano: p.tipoPiano || (p.courseId ? 'PIANO' : 'SCELTA'),
    professore: typeof p.professore === 'string' ? p.professore.trim().slice(0, 120) : '',
    schedaUrl: typeof p.schedaUrl === 'string' ? p.schedaUrl.trim().slice(0, 500) : ''
  };
  bozza.formatoEsame = p.formatoEsame || (isUngradedMateria(bozza) ? 'IDONEITA' : 'SCRITTO_ORALE');
  if (!isUngradedMateria(bozza) && Number.isFinite(p.voto) && p.voto >= 18 && p.voto <= 30) {
    bozza.voto = p.voto;
    bozza.lode = !!p.lode && p.voto === 30;
  }
  const materia = syncAppelli(bozza);
  return {
    ...state,
    materie: [...state.materie, materia],
    combatLog: pushLog(state.combatLog, `Nuovo Nodo del Web-Matrix aperto: ${materia.nome} (${materia.cfu} CFU).`, 'HUB')
  };
}

export function handleUpdateMateria(state, action) {
  const prevMateria = findMateria(state, action.payload.id);
  if (!prevMateria) return state;
  const wasGraded = isGradedMateria(prevMateria);
  const wasPassed = !!prevMateria.examPassed;
  const patch = action.payload.patch || {};

  let merged = { ...prevMateria, ...patch };
  if ('anno' in patch) merged.anno = normalizeAnno(patch.anno);
  if ('semestre' in patch) merged.semestre = normalizeSemestre(patch.semestre);
  if ('examDate' in patch && !('appelli' in patch)) {
    const data = typeof patch.examDate === 'string' && patch.examDate ? patch.examDate.slice(0, 10) : null;
    const lista = Array.isArray(prevMateria.appelli) ? prevMateria.appelli : [];
    const target = lista.find((a) => a.id === prevMateria.appelloTargetId) || null;
    if (!data) {
      merged = { ...merged, appelli: target ? lista.filter((a) => a.id !== target.id) : lista, appelloTargetId: null, examDate: null, oralDate: null };
    } else if (target) {
      merged = {
        ...merged,
        appelli: lista.map((a) =>
          a.id === target.id
            ? a.scritto || !a.orale
              ? { ...a, scritto: data, orale: a.orale && a.orale < data ? null : a.orale, esito: null, esitoAt: null }
              : { ...a, orale: data, esito: null, esitoAt: null }
            : a
        )
      };
    } else {
      merged = { ...merged, appelli: [...lista, { id: `app_${Date.now()}`, scritto: data, orale: null, nota: '', esito: null, esitoAt: null }], appelloTargetId: null };
    }
  }
  merged = syncAppelli(merged);
  if (isUngradedMateria(merged)) merged = { ...merged, voto: null, lode: false };
  if (merged.lode && merged.voto !== 30) merged = { ...merged, lode: false };
  const oggi = todayDateOnlyKey();
  const prevPlan = planningExamDate(prevMateria, oggi);
  const nextPlan = planningExamDate(merged, oggi);
  if (prevPlan !== nextPlan && !merged.examPassed) {
    merged = { ...merged, sfide: rescheduleMateriaReviews(merged.sfide, nextPlan, oggi) };
  }

  let nextMaterie = state.materie.map((m) => (m.id === merged.id ? merged : m));
  let updatedMateria = merged;
  let extraLog = null;

  if (!wasPassed && updatedMateria?.examPassed) {
    const sfide = Array.isArray(updatedMateria.sfide) ? updatedMateria.sfide : [];
    const daChiudere = sfide.filter((s) => s.status !== PERSISTED_STATUS.COMPLETED).length;
    const closedAt = nowIso();
    const closedSfide = sfide.map((s) =>
      s.status === PERSISTED_STATUS.COMPLETED
        ? { ...s, nextReviewDate: null }
        : {
            ...s,
            status: PERSISTED_STATUS.COMPLETED,
            completionTimestamp: s.completionTimestamp || closedAt,
            nextReviewDate: null,
            srsIntervalDays: 0,
            chiusoDaVerbale: true,
            xpAwarded: 0
          }
    );
    const appelli = (updatedMateria.appelli || []).map((a) =>
      a.id === updatedMateria.appelloTargetId ? { ...a, esito: ESITO_APPELLO.SUPERATO, esitoAt: closedAt } : a
    );
    updatedMateria = { ...updatedMateria, sfide: closedSfide, appelli };
    nextMaterie = nextMaterie.map((m) => (m.id === updatedMateria.id ? updatedMateria : m));
    extraLog =
      daChiudere > 0
        ? `Esame superato: ${updatedMateria.nome}. ${daChiudere} nodo/i chiusi automaticamente e rimossi da piano di studio e Spider-Sense.`
        : `Esame superato: ${updatedMateria.nome}. Materia archiviata: non pesa più sul piano di studio.`;
  }

  const isNowGraded = isGradedMateria(updatedMateria);
  let gradeHistory = state.gradeHistory;
  if (!wasGraded && isNowGraded) {
    const snapshot = computeWeightedAverage(nextMaterie);
    gradeHistory = [
      ...state.gradeHistory,
      {
        dateKey: updatedMateria.examPassedDate || getDateKey(),
        average: snapshot.average,
        gradedCount: snapshot.gradedCount
      }
    ].sort((a, b) => String(a.dateKey).localeCompare(String(b.dateKey)));
  }
  return {
    ...state,
    materie: nextMaterie,
    gradeHistory,
    combatLog: extraLog ? pushLog(state.combatLog, extraLog, 'HUB') : state.combatLog
  };
}

export function handleSetAppelloEsito(state, action) {
  const { materiaId, appelloId, esito, voto, lode, examPassedDate } = action.payload || {};
  const m = findMateria(state, materiaId);
  if (!m || !ESITO_APPELLO[esito]) return state;
  const lista = Array.isArray(m.appelli) ? m.appelli : [];
  const app = lista.find((a) => a.id === appelloId) || lista.find((a) => a.id === m.appelloTargetId) || null;
  if (!app) return state;
  const at = nowIso();
  const appelli = lista.map((a) => (a.id === app.id ? { ...a, esito, esitoAt: at } : a));
  if (esito === ESITO_APPELLO.SUPERATO) {
    const patch = { appelli, examPassed: true, examPassedDate: examPassedDate || app.orale || app.scritto || getDateKey() };
    if (Number.isFinite(voto)) {
      patch.voto = voto;
      patch.lode = !!lode && voto === 30;
    }
    return handleUpdateMateria(state, { payload: { id: m.id, patch } });
  }
  if (esito === ESITO_APPELLO.NON_SUPERATO) {
    const prossimo = nextAppelloAfter({ ...m, appelli }, app);
    const next = handleUpdateMateria(state, { payload: { id: m.id, patch: { appelli, appelloTargetId: prossimo ? prossimo.id : null } } });
    return {
      ...next,
      combatLog: pushLog(
        next.combatLog,
        prossimo
          ? `${m.nome}: appello non superato. Obiettivo spostato al prossimo appello (${prossimo.scritto || prossimo.orale}). Il piano si ricalcola da qui.`
          : `${m.nome}: appello non superato. Nessun altro appello in calendario: aggiungine uno per riattivare il piano.`,
        'HUB'
      )
    };
  }
  const next = handleUpdateMateria(state, { payload: { id: m.id, patch: { appelli } } });
  return { ...next, combatLog: pushLog(next.combatLog, `${m.nome}: in attesa dell'esito dell'appello. Te lo richiedo fra qualche giorno.`, 'HUB') };
}

export function handleReplaceMateria(state, action) {
  const materia = action.payload?.materia;
  if (!materia || !materia.id || !state.materie.some((m) => m.id === materia.id)) return state;
  return { ...state, materie: state.materie.map((m) => (m.id === materia.id ? materia : m)) };
}

export function handleRicostruisciMateria(state, action) {
  const { materiaId, rifaiAppunti = false } = action.payload || {};
  const m = findMateria(state, materiaId);
  if (!m || m.examPassed) return state;
  const sfide = (m.sfide || []).map((s) => {
    const base = {
      ...s,
      status: PERSISTED_STATUS.PENDING,
      completionTimestamp: null,
      nextReviewDate: null,
      lastReviewRating: null,
      srsIntervalDays: 0,
      storicoMinutiStudio: (Number(s.storicoMinutiStudio) || 0) + (Number(s.focusMinutesStudio) || 0),
      focusMinutesStudio: 0,
      ...(s.status === PERSISTED_STATUS.COMPLETED ? { xpLegacyPaid: true } : {})
    };
    if (!rifaiAppunti) return base;
    return {
      ...base,
      storicoPagineAppunti: (Number(s.storicoPagineAppunti) || 0) + (Number(s.pagineAppunti) || 0),
      pagineAppunti: 0,
      appuntiCompleti: false,
      fonti: (Array.isArray(s.fonti) ? s.fonti : []).map((f) => ({ ...f, pagineFatte: 0 }))
    };
  });
  return {
    ...state,
    materie: state.materie.map((x) => (x.id === m.id ? { ...m, sfide, ricostruzione: { dal: getDateKey() } } : x)),
    combatLog: pushLog(
      state.combatLog,
      `${m.nome}: ricostruzione da zero avviata${rifaiAppunti ? ' (appunti compresi)' : ''}. Il piano conta di nuovo tutto il lavoro.`,
      'HUB'
    )
  };
}

export function handleAddSimulazione(state, action) {
  const { materiaId, simulazione } = action.payload || {};
  const m = findMateria(state, materiaId);
  const pct = Number(simulazione?.punteggioPct);
  if (!m || !Number.isFinite(pct)) return state;
  const record = {
    id: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: typeof simulazione.at === 'string' ? simulazione.at : nowIso(),
    tipo: simulazione.tipo === 'ORALE' ? 'ORALE' : 'SCRITTO',
    punteggioPct: Math.max(0, Math.min(100, Math.round(pct))),
    voto: Number.isFinite(Number(simulazione.voto)) ? Math.max(0, Math.min(31, Number(simulazione.voto))) : null,
    durataMin: Math.max(0, Math.min(480, Math.round(Number(simulazione.durataMin) || 0))),
    nota: typeof simulazione.nota === 'string' ? simulazione.nota.slice(0, 200) : '',
    fonte: simulazione.fonte === 'BOSS_FIGHT' ? 'BOSS_FIGHT' : 'MANUALE'
  };
  const materie = state.materie.map((x) => (x.id === m.id ? { ...x, simulazioni: appendCapped(x.simulazioni, record, MAX_SIMULAZIONI) } : x));
  return {
    ...state,
    materie,
    combatLog: pushLog(
      state.combatLog,
      `Simulazione ${record.tipo === 'ORALE' ? 'orale' : 'scritta'} di ${m.nome}: ${record.punteggioPct}%${record.voto != null ? ` (≈ ${record.voto}/30)` : ''}.`,
      'HUB'
    )
  };
}

export function handleLogEsercizi(state, action) {
  const { materiaId, sfidaId, fatti, corretti, errorTags } = action.payload || {};
  const m = findMateria(state, materiaId);
  const f = Math.max(0, Math.min(100, Math.round(Number(fatti) || 0)));
  if (!m || f <= 0) return state;
  const c = Math.max(0, Math.min(f, Math.round(Number(corretti) || 0)));
  const target = (m.sfide || []).find((s) => s.id === sfidaId) || null;
  if (!target) return state;
  const cleanTags = c < f ? sanitizeErrorTagsList(errorTags) : [];
  const entry = {
    at: getDateKey(),
    fatti: f,
    corretti: c,
    minuti: 0,
    ...(cleanTags.length > 0 ? { errorTags: cleanTags } : {})
  };
  const next = updateMateriaSfide(state, m.id, (sfide) =>
    sfide.map((s) => (s.id === target.id ? { ...s, esercizi: appendCapped(s.esercizi, entry, MAX_ESERCIZI_LOG) } : s))
  );
  const combatLog = pushLog(next.combatLog, `Esercizi su "${target.nome}": ${c}/${f} corretti.`, 'HUB');
  const quest = applyQuestProgressAndProfile(next, next.profile, combatLog, QUEST_EVENTS.EXERCISES_LOGGED, { count: f });
  return { ...next, profile: quest.profile, combatLog: quest.combatLog, dailyPatrols: quest.dailyPatrols };
}

export function handleDeleteMateria(state, action) {
  const materia = findMateria(state, action.payload.id);
  const campus = state.campus
    ? {
        ...state.campus,
        semestri: state.campus.semestri.map((sem) => ({
          ...sem,
          lezioni: sem.lezioni.filter((l) => l.materiaId !== action.payload.id)
        }))
      }
    : state.campus;
  return {
    ...state,
    campus,
    materie: state.materie.filter((m) => m.id !== action.payload.id),
    combatLog: pushLog(state.combatLog, `Nodo Web-Matrix eliminato: ${materia ? materia.nome : '???'}.`, 'HUB')
  };
}

export function handleRestoreMateria(state, action) {
  const { materia, index, lezioni } = action.payload || {};
  if (!materia || typeof materia !== 'object' || !materia.id) return state;
  if (state.materie.some((m) => m && m.id === materia.id)) return state;
  const materie = [...state.materie];
  const at = Math.max(0, Math.min(materie.length, Number.isFinite(Number(index)) ? Number(index) : materie.length));
  materie.splice(at, 0, materia);
  let campus = state.campus;
  if (campus && Array.isArray(campus.semestri) && Array.isArray(lezioni) && lezioni.length > 0) {
    campus = normalizeCampus(
      {
        ...campus,
        semestri: campus.semestri.map((sem) => {
          const own = Array.isArray(sem.lezioni) ? sem.lezioni : [];
          const add = lezioni
            .filter((x) => x && x.semestreId === sem.id && x.lezione && !own.some((l) => l.id === x.lezione.id))
            .map((x) => x.lezione);
          return add.length > 0 ? { ...sem, lezioni: [...own, ...add] } : sem;
        })
      },
      materie.map((m) => m.id)
    );
  }
  return {
    ...state,
    materie,
    campus,
    combatLog: pushLog(state.combatLog, `Eliminazione annullata: ${materia.nome} è tornata nel Web-Matrix.`, 'HUB')
  };
}
