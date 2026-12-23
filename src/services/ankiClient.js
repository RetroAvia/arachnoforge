// =====================================================================
// ArachnoForge — src/services/ankiClient.js (V51)
// Client ibrido per AnkiConnect locale (v6 HTTP) + Supabase Cloud mirror.
// Permette sync automatico, media hydration e studio flashcard in-app.
// =====================================================================
import { supabase, SUPABASE_CONFIGURED } from '../utils/supabaseClient.js';
import {
  DEFAULT_ANKI_CONNECT_URL,
  normalizeDeckTelemetryRow,
  normalizeDailyReviewRow,
  convertLatexToAnkiMathJax
} from '../utils/ankiBridge.js';

const DEFAULT_TIMEOUT_MS = 2500;

async function invokeAnki(url, action, params = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const baseUrl = (url || DEFAULT_ANKI_CONNECT_URL).replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, version: 6, params }),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data?.error) throw new Error(String(data.error));
    return data?.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function pingAnkiConnect(url = DEFAULT_ANKI_CONNECT_URL) {
  try {
    const version = await invokeAnki(url, 'version', {}, 1800);
    return { ok: true, version: Number(version) || 6 };
  } catch (err) {
    return { ok: false, version: null, error: err?.message || 'AnkiConnect non raggiungibile' };
  }
}

function parseFsrsCardData(raw) {
  if (!raw || typeof raw !== 'string') return { s: null, d: null };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { s: null, d: null };
    const s = Number(parsed.s);
    const d = Number(parsed.d);
    return {
      s: Number.isFinite(s) && s > 0 ? s : null,
      d: Number.isFinite(d) && d > 0 ? d : null
    };
  } catch {
    return { s: null, d: null };
  }
}

function toLocalDateKey(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export async function fetchAnkiLiveSnapshot(
  url = DEFAULT_ANKI_CONNECT_URL,
  { daysDaily = 14, prevDeckTelemetry = [] } = {}
) {
  const names = await invokeAnki(url, 'deckNames', {}, 3500);
  const deckNames = Array.isArray(names) ? names.filter((n) => n && n !== 'Default') : [];
  if (deckNames.length === 0) {
    return { deckTelemetry: [], dailyReviews: [], maxRevlogId: 0 };
  }

  const statsMap = (await invokeAnki(url, 'getDeckStats', { decks: deckNames }, 4500)) || {};
  const statsByName = new Map();
  for (const val of Object.values(statsMap)) {
    if (val && typeof val === 'object' && val.name) statsByName.set(val.name, val);
  }

  const todayKey = toLocalDateKey(Date.now());
  const prevEarliestByDeck = new Map();
  (Array.isArray(prevDeckTelemetry) ? prevDeckTelemetry : []).forEach((row) => {
    if (row?.deckName && row?.earliestDueDate && row.earliestDueDate >= todayKey) {
      prevEarliestByDeck.set(row.deckName, row.earliestDueDate);
    }
  });

  const cutoffMs = Date.now() - daysDaily * 86400 * 1000;
  const deckTelemetry = [];
  const dailyAcc = new Map();
  let maxRevlogId = 0;

  // Per ogni mazzo raccogliamo review recenti + eventuali carte FSRS/difficili (senza appesantire troppo)
  const cardIds = (await invokeAnki(url, 'findCards', { query: 'deck:*' }, 4500)) || [];
  const fsrsByDeck = new Map();
  const chunkSize = 300;
  for (let i = 0; i < Math.min(cardIds.length, 3000); i += chunkSize) {
    const slice = cardIds.slice(i, i + chunkSize);
    const infos = (await invokeAnki(url, 'cardsInfo', { cards: slice }, 6000)) || [];
    for (const info of infos) {
      if (!info || !info.deckName || info.deckName === 'Default') continue;
      let acc = fsrsByDeck.get(info.deckName);
      if (!acc) {
        acc = { total: 0, hard: 0, sSum: 0, sCnt: 0, dSum: 0, dCnt: 0 };
        fsrsByDeck.set(info.deckName, acc);
      }
      acc.total += 1;
      const { s, d } = parseFsrsCardData(info.data);
      if (s != null) {
        acc.sSum += s;
        acc.sCnt += 1;
      }
      if (d != null) {
        acc.dSum += d;
        acc.dCnt += 1;
      }
      if ((Number(info.lapses) || 0) >= 3 || (d != null && d >= 8.0)) acc.hard += 1;
    }
  }

  // `cardReviews` parallelizzato in batch da 8 per ridurre latenza su 40+ mazzi
  const batchSize = 8;
  for (let i = 0; i < deckNames.length; i += batchSize) {
    const batch = deckNames.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async (deckName) => {
        try {
          const revs = (await invokeAnki(url, 'cardReviews', { deck: deckName, startID: cutoffMs }, 3500)) || [];
          return { deckName, revs };
        } catch {
          return { deckName, revs: [] };
        }
      })
    );

    for (const { deckName, revs } of batchResults) {
      let rev14 = 0;
      let ms14 = 0;
      let ok14 = 0;
      for (const r of revs) {
        if (!Array.isArray(r) || r.length < 7) continue;
        const rid = Number(r[0]) || 0;
        const ease = Number(r[2]) || 0;
        const rtime = Number(r[6]) || 0;
        if (rid > maxRevlogId) maxRevlogId = rid;
        rev14 += 1;
        ms14 += rtime;
        if (ease > 1) ok14 += 1;

        const day = toLocalDateKey(rid);
        const key = `${day}::${deckName}`;
        let bucket = dailyAcc.get(key);
        if (!bucket) {
          bucket = { day, deckName, reviewCount: 0, ms: 0, againCount: 0, goodOrEasyCount: 0, maxRevlogId: 0 };
          dailyAcc.set(key, bucket);
        }
        bucket.reviewCount += 1;
        bucket.ms += rtime;
        if (ease === 1) bucket.againCount += 1;
        else if (ease >= 3) bucket.goodOrEasyCount += 1;
        if (rid > bucket.maxRevlogId) bucket.maxRevlogId = rid;
      }

      const st = statsByName.get(deckName) || {};
      const fsrs = fsrsByDeck.get(deckName) || { total: 0, hard: 0, sSum: 0, sCnt: 0, dSum: 0, dCnt: 0 };
      const dueCount = st.review_count ?? 0;
      const learnCount = st.learn_count ?? 0;
      const earliestDueDate = dueCount > 0 || learnCount > 0 ? todayKey : prevEarliestByDeck.get(deckName) || null;
      const row = normalizeDeckTelemetryRow({
        deckName,
        totalCards: st.total_in_deck ?? fsrs.total,
        dueToday: dueCount,
        learningCards: learnCount,
        newCards: st.new_count ?? 0,
        reviewCards: dueCount,
        hardCards: fsrs.hard,
        avgStability: fsrs.sCnt > 0 ? Math.round((fsrs.sSum / fsrs.sCnt) * 100) / 100 : null,
        avgDifficulty: fsrs.dCnt > 0 ? Math.round((fsrs.dSum / fsrs.dCnt) * 100) / 100 : null,
        retention14d: rev14 > 0 ? Math.round((ok14 / rev14) * 10000) / 100 : null,
        reviews14d: rev14,
        minutes14d: Math.round((ms14 / 60000) * 10) / 10,
        earliestDueDate
      });
      if (row) deckTelemetry.push(row);
    }
  }

  const dailyReviews = Array.from(dailyAcc.values()).map((b) =>
    normalizeDailyReviewRow({
      day: b.day,
      deckName: b.deckName,
      reviewCount: b.reviewCount,
      studyMinutes: Math.round((b.ms / 60000) * 10) / 10,
      againCount: b.againCount,
      goodOrEasyCount: b.goodOrEasyCount,
      maxRevlogId: b.maxRevlogId
    })
  ).filter(Boolean);

  return { deckTelemetry, dailyReviews, maxRevlogId };
}

// ---------------------------------------------------------------------
// In-App Review API (AnkiConnect GUI bridge)
// ---------------------------------------------------------------------
export async function openAnkiDeckReview(url, deckName) {
  await invokeAnki(url, 'guiDeckReview', { name: deckName }, 4000);
  return getAnkiCurrentCard(url);
}

export async function getAnkiCurrentCard(url) {
  return invokeAnki(url, 'guiCurrentCard', {}, 3500);
}

export async function showAnkiCardAnswer(url) {
  return invokeAnki(url, 'guiShowAnswer', {}, 3500);
}

export async function answerAnkiCard(url, ease) {
  const safeEase = Math.max(1, Math.min(4, Math.round(Number(ease) || 3)));
  await invokeAnki(url, 'guiAnswerCard', { ease: safeEase }, 3500);
  return getAnkiCurrentCard(url);
}

export async function syncAnkiWeb(url) {
  return invokeAnki(url, 'sync', {}, 15000);
}

/**
 * Crea una nuova nota direttamente su Anki Desktop (rileva automaticamente
 * i nomi campo localizzati IT/EN, es. Fronte/Retro oppure Front/Back).
 */
export async function addAnkiNote(
  url = DEFAULT_ANKI_CONNECT_URL,
  { deckName, front, back, tags = ['arachnoforge'] } = {}
) {
  const cleanDeck = String(deckName || '').trim();
  const cleanFront = String(front || '').trim();
  const cleanBack = String(back || '').trim();
  if (!cleanDeck) throw new Error('Seleziona un mazzo Anki.');
  if (!cleanFront || !cleanBack) throw new Error('Compila sia il Fronte sia il Retro.');

  const models = (await invokeAnki(url, 'modelNames', {}, 3000)) || [];
  const preferred = ['Base', 'Basic', 'Basic (and reversed card)', 'Base (e carta inversa)'];
  const modelName = preferred.find((m) => models.includes(m)) || models[0];
  if (!modelName) throw new Error('Nessun tipo di nota disponibile su Anki.');

  const fieldNames = (await invokeAnki(url, 'modelFieldNames', { modelName }, 3000)) || [];
  if (!Array.isArray(fieldNames) || fieldNames.length < 2) {
    throw new Error(`Il modello "${modelName}" non ha almeno 2 campi (Fronte/Retro).`);
  }

  const cleanTags = Array.from(
    new Set(
      (Array.isArray(tags) ? tags : [])
        .map((t) => String(t || '').trim().replace(/\s+/g, '_'))
        .filter(Boolean)
    )
  ).slice(0, 10);

  const noteId = await invokeAnki(
    url,
    'addNote',
    {
      note: {
        deckName: cleanDeck,
        modelName,
        fields: {
          [fieldNames[0]]: convertLatexToAnkiMathJax(cleanFront),
          [fieldNames[1]]: convertLatexToAnkiMathJax(cleanBack)
        },
        options: {
          allowDuplicate: false,
          duplicateScope: 'deck'
        },
        tags: cleanTags
      }
    },
    5000
  );
  return { ok: true, noteId, modelName, deckName: cleanDeck };
}

function guessImageMime(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

export async function hydrateAnkiCardMedia(url, html) {
  if (!html || !html.includes('<img')) return html || '';
  const regex = /<img[^>]+src=["']([^"']+)["']/gi;
  const filenames = new Set();
  let m;
  while ((m = regex.exec(html)) !== null) {
    const src = m[1];
    if (!src || /^(https?:|data:|blob:)/i.test(src)) continue;
    filenames.add(src);
  }
  if (filenames.size === 0) return html;
  let out = html;
  for (const fname of filenames) {
    try {
      const b64 = await invokeAnki(url, 'retrieveMediaFile', { filename: fname }, 3500);
      if (typeof b64 === 'string' && b64.length > 0) {
        const mime = guessImageMime(fname);
        out = out.split(fname).join(`data:${mime};base64,${b64}`);
      }
    } catch {
      /* lascia src invariato se media non trovato */
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// Supabase Cloud Mirror (Level 3 — lettura/scrittura aggregati)
// ---------------------------------------------------------------------
export async function pushAnkiSnapshotToCloud(userId, deckTelemetry, dailyReviews) {
  if (!SUPABASE_CONFIGURED || !userId) return { ok: false, skipped: true };
  try {
    const now = new Date().toISOString();
    if (Array.isArray(deckTelemetry) && deckTelemetry.length > 0) {
      const rows = deckTelemetry.map((d) => ({
        user_id: userId,
        deck_name: d.deckName,
        total_cards: d.totalCards || 0,
        due_today: d.dueToday || 0,
        learning_cards: d.learningCards || 0,
        new_cards: d.newCards || 0,
        review_cards: d.reviewCards || 0,
        hard_cards: d.hardCards || 0,
        avg_stability: d.avgStability,
        avg_difficulty: d.avgDifficulty,
        retention_14d: d.retention14d,
        reviews_14d: d.reviews14d || 0,
        minutes_14d: d.minutes14d || 0,
        earliest_due_date: d.earliestDueDate || null,
        synced_at: now
      }));
      const { error } = await supabase
        .from('anki_deck_telemetry')
        .upsert(rows, { onConflict: 'user_id,deck_name' });
      if (error) return { ok: false, error: error.message };
    }
    if (Array.isArray(dailyReviews) && dailyReviews.length > 0) {
      const rows = dailyReviews.map((r) => ({
        user_id: userId,
        day: r.day,
        deck_name: r.deckName,
        review_count: r.reviewCount || 0,
        study_minutes: r.studyMinutes || 0,
        again_count: r.againCount || 0,
        good_or_easy_count: r.goodOrEasyCount || 0,
        max_revlog_id: r.maxRevlogId || 0,
        synced_at: now
      }));
      const { error } = await supabase
        .from('anki_daily_reviews')
        .upsert(rows, { onConflict: 'user_id,day,deck_name' });
      if (error) return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Errore upload Supabase Anki' };
  }
}

export async function fetchAnkiSnapshotFromCloud(userId, { daysDaily = 14 } = {}) {
  if (!SUPABASE_CONFIGURED || !userId) return { ok: false, skipped: true };
  try {
    const cutoff = toLocalDateKey(Date.now() - daysDaily * 86400 * 1000);
    const [deckRes, dailyRes] = await Promise.all([
      supabase
        .from('anki_deck_telemetry')
        .select('*')
        .eq('user_id', userId)
        .order('deck_name', { ascending: true }),
      supabase
        .from('anki_daily_reviews')
        .select('*')
        .eq('user_id', userId)
        .gte('day', cutoff)
        .order('day', { ascending: true })
    ]);
    if (deckRes.error) return { ok: false, error: deckRes.error.message };
    if (dailyRes.error) return { ok: false, error: dailyRes.error.message };

    const deckTelemetry = (deckRes.data || []).map(normalizeDeckTelemetryRow).filter(Boolean);
    const dailyReviews = (dailyRes.data || []).map(normalizeDailyReviewRow).filter(Boolean);
    const maxRevlogId = dailyReviews.reduce((mx, r) => Math.max(mx, r.maxRevlogId || 0), 0);
    const latestSynced = (deckRes.data || []).reduce((acc, r) => {
      if (!r?.synced_at) return acc;
      return !acc || r.synced_at > acc ? r.synced_at : acc;
    }, null);
    return {
      ok: true,
      deckTelemetry,
      dailyReviews,
      maxRevlogId,
      syncedAt: latestSynced
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Errore lettura Supabase Anki' };
  }
}
