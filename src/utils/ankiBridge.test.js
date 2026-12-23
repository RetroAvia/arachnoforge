import test from 'node:test';
import assert from 'node:assert/strict';
import {
  suggestAnkiDecksForSfida,
  buildAutoLinkPlan,
  aggregateAnkiReviewsForImport,
  computeSfidaAnkiSummary,
  retentionToReviewRating,
  sanitizeAnkiCardHtml,
  sanitizeAnkiSettings
} from './ankiBridge.js';
import { createDefaultState, hydrateState } from '../data/defaultSchema.js';
import { reducer } from '../state/reducer.js';

const REAL_DECKS = [
  '1 Anno::1 Semestre::Analisi 1::Fondamenti',
  '1 Anno::1 Semestre::Analisi 1::Limiti::Successione',
  '1 Anno::1 Semestre::Analisi 1::Limiti::Funzione',
  '1 Anno::1 Semestre::Analisi 1::Calcolo Differenziale::Derivate',
  '1 Anno::1 Semestre::Analisi 1::Calcolo Differenziale::Serie Numeriche',
  '1 Anno::1 Semestre::Analisi 1::Calcolo Integrale::Integrali',
  '1 Anno::1 Semestre::Analisi 1 (Orale)::1. Fondamenti',
  '1 Anno::1 Semestre::Analisi 1 (Orale)::2. Limiti::1. Successioni',
  '1 Anno::1 Semestre::Analisi 1 (Orale)::2. Limiti::2. Funzioni e Continuità',
  '1 Anno::1 Semestre::Analisi 1 (Orale)::3. Calcolo Differenziale',
  '1 Anno::1 Semestre::Analisi 1 (Orale)::4. Serie Numeriche',
  '1 Anno::1 Semestre::Analisi 1 (Orale)::5. Calcolo Integrale',
  '1 Anno::2 Semestre::Algebra e Geometria::Matrici',
  '1 Anno::2 Semestre::Disegno Tecnico Industriale::Proiezioni Ortogonali',
  '1 Anno::1 Semestre::Chimica::Acidi e Basi'
];

test('suggestAnkiDecksForSfida abbina Analisi 1 scritto e orale', () => {
  const mat = { id: 'm1', nome: 'Analisi Matematica 1' };
  const s1 = { id: 's1', nome: 'Nozioni di Base' };
  const matches = suggestAnkiDecksForSfida(mat, s1, REAL_DECKS);
  assert.ok(matches.includes('1 Anno::1 Semestre::Analisi 1::Fondamenti'));
  assert.ok(matches.includes('1 Anno::1 Semestre::Analisi 1 (Orale)::1. Fondamenti'));

  const sLim = { id: 's2', nome: 'Limiti di Successione' };
  const limMatches = suggestAnkiDecksForSfida(mat, sLim, REAL_DECKS);
  assert.ok(limMatches.includes('1 Anno::1 Semestre::Analisi 1::Limiti::Successione'));
  assert.ok(limMatches.includes('1 Anno::1 Semestre::Analisi 1 (Orale)::2. Limiti::1. Successioni'));
});

test('suggestAnkiDecksForSfida non confonde Analisi 2 con Analisi 1 né Serie con Differenziale', () => {
  const mat2 = { id: 'm2', nome: 'Analisi Matematica 2' };
  assert.deepEqual(suggestAnkiDecksForSfida(mat2, { id: 's', nome: 'Integrali' }, REAL_DECKS), []);

  const mat1 = { id: 'm1', nome: 'Analisi Matematica 1' };
  const diffMatches = suggestAnkiDecksForSfida(mat1, { id: 'd', nome: 'Calcolo Differenziale' }, REAL_DECKS);
  assert.ok(!diffMatches.some((d) => d.includes('Serie Numeriche')));
});

test('buildAutoLinkPlan abbina anche Algebra e Disegno Industriale e rispetta i link esistenti', () => {
  const materie = [
    {
      id: 'm_alg',
      nome: 'Algebra Lineare e Geometria Analitica',
      sfide: [
        { id: 'a1', nome: 'Matrici', parentId: null, ankiDecks: [] },
        { id: 'a2', nome: 'Spazi Vettoriali', parentId: null, ankiDecks: ['custom::deck'] }
      ]
    },
    {
      id: 'm_dis',
      nome: 'Disegno Industriale',
      sfide: [{ id: 'd1', nome: 'Proiezioni Ortogonali', parentId: null, ankiDecks: [] }]
    }
  ];
  const plan = buildAutoLinkPlan(materie, REAL_DECKS);
  assert.equal(plan.length, 2);
  assert.equal(plan[0].sfidaId, 'a1');
  assert.equal(plan[1].sfidaId, 'd1');
});

test('aggregateAnkiReviewsForImport + reducer IMPORT_ANKI_REVIEWS sono 100% idempotenti', () => {
  const base = createDefaultState();
  const state0 = {
    ...base,
    materie: [
      {
        id: 'm1',
        nome: 'Analisi Matematica 1',
        cfu: 12,
        sfide: [
          {
            id: 's1',
            nome: 'Nozioni di Base',
            parentId: null,
            focusMinutes: 10,
            minutiRipasso: 0,
            ripassi: [],
            ankiDecks: ['1 Anno::1 Semestre::Analisi 1 (Orale)::1. Fondamenti']
          }
        ]
      }
    ]
  };

  const dailyReviews = [
    {
      day: '2026-12-21',
      deckName: '1 Anno::1 Semestre::Analisi 1 (Orale)::1. Fondamenti',
      reviewCount: 36,
      studyMinutes: 52.1,
      againCount: 8,
      goodOrEasyCount: 19,
      maxRevlogId: 1797879222203
    }
  ];

  const d1 = aggregateAnkiReviewsForImport({
    dailyReviews,
    materie: state0.materie,
    importedByDaySfida: state0.anki.importedByDaySfida
  });
  assert.equal(d1.length, 1);
  assert.equal(d1[0].deltaMinutes, 52);
  assert.equal(d1[0].rating, 'MEDIUM');

  const state1 = reducer(state0, { type: 'IMPORT_ANKI_REVIEWS', payload: { deltas: d1 } });
  const sfida1 = state1.materie[0].sfide[0];
  assert.equal(sfida1.focusMinutes, 62);
  assert.equal(sfida1.minutiRipasso, 52);
  assert.equal(sfida1.ripassi[0].fonte, 'ANKI');
  assert.ok(state1.starLog.some((e) => e.type === 'FOCUS_SESSION' && e.source === 'ANKI' && e.minutes === 52));
  assert.ok(state1.profile.currentXp > 0 || state1.profile.level > 1);

  // Seconda passata con gli stessi dati -> zero delta!
  const d2 = aggregateAnkiReviewsForImport({
    dailyReviews,
    materie: state1.materie,
    importedByDaySfida: state1.anki.importedByDaySfida
  });
  assert.equal(d2.length, 0);

  // Aggiunta di 10 nuovi minuti nello stesso giorno -> accredita solo +10 min
  const dailyMore = [{ ...dailyReviews[0], reviewCount: 44, studyMinutes: 62.1 }];
  const d3 = aggregateAnkiReviewsForImport({
    dailyReviews: dailyMore,
    materie: state1.materie,
    importedByDaySfida: state1.anki.importedByDaySfida
  });
  assert.equal(d3.length, 1);
  assert.equal(d3[0].deltaMinutes, 10);
  assert.equal(d3[0].deltaReviews, 8);
});

test('computeSfidaAnkiSummary, retentionToReviewRating, sanitizeAnkiCardHtml e hydrateState', () => {
  assert.equal(retentionToReviewRating(0.9), 'EASY');
  assert.equal(retentionToReviewRating(0.75), 'MEDIUM');
  assert.equal(retentionToReviewRating(0.5), 'HARD');

  const summary = computeSfidaAnkiSummary(
    { ankiDecks: ['A', 'B'] },
    [
      { deckName: 'A', totalCards: 10, dueToday: 3, learningCards: 2, newCards: 1, hardCards: 1, avgStability: 2, avgDifficulty: 5, retention14d: 80, reviews14d: 10, minutes14d: 10 },
      { deckName: 'B', totalCards: 20, dueToday: 4, learningCards: 1, newCards: 5, hardCards: 2, avgStability: 4, avgDifficulty: 6, retention14d: 90, reviews14d: 10, minutes14d: 15 }
    ]
  );
  assert.equal(summary.dueToday, 7);
  assert.equal(summary.learningCards, 3);
  assert.equal(summary.retention14d, 85);
  assert.equal(summary.avgStability, 3);

  const dirty = '<div onclick="alert(1)"><script>evil()</script><b>Ciao</b><a href="javascript:x()">link</a>[sound:a.mp3]</div>';
  const clean = sanitizeAnkiCardHtml(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(!clean.includes('[sound:'));
  assert.ok(clean.includes('<b>Ciao</b>'));

  const badUrl = sanitizeAnkiSettings({ ankiconnectUrl: 'https://evil.example.com' });
  assert.equal(badUrl.ankiconnectUrl, 'http://127.0.0.1:8765');

  const hydrated = hydrateState({ materie: [{ id: 'm1', nome: 'X', sfide: [{ id: 's1', nome: 'Y', ankiDecks: ['A', 'A', 123] }] }] });
  assert.deepEqual(hydrated.materie[0].sfide[0].ankiDecks, ['A']);
  assert.equal(hydrated.settings.anki.enabled, true);
});
