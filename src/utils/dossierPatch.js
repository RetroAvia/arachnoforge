// =====================================================================
// ArachnoForge — src/utils/dossierPatch.js (V45)
// K.A.R.E.N. Intelligence Bridge ("Protocollo Dossier & Patch").
//
// Esporta un Dossier Accademico compatto (zero credenziali, zero email,
// zero chiavi API) pronto per qualunque IA avanzata esterna o Gemini BYOK,
// e applica una patch strutturata previa validazione su whitelist stretta,
// anteprima diff Prima -> Dopo e snapshot preventivo.
// =====================================================================
import { normalizeTomorrowPlan, sanitizeSettings } from '../data/defaultSchema.js';
import { syncAppelli, planningExamDate } from './appelli.js';
import { rescheduleMateriaReviews } from './spiderSense.js';
import { isValidDateKey, nowIso, todayDateOnlyKey } from './dateUtils.js';
import { jsonCandidates } from './aiIndexParser.js';
import { createSfida } from './skillTree.js';
import { DIFFICULTY } from './xpEngine.js';
import { computeNodeTelemetry, indexStarLogBySfida } from './nodeTelemetry.js';
import { materiaWorkBreakdown } from './sintesiEngine.js';
import { buildPreExamChecklist } from './errorNotebook.js';

export const PATCH_SCHEMA_VERSION = 'arachnoforge-patch-v1';

const VALID_DIFFICULTIES = new Set([DIFFICULTY.EASY, DIFFICULTY.MEDIUM, DIFFICULTY.HARD]);

function r2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

/**
 * Costruisce il Dossier Accademico completo (Markdown + JSON compatto)
 * privo di qualsiasi dato personale/credenziale, pronto per essere incollato
 * in Claude, ChatGPT, Gemini o inviato al client BYOK.
 */
export function buildAcademicDossier(state, derived = null, { todayKey = todayDateOnlyKey(), goalNote = '' } = {}) {
  const materie = Array.isArray(state?.materie) ? state.materie : [];
  const active = materie.filter((m) => m && !m.examPassed);
  const cal = derived?.calibration || null;
  const quotaById = derived?.karenQuotaByMateriaId || new Map();
  const planToday = derived?.planToday || null;
  const statsBySfida = indexStarLogBySfida(state?.starLog);

  const payload = {
    todayKey,
    calibration: cal
      ? {
          hoursPerDay: r2(cal.hoursPerDay),
          capacityConfident: !!cal.capacityConfident,
          biasFactor: r2(cal.biasFactor),
          biasConfident: !!cal.biasConfident,
          pagesPerHour: cal.pagesPerHour ? r2(cal.pagesPerHour) : null,
          sintesiPagesPerHour: cal.sintesiPagesPerHour ? r2(cal.sintesiPagesPerHour) : null,
          reviewMinutes: Math.round(Number(cal.reviewMinutes) || 15),
          exerciseMinutes: r2(cal.exerciseMinutes || 15),
          exerciseConfident: !!cal.exerciseConfident
        }
      : null,
    settings: {
      focusTime: Number(state?.settings?.focusTime) || 25,
      shortBreakTime: Number(state?.settings?.shortBreakTime) || 5,
      longBreakTime: Number(state?.settings?.longBreakTime) || 15,
      capacitaManuale: state?.settings?.capacitaManuale ?? null,
      giorniRiposo: Array.isArray(state?.settings?.giorniRiposo) ? state.settings.giorniRiposo : []
    },
    todayPlan: planToday
      ? {
          capacityHours: r2(planToday.capacityHours),
          targetHours: r2(planToday.targetHours),
          doneHours: r2(planToday.doneHours),
          lateHours: r2(planToday.lateHours),
          overCapacity: !!planToday.overCapacity
        }
      : null,
    materie: active.map((m) => {
      const q = quotaById.get?.(m.id) || null;
      const work = materiaWorkBreakdown(m, cal);
      const checklist = buildPreExamChecklist(m);
      const sfide = (Array.isArray(m.sfide) ? m.sfide : []).filter(Boolean).map((s) => {
        const tel = computeNodeTelemetry(s, { calibration: cal, materia: m, todayKey, sessionStats: statsBySfida.get(s.id) || null });
        const relatedCount = Array.isArray(s.relatedNodes) ? s.relatedNodes.length : 0;
        const remindersCount = Array.isArray(s.examReminders) ? s.examReminders.filter((r) => r && !r.done).length : 0;
        return {
          sfidaId: s.id,
          nome: s.nome,
          status: s.status,
          difficulty: s.difficulty,
          oreStimate: r2(s.oreStimate),
          oreEffettiveStudio: s.oreEffettiveStudio ?? null,
          focusMinutes: Math.round(Number(s.focusMinutes) || 0),
          eserciziMinimi: Math.max(0, Math.round(Number(s.eserciziMinimi) || 0)),
          eserciziSvolti: tel.exercises.svolti,
          friction: tel.friction.level,
          frictionScore: tel.friction.score,
          retrievabilityToday: tel.memory.retrievabilityToday,
          retrievabilityAtExam: tel.memory.retrievabilityAtExam,
          ...(relatedCount > 0 ? { relatedCount } : {}),
          ...(remindersCount > 0 ? { remindersCount } : {})
        };
      });
      const activeReminders = checklist.reminders
        .filter((r) => !r.done)
        .slice(0, 15)
        .map((r) => ({ sfidaId: r.sfidaId, text: r.text, pinned: !!r.pinned }));
      return {
        materiaId: m.id,
        nome: m.nome,
        cfu: Number(m.cfu) || 6,
        formatoEsame: m.formatoEsame || 'SCRITTO_ORALE',
        perceivedDifficulty: Number(m.perceivedDifficulty) || 3,
        examDate: m.examDate || null,
        daysRemaining: q?.daysRemaining ?? null,
        status: q?.status || null,
        lateHours: q ? r2(q.lateHours) : 0,
        hoursRemaining: q ? r2(q.hoursRemaining) : work.oreResidue,
        workSplitHours: {
          sintesiResidue: work.oreSintesiResidue,
          studioResiduo: work.oreStudioResidue,
          eserciziResidui: work.oreEserciziResidue
        },
        ...(checklist.topErrors.length > 0
          ? { topErrors: checklist.topErrors.map(({ id, label, count }) => ({ id, label, count })) }
          : {}),
        ...(activeReminders.length > 0 ? { examRemindersActive: activeReminders } : {}),
        sfide
      };
    })
  };

  const lines = [
    '# ArachnoForge — Dossier Accademico Strategico (V46)',
    '',
    'Agisci come tutor universitario esperto di pianificazione, FSRS e carico cognitivo.',
    'Analizza il profilo accademico JSON qui sotto (materie attive, nodi, ritardi, attrito, esercizi e ritmi reali calibrati) e proponi:',
    '1) Una diagnosi sintetica dei punti critici e dei colli di bottiglia;',
    '2) Una patch JSON valida per correggere stime sballate, target esercizi, durata blocchi o il piano di domani.',
    '',
    goalNote && goalNote.trim() ? `## Richiesta specifica dello studente\n${goalNote.trim()}\n` : '',
    '## Regole rigorose per il JSON di risposta',
    `Rispondi con un blocco \`\`\`json esattamente in questo schema:`,
    '```json',
    JSON.stringify(
      {
        schema: PATCH_SCHEMA_VERSION,
        summary: 'Diagnosi sintetica in 2-3 frasi',
        insights: ['Punto chiave 1', 'Punto chiave 2'],
        operations: [
          {
            op: 'update_node',
            materiaId: '<ID_MATERIA_ESISTENTE>',
            sfidaId: '<ID_SFIDA_ESISTENTE>',
            patch: { oreStimate: 4, difficulty: 'HARD', eserciziMinimi: 10 },
            reason: 'Spiegazione breve'
          },
          {
            op: 'update_settings',
            patch: { focusTime: 30, giorniRiposo: [7] },
            reason: 'Spiegazione breve'
          }
        ]
      },
      null,
      2
    ),
    '```',
    '',
    'Vincoli di sicurezza:',
    '- Usa ESCLUSIVAMENTE gli ID (`materiaId`, `sfidaId`) presenti nel Dossier: mai inventare ID;',
    '- Operazioni consentite (`op`): `update_node` (`oreStimate`, `difficulty`, `eserciziMinimi`, `pagineAppuntiPreviste`, `obiettivo`), `add_node` (`materiaId`, `parentId?`, `node: { nome, obiettivo?, oreStimate?, difficulty?, eserciziMinimi? }`), `append_note` (`materiaId`, `sfidaId`, `text`), `update_materia` (`examDate`, `perceivedDifficulty`), `update_settings` (`focusTime`, `shortBreakTime`, `longBreakTime`, `capacitaManuale`, `giorniRiposo`), `set_tomorrow_plan` (`dateKey`, `oraInizio`, `nota`, `items`);',
    '- NON includere modifiche non necessarie: proponi solo correttivi concreti e motivati.',
    '',
    '## Stato Accademico Corrente',
    '```json',
    JSON.stringify(payload, null, 2),
    '```'
  ].filter((x) => x !== '');

  return lines.join('\n');
}

function addChange(changes, field, label, before, after) {
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  changes.push({ field, label, before, after });
}

/**
 * Parsifica e valida la risposta dell'IA rispetto allo stato corrente, applicando
 * una whitelist ferrea e generando anteprime diff `Prima -> Dopo`.
 */
export function parseIntelligencePatch(rawText, state, { todayKey = todayDateOnlyKey() } = {}) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Incolla la risposta JSON dell’IA prima di analizzare.', operations: [], rejected: [], insights: [], summary: '' };
  }

  let data = null;
  let parsedOk = false;
  let firstError = null;
  for (const candidate of jsonCandidates(trimmed)) {
    try {
      data = JSON.parse(candidate);
      parsedOk = true;
      break;
    } catch (err) {
      if (!firstError) firstError = err;
    }
  }
  if (!parsedOk || !data || typeof data !== 'object' || Array.isArray(data)) {
    return {
      valid: false,
      error: `JSON non valido: verifica di aver copiato tutto il blocco di risposta. (${firstError?.message || 'formato inatteso'})`,
      operations: [],
      rejected: [],
      insights: [],
      summary: ''
    };
  }

  const materie = Array.isArray(state?.materie) ? state.materie : [];
  const matById = new Map(materie.filter(Boolean).map((m) => [m.id, m]));
  const rawOps = Array.isArray(data.operations) ? data.operations : [];
  const operations = [];
  const rejected = [];
  const seenAddedNamesByMat = new Map();
  let addNodeCount = 0;

  rawOps.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      rejected.push(`Operazione #${idx + 1}: formato non valido.`);
      return;
    }
    const op = String(raw.op || '').trim();
    const reason = typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 220) : '';

    if (op === 'update_node') {
      const m = matById.get(raw.materiaId);
      const s = m && Array.isArray(m.sfide) ? m.sfide.find((x) => x && x.id === raw.sfidaId) : null;
      if (!m || !s) {
        rejected.push(`update_node #${idx + 1}: materiaId o sfidaId inesistente.`);
        return;
      }
      const p = raw.patch && typeof raw.patch === 'object' ? raw.patch : {};
      const cleanPatch = {};
      const changes = [];
      if ('oreStimate' in p) {
        const ore = Number(p.oreStimate);
        if (Number.isFinite(ore) && ore > 0) {
          const val = clamp(Math.round(ore * 2) / 2, 0.5, 100);
          cleanPatch.oreStimate = val;
          addChange(changes, 'oreStimate', 'Ore previste', Number(s.oreStimate) || 0, val);
        }
      }
      if ('difficulty' in p && VALID_DIFFICULTIES.has(String(p.difficulty).toUpperCase())) {
        const val = String(p.difficulty).toUpperCase();
        cleanPatch.difficulty = val;
        addChange(changes, 'difficulty', 'Difficoltà', s.difficulty, val);
      }
      if ('eserciziMinimi' in p) {
        const ex = Number(p.eserciziMinimi);
        if (Number.isFinite(ex) && ex >= 0) {
          const val = clamp(Math.round(ex), 0, 500);
          cleanPatch.eserciziMinimi = val;
          addChange(changes, 'eserciziMinimi', 'Esercizi minimi', Math.round(Number(s.eserciziMinimi) || 0), val);
        }
      }
      if ('pagineAppuntiPreviste' in p) {
        const pg = Number(p.pagineAppuntiPreviste);
        if (Number.isFinite(pg) && pg >= 0) {
          const val = clamp(Math.round(pg), 0, 2000);
          cleanPatch.pagineAppuntiPreviste = val;
          addChange(changes, 'pagineAppuntiPreviste', 'Pagine appunti previste', Math.round(Number(s.pagineAppuntiPreviste) || 0), val);
        }
      }
      if ('obiettivo' in p && typeof p.obiettivo === 'string') {
        const val = p.obiettivo.trim().slice(0, 240);
        cleanPatch.obiettivo = val;
        addChange(changes, 'obiettivo', 'Obiettivo', s.obiettivo || '', val);
      }
      if (changes.length === 0) return;
      operations.push({
        id: `op_${idx}_node_${s.id}`,
        op,
        materiaId: m.id,
        sfidaId: s.id,
        label: `Argomento · ${s.nome}`,
        targetLabel: m.nome,
        patch: cleanPatch,
        changes,
        reason
      });
      return;
    }

    if (op === 'update_materia') {
      const m = matById.get(raw.materiaId);
      if (!m || m.examPassed) {
        rejected.push(`update_materia #${idx + 1}: materia non trovata o già superata.`);
        return;
      }
      const p = raw.patch && typeof raw.patch === 'object' ? raw.patch : {};
      const cleanPatch = {};
      const changes = [];
      if ('examDate' in p) {
        const dk = p.examDate === null || p.examDate === '' ? null : String(p.examDate).slice(0, 10);
        if (dk === null || isValidDateKey(dk)) {
          cleanPatch.examDate = dk;
          addChange(changes, 'examDate', 'Data appello', m.examDate || '—', dk || '—');
        }
      }
      if ('perceivedDifficulty' in p) {
        const pd = Number(p.perceivedDifficulty);
        if (Number.isFinite(pd)) {
          const val = clamp(Math.round(pd), 1, 5);
          cleanPatch.perceivedDifficulty = val;
          addChange(changes, 'perceivedDifficulty', 'Difficoltà percepita', Number(m.perceivedDifficulty) || 3, val);
        }
      }
      if (changes.length === 0) return;
      operations.push({
        id: `op_${idx}_mat_${m.id}`,
        op,
        materiaId: m.id,
        label: `Materia · ${m.nome}`,
        targetLabel: `${m.cfu} CFU`,
        patch: cleanPatch,
        changes,
        reason
      });
      return;
    }

    if (op === 'update_settings') {
      const cur = state?.settings || {};
      const p = raw.patch && typeof raw.patch === 'object' ? raw.patch : {};
      const cleanPatch = {};
      const changes = [];
      if ('focusTime' in p) {
        const v = Number(p.focusTime);
        if (Number.isFinite(v)) {
          const val = clamp(Math.round(v), 10, 90);
          cleanPatch.focusTime = val;
          addChange(changes, 'focusTime', 'Durata blocco Focus', `${cur.focusTime || 25} min`, `${val} min`);
        }
      }
      if ('shortBreakTime' in p) {
        const v = Number(p.shortBreakTime);
        if (Number.isFinite(v)) {
          const val = clamp(Math.round(v), 3, 30);
          cleanPatch.shortBreakTime = val;
          addChange(changes, 'shortBreakTime', 'Pausa breve', `${cur.shortBreakTime || 5} min`, `${val} min`);
        }
      }
      if ('longBreakTime' in p) {
        const v = Number(p.longBreakTime);
        if (Number.isFinite(v)) {
          const val = clamp(Math.round(v), 10, 45);
          cleanPatch.longBreakTime = val;
          addChange(changes, 'longBreakTime', 'Pausa lunga', `${cur.longBreakTime || 15} min`, `${val} min`);
        }
      }
      if ('capacitaManuale' in p) {
        if (p.capacitaManuale === null || p.capacitaManuale === '') {
          cleanPatch.capacitaManuale = null;
          addChange(changes, 'capacitaManuale', 'Capacità giornaliera', cur.capacitaManuale ?? 'auto', 'auto');
        } else {
          const v = Number(p.capacitaManuale);
          if (Number.isFinite(v) && v >= 0.5 && v <= 12) {
            const val = Math.round(v * 4) / 4;
            cleanPatch.capacitaManuale = val;
            addChange(changes, 'capacitaManuale', 'Capacità giornaliera', cur.capacitaManuale ?? 'auto', `${val}h`);
          }
        }
      }
      if ('giorniRiposo' in p && Array.isArray(p.giorniRiposo)) {
        const val = p.giorniRiposo
          .map(Number)
          .filter((n, i, arr) => Number.isInteger(n) && n >= 1 && n <= 7 && arr.indexOf(n) === i)
          .slice(0, 3)
          .sort((a, b) => a - b);
        cleanPatch.giorniRiposo = val;
        addChange(changes, 'giorniRiposo', 'Giorni di riposo', (cur.giorniRiposo || []).join(',') || 'nessuno', val.join(',') || 'nessuno');
      }
      if (changes.length === 0) return;
      operations.push({
        id: `op_${idx}_settings`,
        op,
        label: 'Impostazioni studio',
        targetLabel: 'Karen OS Settings',
        patch: cleanPatch,
        changes,
        reason
      });
      return;
    }

    if (op === 'set_tomorrow_plan') {
      const candidatePlan = raw.plan && typeof raw.plan === 'object' ? raw.plan : {};
      const normalized = normalizeTomorrowPlan({
        ...candidatePlan,
        items: (Array.isArray(candidatePlan.items) ? candidatePlan.items : []).filter((it) => it && matById.has(it.materiaId))
      });
      if (!normalized || normalized.dateKey < todayKey) {
        rejected.push(`set_tomorrow_plan #${idx + 1}: data non valida o passata.`);
        return;
      }
      operations.push({
        id: `op_${idx}_tomorrow`,
        op,
        label: `Piano del ${normalized.dateKey}`,
        targetLabel: `${normalized.items.length} blocchi`,
        plan: normalized,
        changes: [
          {
            field: 'tomorrowPlan',
            label: 'Blocchi pianificati',
            before: state?.tomorrowPlan?.dateKey || 'nessuno',
            after: `${normalized.dateKey} (${normalized.items.length} materie)`
          }
        ],
        reason
      });
      return;
    }

    if (op === 'add_node') {
      if (addNodeCount >= 10) {
        rejected.push(`add_node #${idx + 1}: limite massimo di 10 nuovi argomenti per patch raggiunto.`);
        return;
      }
      const m = matById.get(raw.materiaId);
      if (!m || m.examPassed) {
        rejected.push(`add_node #${idx + 1}: materiaId inesistente o esame già superato.`);
        return;
      }
      const n = raw.node && typeof raw.node === 'object' ? raw.node : {};
      const nome = typeof n.nome === 'string' ? n.nome.trim().slice(0, 120) : '';
      if (!nome) {
        rejected.push(`add_node #${idx + 1}: nome argomento mancante.`);
        return;
      }
      const parentId = typeof raw.parentId === 'string' && raw.parentId.trim() ? raw.parentId.trim() : null;
      if (parentId && !(Array.isArray(m.sfide) ? m.sfide : []).some((x) => x && x.id === parentId)) {
        rejected.push(`add_node #${idx + 1}: parentId inesistente nella materia "${m.nome}".`);
        return;
      }
      const lower = nome.toLowerCase();
      const existingNames = new Set((Array.isArray(m.sfide) ? m.sfide : []).filter(Boolean).map((x) => String(x.nome || '').trim().toLowerCase()));
      const stagedNames = seenAddedNamesByMat.get(m.id) || new Set();
      if (existingNames.has(lower) || stagedNames.has(lower)) {
        rejected.push(`add_node #${idx + 1}: argomento "${nome}" già presente in "${m.nome}".`);
        return;
      }
      stagedNames.add(lower);
      seenAddedNamesByMat.set(m.id, stagedNames);
      addNodeCount += 1;

      const oreRaw = Number(n.oreStimate);
      const oreStimate = Number.isFinite(oreRaw) && oreRaw > 0 ? clamp(Math.round(oreRaw * 2) / 2, 0.5, 100) : 2;
      const exRaw = Number(n.eserciziMinimi);
      const eserciziMinimi = Number.isFinite(exRaw) && exRaw >= 0 ? clamp(Math.round(exRaw), 0, 500) : 0;
      const diffRaw = String(n.difficulty || '').toUpperCase();
      const difficulty = VALID_DIFFICULTIES.has(diffRaw) ? diffRaw : DIFFICULTY.MEDIUM;
      const obiettivo = typeof n.obiettivo === 'string' ? n.obiettivo.trim().slice(0, 240) : '';

      operations.push({
        id: `op_${idx}_add_${m.id}`,
        op,
        materiaId: m.id,
        parentId,
        label: `Nuovo argomento: ${nome}`,
        targetLabel: parentId ? `${m.nome} (sotto-argomento)` : m.nome,
        node: { nome, obiettivo, oreStimate, eserciziMinimi, difficulty },
        changes: [
          {
            field: 'sfide',
            label: 'Aggiungi al Web-Matrix',
            before: 'assente',
            after: `${nome} (${oreStimate}h${eserciziMinimi > 0 ? `, ${eserciziMinimi} es.` : ''}, ${difficulty})`
          }
        ],
        reason
      });
      return;
    }

    if (op === 'append_note') {
      const m = matById.get(raw.materiaId);
      const s = m && Array.isArray(m.sfide) ? m.sfide.find((x) => x && x.id === raw.sfidaId) : null;
      if (!m || !s) {
        rejected.push(`append_note #${idx + 1}: materiaId o sfidaId inesistente.`);
        return;
      }
      const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, 1200) : '';
      if (!text) {
        rejected.push(`append_note #${idx + 1}: testo della nota vuoto.`);
        return;
      }
      operations.push({
        id: `op_${idx}_note_${s.id}`,
        op,
        materiaId: m.id,
        sfidaId: s.id,
        label: `${m.nome} · ${s.nome}`,
        targetLabel: 'Nota tattica K.A.R.E.N. (accoda senza sovrascrivere)',
        text,
        changes: [
          {
            field: 'note',
            label: 'Appunti del nodo',
            before: s.note ? `${s.note.length} car.` : 'vuoti',
            after: `+${text.length} car. accodati`
          }
        ],
        reason
      });
      return;
    }

    rejected.push(`Operazione "${op || '?'}" non consentita dalla whitelist di sicurezza.`);
  });

  const insights = Array.isArray(data.insights)
    ? data.insights.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 260)).slice(0, 8)
    : [];
  const summary = typeof data.summary === 'string' ? data.summary.trim().slice(0, 600) : '';

  return {
    valid: true,
    error: null,
    summary,
    insights,
    operations,
    rejected
  };
}

/**
 * Applica in modo puro un elenco di operazioni validate da `parseIntelligencePatch`.
 * Ritorna `{ nextState, appliedCount, rollbackSnapshot }`.
 */
export function applyIntelligencePatch(state, operations = [], { todayKey = todayDateOnlyKey() } = {}) {
  const ops = Array.isArray(operations) ? operations.filter(Boolean) : [];
  const rollbackSnapshot = {
    materie: state.materie,
    settings: state.settings,
    tomorrowPlan: state.tomorrowPlan
  };
  if (ops.length === 0) {
    return { nextState: state, appliedCount: 0, rollbackSnapshot };
  }

  let nextMaterie = [...(Array.isArray(state.materie) ? state.materie : [])];
  let nextSettings = state.settings;
  let nextTomorrowPlan = state.tomorrowPlan;
  let appliedCount = 0;

  ops.forEach((opObj) => {
    if (opObj.op === 'update_node') {
      nextMaterie = nextMaterie.map((m) => {
        if (m.id !== opObj.materiaId) return m;
        let touched = false;
        const sfide = (m.sfide || []).map((s) => {
          if (s.id !== opObj.sfidaId) return s;
          touched = true;
          return { ...s, ...opObj.patch };
        });
        if (touched) appliedCount += 1;
        return touched ? { ...m, sfide } : m;
      });
    } else if (opObj.op === 'update_materia') {
      nextMaterie = nextMaterie.map((m) => {
        if (m.id !== opObj.materiaId || m.examPassed) return m;
        appliedCount += 1;
        let merged = { ...m, ...opObj.patch };
        if ('examDate' in opObj.patch) {
          const data = opObj.patch.examDate;
          const lista = Array.isArray(m.appelli) ? m.appelli : [];
          const target = lista.find((a) => a.id === m.appelloTargetId) || null;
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
          merged = syncAppelli(merged);
          const nextPlan = planningExamDate(merged, todayKey);
          merged = { ...merged, sfide: rescheduleMateriaReviews(merged.sfide, nextPlan, todayKey) };
        }
        return merged;
      });
    } else if (opObj.op === 'update_settings') {
      nextSettings = sanitizeSettings({ ...nextSettings, ...opObj.patch });
      appliedCount += 1;
    } else if (opObj.op === 'set_tomorrow_plan' && opObj.plan) {
      nextTomorrowPlan = normalizeTomorrowPlan(opObj.plan);
      if (nextTomorrowPlan) appliedCount += 1;
    } else if (opObj.op === 'add_node' && opObj.node) {
      nextMaterie = nextMaterie.map((m) => {
        if (m.id !== opObj.materiaId || m.examPassed) return m;
        const list = Array.isArray(m.sfide) ? m.sfide : [];
        const dup = list.some((x) => x && String(x.nome || '').trim().toLowerCase() === opObj.node.nome.toLowerCase());
        if (dup) return m;
        const newNode = createSfida({
          nome: opObj.node.nome,
          obiettivo: opObj.node.obiettivo,
          oreStimate: opObj.node.oreStimate,
          eserciziMinimi: opObj.node.eserciziMinimi,
          parentId: opObj.parentId || null,
          difficulty: opObj.node.difficulty
        });
        appliedCount += 1;
        return { ...m, sfide: [...list, newNode] };
      });
    } else if (opObj.op === 'append_note' && opObj.text) {
      const at = nowIso();
      nextMaterie = nextMaterie.map((m) => {
        if (m.id !== opObj.materiaId) return m;
        let touched = false;
        const sfide = (m.sfide || []).map((s) => {
          if (!s || s.id !== opObj.sfidaId) return s;
          touched = true;
          const prevNote = typeof s.note === 'string' ? s.note.trimEnd() : '';
          const block = prevNote
            ? `${prevNote}\n\n--- Nota K.A.R.E.N. Bridge (${todayKey}) ---\n${opObj.text}`
            : opObj.text;
          const noteLog = [...(Array.isArray(s.noteLog) ? s.noteLog : []), { at, caratteri: block.length, fonte: 'IA' }].slice(-12);
          return { ...s, note: block, noteAggiornataAt: at, noteLog };
        });
        if (touched) appliedCount += 1;
        return touched ? { ...m, sfide } : m;
      });
    }
  });

  return {
    nextState: {
      ...state,
      materie: nextMaterie,
      settings: nextSettings,
      tomorrowPlan: nextTomorrowPlan
    },
    appliedCount,
    rollbackSnapshot
  };
}
