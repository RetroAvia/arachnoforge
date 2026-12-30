// =====================================================================
// ArachnoForge — src/utils/antiProcrastination.test.js
// Test unitari per resolveZeroDecisionTarget e buildFrictionPrescription.
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  FRICTION_REASONS,
  resolveZeroDecisionTarget,
  buildFrictionPrescription
} from './antiProcrastination.js';

const MOCK_STATE = {
  profile: { eveningShutdown: null },
  materie: [
    {
      id: 'm1',
      nome: 'Aerodinamica',
      examPassed: false,
      sfide: [
        {
          id: 's1',
          nome: 'Strato limite',
          status: 'PENDING',
          resourceRef: 'Anderson PDF',
          nextStepHint: 'pp. 120–125',
          microSteps: [
            { id: 'ms1', label: 'Definizioni spessore spostamento', estMin: 10, done: true },
            { id: 'ms2', label: 'Equazione di von Kármán', estMin: 15, done: false }
          ]
        }
      ]
    }
  ]
};

describe('V60 M3 · antiProcrastination', () => {
  test('priorità 1: eveningShutdown vince sul planner', () => {
    const state = {
      ...MOCK_STATE,
      profile: {
        eveningShutdown: {
          dateKey: '2026-12-29',
          nextAction: 'Rifare esercizio 3.4 su GoodNotes',
          materiaId: 'm1',
          sfidaId: 's1',
          mood: 4
        }
      }
    };
    const sequenza = { current: { materiaId: 'm1', sfidaId: 's1', argomento: 'Altro', badge: 'Piano' } };
    const target = resolveZeroDecisionTarget({ state, sequenza, todayKey: '2026-12-30' });
    assert.equal(target.source, 'EVENING_SHUTDOWN');
    assert.equal(target.actionLabel, 'Rifare esercizio 3.4 su GoodNotes');
    assert.equal(target.resourceRef, 'Anderson PDF');
    assert.equal(target.openMicroStepsCount, 1);
  });

  test('priorità 2: sequenza.current arricchita con micro-step aperto', () => {
    const sequenza = {
      current: {
        materiaId: 'm1',
        sfidaId: 's1',
        materia: 'Aerodinamica',
        argomento: 'Strato limite',
        minutes: 40,
        intent: 'STUDIO',
        badge: 'Oggi'
      }
    };
    const target = resolveZeroDecisionTarget({ state: MOCK_STATE, sequenza, todayKey: '2026-12-30' });
    assert.equal(target.source, 'PLANNER');
    assert.equal(target.actionLabel, 'Equazione di von Kármán');
    assert.equal(target.suggestedFullMin, 40);
  });

  test('priorità 3: fallback su primaryTarget / prima materia attiva', () => {
    const target = resolveZeroDecisionTarget({ state: MOCK_STATE, sequenza: null, todayKey: '2026-12-30' });
    assert.equal(target.source, 'PRIMARY_TARGET');
    assert.equal(target.materiaId, 'm1');
    assert.equal(target.sfidaId, 's1');
  });

  test('restituisce null se non esistono materie attive', () => {
    const target = resolveZeroDecisionTarget({ state: { profile: {}, materie: [] }, sequenza: null });
    assert.equal(target, null);
  });

  test('buildFrictionPrescription copre tutti i 4 motivi di blocco', () => {
    const target = resolveZeroDecisionTarget({ state: MOCK_STATE, sequenza: null });

    const bored = buildFrictionPrescription(FRICTION_REASONS.BORED, { target });
    assert.equal(bored.durationMin, 10);
    assert.equal(bored.workMode, 'ESERCIZI');

    const hard = buildFrictionPrescription(FRICTION_REASONS.HARD, { target });
    assert.equal(hard.actionType, 'DECOMPOSE');

    const paralyzed = buildFrictionPrescription(FRICTION_REASONS.PARALYZED, { target });
    assert.equal(paralyzed.durationMin, 5);
    assert.equal(paralyzed.isIgnition, true);

    const tired = buildFrictionPrescription(FRICTION_REASONS.TIRED, { target });
    assert.equal(tired.enableRecovery, true);
    assert.equal(tired.workMode, 'RIPASSO');
  });
});
