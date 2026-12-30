// =====================================================================
// ArachnoForge — src/utils/exerciseGym.test.js
// Test unitari per Palestra Esercizi & Checklist Pre-Esame 48h.
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeExerciseGymSummary,
  buildPreExam48hChecklist,
  formatPreExamChecklistMarkdown
} from './exerciseGym.js';

const MOCK_MATERIA = {
  id: 'm1',
  nome: 'Scienza delle Costruzioni',
  sfide: [
    {
      id: 's1',
      nome: 'Travi iperstatiche',
      exerciseTypes: [
        { id: 'e1', name: 'Metodo delle forze', autonomy: 'BLOCKED', count: 1 },
        { id: 'e2', name: 'Equazione dei tre momenti', autonomy: 'TIMED', count: 4 }
      ],
      esercizi: [
        { at: '2026-12-28', fatti: 5, corretti: 3, errorTags: ['SEGNO', 'IPOTESI'] }
      ],
      examReminders: [
        { id: 'r1', text: 'Attenzione al segno del momento flettente', pinned: true, done: false }
      ]
    },
    {
      id: 's2',
      nome: 'Stato di tensione',
      exerciseTypes: [
        { id: 'e3', name: 'Cerchio di Mohr', autonomy: 'AIDED', count: 2 }
      ],
      esercizi: [],
      examReminders: []
    }
  ]
};

describe('V60 M4 · exerciseGym', () => {
  test('computeExerciseGymSummary calcola masteryPct, distribuzione e weakTypes in ordine', () => {
    const summary = computeExerciseGymSummary(MOCK_MATERIA);
    assert.equal(summary.total, 3);
    assert.equal(summary.byAutonomy.BLOCKED, 1);
    assert.equal(summary.byAutonomy.AIDED, 1);
    assert.equal(summary.byAutonomy.SOLO, 0);
    assert.equal(summary.byAutonomy.TIMED, 1);
    // (0 + 35 + 100) / 3 = 45
    assert.equal(summary.masteryPct, 45);
    assert.equal(summary.weakTypes.length, 2);
    assert.equal(summary.weakTypes[0].name, 'Metodo delle forze');
    assert.equal(summary.weakTypes[1].name, 'Cerchio di Mohr');
    assert.equal(summary.nextRecommendedDrill.name, 'Metodo delle forze');
  });

  test('buildPreExam48hChecklist e Markdown export combinano tipologie, errori e note', () => {
    const cl = buildPreExam48hChecklist(MOCK_MATERIA);
    assert.equal(cl.weakTypes.length, 2);
    assert.equal(cl.topErrors.length, 2);
    assert.equal(cl.reminders.length, 1);
    assert.equal(cl.accuracyPct, 60);

    const md = formatPreExamChecklistMarkdown(MOCK_MATERIA, cl);
    assert.match(md, /Checklist Pre-Esame 48h — Scienza delle Costruzioni/);
    assert.match(md, /Metodo delle forze/);
    assert.match(md, /Segno \/ Verso/);
    assert.match(md, /Attenzione al segno del momento flettente/);
  });

  test('materia vuota gestita senza errori', () => {
    const summary = computeExerciseGymSummary({ id: 'empty', nome: 'Vuota', sfide: [] });
    assert.equal(summary.total, 0);
    assert.equal(summary.masteryPct, 0);
    assert.equal(summary.nextRecommendedDrill, null);
  });
});
