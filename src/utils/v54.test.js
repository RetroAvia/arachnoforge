import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendMateriaNextStep } from './nowTarget.js';
import { INTENT, requestIntent, consumeIntent } from './uiIntents.js';
import { focusSemester, valutaLezioni } from './campusEngine.js';
import { getTopIncompleteByScore } from './gpaEngine.js';
import { reconcileTopicMinutes } from './multiTopicSession.js';
import { allocateSessionAcrossChildren } from './nodeGraph.js';
import { filterVisibleCalendarEvents, hashExportEvents } from './googleCalendar.js';
import { WORK_MODE } from './sintesiEngine.js';

test('recommendMateriaNextStep returns null for null, passed exam, or empty subject', () => {
  assert.equal(recommendMateriaNextStep(null), null);
  assert.equal(
    recommendMateriaNextStep({ id: 'm1', examPassed: true, sfide: [{ id: 's1', nome: 'A', status: 'AVAILABLE' }] }),
    null
  );
  assert.equal(recommendMateriaNextStep({ id: 'm1', examPassed: false, sfide: [] }), null);
});

test('recommendMateriaNextStep prioritizes NEEDS_REVIEW due review first', () => {
  const materia = {
    id: 'm1',
    examPassed: false,
    formatoEsame: 'SCRITTO_ORALE',
    sfide: [
      { id: 's1', nome: 'Studio aperto', status: 'AVAILABLE', pagineAppunti: 10, pagineStudiate: 4 },
      {
        id: 's2',
        nome: 'Teorema di Gauss',
        status: 'COMPLETED',
        nextReviewDate: '2026-12-20'
      }
    ]
  };
  const rec = recommendMateriaNextStep(materia, '2026-12-24');
  assert.equal(rec?.node?.id, 's2');
  assert.equal(rec?.mode, WORK_MODE.RIPASSO);
  assert.equal(rec?.badge, 'Ripasso dovuto');
});

test('recommendMateriaNextStep selects active sintesi before studio', () => {
  const materia = {
    id: 'm1',
    examPassed: false,
    sfide: [
      { id: 's1', nome: 'Studio', status: 'AVAILABLE', pagineAppunti: 10, pagineStudiate: 0 },
      {
        id: 's2',
        nome: 'Capitolo 2',
        status: 'AVAILABLE',
        fonti: [{ id: 'f1', tipo: 'LIBRO', pagine: 40, pagineFatte: 10 }]
      }
    ]
  };
  const rec = recommendMateriaNextStep(materia, '2026-12-24');
  assert.equal(rec?.node?.id, 's2');
  assert.equal(rec?.mode, WORK_MODE.SINTESI);
  assert.equal(rec?.badge, 'Sintesi fonti');
});

test('recommendMateriaNextStep selects in-progress studio topic before fresh ones', () => {
  const materia = {
    id: 'm1',
    examPassed: false,
    sfide: [
      { id: 's1', nome: 'Introduzione', status: 'AVAILABLE', pagineAppunti: 12, pagineStudiate: 0 },
      { id: 's2', nome: 'Serie di Fourier', status: 'AVAILABLE', pagineAppunti: 20, pagineStudiate: 6 }
    ]
  };
  const rec = recommendMateriaNextStep(materia, '2026-12-24');
  assert.equal(rec?.node?.id, 's2');
  assert.equal(rec?.mode, WORK_MODE.STUDIO);
  assert.equal(rec?.badge, 'Continua studio');
});

test('recommendMateriaNextStep recommends exercise gap on written exams when all nodes are completed', () => {
  const materia = {
    id: 'm1',
    examPassed: false,
    formatoEsame: 'SCRITTO_ORALE',
    sfide: [
      {
        id: 's1',
        nome: 'Integrali tripli',
        status: 'COMPLETED',
        nextReviewDate: '2027-02-01',
        eserciziMinimi: 10,
        esercizi: [{ fatti: 4, corretti: 3 }]
      },
      {
        id: 's2',
        nome: 'Campi vettoriali',
        status: 'COMPLETED',
        nextReviewDate: '2027-02-01',
        eserciziMinimi: 12,
        esercizi: [{ fatti: 2, corretti: 2 }]
      }
    ]
  };
  const rec = recommendMateriaNextStep(materia, '2026-12-24');
  assert.equal(rec?.node?.id, 's2');
  assert.equal(rec?.mode, WORK_MODE.ESERCIZI);
  assert.equal(rec?.badge, 'Target esercizi');
});

test('INTENT.OPEN_CLOSE_DAY round-trips cleanly', () => {
  requestIntent(INTENT.OPEN_CLOSE_DAY, true);
  assert.equal(consumeIntent(INTENT.OPEN_CLOSE_DAY), true);
  assert.equal(consumeIntent(INTENT.OPEN_CLOSE_DAY), null);
});

test('ES2023 modernized array helpers preserve immutability and determinism', () => {
  const semestri = [
    { id: 'sem1', inizio: '2025-09-15', fine: '2025-12-20', lezioni: [] },
    { id: 'sem2', inizio: '2026-03-01', fine: '2026-06-10', lezioni: [] }
  ];
  const semSnapshot = JSON.stringify(semestri);
  assert.equal(focusSemester({ semestri }, '2026-12-24')?.id, 'sem2');
  assert.equal(JSON.stringify(semestri), semSnapshot);

  const occ = [
    { id: 'l2', dateKey: '2026-12-20', materiaId: 'm1', fineMs: 2000, minuti: 60 },
    { id: 'l1', dateKey: '2026-12-19', materiaId: 'm1', fineMs: 1000, minuti: 60 }
  ];
  const occSnapshot = JSON.stringify(occ);
  const res = valutaLezioni(occ, { esiti: {}, perMateria: new Map() });
  assert.equal(res.size, 2);
  assert.equal(JSON.stringify(occ), occSnapshot);

  const materie = [
    { id: 'm1', nome: 'A', cfu: 6, examPassed: false, examDate: '2027-01-20', sfide: [] },
    { id: 'm2', nome: 'B', cfu: 12, examPassed: false, examDate: '2027-01-10', sfide: [] }
  ];
  const matSnapshot = JSON.stringify(materie);
  const top = getTopIncompleteByScore(materie, 2);
  assert.equal(top.length, 2);
  assert.equal(JSON.stringify(materie), matSnapshot);

  const alloc = allocateSessionAcrossChildren(30, [
    { sfidaId: 'a', pagineStudiate: 5 },
    { sfidaId: 'b', pagineStudiate: 3 }
  ]);
  assert.equal(alloc.reduce((s, x) => s + x.minutes, 0), 30);

  const rec = reconcileTopicMinutes(40, { a: 1200, b: 600 }, ['a', 'b']);
  assert.equal(rec.reduce((s, x) => s + x.minutes, 0), 40);

  const events = [
    { id: 'e2', dateKey: '2026-12-25', allDay: false, startMin: 600, title: 'B', afUid: 'b' },
    { id: 'e1', dateKey: '2026-12-24', allDay: false, startMin: 540, title: 'A', afUid: 'a' }
  ];
  const evSnapshot = JSON.stringify(events);
  const visible = filterVisibleCalendarEvents(events);
  assert.equal(visible[0].id, 'e1');
  assert.equal(hashExportEvents(events), hashExportEvents([...events].reverse()));
  assert.equal(JSON.stringify(events), evSnapshot);
});
