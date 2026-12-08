// =====================================================================
// ArachnoForge — src/utils/googleCalendar.test.js
// Test unitari V47 per il motore puro Google Calendar:
//  1. Sanitizzazione impostazioni e stato (retrocompatibilità / dati sporchi)
//  2. Filtro anti-loop & esclusioni (calendari + parole chiave)
//  3. Merge intervalli sovrapposti, multi-day, eventi Free (isBusy=false), tutto il giorno
//  4. Integrazione con calibration / studyPlanner / computeDailyPlan
//  5. Slot liberi attorno a impegni + lezioni Campus + pausa pranzo morbida
//  6. Builder export idempotente (blocchi studio + appelli scritto/orale + hash)
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_GCAL_SETTINGS,
  ALL_DAY_MODE,
  sanitizeGoogleCalendarSettings,
  normalizeGoogleCalendarState,
  isEventExcluded,
  mergeTimeIntervals,
  computeCalendarBusyByDate,
  buildCalendarBusyProvider,
  findFreeSlotsForDay,
  buildCalendarExportPayload
} from './googleCalendar.js';
import { computeStudyPlan } from './studyPlanner.js';
import { computeDailyPlan } from './quotaEngine.js';
import { createSfida } from './skillTree.js';
import { FORMATO_ESAME, syncAppelli } from './appelli.js';

describe('V47 · googleCalendar — sanitizzazione & normalizzazione', () => {
  test('sanitizeGoogleCalendarSettings blinda limiti, orari invertiti e liste', () => {
    const s = sanitizeGoogleCalendarSettings({
      enabled: true,
      importDaysAhead: 99,
      exportDaysAhead: 0,
      busyHourWeight: 2.5,
      allDayMode: 'invalid',
      studyWindowStart: '20:00',
      studyWindowEnd: '10:00',
      excludedCalendars: ['  Festività  ', 'festività', ''],
      excludedKeywords: ['Compleanno', 'compleanno', '   ']
    });
    assert.equal(s.enabled, true);
    assert.equal(s.importDaysAhead, 14);
    assert.equal(s.exportDaysAhead, 1);
    assert.equal(s.busyHourWeight, 1);
    assert.equal(s.allDayMode, ALL_DAY_MODE.IGNORE);
    assert.equal(s.studyWindowStart, '09:00');
    assert.equal(s.studyWindowEnd, '21:00');
    assert.deepEqual(s.excludedCalendars, ['Festività']);
    assert.deepEqual(s.excludedKeywords, ['Compleanno']);
  });

  test('normalizeGoogleCalendarState gestisce null e deduplica eventi', () => {
    assert.deepEqual(normalizeGoogleCalendarState(null).events, []);
    const st = normalizeGoogleCalendarState({
      events: [
        { id: 'e1', title: 'Visita', dateKey: '2026-12-08', startMin: 600, endMin: 660 },
        { id: 'e1', title: 'Duplicato', dateKey: '2026-12-08', startMin: 600, endMin: 660 },
        { id: 'e2', title: 'AllDay', dateKey: '2026-12-09', end: '2026-12-10', allDay: true }
      ]
    });
    assert.equal(st.events.length, 2);
    assert.equal(st.events[1].endDateKey, '2026-12-09');
  });
});

describe('V47 · googleCalendar — anti-loop, esclusioni e sovrapposizioni', () => {
  test('isEventExcluded blocca sempre ArachnoForge · Studio, afManaged e tag [AF_UID:]', () => {
    const settings = {
      ...DEFAULT_GCAL_SETTINGS,
      excludedCalendars: ['Festività in Italia'],
      excludedKeywords: ['Compleanno']
    };
    assert.equal(isEventExcluded({ title: 'Studio', calendarName: 'ArachnoForge · Studio' }, settings), true);
    assert.equal(isEventExcluded({ title: 'Esame', calendarName: 'Principale', afManaged: true }, settings), true);
    assert.equal(isEventExcluded({ title: 'Studio [AF_UID:abc]', calendarName: 'Principale' }, settings), true);
    assert.equal(isEventExcluded({ title: 'Natale', calendarName: 'Festività in Italia' }, settings), true);
    assert.equal(isEventExcluded({ title: 'Compleanno Marco', calendarName: 'Principale' }, settings), true);
    assert.equal(isEventExcluded({ title: 'Laboratorio Gallerie', calendarName: 'Principale' }, settings), false);
  });

  test('mergeTimeIntervals fonde sovrapposizioni e computeCalendarBusyByDate non fa doppio conteggio', () => {
    assert.deepEqual(mergeTimeIntervals([[600, 720], [660, 780], [840, 900]]), [[600, 780], [840, 900]]);

    const settings = {
      ...DEFAULT_GCAL_SETTINGS,
      enabled: true,
      subtractBusyFromCapacity: true,
      busyHourWeight: 1,
      studyWindowStart: '09:00',
      studyWindowEnd: '21:00'
    };
    const events = [
      { id: 'a', title: 'Riunione A', dateKey: '2026-12-08', endDateKey: '2026-12-08', startMin: 600, endMin: 720, allDay: false, isBusy: true, calendarName: 'Principale' },
      { id: 'b', title: 'Riunione B', dateKey: '2026-12-08', endDateKey: '2026-12-08', startMin: 660, endMin: 780, allDay: false, isBusy: true, calendarName: 'Principale' },
      { id: 'c', title: 'Promemoria Free', dateKey: '2026-12-08', endDateKey: '2026-12-08', startMin: 900, endMin: 1020, allDay: false, isBusy: false, calendarName: 'Principale' }
    ];

    const map = computeCalendarBusyByDate(events, settings, { todayKey: '2026-12-08', daysAhead: 3 });
    const day = map.get('2026-12-08');
    assert.equal(day.visibleEvents.length, 3);
    // 10:00–13:00 (3h totali, non 2h+2h=4h)
    assert.equal(day.busyHours, 3);
    assert.equal(day.deductionHours, 3);
    assert.equal(day.freeWindowHours, 9);
  });

  test('eventi tutto il giorno rispettano ignore / half / full', () => {
    const ev = [
      { id: 'ad', title: 'Trasferta', dateKey: '2026-12-08', endDateKey: '2026-12-08', startMin: 0, endMin: 1440, allDay: true, isBusy: true, calendarName: 'Principale' }
    ];
    const mIgnore = computeCalendarBusyByDate(ev, { ...DEFAULT_GCAL_SETTINGS, enabled: true, allDayMode: ALL_DAY_MODE.IGNORE }, { todayKey: '2026-12-08', daysAhead: 1 });
    assert.equal(mIgnore.get('2026-12-08').allDayReductionRatio, 0);
    assert.equal(mIgnore.get('2026-12-08').blockedFull, false);

    const mHalf = computeCalendarBusyByDate(ev, { ...DEFAULT_GCAL_SETTINGS, enabled: true, allDayMode: ALL_DAY_MODE.HALF }, { todayKey: '2026-12-08', daysAhead: 1 });
    assert.equal(mHalf.get('2026-12-08').allDayReductionRatio, 0.5);

    const mFull = computeCalendarBusyByDate(ev, { ...DEFAULT_GCAL_SETTINGS, enabled: true, allDayMode: ALL_DAY_MODE.FULL }, { todayKey: '2026-12-08', daysAhead: 1 });
    assert.equal(mFull.get('2026-12-08').blockedFull, true);
    assert.equal(mFull.get('2026-12-08').freeWindowHours, 0);
  });
});

describe('V47 · googleCalendar — integrazione capacità planner & slot liberi', () => {
  test('computeStudyPlan e computeDailyPlan riducono la capacità solo quando subtractBusyFromCapacity=true', () => {
    const todayKey = '2026-12-08';
    const m = syncAppelli(
      {
        id: 'm1',
        nome: 'Aerodinamica',
        cfu: 9,
        formatoEsame: FORMATO_ESAME.SCRITTO_ORALE,
        examDate: '2026-12-20',
        sfide: [createSfida({ id: 's1', nome: 'Strato limite', oreStimate: 12 })]
      },
      todayKey
    );
    const cal = { hoursPerDay: 4.5, manualHours: 4.5, restDays: [] };
    const gcalState = {
      events: [
        {
          id: 'ev1',
          title: 'Visita medica',
          dateKey: todayKey,
          endDateKey: todayKey,
          startMin: 600, // 10:00
          endMin: 720,  // 12:00 (2h)
          allDay: false,
          isBusy: true,
          calendarName: 'Principale'
        }
      ]
    };

    const disabledProvider = buildCalendarBusyProvider(gcalState, { ...DEFAULT_GCAL_SETTINGS, enabled: true, subtractBusyFromCapacity: false }, { todayKey });
    assert.equal(disabledProvider, null);

    const planBase = computeDailyPlan([m], { calibration: cal, todayKey });
    assert.equal(planBase.today.capacityHours, 4.5);
    assert.equal(planBase.today.calendarDeductionHours, 0);

    const provider = buildCalendarBusyProvider(
      gcalState,
      { ...DEFAULT_GCAL_SETTINGS, enabled: true, subtractBusyFromCapacity: true, busyHourWeight: 1 },
      { todayKey }
    );
    const planWithCal = computeStudyPlan([m], { calibration: cal, calendarBusyOf: provider.busyOf, todayKey });
    assert.equal(planWithCal.today.capacityHours, 2.5);
    assert.equal(planWithCal.today.calendarDeductionHours, 2);
    assert.equal(planWithCal.today.calendarBusyHours, 2);
  });

  test('findFreeSlotsForDay rispetta buffer 15m, finestra studio e pausa pranzo morbida', () => {
    const slots = findFreeSlotsForDay([[600, 720]], {
      windowStartMin: 540, // 09:00
      windowEndMin: 1260,  // 21:00
      bufferMin: 15,
      minSlotMin: 30,
      softLunch: true,
      requiredMinutes: 180
    });
    // 09:00-09:45 (45m), 12:15-13:00 (45m), 14:00-21:00 (420m)
    assert.deepEqual(slots, [
      [540, 585],
      [735, 780],
      [840, 1260]
    ]);
  });

  test('buildCalendarExportPayload incastra blocchi negli slot liberi ed è deterministico (idempotente)', () => {
    const todayKey = '2026-12-08';
    const m = syncAppelli(
      {
        id: 'm_aero',
        nome: 'Meccanica del Volo',
        cfu: 9,
        formatoEsame: FORMATO_ESAME.SCRITTO_ORALE,
        appelli: [{ id: 'app1', scritto: '2026-12-18', orale: '2026-12-22', nota: 'Aula B' }],
        appelloTargetId: 'app1',
        sfide: [createSfida({ id: 's1', nome: 'Stabilità longitudinale', oreStimate: 10 })]
      },
      todayKey
    );
    const cal = { hoursPerDay: 4, manualHours: 4, restDays: [] };
    const gcalState = {
      events: [
        {
          id: 'busy_1',
          title: 'Impegno mattina',
          dateKey: todayKey,
          endDateKey: todayKey,
          startMin: 540, // 09:00
          endMin: 660,   // 11:00
          allDay: false,
          isBusy: true,
          calendarName: 'Principale'
        }
      ]
    };
    const settings = { ...DEFAULT_GCAL_SETTINGS, enabled: true, exportDaysAhead: 2 };
    const plan = computeDailyPlan([m], { calibration: cal, todayKey });

    const payloadA = buildCalendarExportPayload({
      materie: [m],
      planToday: plan.today,
      planTimeline: plan.timeline,
      googleCalendarState: gcalState,
      gcalSettings: settings,
      todayKey,
      nowMinutes: 480 // 08:00
    });
    const payloadB = buildCalendarExportPayload({
      materie: [m],
      planToday: plan.today,
      planTimeline: plan.timeline,
      googleCalendarState: gcalState,
      gcalSettings: settings,
      todayKey,
      nowMinutes: 480
    });

    assert.equal(payloadA.hash, payloadB.hash);
    assert.ok(payloadA.studyBlockCount >= 2);
    assert.equal(payloadA.examCount, 2); // scritto + orale
    const todayBlocks = payloadA.events.filter((e) => e.kind === 'STUDY' && e.dateKey === todayKey);
    assert.ok(todayBlocks.length >= 1);
    // Non deve sovrapporsi a 09:00-11:00 (+15m buffer = 11:15 minimo)
    assert.ok(todayBlocks[0].startTime >= '11:15');
  });
});
