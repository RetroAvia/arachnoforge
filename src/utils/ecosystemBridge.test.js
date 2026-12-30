import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleCalendarStudyUrl,
  buildStudyRoomBrief,
  computeCalendarSafeFocusWindow,
} from './ecosystemBridge.js';

test('buildStudyRoomBrief picks study-sprint for daytime exam sprint', () => {
  const res = buildStudyRoomBrief({
    activeMateriaTitle: 'Analisi I',
    daysToNextExam: 5,
    readinessScore: 78,
    hour: 10,
  });
  assert.equal(res.macroId, 'study-sprint');
  assert.match(res.label, /Sprint Esame/);
});

test('buildStudyRoomBrief picks night-stealth late at night', () => {
  const res = buildStudyRoomBrief({
    activeMateriaTitle: 'Fisica',
    daysToNextExam: 10,
    readinessScore: 80,
    hour: 23,
  });
  assert.equal(res.macroId, 'night-stealth');
});

test('buildStudyRoomBrief picks decompression on low readiness', () => {
  const res = buildStudyRoomBrief({
    activeMateriaTitle: 'Aerodinamica',
    daysToNextExam: 14,
    readinessScore: 42,
    hour: 15,
  });
  assert.equal(res.macroId, 'cinema-complete');
});

test('computeCalendarSafeFocusWindow clamps focus before next event', () => {
  const fit = computeCalendarSafeFocusWindow({
    nowMinutes: 16 * 60,
    defaultFocusMin: 50,
    todayEvents: [
      { title: 'Palestra', startMin: 16 * 60 + 40, endMin: 18 * 60 },
      { title: 'Cena', startMin: 20 * 60, endMin: 21 * 60 },
    ],
  });
  assert.equal(fit.constrained, true);
  assert.equal(fit.recommendedFocusMin, 35);
  assert.equal(fit.nextEvent?.title, 'Palestra');
});

test('computeCalendarSafeFocusWindow identifies active event and deduplicates', () => {
  const startIso = new Date(2026, 11, 30, 15, 0, 0).toISOString();
  const endIso = new Date(2026, 11, 30, 16, 30, 0).toISOString();
  const fit = computeCalendarSafeFocusWindow({
    nowMinutes: 15 * 60 + 30,
    defaultFocusMin: 50,
    todayEvents: [
      { title: 'Lezione Fisica', startMin: 15 * 60, endMin: 16 * 60 + 30 },
      { title: 'Lezione Fisica', startIso, endIso },
    ],
  });
  assert.equal(fit.activeEvent?.title, 'Lezione Fisica');
  assert.equal(fit.constrained, false);
  assert.equal(fit.recommendedFocusMin, 50);
});

test('buildGoogleCalendarStudyUrl builds valid template URL', () => {
  const url = buildGoogleCalendarStudyUrl({
    materiaTitle: 'Analisi I',
    durationMin: 45,
    startDate: new Date('2026-12-31T10:00:00Z'),
  });
  assert.match(url, /calendar\.google\.com\/calendar\/render/);
  assert.match(url, /20261231T100000Z%2F20261231T104500Z/);
});
