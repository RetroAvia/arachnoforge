import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORK_MODE_ORDER,
  computeWorkModeBreakdown,
  filterStarLogEntries,
  resolveRouteHorizonDays
} from './starLogAnalytics.js';

test('computeWorkModeBreakdown aggregates modes within date range and preserves legacy entries', () => {
  const starLog = [
    { type: 'FOCUS_SESSION', dateKey: '2026-12-20', minutes: 60, workMode: 'STUDIO' },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-21', minutes: 30, workMode: 'sintesi' },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-22', minutes: 30, workMode: 'ESERCIZI' },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-23', minutes: 40, workMode: 'RIPASSO' },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-24', minutes: 20 }, // legacy senza workMode
    { type: 'FOCUS_SESSION', dateKey: '2026-11-01', minutes: 90, workMode: 'STUDIO' }, // fuori finestra
    { type: 'FOCUS_MINUTES', dateKey: '2026-12-20', minutes: 60 }, // ignorato
    { type: 'BOSS_WIN', dateKey: '2026-12-22', xp: 100 } // ignorato
  ];
  const snapshot = JSON.stringify(starLog);

  const res = computeWorkModeBreakdown(starLog, {
    fromDateKey: '2026-12-19',
    toDateKey: '2026-12-25',
    hasUpcomingWrittenExam: true
  });

  assert.deepEqual(WORK_MODE_ORDER, ['SINTESI', 'STUDIO', 'ESERCIZI', 'RIPASSO']);
  assert.equal(res.totalClassifiedMinutes, 160);
  assert.equal(res.totalMinutes, 180);
  assert.equal(res.byMode.STUDIO.minutes, 60);
  assert.equal(res.byMode.STUDIO.sessions, 1);
  assert.equal(res.byMode.STUDIO.pct, 38);
  assert.equal(res.byMode.SINTESI.minutes, 30);
  assert.equal(res.byMode.ESERCIZI.minutes, 30);
  assert.equal(res.byMode.RIPASSO.minutes, 40);
  assert.equal(res.byMode.UNSPECIFIED.minutes, 20);
  assert.equal(res.byMode.UNSPECIFIED.sessions, 1);
  // 30 / 160 = 0.1875 < 0.2 con totalClassifiedMinutes >= 120 e prova scritta imminente
  assert.equal(res.lowPracticeWarning, true);
  assert.equal(JSON.stringify(starLog), snapshot);
});

test('computeWorkModeBreakdown respects minimum volume and written-exam flag for lowPracticeWarning', () => {
  const shortLog = [
    { type: 'FOCUS_SESSION', dateKey: '2026-12-20', minutes: 90, workMode: 'STUDIO' }
  ];
  assert.equal(
    computeWorkModeBreakdown(shortLog, { hasUpcomingWrittenExam: true }).lowPracticeWarning,
    false
  );

  const longNoWritten = [
    { type: 'FOCUS_SESSION', dateKey: '2026-12-20', minutes: 150, workMode: 'STUDIO' }
  ];
  assert.equal(
    computeWorkModeBreakdown(longNoWritten, { hasUpcomingWrittenExam: false }).lowPracticeWarning,
    false
  );

  const balanced = [
    { type: 'FOCUS_SESSION', dateKey: '2026-12-20', minutes: 120, workMode: 'STUDIO' },
    { type: 'FOCUS_SESSION', dateKey: '2026-12-21', minutes: 40, workMode: 'ESERCIZI' }
  ];
  assert.equal(
    computeWorkModeBreakdown(balanced, { hasUpcomingWrittenExam: true }).lowPracticeWarning,
    false
  );
});

test('filterStarLogEntries filters by mode/type and searches without diacritic sensitivity', () => {
  const entries = [
    {
      type: 'FOCUS_SESSION',
      dateKey: '2026-12-20',
      materiaId: 'm1',
      sfidaId: 's1',
      workMode: 'ESERCIZI',
      nota: 'Problemi su fluidodinàmica',
      manual: true
    },
    {
      type: 'FOCUS_SESSION',
      dateKey: '2026-12-21',
      materiaId: 'm2',
      workMode: 'STUDIO',
      allocations: [{ sfidaId: 's2', minutes: 25 }],
      nota: 'Teorema fondamentale'
    },
    {
      type: 'BOSS_WIN',
      dateKey: '2026-12-22',
      materiaNome: 'Meccanica Razionale',
      hpRemaining: 75
    }
  ];
  const materiaMap = new Map([
    ['m1', 'Aerodinamica'],
    ['m2', 'Analisi 1']
  ]);
  const sfidaMap = new Map([
    ['s1', 'Equazioni di Navier-Stokes'],
    ['s2', 'Integrali impropri']
  ]);

  assert.equal(filterStarLogEntries(entries, { modeFilter: 'MANUALI' }).length, 1);
  assert.equal(filterStarLogEntries(entries, { modeFilter: 'SIMULAZIONI' }).length, 1);
  assert.equal(filterStarLogEntries(entries, { modeFilter: 'STUDIO' }).length, 1);
  assert.equal(
    filterStarLogEntries(entries, {
      query: 'fluidodinamica navier',
      materiaNameById: materiaMap,
      sfidaNameById: sfidaMap
    }).length,
    1
  );
  assert.equal(
    filterStarLogEntries(entries, {
      query: 'impropri analisi',
      materiaNameById: materiaMap,
      sfidaNameById: sfidaMap
    }).length,
    1
  );
  assert.equal(
    filterStarLogEntries(entries, { modeFilter: 'SIMULAZIONI', query: 'razionale' }).length,
    1
  );
});

test('resolveRouteHorizonDays handles presets, fallback, and clamping', () => {
  const todayKey = '2026-12-25';
  assert.equal(resolveRouteHorizonDays([], todayKey, '7'), 7);
  assert.equal(resolveRouteHorizonDays([], todayKey, '21'), 21);
  assert.equal(resolveRouteHorizonDays([], todayKey, 'ALL'), 35);

  const quotasShort = [
    { examDate: '2027-01-02', frozen: false }, // +8 -> +10 -> clamp 21
    { examDate: '2027-06-01', frozen: true } // ignorata
  ];
  assert.equal(resolveRouteHorizonDays(quotasShort, todayKey, 'ALL'), 21);

  const quotasMid = [
    { examDate: '2027-01-25', frozen: false }, // +31 -> +33
    { examDate: '2027-02-10', frozen: false }, // +47 -> +49
    { examDate: '2026-12-20', frozen: false } // passata -> ignorata
  ];
  assert.equal(resolveRouteHorizonDays(quotasMid, todayKey, 'ALL'), 49);

  const quotasFar = [{ examDate: '2027-09-01', frozen: false }];
  assert.equal(resolveRouteHorizonDays(quotasFar, todayKey, 'ALL'), 120);
});
