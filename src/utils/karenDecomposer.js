// =====================================================================
// ArachnoForge — src/utils/karenDecomposer.js (V60)
// K.A.R.E.N. Scompositore di capitoli complessi in 3–6 micro-step da
// 10–15 minuti. Usa Gemini BYOK se configurato, con fallback locale
// deterministico per Ingegneria/STEM sempre affidabile offline.
// =====================================================================
import { hasGeminiByokKey, callGeminiByok } from '../services/geminiByokClient.js';

function makeStepId(index) {
  return `ms_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * Generatore locale deterministico: trasforma un capitolo impegnativo in
 * 4–6 micro-step da 10–15 minuti seguendo il ciclo tipico STEM.
 */
export function buildLocalMicroSteps({
  sfidaNome = 'Argomento',
  difficulty = 'MEDIUM',
  oreStimate = 2,
  hasScritto = true
} = {}) {
  const cleanTitle = String(sfidaNome || 'Argomento').trim().slice(0, 80);
  const diff = String(difficulty || 'MEDIUM').toUpperCase();
  const hours = Number.isFinite(Number(oreStimate)) && Number(oreStimate) > 0 ? Number(oreStimate) : 2;
  const heavy = diff === 'HARD' || hours >= 3;

  const templates = hasScritto
    ? [
        { label: `Mappa definizioni e ipotesi di "${cleanTitle}"`, estMin: 10 },
        { label: `Ripercorri la derivazione o il teorema chiave passo-passo`, estMin: 15 },
        { label: `Controlla unità di misura, convenzioni di segno e casi limite`, estMin: 10 },
        { label: `Svolgi 1 esercizio guidato guardando la traccia`, estMin: 15 },
        ...(heavy
          ? [{ label: `Rifai 1 esercizio tipico d’esame in autonomia senza appunti`, estMin: 15 }]
          : []),
        { label: `Scrivi 3 righe di sintesi e segna l’errore o il dubbio da ricordare`, estMin: 10 }
      ]
    : [
        { label: `Estrai i 3 concetti cardine di "${cleanTitle}"`, estMin: 10 },
        { label: `Schematizza le ipotesi e il filo logico della dimostrazione`, estMin: 15 },
        { label: `Spiega il concetto ad alta voce come all’orale`, estMin: 10 },
        ...(heavy ? [{ label: `Collega questo argomento a un altro capitolo del programma`, estMin: 10 }] : []),
        { label: `Annota la domanda più probabile e la risposta in 4 punti`, estMin: 10 }
      ];

  return templates.slice(0, 6).map((step, idx) => ({
    id: makeStepId(idx),
    label: step.label.slice(0, 140),
    estMin: Math.max(5, Math.min(30, step.estMin)),
    done: false
  }));
}

function parseGeminiStepsJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
  const arr = Array.isArray(parsed?.steps) ? parsed.steps : Array.isArray(parsed) ? parsed : null;
  if (!arr || arr.length === 0) return null;

  const cleaned = arr
    .map((item, idx) => {
      const label = typeof item?.label === 'string' ? item.label.trim().slice(0, 140) : '';
      if (!label) return null;
      const rawMin = Math.round(Number(item?.estMin));
      const estMin = Number.isFinite(rawMin) && rawMin >= 5 && rawMin <= 30 ? rawMin : 10;
      return {
        id: makeStepId(idx),
        label,
        estMin,
        done: false
      };
    })
    .filter(Boolean)
    .slice(0, 6);

  return cleaned.length >= 2 ? cleaned : null;
}

/**
 * Scompone un argomento in 3–6 micro-step concreti (10–15 min).
 * Se Gemini BYOK è configurato lo interroga con JSON mode; altrimenti
 * (o in caso di errore/offline) ricade in modo trasparente sul template locale.
 */
export async function decomposeSfidaWithKaren({ sfida, materia, haScritto = true, signal } = {}) {
  const sfidaNome = sfida?.nome || 'Argomento';
  const materiaNome = materia?.nome || 'Materia';
  const difficulty = sfida?.difficulty || 'MEDIUM';
  const oreStimate = sfida?.oreStimate || 2;
  const localFallback = () => ({
    steps: buildLocalMicroSteps({ sfidaNome, difficulty, oreStimate, hasScritto: haScritto }),
    source: 'local',
    note: 'Generati con template STEM offline (nessuna API key richiesta).'
  });

  if (!hasGeminiByokKey()) return localFallback();

  const prompt = [
    `Sei K.A.R.E.N., tutor di studio per Ingegneria Aerospaziale.`,
    `Scomponi il seguente argomento difficile in 4-6 micro-step concreti e azionabili da 10-15 minuti ciascuno per vincere la procrastinazione.`,
    `Materia: ${materiaNome}`,
    `Argomento: ${sfidaNome}`,
    `Difficoltà: ${difficulty} · Ore stimate: ${oreStimate} · Prova scritta: ${haScritto ? 'sì' : 'no (solo orale)'}`,
    sfida?.obiettivo ? `Obiettivo: ${String(sfida.obiettivo).slice(0, 200)}` : '',
    sfida?.nextStepHint ? `Punto attuale: ${String(sfida.nextStepHint).slice(0, 140)}` : '',
    `Rispondi SOLO con JSON valido nel formato: {"steps":[{"label":"azione breve e concreta in italiano","estMin":10}]}. Niente markdown, niente emoji.`
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await callGeminiByok({
      prompt,
      jsonMode: true,
      maxOutputTokens: 900,
      timeoutMs: 12_000,
      thinkingBudget: 0,
      signal
    });
    const steps = parseGeminiStepsJson(res?.text);
    if (steps) {
      return {
        steps,
        source: 'gemini',
        note: `Generati da ${res.model || 'Gemini'} in base al capitolo.`
      };
    }
    return {
      ...localFallback(),
      note: 'Risposta AI non leggibile: applicato template STEM locale.'
    };
  } catch {
    return {
      ...localFallback(),
      note: 'Gemini non raggiungibile: applicato template STEM locale.'
    };
  }
}
