// =====================================================================
// ArachnoForge — src/utils/ankiBridge.js (V51)
// Logica pura per l'integrazione 100% Anki FSRS <-> ArachnoForge:
//  - Impostazioni & stato normalizzato (non distruttivo)
//  - Auto-matching intelligente tra `materia` / `sfida` e mazzi Anki
//  - Aggregazione & import idempotente delle sessioni (zero doppi conteggi)
//  - Riassunto metriche FSRS per argomento
//  - Sanitizzazione HTML sicura per il viewer in-app di carte Anki
// =====================================================================
import { isValidDateKey } from './dateUtils.js';

export const DEFAULT_ANKI_CONNECT_URL = 'http://127.0.0.1:8765';
export const DEFAULT_ANKI_CORS_ORIGINS = [
  'https://arachnoforge.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
];

export const DEFAULT_ANKI_SETTINGS = {
  enabled: true,
  ankiconnectUrl: DEFAULT_ANKI_CONNECT_URL,
  autoSyncOnFocus: true,
  autoCreditSessions: true,
  autoMatchFallback: true
};

export function createDefaultAnkiState() {
  return {
    deckTelemetry: [],
    dailyReviews: [],
    lastSyncedAt: null,
    lastSyncSource: null,
    lastImportedRevlogId: 0,
    importedByDaySfida: {}
  };
}

export function sanitizeAnkiSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let url = typeof src.ankiconnectUrl === 'string' ? src.ankiconnectUrl.trim() : '';
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?(\/.*)?$/i.test(url)) {
    url = DEFAULT_ANKI_CONNECT_URL;
  }
  url = url.replace(/\/+$/, '');
  return {
    enabled: src.enabled !== false,
    ankiconnectUrl: url,
    autoSyncOnFocus: src.autoSyncOnFocus !== false,
    autoCreditSessions: src.autoCreditSessions !== false,
    autoMatchFallback: src.autoMatchFallback !== false
  };
}

export function sanitizeSfidaAnkiDecks(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 260);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

function finiteOrNull(v) {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? n : null;
}

function nonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function nonNegNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0;
}

export function normalizeDeckTelemetryRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const deckName = String(raw.deck_name ?? raw.deckName ?? '').trim();
  if (!deckName || deckName === 'Default') return null;
  const earliest = raw.earliest_due_date ?? raw.earliestDueDate ?? null;
  return {
    deckName,
    totalCards: nonNegInt(raw.total_cards ?? raw.totalCards),
    dueToday: nonNegInt(raw.due_today ?? raw.dueToday),
    learningCards: nonNegInt(raw.learning_cards ?? raw.learningCards),
    newCards: nonNegInt(raw.new_cards ?? raw.newCards),
    reviewCards: nonNegInt(raw.review_cards ?? raw.reviewCards),
    hardCards: nonNegInt(raw.hard_cards ?? raw.hardCards),
    avgStability: finiteOrNull(raw.avg_stability ?? raw.avgStability),
    avgDifficulty: finiteOrNull(raw.avg_difficulty ?? raw.avgDifficulty),
    retention14d: finiteOrNull(raw.retention_14d ?? raw.retention14d),
    reviews14d: nonNegInt(raw.reviews_14d ?? raw.reviews14d),
    minutes14d: nonNegNum(raw.minutes_14d ?? raw.minutes14d),
    earliestDueDate: typeof earliest === 'string' && isValidDateKey(earliest) ? earliest : null
  };
}

export function normalizeDailyReviewRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const day = String(raw.day ?? '').trim();
  const deckName = String(raw.deck_name ?? raw.deckName ?? '').trim();
  if (!isValidDateKey(day) || !deckName) return null;
  return {
    day,
    deckName,
    reviewCount: nonNegInt(raw.review_count ?? raw.reviewCount),
    studyMinutes: nonNegNum(raw.study_minutes ?? raw.studyMinutes),
    againCount: nonNegInt(raw.again_count ?? raw.againCount),
    goodOrEasyCount: nonNegInt(raw.good_or_easy_count ?? raw.goodOrEasyCount),
    maxRevlogId: Math.max(0, Math.round(Number(raw.max_revlog_id ?? raw.maxRevlogId) || 0))
  };
}

export function normalizeAnkiState(raw) {
  const base = createDefaultAnkiState();
  if (!raw || typeof raw !== 'object') return base;
  const deckTelemetry = Array.isArray(raw.deckTelemetry)
    ? raw.deckTelemetry.map(normalizeDeckTelemetryRow).filter(Boolean).slice(0, 300)
    : [];
  const dailyReviews = Array.isArray(raw.dailyReviews)
    ? raw.dailyReviews.map(normalizeDailyReviewRow).filter(Boolean).slice(-600)
    : [];
  const imported = {};
  if (raw.importedByDaySfida && typeof raw.importedByDaySfida === 'object') {
    const keys = Object.keys(raw.importedByDaySfida).sort().slice(-400);
    for (const k of keys) {
      const v = raw.importedByDaySfida[k];
      if (!v || typeof v !== 'object') continue;
      imported[k] = {
        minutes: nonNegNum(v.minutes),
        reviews: nonNegInt(v.reviews),
        maxRevlogId: Math.max(0, Math.round(Number(v.maxRevlogId) || 0))
      };
    }
  }
  const syncedAt = typeof raw.lastSyncedAt === 'string' && Number.isFinite(Date.parse(raw.lastSyncedAt))
    ? raw.lastSyncedAt
    : null;
  return {
    deckTelemetry,
    dailyReviews,
    lastSyncedAt: syncedAt,
    lastSyncSource: raw.lastSyncSource === 'live' || raw.lastSyncSource === 'cloud' ? raw.lastSyncSource : null,
    lastImportedRevlogId: Math.max(0, Math.round(Number(raw.lastImportedRevlogId) || 0)),
    importedByDaySfida: imported
  };
}

// ---------------------------------------------------------------------
// Auto-matching intelligente tra Materie/Sfide e Mazzi Anki
// ---------------------------------------------------------------------
const STOPWORDS = new Set([
  'di', 'del', 'della', 'delle', 'dei', 'degli', 'd', 'e', 'ed', 'o', 'per', 'in', 'nel', 'nella',
  'nelle', 'nei', 'il', 'la', 'le', 'i', 'gli', 'lo', 'un', 'una', 'uno', 'con', 'su', 'tra', 'fra',
  'da', 'al', 'alla', 'alle', 'ai', 'agli', 'a', 'l', 'anno', 'semestre', 'orale', 'scritto', 'corso'
]);

const STEM_ALIASES = {
  successioni: 'successione',
  funzioni: 'funzione',
  nozioni: 'fondamenti',
  base: 'fondamenti',
  continuit: 'continuita',
  limiti: 'limite',
  derivate: 'derivata',
  derivazione: 'derivata',
  integrali: 'integrale',
  integrazione: 'integrale',
  serie: 'serie',
  matrici: 'matrice',
  vettori: 'vettore',
  vettoriali: 'vettoriale',
  lineari: 'lineare',
  ortogonali: 'ortogonale',
  sezioni: 'sezione',
  proiezioni: 'proiezione',
  soluzioni: 'soluzione',
  equilibri: 'equilibrio',
  elementari: 'elementare',
  complessi: 'complesso',
  numerica: 'numerico',
  numeriche: 'numerico'
};

const SUBJECT_NOISE = new Set(['matematica', 'tecnico', 'lineare', 'analitica', 'generale', 'elementi', 'introduzione']);

export function normalizeMatchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+\s*\./g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenize(str, { stripSubjectNoise = false } = {}) {
  const clean = normalizeMatchText(str);
  if (!clean) return [];
  const out = [];
  for (const raw of clean.split(/\s+/)) {
    if (!raw || STOPWORDS.has(raw)) continue;
    if (stripSubjectNoise && SUBJECT_NOISE.has(raw)) continue;
    const mapped = STEM_ALIASES[raw] || raw;
    if (mapped.length >= 1) out.push(mapped);
  }
  return out;
}

function subjectTokens(name) {
  return tokenize(name, { stripSubjectNoise: true });
}

function deckMatchesSubject(materiaName, deckName) {
  const mTokens = subjectTokens(materiaName);
  if (!mTokens.length) return false;
  const parts = String(deckName || '').split('::');
  // Salta prefissi tipo "1 Anno::1 Semestre"
  const meaningfulParts = parts.filter((p) => !/^\d+\s*(anno|semestre|sem)$/i.test(p.trim()));
  if (!meaningfulParts.length) return false;
  const subjPart = meaningfulParts[0];
  const dTokens = subjectTokens(subjPart);
  if (!dTokens.length) return false;

  // Numeri di esame (es. Analisi 1 vs Analisi 2) devono coincidere se presenti in entrambi
  const mNums = mTokens.filter((t) => /^\d+$/.test(t));
  const dNums = dTokens.filter((t) => /^\d+$/.test(t));
  if (mNums.length && dNums.length && !mNums.some((n) => dNums.includes(n))) return false;

  const mSet = new Set(mTokens);
  const shared = dTokens.filter((t) => mSet.has(t));
  const sharedWords = shared.filter((t) => !/^\d+$/.test(t));
  if (sharedWords.length === 0) return false;
  // Se entrambi hanno numeri, ne serve almeno 1 condiviso
  if (mNums.length && dNums.length && !mNums.some((n) => dNums.includes(n))) return false;
  return true;
}

function extractTopicSegments(deckName) {
  const parts = String(deckName || '')
    .split('::')
    .map((s) => s.trim())
    .filter((p) => p && !/^\d+\s*(anno|semestre|sem)$/i.test(p));
  // Il primo elemento e' il nome della materia; il resto e' il path argomento
  return parts.length > 1 ? parts.slice(1) : [];
}

function scoreTopicMatch(sfidaNome, deckName) {
  const topicSegs = extractTopicSegments(deckName);
  if (topicSegs.length === 0) {
    // Mazzo monolitico per materia (es. "1 Anno::1 Semestre::Fisica")
    return 0.15;
  }
  const sTokens = tokenize(sfidaNome);
  if (!sTokens.length) return 0;
  const sSet = new Set(sTokens);
  const leafTokens = tokenize(topicSegs[topicSegs.length - 1]);
  const fullTokens = tokenize(topicSegs.join(' '));
  const leafSet = new Set(leafTokens);
  const fullSet = new Set(fullTokens);

  let leafHits = 0;
  for (const t of sSet) {
    if (leafSet.has(t)) leafHits += 1;
  }
  let fullHits = 0;
  for (const t of sSet) {
    if (fullSet.has(t)) fullHits += 1;
  }

  // Bonus specifico per equivalenza "Nozioni di Base" <-> "Fondamenti"
  const sfidaNorm = normalizeMatchText(sfidaNome);
  const leafNorm = normalizeMatchText(topicSegs[topicSegs.length - 1]);
  if (
    (sfidaNorm.includes('nozioni') && leafNorm.includes('fondamenti')) ||
    (sfidaNorm.includes('fondamenti') && leafNorm.includes('fondamenti'))
  ) {
    return 1.0;
  }

  if (leafHits === 0 && fullHits === 0) return 0;

  // Evita falsi positivi dove "Calcolo Differenziale" matcha "Calcolo Differenziale::Serie Numeriche"
  const extraLeafPenalty =
    leafTokens.length > 0 && leafHits === 0 && fullHits > 0
      ? 0.25
      : 0;

  const sRatio = leafHits / Math.max(1, sSet.size);
  const lRatio = leafHits / Math.max(1, leafSet.size);
  const exactLeafBonus = leafNorm === sfidaNorm ? 0.35 : 0;
  const isDifferenzialeOnSerie =
    sfidaNorm.includes('differenziale') && leafNorm.includes('serie');
  if (isDifferenzialeOnSerie) return 0;

  const base = leafHits > 0 ? Math.max(sRatio, lRatio) + 0.25 * Math.min(sRatio, lRatio) + exactLeafBonus : 0.35 * (fullHits / Math.max(1, sSet.size));
  return Math.max(0, Math.round((base - extraLeafPenalty) * 100) / 100);
}

/**
 * Suggerisce i mazzi Anki compatibili con una specifica sfida (argomento).
 * Supporta multi-mazzo (es. sia scritto sia orale di Analisi 1).
 */
export function suggestAnkiDecksForSfida(materia, sfida, deckNames, { minScore = 0.55, limit = 4 } = {}) {
  if (!materia || !sfida || !Array.isArray(deckNames) || deckNames.length === 0) return [];
  const scored = [];
  for (const deck of deckNames) {
    if (!deck || deck === 'Default') continue;
    if (!deckMatchesSubject(materia.nome, deck)) continue;
    const score = scoreTopicMatch(sfida.nome, deck);
    if (score >= minScore) {
      scored.push({ deckName: deck, score });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.deckName.localeCompare(b.deckName));
  return scored.slice(0, limit).map((x) => x.deckName);
}

/**
 * Restituisce tutti i mazzi della stessa materia (per menu di selezione manuale).
 */
export function listSubjectAnkiDecks(materia, deckNames) {
  if (!materia || !Array.isArray(deckNames)) return [];
  return deckNames
    .filter((d) => d && d !== 'Default' && deckMatchesSubject(materia.nome, d))
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Costruisce il piano non distruttivo di auto-collegamento per le sfide foglia
 * che non hanno ancora `ankiDecks` associati.
 */
export function buildAutoLinkPlan(materie, deckNames) {
  const list = Array.isArray(materie) ? materie : [];
  const decks = Array.isArray(deckNames) ? deckNames : [];
  const links = [];
  for (const m of list) {
    if (!m || !Array.isArray(m.sfide)) continue;
    const parentIds = new Set(m.sfide.map((s) => s?.parentId).filter(Boolean));
    for (const s of m.sfide) {
      if (!s || parentIds.has(s.id)) continue;
      const existing = sanitizeSfidaAnkiDecks(s.ankiDecks);
      if (existing.length > 0) continue;
      const suggested = suggestAnkiDecksForSfida(m, s, decks);
      if (suggested.length > 0) {
        links.push({
          materiaId: m.id,
          materiaNome: m.nome,
          sfidaId: s.id,
          sfidaNome: s.nome,
          decks: suggested
        });
      }
    }
  }
  return links;
}

/**
 * Riepilogo metriche FSRS aggregate per tutti i mazzi collegati a una sfida.
 */
export function computeSfidaAnkiSummary(sfida, deckTelemetryList) {
  const linked = sanitizeSfidaAnkiDecks(sfida?.ankiDecks);
  if (linked.length === 0) return null;
  const map = new Map();
  for (const row of Array.isArray(deckTelemetryList) ? deckTelemetryList : []) {
    if (row && row.deckName) map.set(row.deckName, row);
  }
  let totalCards = 0;
  let dueToday = 0;
  let learningCards = 0;
  let newCards = 0;
  let hardCards = 0;
  let reviews14d = 0;
  let minutes14d = 0;
  let stabSum = 0;
  let stabCnt = 0;
  let diffSum = 0;
  let diffCnt = 0;
  let retWeighted = 0;
  let retWeight = 0;
  let earliestDueDate = null;
  const matchedDecks = [];

  for (const name of linked) {
    const d = map.get(name);
    if (!d) continue;
    matchedDecks.push(d);
    totalCards += d.totalCards || 0;
    dueToday += d.dueToday || 0;
    learningCards += d.learningCards || 0;
    newCards += d.newCards || 0;
    hardCards += d.hardCards || 0;
    reviews14d += d.reviews14d || 0;
    minutes14d += d.minutes14d || 0;
    if (d.avgStability != null) {
      stabSum += d.avgStability;
      stabCnt += 1;
    }
    if (d.avgDifficulty != null) {
      diffSum += d.avgDifficulty;
      diffCnt += 1;
    }
    if (d.retention14d != null && d.reviews14d > 0) {
      retWeighted += d.retention14d * d.reviews14d;
      retWeight += d.reviews14d;
    }
    if (d.earliestDueDate && (!earliestDueDate || d.earliestDueDate < earliestDueDate)) {
      earliestDueDate = d.earliestDueDate;
    }
  }

  return {
    linkedDecks: linked,
    matchedCount: matchedDecks.length,
    totalCards,
    dueToday,
    learningCards,
    newCards,
    hardCards,
    reviews14d,
    minutes14d: Math.round(minutes14d * 10) / 10,
    avgStability: stabCnt > 0 ? Math.round((stabSum / stabCnt) * 100) / 100 : null,
    avgDifficulty: diffCnt > 0 ? Math.round((diffSum / diffCnt) * 100) / 100 : null,
    retention14d: retWeight > 0 ? Math.round((retWeighted / retWeight) * 10) / 10 : null,
    earliestDueDate
  };
}

/**
 * Converte la retention Anki (0..1) in rating Spider-Sense FSRS.
 */
export function retentionToReviewRating(retentionRatio) {
  const r = Number(retentionRatio);
  if (!Number.isFinite(r)) return 'MEDIUM';
  if (r >= 0.85) return 'EASY';
  if (r >= 0.65) return 'MEDIUM';
  return 'HARD';
}

/**
 * Aggrega i bucket `dailyReviews` per `(day, materiaId, sfidaId)` e calcola
 * solo i delta non ancora importati (idempotenza totale: zero doppi conteggi).
 */
export function aggregateAnkiReviewsForImport({
  dailyReviews,
  materie,
  importedByDaySfida = {},
  autoMatchFallback = true
}) {
  const reviews = Array.isArray(dailyReviews) ? dailyReviews : [];
  const mats = Array.isArray(materie) ? materie : [];
  if (reviews.length === 0 || mats.length === 0) return [];

  // Indice inverso esplicito: deckName -> [{ materiaId, materiaNome, sfidaId, sfidaNome }]
  const deckToTargets = new Map();
  const allDeckNamesSet = new Set(reviews.map((r) => r?.deckName).filter(Boolean));
  const allDeckNames = Array.from(allDeckNamesSet);

  for (const m of mats) {
    if (!m || !Array.isArray(m.sfide)) continue;
    for (const s of m.sfide) {
      if (!s) continue;
      for (const deck of sanitizeSfidaAnkiDecks(s.ankiDecks)) {
        const list = deckToTargets.get(deck) || [];
        list.push({ materiaId: m.id, materiaNome: m.nome, sfidaId: s.id, sfidaNome: s.nome });
        deckToTargets.set(deck, list);
      }
    }
  }

  // Fallback high-confidence solo per mazzi senza link esplicito
  if (autoMatchFallback) {
    for (const m of mats) {
      if (!m || !Array.isArray(m.sfide)) continue;
      const parentIds = new Set(m.sfide.map((s) => s?.parentId).filter(Boolean));
      for (const s of m.sfide) {
        if (!s || parentIds.has(s.id)) continue;
        const suggested = suggestAnkiDecksForSfida(m, s, allDeckNames, { minScore: 0.75, limit: 2 });
        for (const deck of suggested) {
          if (deckToTargets.has(deck)) continue;
          deckToTargets.set(deck, [{ materiaId: m.id, materiaNome: m.nome, sfidaId: s.id, sfidaNome: s.nome }]);
        }
      }
    }
  }

  const buckets = new Map();
  for (const row of reviews) {
    const norm = normalizeDailyReviewRow(row);
    if (!norm || norm.reviewCount <= 0) continue;
    const targets = deckToTargets.get(norm.deckName);
    if (!targets || targets.length === 0) continue;
    const target = targets[0];
    const key = `${norm.day}::${target.sfidaId}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        key,
        day: norm.day,
        materiaId: target.materiaId,
        materiaNome: target.materiaNome,
        sfidaId: target.sfidaId,
        sfidaNome: target.sfidaNome,
        totalReviews: 0,
        totalMinutes: 0,
        totalAgain: 0,
        maxRevlogId: 0
      };
      buckets.set(key, b);
    }
    b.totalReviews += norm.reviewCount;
    b.totalMinutes += norm.studyMinutes;
    b.totalAgain += norm.againCount;
    if (norm.maxRevlogId > b.maxRevlogId) b.maxRevlogId = norm.maxRevlogId;
  }

  const deltas = [];
  for (const b of buckets.values()) {
    const prev = importedByDaySfida[b.key] || { minutes: 0, reviews: 0, maxRevlogId: 0 };
    const totalMinRounded = Math.round(b.totalMinutes * 10) / 10;
    const deltaMinutesRaw = totalMinRounded - (Number(prev.minutes) || 0);
    const deltaReviews = b.totalReviews - (Number(prev.reviews) || 0);
    if (deltaReviews <= 0 && deltaMinutesRaw < 0.8) continue;

    const deltaMinutes = deltaMinutesRaw >= 0.5 ? Math.max(1, Math.round(deltaMinutesRaw)) : 0;
    const retentionRatio = b.totalReviews > 0 ? Math.max(0, (b.totalReviews - b.totalAgain) / b.totalReviews) : 1;
    deltas.push({
      key: b.key,
      day: b.day,
      materiaId: b.materiaId,
      materiaNome: b.materiaNome,
      sfidaId: b.sfidaId,
      sfidaNome: b.sfidaNome,
      totalReviews: b.totalReviews,
      totalMinutes: totalMinRounded,
      deltaReviews: Math.max(0, deltaReviews),
      deltaMinutes,
      retentionPct: Math.round(retentionRatio * 100),
      rating: retentionToReviewRating(retentionRatio),
      maxRevlogId: b.maxRevlogId
    });
  }

  deltas.sort((a, b) => a.day.localeCompare(b.day) || a.sfidaNome.localeCompare(b.sfidaNome));
  return deltas;
}

/**
 * Sanitizza HTML proveniente da carte Anki rimuovendo script, iframe,
 * style, event handler inline e protocolli javascript:.
 */
export function sanitizeAnkiCardHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  let html = rawHtml;
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<(script|style|iframe|object|embed|link|meta)[^>]*>[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<(script|style|iframe|object|embed|link|meta)[^>]*\/?>/gi, '');
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  html = html.replace(/(href|src)\s*=\s*javascript:[^\s>]+/gi, '$1="#"');
  // Rimuove markup cloze ridondante solo se non gestito altrove
  html = html.replace(/\[sound:[^\]]+\]/gi, '');
  return html.trim();
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function escapeHtmlLite(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Converte formule LaTeX standard ($...$ / $$...$$) nella sintassi MathJax
 * nativa di Anki (\(...\) / \[...\]), lasciando intatti \ (...\) e valute ($5).
 */
export function convertLatexToAnkiMathJax(text) {
  if (!text || typeof text !== 'string') return '';
  let out = escapeHtmlLite(text.replace(/\r\n/g, '\n'));
  const tokens = [];
  const stash = (value) => {
    const idx = tokens.length;
    tokens.push(value);
    return `@@AF_MATH_${idx}@@`;
  };

  // Preserva \[...\] e \(...\) già presenti
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (m) => stash(m));
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (m) => stash(m));

  // Converte $$...$$ -> \[...\]
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => stash(`\\[${expr.trim()}\\]`));

  // Converte $...$ inline (evita \$ escaped e semplici valute tipo $5 o $10.50)
  out = out.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)(?<!\\)\$/g, (match, expr) => {
    const trimmed = expr.trim();
    if (!trimmed) return match;
    if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return match;
    return stash(`\\(${trimmed}\\)`);
  });

  out = out.replace(/\\\$/g, '$');
  out = out.replace(/\n/g, '<br>');
  // Ripristina i blocchi MathJax (dentro le formule i \n diventano spazi singoli se necessario)
  out = out.replace(/@@AF_MATH_(\d+)@@/g, (_, idx) => tokens[Number(idx)] ?? '');
  return out.trim();
}

function collectDecksForMateria(materia, deckTelemetry, { autoMatchFallback = true } = {}) {
  const rows = Array.isArray(deckTelemetry) ? deckTelemetry : [];
  if (!materia || rows.length === 0) return { deckNames: [], bySfida: new Map() };
  const allDeckNames = rows.map((r) => r?.deckName).filter(Boolean);
  const byName = new Map(rows.filter((r) => r?.deckName).map((r) => [r.deckName, r]));
  const sfide = Array.isArray(materia.sfide) ? materia.sfide.filter(Boolean) : [];
  const parentIds = new Set(sfide.map((s) => s.parentId).filter(Boolean));
  const used = new Set();
  const bySfida = new Map();

  for (const s of sfide) {
    const isContainer = parentIds.has(s.id);
    const explicit = sanitizeSfidaAnkiDecks(s.ankiDecks).filter((d) => byName.has(d));
    let matched = explicit;
    if (matched.length === 0 && !isContainer && autoMatchFallback) {
      matched = suggestAnkiDecksForSfida(materia, s, allDeckNames, { minScore: 0.72, limit: 3 }).filter((d) =>
        byName.has(d)
      );
    }
    if (matched.length > 0) {
      bySfida.set(s.id, matched);
      matched.forEach((d) => used.add(d));
    }
  }
  return { deckNames: Array.from(used), bySfida };
}

/**
 * Calcola il carico di ripassi Anki dovuti oggi (in carte, minuti e ore)
 * stimando i secondi medi per carta dai revlog degli ultimi 14 giorni.
 */
export function computeAnkiDueLoad(
  materie,
  deckTelemetry,
  { maxMinutes = 75, defaultSecPerCard = 30, autoMatchFallback = true } = {}
) {
  const rows = (Array.isArray(deckTelemetry) ? deckTelemetry : []).map(normalizeDeckTelemetryRow).filter(Boolean);
  const empty = {
    dueCards: 0,
    learningCards: 0,
    hardCards: 0,
    estimatedMinutes: 0,
    estimatedHours: 0,
    secPerCard: defaultSecPerCard,
    perMateria: new Map()
  };
  if (rows.length === 0) return empty;

  let totalRev14 = 0;
  let totalMin14 = 0;
  rows.forEach((r) => {
    totalRev14 += r.reviews14d || 0;
    totalMin14 += r.minutes14d || 0;
  });
  const secPerCard =
    totalRev14 >= 10 && totalMin14 > 0
      ? Math.max(12, Math.min(90, Math.round((totalMin14 * 60) / totalRev14)))
      : defaultSecPerCard;

  const byName = new Map(rows.map((r) => [r.deckName, r]));
  const globalSeen = new Set();
  const perMateria = new Map();
  let dueCards = 0;
  let learningCards = 0;
  let hardCards = 0;

  const activeMaterie = (Array.isArray(materie) ? materie : []).filter((m) => m && !m.examPassed);
  for (const m of activeMaterie) {
    const { deckNames } = collectDecksForMateria(m, rows, { autoMatchFallback });
    if (deckNames.length === 0) continue;
    let mDue = 0;
    let mLearn = 0;
    let mHard = 0;
    for (const dName of deckNames) {
      const r = byName.get(dName);
      if (!r) continue;
      mDue += r.dueToday || 0;
      mLearn += r.learningCards || 0;
      mHard += r.hardCards || 0;
      if (!globalSeen.has(dName)) {
        globalSeen.add(dName);
        dueCards += r.dueToday || 0;
        learningCards += r.learningCards || 0;
        hardCards += r.hardCards || 0;
      }
    }
    const mEstMin =
      mDue + mLearn > 0 ? Math.min(maxMinutes, Math.round(((mDue + mLearn * 0.6) * secPerCard) / 60)) : 0;
    perMateria.set(m.id, {
      dueCards: mDue,
      learningCards: mLearn,
      hardCards: mHard,
      estimatedMinutes: mEstMin,
      deckCount: deckNames.length
    });
  }

  // Fallback se nessuna materia ha match ma ci sono comunque carte in scadenza
  if (globalSeen.size === 0) {
    for (const r of rows) {
      dueCards += r.dueToday || 0;
      learningCards += r.learningCards || 0;
      hardCards += r.hardCards || 0;
    }
  }

  const estimatedMinutes =
    dueCards + learningCards > 0
      ? Math.min(maxMinutes, Math.round(((dueCards + learningCards * 0.6) * secPerCard) / 60))
      : 0;
  const estimatedHours = Math.round((estimatedMinutes / 60) * 100) / 100;

  return {
    dueCards,
    learningCards,
    hardCards,
    estimatedMinutes,
    estimatedHours,
    secPerCard,
    perMateria
  };
}

/**
 * Aggrega la memoria FSRS reale di Anki per una singola materia ed evidenzia
 * eventuali nodi segnati COMPLETED su ArachnoForge ma deboli su Anki.
 */
export function computeMateriaAnkiMemory(materia, deckTelemetry, { autoMatchFallback = true } = {}) {
  const rows = (Array.isArray(deckTelemetry) ? deckTelemetry : []).map(normalizeDeckTelemetryRow).filter(Boolean);
  const empty = {
    hasData: false,
    linkedDeckCount: 0,
    totalCards: 0,
    dueToday: 0,
    learningCards: 0,
    hardCards: 0,
    reviews14d: 0,
    retention14d: null,
    avgStability: null,
    avgDifficulty: null,
    ankiMemoryScore: null,
    weakNodes: []
  };
  if (!materia || rows.length === 0) return empty;

  const byName = new Map(rows.map((r) => [r.deckName, r]));
  const { deckNames, bySfida } = collectDecksForMateria(materia, rows, { autoMatchFallback });
  if (deckNames.length === 0) return empty;

  let totalCards = 0;
  let dueToday = 0;
  let learningCards = 0;
  let hardCards = 0;
  let reviews14d = 0;
  let retWeighted = 0;
  let retWeight = 0;
  let stabWeighted = 0;
  let stabWeight = 0;
  let diffWeighted = 0;
  let diffWeight = 0;

  for (const dName of deckNames) {
    const r = byName.get(dName);
    if (!r) continue;
    const w = Math.max(1, r.totalCards || 1);
    totalCards += r.totalCards || 0;
    dueToday += r.dueToday || 0;
    learningCards += r.learningCards || 0;
    hardCards += r.hardCards || 0;
    if (r.reviews14d > 0 && r.retention14d != null) {
      reviews14d += r.reviews14d;
      retWeighted += r.retention14d * r.reviews14d;
      retWeight += r.reviews14d;
    }
    if (r.avgStability != null && r.avgStability > 0) {
      stabWeighted += r.avgStability * w;
      stabWeight += w;
    }
    if (r.avgDifficulty != null && r.avgDifficulty > 0) {
      diffWeighted += r.avgDifficulty * w;
      diffWeight += w;
    }
  }

  const retention14d = retWeight > 0 ? Math.round((retWeighted / retWeight) * 10) / 10 : null;
  const avgStability = stabWeight > 0 ? Math.round((stabWeighted / stabWeight) * 100) / 100 : null;
  const avgDifficulty = diffWeight > 0 ? Math.round((diffWeighted / diffWeight) * 100) / 100 : null;

  const retNorm = retention14d != null ? clamp01(retention14d / 100) : null;
  const stabNorm = avgStability != null && avgStability > 0 ? clamp01(1 - Math.exp(-avgStability / 14)) : null;

  let base = null;
  if (retNorm != null && stabNorm != null) base = 0.7 * retNorm + 0.3 * stabNorm;
  else if (retNorm != null) base = retNorm;
  else if (stabNorm != null && totalCards > 0) base = stabNorm;

  if (base != null && totalCards > 0) {
    const hardRatio = hardCards / totalCards;
    if (hardRatio > 0.15) {
      base = clamp01(base - Math.min(0.1, (hardRatio - 0.15) * 0.4));
    }
  }
  const ankiMemoryScore = base != null ? Math.round(base * 1000) / 1000 : null;

  const sfide = Array.isArray(materia.sfide) ? materia.sfide.filter(Boolean) : [];
  const parentIds = new Set(sfide.map((s) => s.parentId).filter(Boolean));
  const weakNodes = [];
  for (const s of sfide) {
    if (parentIds.has(s.id) || s.status !== 'COMPLETED') continue;
    const matched = bySfida.get(s.id);
    if (!matched || matched.length === 0) continue;
    let nDue = 0;
    let nHard = 0;
    let nRev = 0;
    let nRetWeighted = 0;
    for (const dName of matched) {
      const r = byName.get(dName);
      if (!r) continue;
      nDue += r.dueToday || 0;
      nHard += r.hardCards || 0;
      if (r.reviews14d > 0 && r.retention14d != null) {
        nRev += r.reviews14d;
        nRetWeighted += r.retention14d * r.reviews14d;
      }
    }
    const nRet = nRev > 0 ? Math.round((nRetWeighted / nRev) * 10) / 10 : null;
    if ((nRet != null && nRev >= 5 && nRet < 75) || nHard >= 3 || nDue >= 10) {
      weakNodes.push({
        sfidaId: s.id,
        sfidaNome: s.nome,
        retention14d: nRet,
        hardCards: nHard,
        dueToday: nDue,
        reviews14d: nRev
      });
    }
  }

  return {
    hasData: deckNames.length > 0 && (reviews14d > 0 || avgStability != null || dueToday > 0 || learningCards > 0),
    linkedDeckCount: deckNames.length,
    totalCards,
    dueToday,
    learningCards,
    hardCards,
    reviews14d,
    retention14d,
    avgStability,
    avgDifficulty,
    ankiMemoryScore,
    weakNodes
  };
}
