import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertLatexToAnkiMathJax,
  computeAnkiDueLoad,
  computeMateriaAnkiMemory
} from './ankiBridge.js';
import { computeStudyPlan } from './studyPlanner.js';
import { computeExamReadiness } from './examReadiness.js';
import { computeTodaySequence } from './nowTarget.js';
import { evaluateLateNightGuard } from './lateNightGuard.js';

test('convertLatexToAnkiMathJax converte inline/display senza rompere valute o MathJax già pronto', () => {
  assert.equal(convertLatexToAnkiMathJax('Formula $x^2 + 1$\nRiga 2'), 'Formula \\(x^2 + 1\\)<br>Riga 2');
  assert.equal(convertLatexToAnkiMathJax('$$\\int_0^1 x\\,dx$$'), '\\[\\int_0^1 x\\,dx\\]');
  assert.equal(convertLatexToAnkiMathJax('Già pronta \\(a+b\\) e costa $5'), 'Già pronta \\(a+b\\) e costa $5');
  assert.equal(convertLatexToAnkiMathJax('Disuguaglianza $a < b$'), 'Disuguaglianza \\(a &lt; b\\)');
});

test('computeAnkiDueLoad stima secondi reali per carta e rispetta il cap 75m', () => {
  const materie = [
    {
      id: 'm1',
      nome: 'Analisi 1',
      examPassed: false,
      sfide: [{ id: 's1', nome: 'Fondamenti', ankiDecks: ['Analisi 1::Fondamenti'] }]
    }
  ];
  const telemetry = [
    {
      deckName: 'Analisi 1::Fondamenti',
      totalCards: 40,
      dueToday: 10,
      learningCards: 5,
      hardCards: 3,
      reviews14d: 20,
      minutes14d: 20 // 60s/carta
    }
  ];
  const load = computeAnkiDueLoad(materie, telemetry);
  assert.equal(load.secPerCard, 60);
  assert.equal(load.dueCards, 10);
  assert.equal(load.learningCards, 5);
  assert.equal(load.estimatedMinutes, 13); // (10 + 5*0.6) * 60 / 60 = 13

  const empty = computeAnkiDueLoad(materie, []);
  assert.equal(empty.estimatedMinutes, 0);
  assert.equal(empty.dueCards, 0);

  const huge = computeAnkiDueLoad(materie, [{ ...telemetry[0], dueToday: 500, learningCards: 200 }]);
  assert.equal(huge.estimatedMinutes, 75);
});

test('computeMateriaAnkiMemory rileva weakNodes COMPLETED con retention < 75% o hardCards >= 3', () => {
  const materia = {
    id: 'm1',
    nome: 'Analisi 1',
    sfide: [
      { id: 's1', nome: 'Fondamenti', status: 'COMPLETED', ankiDecks: ['Analisi 1::Fondamenti'] },
      { id: 's2', nome: 'Derivate', status: 'AVAILABLE', ankiDecks: ['Analisi 1::Derivate'] }
    ]
  };
  const telemetry = [
    {
      deckName: 'Analisi 1::Fondamenti',
      totalCards: 14,
      dueToday: 7,
      learningCards: 6,
      hardCards: 3,
      reviews14d: 36,
      retention14d: 72,
      avgStability: 1.5,
      avgDifficulty: 5.5
    },
    {
      deckName: 'Analisi 1::Derivate',
      totalCards: 15,
      dueToday: 0,
      learningCards: 0,
      hardCards: 0,
      reviews14d: 0,
      retention14d: null,
      avgStability: null,
      avgDifficulty: null
    }
  ];
  const mem = computeMateriaAnkiMemory(materia, telemetry);
  assert.equal(mem.hasData, true);
  assert.ok(mem.ankiMemoryScore != null && mem.ankiMemoryScore > 0 && mem.ankiMemoryScore < 1);
  assert.equal(mem.weakNodes.length, 1);
  assert.equal(mem.weakNodes[0].sfidaId, 's1');
});

test('computeStudyPlan integra carico Anki nel budget ripassi senza cambiare risultato quando assente', () => {
  const materie = [
    {
      id: 'm1',
      nome: 'Analisi 1',
      examDate: '2027-01-11',
      sfide: [{ id: 's1', nome: 'Fondamenti', status: 'AVAILABLE', oreStimate: 4, ankiDecks: ['Analisi 1::Fondamenti'] }]
    }
  ];
  const base = computeStudyPlan(materie, { todayKey: '2026-12-23' });
  assert.equal(base.today.reviews.anki, null);

  const withAnki = computeStudyPlan(materie, {
    todayKey: '2026-12-23',
    ankiTelemetry: [
      {
        deckName: 'Analisi 1::Fondamenti',
        totalCards: 20,
        dueToday: 12,
        learningCards: 10,
        hardCards: 2,
        reviews14d: 20,
        minutes14d: 20
      }
    ]
  });
  assert.ok(withAnki.today.reviews.anki);
  assert.ok(withAnki.today.reviews.anki.allocatedHours > 0);
  assert.ok(withAnki.today.reviews.anki.allocatedHours <= base.today.capacityHours * 0.5 + 0.01);
});

test('computeExamReadiness fonde memoria Anki ed espone ankiMemory', () => {
  const materia = {
    id: 'm1',
    nome: 'Analisi 1',
    examDate: '2027-01-11',
    formatoEsame: 'SCRITTO_ORALE',
    sfide: [
      {
        id: 's1',
        nome: 'Fondamenti',
        status: 'COMPLETED',
        oreStimate: 4,
        lastReviewedAt: '2026-12-22T10:00:00.000Z',
        nextReviewDate: '2026-12-29',
        srsIntervalDays: 7,
        ankiDecks: ['Analisi 1::Fondamenti']
      }
    ]
  };
  const r = computeExamReadiness(materia, null, null, {
    todayKey: '2026-12-23',
    ankiTelemetry: [
      {
        deckName: 'Analisi 1::Fondamenti',
        totalCards: 14,
        dueToday: 7,
        learningCards: 6,
        hardCards: 3,
        reviews14d: 36,
        retention14d: 68,
        avgStability: 1.4
      }
    ]
  });
  assert.ok(r.ankiMemory);
  assert.equal(r.ankiMemory.weakNodes.length, 1);
  assert.ok(r.parts.memory != null);
});

test('computeTodaySequence emette practiceNudge solo quando esercizi recenti < 30 min', () => {
  const materie = [
    {
      id: 'm1',
      nome: 'Analisi 1',
      examDate: '2027-01-11',
      formatoEsame: 'SCRITTO_ORALE',
      sfide: [{ id: 's1', nome: 'Limiti', status: 'COMPLETED', focusMinutes: 60 }]
    }
  ];
  const planToday = {
    capacityHours: 4,
    targetHours: 2,
    subjects: [{ materiaId: 'm1', nome: 'Analisi 1', daysRemaining: 19, todayTargetHours: 2, todayStudioHours: 2, doneTodayEserciziHours: 0, status: 'OTTIMALE' }]
  };
  const low = computeTodaySequence({
    materie,
    planToday,
    recentExerciseMinutesByMateria: new Map([['m1', 10]]),
    todayKey: '2026-12-23'
  });
  assert.ok(low.practiceNudge);
  assert.equal(low.practiceNudge.recentMinutes7d, 10);

  const ok = computeTodaySequence({
    materie,
    planToday,
    recentExerciseMinutesByMateria: new Map([['m1', 45]]),
    todayKey: '2026-12-23'
  });
  assert.equal(ok.practiceNudge, null);
});

test('evaluateLateNightGuard distingue giorno, soglia soft e post-mezzanotte hard', () => {
  assert.equal(evaluateLateNightGuard({ nowDate: new Date('2026-12-23T18:00:00'), studyWindowEnd: '23:00' }).active, false);
  const soft = evaluateLateNightGuard({ nowDate: new Date('2026-12-23T23:15:00'), studyWindowEnd: '23:00' });
  assert.equal(soft.active, true);
  assert.equal(soft.severity, 'soft');
  const hard = evaluateLateNightGuard({ nowDate: new Date('2026-12-24T00:30:00'), studyWindowEnd: '23:00' });
  assert.equal(hard.active, true);
  assert.equal(hard.severity, 'hard');
});
