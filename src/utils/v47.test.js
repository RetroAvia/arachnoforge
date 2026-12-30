// =====================================================================
// ArachnoForge — src/utils/v47.test.js
// Suite di verifica V47:
//  1. Schema 16.0.0 & retro-compatibilità da V46 (15.0.0)
//  2. Reducer V47 (UPDATE_GCAL_SETTINGS, SAVE_GCAL_SYNC, CLEAR_GCAL_CACHE)
//  3. Audit fix: sessione manuale fatigue threshold & rollback pagineAppunti
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { SCHEMA_VERSION, createDefaultState, hydrateState } from '../data/defaultSchema.js';
import { createSfida } from './skillTree.js';
import { WORK_MODE } from './sintesiEngine.js';
import { FATIGUE_STAMINA_THRESHOLD } from './xpEngine.js';
import reducer from '../state/reducer.js';

describe('V47 · 1. Schema 16.0.0+ & Retro-compatibilità', () => {
  test('SCHEMA_VERSION è >= 16.0.0 e hydrateState migra un profilo V46 (15.0.0) senza perdere dati', () => {
    assert.ok(Number.parseInt(SCHEMA_VERSION.split('.')[0], 10) >= 16);

    const v46Raw = {
      metadata: { version: '15.0.0' },
      profile: { username: 'Pilota', level: 8, currentXp: 420, stamina: 75 },
      settings: { suit: 'paper', focusTime: 40 },
      materie: [
        {
          id: 'mat_1',
          nome: 'Propulsione Aerospaziale',
          cfu: 9,
          sfide: [
            {
              id: 'sf_1',
              nome: 'Ugello de Laval',
              focusMinutes: 90,
              pagineAppunti: 12,
              examReminders: [{ id: 'r1', text: 'Mach = 1 in gola', pinned: true, done: false }]
            }
          ]
        }
      ],
      starLog: [{ type: 'FOCUS_MINUTES', dateKey: '2026-12-01', minutes: 90, xp: 100 }]
    };

    const h = hydrateState(v46Raw);
    assert.equal(h.metadata.version, SCHEMA_VERSION);
    assert.equal(h.profile.username, 'Pilota');
    assert.equal(h.materie[0].sfide[0].pagineAppunti, 12);
    assert.equal(h.settings.googleCalendar.enabled, false);
    assert.equal(h.settings.googleCalendar.targetCalendarName, 'ArachnoForge · Studio');
    assert.deepEqual(h.googleCalendar.events, []);
  });
});

describe('V47 · 2. Reducer Google Calendar', () => {
  test('UPDATE_GCAL_SETTINGS, SAVE_GCAL_SYNC e CLEAR_GCAL_CACHE funzionano in modo puro e sicuro', () => {
    let state = createDefaultState();
    state = reducer(state, {
      type: 'UPDATE_GCAL_SETTINGS',
      payload: { enabled: true, subtractBusyFromCapacity: true, busyHourWeight: 0.5 }
    });
    assert.equal(state.settings.googleCalendar.enabled, true);
    assert.equal(state.settings.googleCalendar.subtractBusyFromCapacity, true);
    assert.equal(state.settings.googleCalendar.busyHourWeight, 0.5);

    state = reducer(state, {
      type: 'SAVE_GCAL_SYNC',
      payload: {
        events: [{ id: 'g1', title: 'Lezione extra', dateKey: '2026-12-08', startMin: 600, endMin: 660 }],
        calendars: [{ id: 'cal1', name: 'Principale', primary: true }],
        syncedAt: '2026-12-08T10:00:00.000Z',
        exportHash: 'abcd1234',
        exportSummary: { created: 2, updated: 0, deleted: 0, unchanged: 1 },
        exportedCount: 3
      }
    });
    assert.equal(state.googleCalendar.events.length, 1);
    assert.equal(state.googleCalendar.calendars.length, 1);
    assert.equal(state.settings.googleCalendar.lastImportCount, 1);
    assert.equal(state.settings.googleCalendar.lastExportCount, 3);

    state = reducer(state, { type: 'CLEAR_GCAL_CACHE' });
    assert.equal(state.googleCalendar.events.length, 0);
    assert.equal(state.settings.googleCalendar.enabled, true); // preferenze intatte
    assert.equal(state.settings.googleCalendar.lastSyncAt, null);
  });
});

describe('V47 · 3. Audit fix — Sessione manuale fatigue & rollback pagineAppunti', () => {
  test('DELETE_MANUAL_SESSION storna anche pagineAppunti prodotte sul Boss ereditato', () => {
    const base = createDefaultState();
    const boss = { ...createSfida({ nome: 'Cap. 1' }), id: 'sf_boss', pagineAppunti: 5 };
    const child = { ...createSfida({ nome: 'Sez. 1.1', parentId: 'sf_boss' }), id: 'sf_child' };
    let state = {
      ...base,
      profile: { ...base.profile, stamina: FATIGUE_STAMINA_THRESHOLD - 5 },
      materie: [{ id: 'm1', nome: 'Gasdinamica', cfu: 6, sfide: [boss, child] }]
    };

    state = reducer(state, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_test_1',
        focusMinutes: 40,
        materiaId: 'm1',
        sfidaId: 'sf_child',
        workMode: WORK_MODE.SINTESI,
        pagineAppuntiProdotte: 4,
        sourceOwnerId: 'sf_boss'
      }
    });

    const bossAfterAdd = state.materie[0].sfide.find((s) => s.id === 'sf_boss');
    assert.equal(bossAfterAdd.pagineAppunti, 9);

    state = reducer(state, {
      type: 'DELETE_MANUAL_SESSION',
      payload: { sessionId: 'man_test_1' }
    });

    const bossAfterDel = state.materie[0].sfide.find((s) => s.id === 'sf_boss');
    assert.equal(bossAfterDel.pagineAppunti, 5);
  });
});
