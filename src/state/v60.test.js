// =====================================================================
// ArachnoForge — src/state/v60.test.js
// Test suite V60 Milestone 2:
//  - Migrazione schema 16.0.0 → 17.0.0 (additiva & idempotente)
//  - Nuovi campi default & normalizzatori (microSteps, exerciseTypes, eveningShutdown)
//  - Tutte le 7 nuove action V60 del reducer
//  - Momentum flessibile 5 min in streakEngine
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  SCHEMA_VERSION,
  EXERCISE_AUTONOMY,
  createDefaultState,
  hydrateState,
  normalizeMicroSteps,
  normalizeExerciseTypes,
  normalizeEveningShutdown
} from '../data/defaultSchema.js';
import { reducer } from './reducer.js';
import { streakStatus, STREAK_DAY_MIN_MINUTES, IGNITION_MIN_MINUTES } from '../utils/streakEngine.js';
import { getDateKey } from '../utils/dateUtils.js';

function seedState() {
  const s = createDefaultState();
  return {
    ...s,
    materie: [
      {
        id: 'm_aero',
        nome: 'Aerodinamica',
        cfu: 15,
        sfide: [
          {
            id: 's_1',
            nome: 'Equazioni di Navier-Stokes',
            status: 'PENDING',
            focusMinutes: 20,
            microSteps: [],
            exerciseTypes: [],
            nextStepHint: '',
            resourceRef: ''
          }
        ]
      }
    ]
  };
}

describe('V60 M2 · Schema 17.0.0 & migrazione da 16.0.0', () => {
  test('SCHEMA_VERSION è 17.0.0 e migra payload v16 senza perdere dati', () => {
    assert.equal(SCHEMA_VERSION, '17.0.0');
    const v16Raw = {
      metadata: { version: '16.0.0' },
      profile: { username: 'PilotaV16', level: 12, currentXp: 350, streak: 4 },
      materie: [
        {
          id: 'm1',
          nome: 'Analisi Matematica 2',
          cfu: 9,
          sfide: [{ id: 'sf1', nome: 'Integrali doppi', focusMinutes: 45 }]
        }
      ]
    };

    const hydrated = hydrateState(v16Raw);
    assert.equal(hydrated.metadata.version, '17.0.0');
    assert.equal(hydrated.profile.username, 'PilotaV16');
    assert.equal(hydrated.profile.eveningShutdown, null);
    assert.equal(hydrated.profile.lastIgnitionDateKey, null);
    assert.equal(hydrated.profile.ignitionsCompleted, 0);
    assert.equal(hydrated.materie[0].sfide[0].nextStepHint, '');
    assert.equal(hydrated.materie[0].sfide[0].resourceRef, '');
    assert.deepEqual(hydrated.materie[0].sfide[0].microSteps, []);
    assert.deepEqual(hydrated.materie[0].sfide[0].exerciseTypes, []);

    // Idempotenza
    const hydratedTwice = hydrateState(hydrated);
    assert.equal(hydratedTwice.metadata.version, '17.0.0');
    assert.deepEqual(hydratedTwice.materie[0].sfide[0].microSteps, []);
  });

  test('normalizzatori filtrano input sporchi e clampano i range', () => {
    const steps = normalizeMicroSteps([
      { id: 'a', label: '  Step 1  ', estMin: 2, done: true },
      { id: 'a', label: 'Step duplicato id', estMin: 999, done: false },
      { label: '   ', estMin: 10 },
      null
    ]);
    assert.equal(steps.length, 2);
    assert.equal(steps[0].label, 'Step 1');
    assert.equal(steps[0].estMin, 5);
    assert.equal(steps[0].done, true);
    assert.notEqual(steps[0].id, steps[1].id);
    assert.equal(steps[1].estMin, 60);

    const ex = normalizeExerciseTypes([
      { id: 'e1', name: 'Strato limite', autonomy: 'timed', count: 3 },
      { id: 'e2', name: 'Ugello', autonomy: 'UNKNOWN', count: -5 }
    ]);
    assert.equal(ex.length, 2);
    assert.equal(ex[0].autonomy, EXERCISE_AUTONOMY.TIMED);
    assert.equal(ex[0].count, 3);
    assert.equal(ex[1].autonomy, EXERCISE_AUTONOMY.BLOCKED);
    assert.equal(ex[1].count, 0);

    assert.equal(normalizeEveningShutdown({ dateKey: 'bad-date', nextAction: 'test' }), null);
    const sd = normalizeEveningShutdown({ dateKey: '2026-12-20', nextAction: '  Es 3.4  ', mood: 4 });
    assert.equal(sd.nextAction, 'Es 3.4');
    assert.equal(sd.mood, 4);
  });
});

describe('V60 M2 · Nuove action reducer V60', () => {
  test('SAVE_EVENING_SHUTDOWN salva rituale serale', () => {
    const s = seedState();
    const next = reducer(s, {
      type: 'SAVE_EVENING_SHUTDOWN',
      payload: {
        dateKey: '2026-12-29',
        nextAction: 'Esercizio 3.4 Navier-Stokes su GoodNotes',
        materiaId: 'm_aero',
        sfidaId: 's_1',
        mood: 3
      }
    });
    assert.equal(next.profile.eveningShutdown.nextAction, 'Esercizio 3.4 Navier-Stokes su GoodNotes');
    assert.equal(next.profile.eveningShutdown.materiaId, 'm_aero');
    assert.equal(next.profile.eveningShutdown.sfidaId, 's_1');
    assert.equal(next.profile.eveningShutdown.mood, 3);
  });

  test('UPDATE_SFIDA_POINTER, SET_SFIDA_MICRO_STEPS e TOGGLE_SFIDA_MICRO_STEP funzionano', () => {
    let s = seedState();
    s = reducer(s, {
      type: 'UPDATE_SFIDA_POINTER',
      payload: { materiaId: 'm_aero', sfidaId: 's_1', nextStepHint: 'pp. 84–92', resourceRef: 'Anderson PDF' }
    });
    assert.equal(s.materie[0].sfide[0].nextStepHint, 'pp. 84–92');
    assert.equal(s.materie[0].sfide[0].resourceRef, 'Anderson PDF');

    s = reducer(s, {
      type: 'SET_SFIDA_MICRO_STEPS',
      payload: {
        materiaId: 'm_aero',
        sfidaId: 's_1',
        microSteps: [
          { id: 'ms1', label: 'Definizioni base', estMin: 10, done: false },
          { id: 'ms2', label: 'Derivazione chiave', estMin: 15, done: false }
        ]
      }
    });
    assert.equal(s.materie[0].sfide[0].microSteps.length, 2);

    s = reducer(s, {
      type: 'TOGGLE_SFIDA_MICRO_STEP',
      payload: { materiaId: 'm_aero', sfidaId: 's_1', stepId: 'ms1' }
    });
    assert.equal(s.materie[0].sfide[0].microSteps[0].done, true);
    assert.equal(s.materie[0].sfide[0].microSteps[1].done, false);
  });

  test('UPSERT_EXERCISE_TYPE e DELETE_EXERCISE_TYPE gestiscono Palestra Esercizi', () => {
    let s = seedState();
    s = reducer(s, {
      type: 'UPSERT_EXERCISE_TYPE',
      payload: {
        materiaId: 'm_aero',
        sfidaId: 's_1',
        entry: { id: 'ex_ns', name: 'Bilancio qdm volume controllo', autonomy: 'BLOCKED', count: 1 }
      }
    });
    assert.equal(s.materie[0].sfide[0].exerciseTypes.length, 1);
    assert.equal(s.materie[0].sfide[0].exerciseTypes[0].autonomy, 'BLOCKED');

    s = reducer(s, {
      type: 'UPSERT_EXERCISE_TYPE',
      payload: {
        materiaId: 'm_aero',
        sfidaId: 's_1',
        entry: { id: 'ex_ns', autonomy: 'SOLO', countDelta: 1 }
      }
    });
    assert.equal(s.materie[0].sfide[0].exerciseTypes[0].autonomy, 'SOLO');
    assert.equal(s.materie[0].sfide[0].exerciseTypes[0].count, 2);
    assert.ok(s.materie[0].sfide[0].exerciseTypes[0].lastPracticedAt);

    s = reducer(s, {
      type: 'DELETE_EXERCISE_TYPE',
      payload: { materiaId: 'm_aero', sfidaId: 's_1', exerciseTypeId: 'ex_ns' }
    });
    assert.equal(s.materie[0].sfide[0].exerciseTypes.length, 0);
  });

  test('LOG_IGNITION_COMPLETE registra 5 min, protegge momentum e accredita XP', () => {
    const s = seedState();
    const todayKey = getDateKey();
    const next = reducer(s, {
      type: 'LOG_IGNITION_COMPLETE',
      payload: { minutes: 5, materiaId: 'm_aero', sfidaId: 's_1', workMode: 'STUDIO' }
    });
    assert.equal(next.profile.lastIgnitionDateKey, todayKey);
    assert.equal(next.profile.ignitionsCompleted, 1);
    assert.ok(next.profile.currentXp >= 10);
    assert.equal(next.materie[0].sfide[0].focusMinutes, 25);
    assert.ok(next.starLog.some((e) => e.type === 'FOCUS_SESSION' && e.ignition === true && e.minutes === 5));
  });
});

describe('V60 M2 · Guilt-free Momentum 5 min in streakEngine', () => {
  test('mantiene STREAK_DAY_MIN_MINUTES = 25 e aggiunge IGNITION_MIN_MINUTES = 5', () => {
    assert.equal(STREAK_DAY_MIN_MINUTES, 25);
    assert.equal(IGNITION_MIN_MINUTES, 5);

    const todayKey = '2026-12-29';
    const baseProfile = { streak: 3, lastActiveDate: '2026-12-28T10:00:00.000Z', streakShields: 0 };

    const zero = streakStatus(baseProfile, { todayKey, todayMinutes: 0 });
    assert.equal(zero.validaOggi, false);
    assert.equal(zero.ignitionSavedToday, false);
    assert.equal(zero.momentumProtected, false);

    const fiveMin = streakStatus(baseProfile, { todayKey, todayMinutes: 5 });
    assert.equal(fiveMin.validaOggi, false);
    assert.equal(fiveMin.ignitionSavedToday, true);
    assert.equal(fiveMin.momentumProtected, true);

    const viaFlag = streakStatus({ ...baseProfile, lastIgnitionDateKey: todayKey }, { todayKey, todayMinutes: 0 });
    assert.equal(viaFlag.ignitionSavedToday, true);
    assert.equal(viaFlag.momentumProtected, true);
  });
});
