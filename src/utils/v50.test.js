import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultState } from '../data/defaultSchema.js';
import { handleFocusCompleted } from '../state/handlers/focusHandlers.js';
import { computeCalibration } from './calibration.js';
import { studioPagesPerHourFor, nodeWorkBreakdown } from './sintesiEngine.js';
import { indexStarLogBySfida } from './nodeTelemetry.js';
import { REVIEW_RATING } from './spiderSense.js';
import { todayDateOnlyKey } from './dateUtils.js';

function makeBaseState() {
  const s = createDefaultState();
  s.materie = [
    {
      id: 'mat_analisi',
      nome: 'Analisi II',
      cfu: 9,
      examPassed: false,
      examDate: '2027-02-15',
      sfide: [
        {
          id: 'n1',
          nome: 'Integrali doppi',
          status: 'AVAILABLE',
          difficulty: 'MEDIUM',
          oreStimate: 4,
          pagineAppunti: 20,
          pagineStudiate: 0,
          focusMinutes: 0,
          focusMinutesStudio: 0,
          focusMinutesSintesi: 0,
          minutiEsercizi: 0,
          minutiRipasso: 0,
          fonti: [{ id: 'f1', tipo: 'LIBRO', etichetta: 'Cap 4', pagine: 30, pagineFatte: 0 }],
          esercizi: []
        },
        {
          id: 'n2',
          nome: 'Serie numeriche',
          status: 'COMPLETED',
          difficulty: 'MEDIUM',
          oreStimate: 3,
          pagineAppunti: 15,
          pagineStudiate: 15,
          focusMinutes: 60,
          focusMinutesStudio: 60,
          focusMinutesSintesi: 0,
          minutiEsercizi: 0,
          minutiRipasso: 0,
          reviewCount: 0,
          srsStability: 2,
          srsDifficulty: 5,
          fonti: [],
          esercizi: []
        },
        {
          id: 'n3',
          nome: 'Equazioni differenziali',
          status: 'COMPLETED',
          difficulty: 'HARD',
          oreStimate: 5,
          pagineAppunti: 25,
          pagineStudiate: 25,
          focusMinutes: 120,
          focusMinutesStudio: 120,
          focusMinutesSintesi: 0,
          minutiEsercizi: 0,
          minutiRipasso: 0,
          reviewCount: 0,
          srsStability: 2,
          srsDifficulty: 6,
          fonti: [],
          esercizi: []
        },
        {
          id: 'n4',
          nome: 'Curve e superfici',
          status: 'AVAILABLE',
          difficulty: 'MEDIUM',
          oreStimate: 3,
          pagineAppunti: 12,
          pagineStudiate: 0,
          focusMinutes: 0,
          focusMinutesStudio: 0,
          focusMinutesSintesi: 0,
          minutiEsercizi: 0,
          minutiRipasso: 0,
          fonti: [],
          esercizi: [{ at: '2026-12-20', fatti: 2, corretti: 1, minuti: 10 }]
        }
      ]
    }
  ];
  return s;
}

test('V50 handleFocusCompleted with topicAllocations credits minutes, pages, sources, exercises, and FSRS reviews per topic', () => {
  const base = makeBaseState();
  const next = handleFocusCompleted(base, {
    type: 'FOCUS_COMPLETED',
    payload: {
      materiaId: 'mat_analisi',
      sfidaId: 'n1',
      focusMinutes: 60,
      baseMinutes: 60,
      quality: 'FLOW',
      workMode: 'STUDIO',
      topicAllocations: [
        { sfidaId: 'n1', minutes: 20, workMode: 'STUDIO', pagineStudiate: 6 },
        { sfidaId: 'n2', minutes: 15, workMode: 'RIPASSO', reviewRating: REVIEW_RATING.EASY },
        { sfidaId: 'n3', minutes: 10, workMode: 'RIPASSO', reviewRating: REVIEW_RATING.HARD },
        { sfidaId: 'n4', minutes: 15, workMode: 'ESERCIZI', eserciziFatti: 4, eserciziCorretti: 3 }
      ]
    }
  });

  const sfide = next.materie[0].sfide;
  const n1 = sfide.find((x) => x.id === 'n1');
  const n2 = sfide.find((x) => x.id === 'n2');
  const n3 = sfide.find((x) => x.id === 'n3');
  const n4 = sfide.find((x) => x.id === 'n4');

  assert.equal(n1.focusMinutesStudio, 20);
  assert.equal(n1.pagineStudiate, 6);
  assert.equal(n2.minutiRipasso, 15);
  assert.equal(n2.reviewCount, 1);
  assert.equal(n3.minutiRipasso, 10);
  assert.equal(n3.reviewCount, 1);
  assert.equal(n4.minutiEsercizi, 15);
  assert.equal(n4.esercizi.length, 2);

  const session = next.starLog.find((e) => e.type === 'FOCUS_SESSION');
  assert.ok(session);
  assert.equal(session.argomentiRipassati, 2);
  assert.equal(session.pagineStudiate, 6);
  assert.equal(session.eserciziFatti, 4);
  assert.equal(session.eserciziCorretti, 3);
  assert.equal(session.allocations.length, 4);
  assert.ok(next.combatLog.some((e) => e.message.includes('Sessione multi-argomento')));
});

test('V50 handleFocusCompleted normalizes drifted topicAllocations sum strictly to focusMinutes', () => {
  const base = makeBaseState();
  const next = handleFocusCompleted(base, {
    type: 'FOCUS_COMPLETED',
    payload: {
      materiaId: 'mat_analisi',
      sfidaId: 'n1',
      focusMinutes: 40,
      baseMinutes: 40,
      quality: 'NORMAL',
      workMode: 'STUDIO',
      topicAllocations: [
        { sfidaId: 'n1', minutes: 10, workMode: 'STUDIO', pagineStudiate: 2 },
        { sfidaId: 'n4', minutes: 10, workMode: 'STUDIO', pagineStudiate: 3 }
      ]
    }
  });
  const session = next.starLog.find((e) => e.type === 'FOCUS_SESSION');
  assert.equal(session.allocations.reduce((sum, a) => sum + a.minutes, 0), 40);
  assert.equal(next.materie[0].sfide.find((x) => x.id === 'n1').focusMinutesStudio, 20);
  assert.equal(next.materie[0].sfide.find((x) => x.id === 'n4').focusMinutesStudio, 20);
});

test('V50 computeCalibration learns per-materia velocity, review duration, trendPct, and multiTopicSessionsCount', () => {
  const s = makeBaseState();
  const today = todayDateOnlyKey();
  // Reset completed nodes so only starLog drives velocity cleanly
  s.materie[0].sfide = s.materie[0].sfide.map((n) => ({ ...n, status: 'AVAILABLE', focusMinutesStudio: 0 }));
  s.starLog = [
    {
      type: 'FOCUS_SESSION',
      dateKey: '2026-12-01',
      materiaId: 'mat_analisi',
      minutes: 30,
      workMode: 'STUDIO',
      allocations: [
        { sfidaId: 'n1', minutes: 20, workMode: 'STUDIO', pagineStudiate: 2 }, // 6 pag/h
        { sfidaId: 'n2', minutes: 10, workMode: 'RIPASSO' }
      ]
    },
    {
      type: 'FOCUS_SESSION',
      dateKey: '2026-12-03',
      materiaId: 'mat_analisi',
      minutes: 40,
      workMode: 'STUDIO',
      allocations: [
        { sfidaId: 'n1', minutes: 30, workMode: 'STUDIO', pagineStudiate: 3 }, // 6 pag/h
        { sfidaId: 'n2', minutes: 10, workMode: 'RIPASSO' }
      ]
    },
    {
      type: 'FOCUS_SESSION',
      dateKey: '2026-12-05',
      materiaId: 'mat_analisi',
      minutes: 45,
      workMode: 'STUDIO',
      allocations: [
        { sfidaId: 'n1', minutes: 30, workMode: 'STUDIO', pagineStudiate: 3 }, // 6 pag/h
        { sfidaId: 'n3', minutes: 15, workMode: 'RIPASSO' }
      ]
    },
    // Recent faster sessions: 12 pag/h (+100% faster!)
    { type: 'FOCUS_SESSION', dateKey: '2026-12-10', materiaId: 'mat_analisi', minutes: 30, workMode: 'STUDIO', pagineStudiate: 6 },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-12', materiaId: 'mat_analisi', minutes: 30, workMode: 'STUDIO', pagineStudiate: 6 },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-14', materiaId: 'mat_analisi', minutes: 30, workMode: 'STUDIO', pagineStudiate: 6 }
  ];

  const cal = computeCalibration(s, { todayKey: today });
  assert.equal(cal.multiTopicSessionsCount, 3);
  assert.equal(cal.pagesPerHourByMateria.mat_analisi.confident, true);
  assert.equal(cal.pagesPerHourByMateria.mat_analisi.pagesPerHour, 9);
  assert.equal(cal.pagesTrendPct, 100);
  assert.equal(cal.reviewMinutesConfident, true);
  assert.equal(cal.reviewMinutesByMateria.mat_analisi.confident, true);
  assert.equal(cal.reviewMinutesByMateria.mat_analisi.minutes, 10);

  // studioPagesPerHourFor picks per-materia calibrated rate
  assert.equal(studioPagesPerHourFor(cal, 'mat_analisi'), 9);
  assert.equal(studioPagesPerHourFor(cal, 'mat_altra'), cal.pagesPerHour);

  // nodeWorkBreakdown uses per-materia rate for Analisi II (18 pages / 9 pag/h = 2h)
  const b = nodeWorkBreakdown({ id: 'x', oreStimate: 5, pagineAppunti: 18 }, cal, { materiaId: 'mat_analisi' });
  assert.equal(b.oreStudioTotali, 2);
});

test('V50 indexStarLogBySfida credits every allocated topic inside multi-topic sessions', () => {
  const idx = indexStarLogBySfida([
    {
      type: 'FOCUS_SESSION',
      dateKey: '2026-12-18',
      sfidaId: 'n1',
      quality: 'FLOW',
      allocations: [
        { sfidaId: 'n1', minutes: 20, workMode: 'STUDIO' },
        { sfidaId: 'n2', minutes: 10, workMode: 'RIPASSO' }
      ]
    }
  ]);
  assert.equal(idx.get('n1').count, 1);
  assert.equal(idx.get('n1').flowCount, 1);
  assert.equal(idx.get('n2').count, 1);
  assert.equal(idx.get('n2').flowCount, 1);
});
