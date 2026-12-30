import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudyRoomBrief } from './ecosystemBridge.js';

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
