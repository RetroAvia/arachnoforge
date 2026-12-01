// =====================================================================
// ArachnoForge — src/utils/aiEnrichNodes.js (V45)
// ARRICCHISCI ARGOMENTI ESISTENTI CON L'IA:
// Permette di compilare in blocco su nodi già creati `eserciziMinimi`,
// `oreStimate`, `difficulty`, `obiettivo` e `pagineAppuntiPreviste`
// senza mai toccare avanzamento, ore tracciate, appunti o esercizi svolti.
// =====================================================================
import { jsonCandidates } from './aiIndexParser.js';
import { nodeCodes, nodePath } from './aiNotes.js';
import { DIFFICULTY } from './xpEngine.js';

export const ENRICH_FIELDS = ['eserciziMinimi', 'oreStimate', 'difficulty', 'obiettivo', 'pagineAppuntiPreviste'];
const VALID_DIFF = new Set([DIFFICULTY.EASY, DIFFICULTY.MEDIUM, DIFFICULTY.HARD]);

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Ritorna l'elenco delle chiavi utili ancora mancanti su un nodo.
 */
export function nodeMissingEnrichFields(sfida, { haScritto = true } = {}) {
  if (!sfida || typeof sfida !== 'object') return [];
  const missing = [];
  if (haScritto && !(Number(sfida.eserciziMinimi) > 0)) missing.push('eserciziMinimi');
  if (!String(sfida.obiettivo || '').trim()) missing.push('obiettivo');
  if (!(Number(sfida.oreStimate) > 0)) missing.push('oreStimate');
  return missing;
}

/**
 * Prompt compatto calibrato per ingegneria / corsi universitari, pronto da
 * copiare su Claude/ChatGPT/Gemini o da inviare direttamente via Gemini BYOK.
 */
export function buildAiEnrichPrompt({ materia, sfide, onlyMissing = true, formato = null } = {}) {
  const tutte = Array.isArray(materia?.sfide) ? materia.sfide : [];
  const codici = nodeCodes(tutte);
  const target = (Array.isArray(sfide) ? sfide : []).filter((s) => s && codici.has(s.id));
  const nomeMateria = String(materia?.nome || 'la materia').trim();
  const cfu = Number(materia?.cfu) || 6;
  const haScritto = formato ? !!formato.haScritto : true;

  const list = target.map((s) => {
    const code = codici.get(s.id);
    const path = nodePath(s, tutte);
    const cur = [];
    if (Number(s.oreStimate) > 0) cur.push(`ore=${s.oreStimate}`);
    if (s.difficulty) cur.push(`diff=${s.difficulty}`);
    if (Number(s.eserciziMinimi) > 0) cur.push(`eserciziMinimi=${s.eserciziMinimi}`);
    if (String(s.obiettivo || '').trim()) cur.push(`obiettivo="${String(s.obiettivo).trim().slice(0, 80)}"`);
    return `- [${code}] ${path}${cur.length ? ` (${cur.join(', ')})` : ''}`;
  });

  return [
    `Sei un tutor universitario esperto (Ingegneria / materie STEM). Analizza questi argomenti già presenti nel programma di "${nomeMateria}" (${cfu} CFU${formato?.label ? `, esame: ${formato.label}` : ''}) e stima i metadati operativi.`,
    '',
    onlyMissing
      ? 'Obiettivo: compila soprattutto i campi mancanti (`eserciziMinimi`, `obiettivo`, eventuale `pagineAppuntiPreviste`) e proponi `oreStimate`/`difficulty` realistiche.'
      : 'Obiettivo: ricalibra in modo realistico `eserciziMinimi`, `oreStimate`, `difficulty`, `obiettivo` e `pagineAppuntiPreviste` per ciascun argomento.',
    haScritto
      ? '- `eserciziMinimi`: intero >= 0. Stima quanti esercizi / temi d’esame pratici servono davvero per padroneggiare quell’argomento allo scritto (usa 0 per capitoli puramente introduttivi o di sola teoria).'
      : '- `eserciziMinimi`: intero >= 0 (0 se è solo esposizione teorica/orale).',
    '- `oreStimate`: numero positivo (step 0.5, es. 1.5, 3, 6) per il solo studio teorico.',
    '- `difficulty`: "EASY", "MEDIUM" o "HARD".',
    '- `obiettivo`: massimo 1 frase concreta su cosa significa saperlo fare all’esame.',
    '- `pagineAppuntiPreviste`: intero opzionale (pagine sintetiche di appunti necessarie, oppure ometti).',
    '',
    `ARGOMENTI (${target.length}):`,
    ...list,
    '',
    'FORMATO RISPOSTA — rispondi ESCLUSIVAMENTE con un blocco JSON valido, senza testo extra:',
    '```json',
    JSON.stringify(
      {
        updates: [
          {
            code: 'codice',
            nome: 'Titolo argomento',
            eserciziMinimi: haScritto ? 8 : 0,
            oreStimate: 3.5,
            difficulty: 'MEDIUM',
            obiettivo: 'Saper impostare e risolvere gli esercizi standard e spiegare le ipotesi.',
            pagineAppuntiPreviste: 10
          }
        ]
      },
      null,
      2
    ),
    '```'
  ].join('\n');
}

const FIELD_LABELS = {
  eserciziMinimi: 'Esercizi minimi',
  oreStimate: 'Ore previste',
  difficulty: 'Difficoltà',
  obiettivo: 'Obiettivo',
  pagineAppuntiPreviste: 'Pagine appunti previste'
};

/**
 * Parsifica la risposta JSON dell'IA e produce diff `Prima -> Dopo` sicuri
 * senza mai toccare avanzamento, stato di completamento, appunti o timer.
 */
export function parseAiEnrichResponse(rawText, sfide, { onlyMissing = true } = {}) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Incolla prima la risposta JSON dell’IA.', items: [], skippedCount: 0 };
  }

  let data = null;
  let ok = false;
  let firstErr = null;
  for (const cand of jsonCandidates(trimmed)) {
    try {
      data = JSON.parse(cand);
      ok = true;
      break;
    } catch (err) {
      if (!firstErr) firstErr = err;
    }
  }
  if (!ok || !data) {
    return {
      valid: false,
      error: `JSON non valido: verifica di aver copiato tutta la risposta. (${firstErr?.message || 'formato inatteso'})`,
      items: [],
      skippedCount: 0
    };
  }

  let rawList = null;
  if (Array.isArray(data)) rawList = data;
  else if (data && typeof data === 'object') {
    for (const k of ['updates', 'nodes', 'items', 'argomenti', 'sfide']) {
      if (Array.isArray(data[k])) {
        rawList = data[k];
        break;
      }
    }
  }
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return { valid: false, error: 'Atteso un array JSON o un oggetto con chiave "updates".', items: [], skippedCount: 0 };
  }

  const list = (Array.isArray(sfide) ? sfide : []).filter((s) => s && s.id);
  const codici = nodeCodes(list);
  const byId = new Map(list.map((s) => [s.id, s]));
  const byCode = new Map([...codici.entries()].map(([id, code]) => [code.toLowerCase(), byId.get(id)]));
  const byName = new Map();
  list.forEach((s) => {
    const k = normName(s.nome);
    if (k && !byName.has(k)) byName.set(k, s);
  });

  const items = [];
  const seen = new Set();
  let skippedCount = 0;

  rawList.forEach((raw) => {
    if (!raw || typeof raw !== 'object') {
      skippedCount += 1;
      return;
    }
    const rawId = typeof raw.sfidaId === 'string' ? raw.sfidaId.trim() : typeof raw.id === 'string' ? raw.id.trim() : '';
    const rawCode = typeof raw.code === 'string' ? raw.code.trim().toLowerCase().replace(/^\[|\]$/g, '') : '';
    const rawName = normName(raw.nome || raw.title || raw.argomento || '');

    const target = (rawId && byId.get(rawId)) || (rawCode && byCode.get(rawCode)) || (rawName && byName.get(rawName)) || null;
    if (!target || seen.has(target.id)) {
      skippedCount += 1;
      return;
    }

    const patch = {};
    const changes = [];
    const pushDiff = (field, before, after) => {
      if (before === after) return;
      patch[field] = after;
      changes.push({ field, label: FIELD_LABELS[field] || field, before, after });
    };

    if ('eserciziMinimi' in raw && raw.eserciziMinimi != null) {
      const ex = Number(raw.eserciziMinimi);
      const cur = Math.max(0, Math.round(Number(target.eserciziMinimi) || 0));
      if (Number.isFinite(ex) && ex >= 0 && (!onlyMissing || cur === 0)) {
        const val = clamp(Math.round(ex), 0, 500);
        pushDiff('eserciziMinimi', cur, val);
      }
    }

    if ('oreStimate' in raw && raw.oreStimate != null) {
      const ore = Number(raw.oreStimate);
      const cur = Number(target.oreStimate) || 0;
      if (Number.isFinite(ore) && ore > 0 && (!onlyMissing || cur <= 0)) {
        const val = clamp(Math.round(ore * 2) / 2, 0.5, 100);
        pushDiff('oreStimate', cur, val);
      }
    }

    if ('difficulty' in raw || 'difficolta' in raw) {
      const d = String(raw.difficulty ?? raw.difficolta ?? '')
        .trim()
        .toUpperCase();
      const cur = target.difficulty || DIFFICULTY.MEDIUM;
      if (VALID_DIFF.has(d) && !onlyMissing) {
        pushDiff('difficulty', cur, d);
      }
    }

    if ('obiettivo' in raw && typeof raw.obiettivo === 'string') {
      const cur = String(target.obiettivo || '').trim();
      const val = raw.obiettivo.trim().slice(0, 240);
      if (val && (!onlyMissing || !cur)) {
        pushDiff('obiettivo', cur || '—', val);
      }
    }

    if ('pagineAppuntiPreviste' in raw && raw.pagineAppuntiPreviste != null) {
      const pg = Number(raw.pagineAppuntiPreviste);
      const cur = Math.max(0, Math.round(Number(target.pagineAppuntiPreviste) || 0));
      if (Number.isFinite(pg) && pg >= 0 && (!onlyMissing || cur === 0)) {
        const val = clamp(Math.round(pg), 0, 2000);
        pushDiff('pagineAppuntiPreviste', cur, val);
      }
    }

    if (changes.length > 0) {
      seen.add(target.id);
      items.push({ sfidaId: target.id, nome: target.nome, patch, changes });
    }
  });

  return { valid: true, error: null, items, skippedCount };
}
