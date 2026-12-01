// =====================================================================
// ArachnoForge — src/utils/v45.test.js
// Suite completa di verifica V45 ("Stark-Web OS V45"):
//  1. HashRouter & query string Sandbox (`?sandbox=1`)
//  2. Migrazione schema 14.0.0 e separazione esercizi/studio
//  3. Sessioni manuali / offline (XP, stamina oggi, undo, streak retroattiva) + complete node snapshot
//  4. AI Index Matrix (`eserciziMinimi`)
//  5. Calibrazione ritmo esercizi & bias con `oreEffettiveStudio`
//  6. Ripartizione 3 vie (`sintesiEngine`, `studyPlanner`, `nowTarget`)
//  7. Telemetria nodi e friction automatica (`friction`, `nodeTelemetry`)
//  8. K.A.R.E.N. Intelligence Bridge (`dossierPatch` + reducer apply/rollback)
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { parseHashRoute, ROUTES } from '../hooks/useArachnoForgeRouter.js';
import { isSandboxInLocation } from './adminOverride.js';
import { SCHEMA_VERSION, createDefaultState, hydrateState } from '../data/defaultSchema.js';
import reducer from '../state/reducer.js';
import { createSfida, PERSISTED_STATUS } from './skillTree.js';
import { computeTotalBankedXp } from './xpEngine.js';
import { WORK_MODE, nodeWorkBreakdown, materiaWorkBreakdown } from './sintesiEngine.js';
import { computeExerciseMinutes, computeEstimateBias } from './calibration.js';
import { DEFAULT_EXERCISE_MINUTES } from './planningConstants.js';
import { buildAiIndexPrompt, parseAiIndexTree, flattenAiIndexTree } from './aiIndexParser.js';
import { computeStudyPlan, timelineDayTotals } from './studyPlanner.js';
import { computeTodaySequence } from './nowTarget.js';
import { computeNodeFriction, FRICTION_LEVEL } from './friction.js';
import { indexStarLogBySfida, computeNodeTelemetry, NODE_MASTERY } from './nodeTelemetry.js';
import { buildAcademicDossier, parseIntelligencePatch, PATCH_SCHEMA_VERSION } from './dossierPatch.js';
import { getDateKey, addDaysToDateOnly, todayDateOnlyKey } from './dateUtils.js';
import {
  normalizeAnno,
  normalizeSemestre,
  materiaAnno,
  materiaSemestre,
  semestreLabel
} from '../data/vanvitelliCourseMap.js';
import {
  nodeMissingEnrichFields,
  buildAiEnrichPrompt,
  parseAiEnrichResponse
} from './aiEnrichNodes.js';
import {
  NOTE_DENSITY,
  buildAiNotesPrompt,
  parseNoteSections,
  extractFlashQuestionsFromNotes,
  nodeCodes
} from './aiNotes.js';

describe('V45 · 1. HashRouter & Query String Sandbox', () => {
  test('parseHashRoute ignora la query string dopo l’hash e gli slash finali', () => {
    assert.equal(parseHashRoute('#/quadrant-hub?sandbox=1'), ROUTES.QUADRANT_HUB);
    assert.equal(parseHashRoute('#/core-config/?sandbox=1&tab=sync'), ROUTES.CORE_CONFIG);
    assert.equal(parseHashRoute('#/rotta-inesistente?sandbox=1'), ROUTES.MISSION_CONTROL);
    assert.equal(parseHashRoute(''), ROUTES.MISSION_CONTROL);
  });

  test('isSandboxInLocation rileva ?sandbox=1 sia in search sia dentro hash', () => {
    assert.equal(isSandboxInLocation('?sandbox=1', ''), true);
    assert.equal(isSandboxInLocation('', '#/quadrant-hub?sandbox=1'), true);
    assert.equal(isSandboxInLocation('', '#/quadrant-hub?foo=bar&sandbox=1'), true);
    assert.equal(isSandboxInLocation('?sandbox=0', '#/quadrant-hub?mode=sandbox'), false);
    assert.equal(isSandboxInLocation('', ''), false);
  });
});

describe('V45 · 2. Migrazione pre-v14 Idempotente', () => {
  test('la migrazione separa minutiEsercizi da focusMinutesStudio una sola volta', () => {
    assert.ok(SCHEMA_VERSION);

    const preV14Raw = {
      metadata: { version: '13.0.0' },
      materie: [
        {
          id: 'mat_analisi',
          nome: 'Analisi Matematica 1',
          cfu: 9,
          formatoEsame: 'SCRITTO_ORALE',
          sfide: [
            {
              id: 'sf_integrali',
              nome: 'Integrali Definiti',
              status: PERSISTED_STATUS.PENDING,
              oreStimate: 6,
              focusMinutes: 120,
              focusMinutesStudio: 120,
              minutiEsercizi: 45,
              eserciziMinimi: 8,
              oreEffettiveStudio: 4.5
            }
          ]
        }
      ]
    };

    const hydrated1 = hydrateState(preV14Raw);
    const nodo1 = hydrated1.materie[0].sfide[0];
    assert.equal(hydrated1.metadata.version, SCHEMA_VERSION);
    assert.equal(nodo1.eserciziMinimi, 8);
    assert.equal(nodo1.oreEffettiveStudio, 4.5);
    assert.equal(nodo1.minutiEsercizi, 45);
    assert.equal(nodo1.focusMinutesStudio, 75);

    // Re-idratazione idempotente su schema già v14: non sottrae di nuovo!
    const hydrated2 = hydrateState(hydrated1);
    const nodo2 = hydrated2.materie[0].sfide[0];
    assert.equal(nodo2.focusMinutesStudio, 75);
    assert.equal(nodo2.minutiEsercizi, 45);
  });
});

describe('V45 · 3. Sessioni Manuali, Separazione ESERCIZI & Snapshot oreEffettiveStudio', () => {
  function setupStateWithNode(overSfida = {}) {
    const base = createDefaultState();
    const s = {
      ...createSfida({
        nome: 'Derivate',
        oreStimate: 4,
        eserciziMinimi: 6
      }),
      id: 'sf_1',
      ...overSfida
    };
    return {
      ...base,
      profile: { ...base.profile, stamina: 100, currentXp: 0, level: 1, streak: 0 },
      materie: [
        {
          id: 'mat_1',
          nome: 'Analisi 1',
          cfu: 9,
          formatoEsame: 'SCRITTO_ORALE',
          examDate: addDaysToDateOnly(todayDateOnlyKey(), 30),
          sfide: [s]
        }
      ]
    };
  }

  test('LOG_MANUAL_SESSION di oggi assegna XP standard, scala Stamina, registra manual:true e separa ESERCIZI', () => {
    const s0 = setupStateWithNode();
    const s1 = reducer(s0, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_test_1',
        dateKey: getDateKey(),
        hour: 15,
        materiaId: 'mat_1',
        sfidaId: 'sf_1',
        workMode: WORK_MODE.ESERCIZI,
        focusMinutes: 40,
        eserciziFatti: 4,
        eserciziCorretti: 3
      }
    });

    assert.ok(computeTotalBankedXp(s1.profile) > 0);
    assert.ok(s1.profile.stamina < 100);
    const entry = s1.starLog.find((e) => e.type === 'FOCUS_SESSION' && e.id === 'man_test_1');
    assert.ok(entry);
    assert.equal(entry.manual, true);
    assert.equal(entry.quality, null);
    assert.equal(entry.workMode, WORK_MODE.ESERCIZI);

    const nodo = s1.materie[0].sfide[0];
    assert.equal(nodo.focusMinutes, 40);
    assert.equal(nodo.minutiEsercizi, 40);
    assert.equal(nodo.focusMinutesStudio, 0);
    assert.equal(nodo.esercizi.length, 1);
    assert.equal(nodo.esercizi[0].fatti, 4);
    assert.equal(nodo.esercizi[0].corretti, 3);
  });

  test('LOG_MANUAL_SESSION passata non consuma Stamina oggi, accredita il giorno passato e supporta UNDO', () => {
    const today = getDateKey();
    const yesterday = addDaysToDateOnly(today, -1);
    const s0 = setupStateWithNode();
    const s1 = reducer(s0, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_past_1',
        dateKey: yesterday,
        hour: 18,
        materiaId: 'mat_1',
        sfidaId: 'sf_1',
        workMode: WORK_MODE.STUDIO,
        focusMinutes: 30
      }
    });

    assert.equal(s1.profile.stamina, 100);
    assert.equal(s1.profile.streak, 1);
    const agg = s1.starLog.find((e) => e.type === 'FOCUS_MINUTES' && e.dateKey === yesterday);
    assert.ok(agg);
    assert.equal(agg.minutes, 30);

    const undone = reducer(s1, {
      type: 'UNDO_MANUAL_SESSION',
      payload: {
        previousStateSnapshot: {
          profile: s0.profile,
          materie: s0.materie,
          starLog: s0.starLog,
          dailyPatrols: s0.dailyPatrols
        }
      }
    });
    assert.equal(undone.profile.currentXp, 0);
    assert.equal(undone.profile.level, 1);
    assert.equal(undone.profile.streak, 0);
    assert.equal(undone.starLog.length, 0);
  });

  test('COMPLETE_SFIDA salva oreEffettiveStudio senza alterare oreStimate', () => {
    const s0 = setupStateWithNode({ oreStimate: 5, focusMinutesStudio: 150, minutiEsercizi: 30 });
    const s1 = reducer(s0, {
      type: 'COMPLETE_SFIDA',
      payload: { materiaId: 'mat_1', sfidaId: 'sf_1' }
    });
    const nodo = s1.materie[0].sfide[0];
    assert.equal(nodo.status, PERSISTED_STATUS.COMPLETED);
    assert.equal(nodo.oreStimate, 5);
    assert.equal(nodo.oreEffettiveStudio, 2.5);
  });

  test('DELETE_MANUAL_SESSION storna XP, minuti e log esercizi ma rifiuta sessioni live non manuali', () => {
    const today = getDateKey();
    const s0 = setupStateWithNode();
    const logged = reducer(s0, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_del_1',
        dateKey: today,
        hour: 16,
        materiaId: 'mat_1',
        sfidaId: 'sf_1',
        workMode: WORK_MODE.ESERCIZI,
        focusMinutes: 45,
        eserciziFatti: 5,
        eserciziCorretti: 4
      }
    });
    assert.equal(logged.materie[0].sfide[0].minutiEsercizi, 45);
    assert.equal(logged.materie[0].sfide[0].esercizi.length, 1);

    const deleted = reducer(logged, {
      type: 'DELETE_MANUAL_SESSION',
      payload: { sessionId: 'man_del_1' }
    });
    assert.equal(deleted.profile.currentXp, 0);
    assert.equal(deleted.profile.level, 1);
    assert.equal(deleted.materie[0].sfide[0].minutiEsercizi, 0);
    assert.equal(deleted.materie[0].sfide[0].focusMinutes, 0);
    assert.equal(deleted.materie[0].sfide[0].esercizi.length, 0);
    assert.equal(deleted.starLog.length, 0);

    // Non tocca mai una sessione live del timer (manual !== true)
    const withLive = {
      ...s0,
      starLog: [
        { id: 'live_1', type: 'FOCUS_SESSION', dateKey: today, minutes: 25, xp: 50, timestamp: new Date().toISOString() },
        { type: 'FOCUS_MINUTES', dateKey: today, minutes: 25, xp: 50 }
      ]
    };
    const untouched = reducer(withLive, {
      type: 'DELETE_MANUAL_SESSION',
      payload: { sessionId: 'live_1' }
    });
    assert.equal(untouched.starLog.length, 2);
  });

  test('LOG_MANUAL_SESSION RIPASSO su data passata schedula FSRS da dateKey e non sovrascrive ripassi più recenti', () => {
    const today = getDateKey();
    const pastKey = addDaysToDateOnly(today, -3);
    const oldReviewAt = `${addDaysToDateOnly(today, -10)}T10:00:00.000Z`;
    const s0 = setupStateWithNode({
      status: PERSISTED_STATUS.COMPLETED,
      srsStability: 4,
      srsDifficulty: 5,
      reviewCount: 1,
      lastReviewedAt: oldReviewAt,
      nextReviewDate: pastKey
    });

    const pastRev = reducer(s0, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_rev_past',
        dateKey: pastKey,
        hour: 11,
        materiaId: 'mat_1',
        sfidaId: 'sf_1',
        workMode: WORK_MODE.RIPASSO,
        focusMinutes: 15,
        reviewRating: 'MEDIUM'
      }
    });
    const nodoPast = pastRev.materie[0].sfide[0];
    assert.equal(nodoPast.reviewCount, 2);
    assert.equal(nodoPast.lastReviewedAt.slice(0, 10), pastKey);

    // Ripasso retroattivo più vecchio di lastReviewedAt: accredita i minuti nello starLog ma non regredisce FSRS
    const olderKey = addDaysToDateOnly(today, -5);
    const olderRev = reducer(pastRev, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_rev_older',
        dateKey: olderKey,
        hour: 11,
        materiaId: 'mat_1',
        sfidaId: 'sf_1',
        workMode: WORK_MODE.RIPASSO,
        focusMinutes: 15,
        reviewRating: 'AGAIN'
      }
    });
    assert.equal(olderRev.materie[0].sfide[0].reviewCount, 2);
    assert.equal(olderRev.materie[0].sfide[0].lastReviewedAt.slice(0, 10), pastKey);
  });
});

describe('V45 · 4. AI Index Matrix & eserciziMinimi', () => {
  test('buildAiIndexPrompt menziona eserciziMinimi per prove scritte e il parser normalizza il campo', () => {
    const promptScritto = buildAiIndexPrompt('Fisica 1', { haScritto: true });
    assert.match(promptScritto, /eserciziMinimi/);

    const rawJson = JSON.stringify([
      {
        nome: 'Cinematica',
        sottoargomenti: [
          { nome: 'Moto parabolico', ore: 2.5, eserciziMinimi: 8 },
          { nome: 'Teoria pura', ore: 1.5 }
        ]
      }
    ]);
    const parsed = parseAiIndexTree(rawJson);
    assert.equal(parsed.valid, true);
    const flat = flattenAiIndexTree(parsed.tree);
    const figlio1 = flat.find((n) => n.nome === 'Moto parabolico');
    const figlio2 = flat.find((n) => n.nome === 'Teoria pura');
    assert.equal(figlio1.eserciziMinimi, 8);
    assert.equal(figlio2.eserciziMinimi, 0);
  });
});

describe('V45 · 5. Calibrazione Esercizi & Bias con oreEffettiveStudio', () => {
  test('computeExerciseMinutes degrada sotto 3 campioni e misura globale + byMateria da 3 campioni', () => {
    const low = computeExerciseMinutes([
      { type: 'FOCUS_SESSION', workMode: 'ESERCIZI', minutes: 30, eserciziFatti: 2, materiaId: 'm1' }
    ]);
    assert.equal(low.confident, false);
    assert.equal(low.minutes, DEFAULT_EXERCISE_MINUTES);

    const enough = computeExerciseMinutes([
      { type: 'FOCUS_SESSION', workMode: 'ESERCIZI', minutes: 40, eserciziFatti: 4, materiaId: 'm1' }, // 10 min/es
      { type: 'FOCUS_SESSION', workMode: 'ESERCIZI', minutes: 60, eserciziFatti: 5, materiaId: 'm1' }, // 12 min/es
      { type: 'FOCUS_SESSION', workMode: 'ESERCIZI', minutes: 30, eserciziFatti: 3, materiaId: 'm1' }, // 10 min/es
      { type: 'FOCUS_SESSION', workMode: 'ESERCIZI', minutes: 60, eserciziFatti: 3, materiaId: 'm2' }  // 20 min/es
    ]);
    assert.equal(enough.confident, true);
    assert.equal(enough.minutes, 11);
    assert.equal(enough.byMateria.m1.confident, true);
    assert.equal(enough.byMateria.m1.minutes, 10);
    assert.equal(enough.byMateria.m2.confident, false);
  });

  test('computeEstimateBias usa oreEffettiveStudio dei nodi completati mantenendo intatto oreStimate', () => {
    const materie = [
      {
        id: 'm1',
        sfide: [
          { id: 's1', status: 'COMPLETED', oreStimate: 4, oreEffettiveStudio: 6, focusMinutes: 240 },
          { id: 's2', status: 'COMPLETED', oreStimate: 2, oreEffettiveStudio: 3, focusMinutes: 120 },
          { id: 's3', status: 'COMPLETED', oreStimate: 6, oreEffettiveStudio: 9, focusMinutes: 360 },
          { id: 's4', status: 'COMPLETED', oreStimate: 2, oreEffettiveStudio: 3, focusMinutes: 120 },
          { id: 's5', status: 'COMPLETED', oreStimate: 4, oreEffettiveStudio: 6, focusMinutes: 240 }
        ]
      }
    ];
    const bias = computeEstimateBias(materie);
    assert.equal(bias.confident, true);
    assert.equal(bias.factor, 1.5);
  });
});

describe('V45 · 6. Ripartizione 3 Vie, StudyPlanner & NowTarget', () => {
  test('nodeWorkBreakdown e materiaWorkBreakdown calcolano Sintesi / Teoria / Esercizi e rispettano invariante COMPLETED', () => {
    const cal = { biasFactor: 1, exerciseMinutes: 20 };
    const nodo = {
      id: 'n1',
      status: PERSISTED_STATUS.PENDING,
      oreStimate: 4,
      focusMinutesStudio: 60, // 1h studio fatta
      eserciziMinimi: 6, // 6 * 20m = 2h esercizi totali
      esercizi: [{ at: '2026-10-01', fatti: 3, corretti: 2, minuti: 60 }],
      minutiEsercizi: 60,
      fonti: [{ id: 'f1', tipo: 'SLIDE', pagine: 30, pagineFatte: 15 }]
    };

    const nb = nodeWorkBreakdown(nodo, cal);
    assert.equal(nb.eserciziSvolti, 3);
    assert.equal(nb.eserciziMancanti, 3);
    assert.equal(nb.oreEserciziTotali, 2);
    assert.equal(nb.oreEserciziResidue, 1);

    // Nodo COMPLETED: oreResidue e oreEserciziResidue = 0, ma eserciziMancanti resta esplicito
    const completedNb = nodeWorkBreakdown(
      { ...nodo, status: PERSISTED_STATUS.COMPLETED, fonti: [{ id: 'f1', tipo: 'SLIDE', pagine: 30, pagineFatte: 30 }] },
      cal
    );
    assert.equal(completedNb.oreEserciziResidue, 0);
    assert.equal(completedNb.oreResidue, 0);
    assert.equal(completedNb.eserciziMancanti, 3);

    const mat = { id: 'm1', formatoEsame: 'SCRITTO_ORALE', sfide: [nodo] };
    const mb = materiaWorkBreakdown(mat, cal);
    assert.equal(mb.oreEserciziTotali, 2);
    assert.equal(mb.oreEserciziFatte, 1);
    assert.equal(mb.oreEserciziResidue, 1);
    assert.equal(mb.eserciziSvolti, 3);
    assert.equal(mb.eserciziMinimi, 6);
  });

  test('computeStudyPlan pianifica lavori E (esercizi) e computeTodaySequence seleziona ESERCIZI', () => {
    const oggi = '2026-10-05';
    const mat = {
      id: 'm_scritto',
      nome: 'Analisi 2',
      cfu: 9,
      formatoEsame: 'SCRITTO',
      examDate: addDaysToDateOnly(oggi, 12),
      examPassed: false,
      sfide: [
        {
          id: 's_e',
          nome: 'Integrali Multipli',
          status: PERSISTED_STATUS.PENDING,
          oreStimate: 2,
          focusMinutesStudio: 120,
          eserciziMinimi: 20,
          esercizi: [],
          fonti: []
        }
      ]
    };

    const plan = computeStudyPlan([mat], {
      calibration: { hoursPerDay: 4, biasFactor: 1, exerciseMinutes: 15 },
      todayKey: oggi
    });
    const sub = plan.byMateriaId.get('m_scritto');
    assert.equal(sub.eserciziHours, 5);
    assert.ok(sub.todayEserciziHours > 0);
    const hasExerciseSlice = plan.timeline.some((day) => day.items.some((it) => it.kind === 'E'));
    assert.equal(hasExerciseSlice, true);

    const tot = timelineDayTotals({ items: [{ materiaId: 'm_scritto', kind: 'E', hours: 1.5 }] });
    assert.deepEqual(tot.get('m_scritto'), { S: 0, T: 0, E: 1.5, F: 0 });

    const seq = computeTodaySequence({
      materie: [mat],
      planToday: {
        ...plan.today,
        subjects: plan.today.subjects.map((p) => ({ ...p, todaySintesiHours: 0, todayStudioHours: 0, todayEserciziHours: 2 }))
      },
      todayKey: oggi
    });
    assert.ok(seq.current);
    assert.equal(seq.current.intent, WORK_MODE.ESERCIZI);
  });
});

describe('V45 · 7. Telemetria Nodi & Friction Automatica', () => {
  test('computeNodeFriction classifica correttamente NON_MISURATO, SCORREVOLE e OSTICO', () => {
    const empty = computeNodeFriction({ id: 'a', oreStimate: 3 });
    assert.equal(empty.level, FRICTION_LEVEL.NON_MISURATO);

    const easy = computeNodeFriction({
      id: 'b',
      reviewCount: 3,
      tentativiSuccessi: 4,
      tentativiFalliti: 0,
      srsLapses: 0,
      srsDifficulty: 2,
      esercizi: [{ fatti: 10, corretti: 9 }]
    });
    assert.equal(easy.level, FRICTION_LEVEL.SCORREVOLE);

    const hard = computeNodeFriction(
      {
        id: 'c',
        reviewCount: 4,
        tentativiSuccessi: 1,
        tentativiFalliti: 4,
        srsLapses: 3,
        srsDifficulty: 9,
        quizEsiti: [{ sapevo: 0, parziale: 1, no: 4 }],
        esercizi: [{ fatti: 10, corretti: 2 }]
      },
      { count: 4, distractedCount: 3 }
    );
    assert.equal(hard.level, FRICTION_LEVEL.OSTICO);
    assert.ok(hard.score >= 55);
  });

  test('indexStarLogBySfida e computeNodeTelemetry compongono la carta d’identità completa', () => {
    const starLog = [
      { type: 'FOCUS_SESSION', sfidaId: 's1', quality: 'FLOW', timestamp: '2026-10-04T10:00:00.000Z' },
      { type: 'FOCUS_SESSION', sfidaId: 's1', quality: 'DISTRACTED', manual: true, timestamp: '2026-10-05T10:00:00.000Z' }
    ];
    const indexed = indexStarLogBySfida(starLog);
    assert.equal(indexed.get('s1').count, 2);
    assert.equal(indexed.get('s1').manualCount, 1);

    const sfida = {
      id: 's1',
      nome: 'Serie Numeriche',
      status: PERSISTED_STATUS.COMPLETED,
      oreStimate: 3,
      oreEffettiveStudio: 2.5,
      focusMinutes: 180,
      focusMinutesStudio: 120,
      minutiEsercizi: 30,
      minutiRipasso: 30,
      eserciziMinimi: 4,
      esercizi: [{ at: '2026-10-05', fatti: 4, corretti: 4, minuti: 30 }],
      srsStability: 30,
      srsDifficulty: 3,
      reviewCount: 2,
      tentativiSuccessi: 3,
      tentativiFalliti: 0,
      lastReviewedAt: '2026-10-05T10:00:00.000Z'
    };
    const mat = { id: 'm1', nome: 'Analisi 1', examDate: '2026-10-20', formatoEsame: 'SCRITTO_ORALE' };
    const tel = computeNodeTelemetry(sfida, {
      calibration: { exerciseMinutes: 15 },
      materia: mat,
      todayKey: '2026-10-05',
      sessionStats: indexed.get('s1')
    });

    assert.equal(tel.hours.studio, 2);
    assert.equal(tel.hours.esercizi, 0.5);
    assert.equal(tel.hours.ripasso, 0.5);
    assert.equal(tel.hours.totale, 3);
    assert.equal(tel.mastery, NODE_MASTERY.PRONTO_ESAME);
    assert.ok(tel.memory.retrievabilityAtExam > 0.75);
  });
});

describe('V45 · 8. K.A.R.E.N. Intelligence Bridge (Dossier & Patch)', () => {
  test('buildAcademicDossier genera un dossier completo e parseIntelligencePatch applica la whitelist stretta', () => {
    const oggi = '2026-10-05';
    const base = createDefaultState();
    const state = {
      ...base,
      materie: [
        {
          id: 'm1',
          nome: 'Fisica 1',
          cfu: 9,
          formatoEsame: 'SCRITTO_ORALE',
          examDate: addDaysToDateOnly(oggi, 20),
          appelli: [{ id: 'app_1', data: addDaysToDateOnly(oggi, 20), scritto: addDaysToDateOnly(oggi, 20), tipo: 'SCRITTO_ORALE' }],
          sfide: [{ ...createSfida({ nome: 'Dinamica', oreStimate: 4, eserciziMinimi: 5 }), id: 's1' }]
        }
      ]
    };

    const dossier = buildAcademicDossier(state, null, { todayKey: oggi, goalNote: 'Passare al primo appello' });
    assert.match(dossier, new RegExp(PATCH_SCHEMA_VERSION));
    assert.match(dossier, /Fisica 1/);
    assert.match(dossier, /Passare al primo appello/);

    const rawAiReply = [
      'Ecco le correzioni:',
      '```json',
      JSON.stringify({
        schemaVersion: PATCH_SCHEMA_VERSION,
        summary: 'Aumento esercizi e ore di Dinamica',
        insights: ['Priorità sugli esercizi di dinamica'],
        operations: [
          {
            op: 'update_node',
            materiaId: 'm1',
            sfidaId: 's1',
            reason: 'Argomento denso',
            patch: { oreStimate: 6, eserciziMinimi: 10, difficulty: 'HARD' }
          },
          {
            op: 'delete_materia',
            materiaId: 'm1'
          },
          {
            op: 'update_settings',
            reason: 'Domenica di riposo',
            patch: { giorniRiposo: [7] }
          }
        ]
      }),
      '```'
    ].join('\n');

    const parsed = parseIntelligencePatch(rawAiReply, state, { todayKey: oggi });
    assert.equal(parsed.valid, true);
    assert.equal(parsed.operations.length, 2);
    assert.equal(parsed.rejected.length, 1);

    const applied = reducer(state, {
      type: 'APPLY_INTELLIGENCE_PATCH',
      payload: { operations: parsed.operations }
    });
    const nodo = applied.materie[0].sfide[0];
    assert.equal(nodo.oreStimate, 6);
    assert.equal(nodo.eserciziMinimi, 10);
    assert.equal(nodo.difficulty, 'HARD');
    assert.deepEqual(applied.settings.giorniRiposo, [7]);

    const restored = reducer(applied, {
      type: 'RESTORE_INTELLIGENCE_PATCH',
      payload: {
        rollbackSnapshot: {
          materie: state.materie,
          settings: state.settings,
          tomorrowPlan: state.tomorrowPlan
        }
      }
    });
    assert.equal(restored.materie[0].sfide[0].oreStimate, 4);
    assert.equal(restored.materie[0].sfide[0].eserciziMinimi, 5);
    assert.deepEqual(restored.settings.giorniRiposo, []);
  });

  test('parseIntelligencePatch e applyIntelligencePatch supportano add_node e append_note preservando i controlli di sicurezza', () => {
    const oggi = '2026-10-05';
    const base = createDefaultState();
    const state = {
      ...base,
      materie: [
        {
          id: 'm1',
          nome: 'Fisica 1',
          cfu: 9,
          formatoEsame: 'SCRITTO_ORALE',
          examPassed: false,
          sfide: [{ ...createSfida({ nome: 'Dinamica', oreStimate: 4, note: '' }), id: 's1', note: 'Appunti base' }]
        }
      ]
    };

    const reply = JSON.stringify({
      schema: PATCH_SCHEMA_VERSION,
      summary: 'Aggiunge Urto Elastico e integra gli appunti di Dinamica',
      operations: [
        {
          op: 'add_node',
          materiaId: 'm1',
          parentId: 's1',
          node: { nome: 'Urto Elastico', oreStimate: 2.5, difficulty: 'HARD', eserciziMinimi: 7 },
          reason: 'Sotto-argomento d’esame'
        },
        {
          op: 'add_node',
          materiaId: 'm1',
          node: { nome: 'dinamica' }, // duplicato case-insensitive -> rifiutato
          reason: 'Duplicato'
        },
        {
          op: 'append_note',
          materiaId: 'm1',
          sfidaId: 's1',
          text: 'Attenzione ai sistemi non inerziali.',
          reason: 'Errore tipico allo scritto'
        }
      ]
    });

    const parsed = parseIntelligencePatch(reply, state, { todayKey: oggi });
    assert.equal(parsed.valid, true);
    assert.equal(parsed.operations.length, 2);
    assert.equal(parsed.rejected.length, 1);

    const next = reducer(state, {
      type: 'APPLY_INTELLIGENCE_PATCH',
      payload: { operations: parsed.operations }
    });
    const sfide = next.materie[0].sfide;
    assert.equal(sfide.length, 2);
    assert.equal(sfide[1].nome, 'Urto Elastico');
    assert.equal(sfide[1].parentId, 's1');
    assert.equal(sfide[1].eserciziMinimi, 7);
    assert.match(sfide[0].note, /^Appunti base/);
    assert.match(sfide[0].note, /Attenzione ai sistemi non inerziali\./);
    assert.equal(sfide[0].noteLog.length, 1);
    assert.equal(sfide[0].noteLog[0].fonte, 'IA');
  });
});

describe('V45 · 9. Anno e Semestre sulle Materie', () => {
  test('normalizeAnno, normalizeSemestre, materiaAnno, materiaSemestre e semestreLabel', () => {
    assert.equal(normalizeAnno(1), 1);
    assert.equal(normalizeAnno('4'), 4);
    assert.equal(normalizeAnno(0), null);
    assert.equal(normalizeAnno(6), null);
    assert.equal(normalizeAnno(''), null);

    assert.equal(normalizeSemestre('1'), '1');
    assert.equal(normalizeSemestre('secondo'), '2');
    assert.equal(normalizeSemestre('Annuale'), '1-2');
    assert.equal(normalizeSemestre('-'), null);
    assert.equal(normalizeSemestre(''), null);

    assert.equal(semestreLabel('1'), '1° sem.');
    assert.equal(semestreLabel('2'), '2° sem.');
    assert.equal(semestreLabel('1-2'), 'Annuale');
    assert.equal(semestreLabel(null), '');

    const vanvitelliOverride = { courseId: 'aerodinamica', anno: 3, semestre: '1' };
    assert.equal(materiaAnno(vanvitelliOverride), 3);
    assert.equal(materiaSemestre(vanvitelliOverride), '1');

    const vanvitelliFallback = { courseId: 'aerodinamica' };
    assert.equal(materiaAnno(vanvitelliFallback), 2);
    assert.equal(materiaSemestre(vanvitelliFallback), '1-2');
  });

  test('hydrateState e reducer ADD_MATERIA / UPDATE_MATERIA persistono anno e semestre', () => {
    const base = createDefaultState();
    const added = reducer(base, {
      type: 'ADD_MATERIA',
      payload: {
        nome: 'Gasdinamica',
        cfu: 9,
        courseId: null,
        anno: 4,
        semestre: '2'
      }
    });
    const m = added.materie.find((x) => x.nome === 'Gasdinamica');
    assert.ok(m);
    assert.equal(m.anno, 4);
    assert.equal(m.semestre, '2');

    const updated = reducer(added, {
      type: 'UPDATE_MATERIA',
      payload: { id: m.id, patch: { anno: 5, semestre: '1-2' } }
    });
    const m2 = updated.materie.find((x) => x.id === m.id);
    assert.equal(m2.anno, 5);
    assert.equal(m2.semestre, '1-2');

    const hydrated = hydrateState({
      ...updated,
      materie: [{ ...m2, anno: 4, semestre: 'primo' }]
    });
    const m3 = hydrated.materie.find((x) => x.id === m.id);
    assert.equal(m3.anno, 4);
    assert.equal(m3.semestre, '1');
  });
});

describe('V45 · 10. Arricchisci Argomenti Esistenti con l’IA (aiEnrichNodes)', () => {
  test('nodeMissingEnrichFields e parseAiEnrichResponse rispettano onlyMissing e preservano lo storico', () => {
    const nodeA = { ...createSfida({ nome: 'Onde d’urto normali', oreStimate: 4, obiettivo: '' }), id: 'sf_a', status: PERSISTED_STATUS.COMPLETED, focusMinutes: 180, note: 'Nota esistente', esercizi: [{ id: 'e1', date: '2026-10-01', fatti: 3, corretti: 2 }] };
    const nodeB = { ...createSfida({ nome: 'Ugelli convergenti-divergenti', oreStimate: 3, obiettivo: 'Flusso isentropico' }), id: 'sf_b', eserciziMinimi: 5 };

    assert.deepEqual(nodeMissingEnrichFields(nodeA, { haScritto: true }), ['eserciziMinimi', 'obiettivo']);
    assert.deepEqual(nodeMissingEnrichFields(nodeB, { haScritto: true }), []);

    const materia = { id: 'mat_gas', nome: 'Gasdinamica', cfu: 9, sfide: [nodeA, nodeB] };
    const prompt = buildAiEnrichPrompt({ materia, sfide: [nodeA], onlyMissing: true });
    assert.match(prompt, /Onde d’urto normali/);
    assert.match(prompt, /eserciziMinimi/);

    const codici = nodeCodes(materia.sfide);
    const jsonReply = JSON.stringify({
      updates: [
        {
          code: codici.get('sf_a'),
          eserciziMinimi: 8,
          oreStimate: 6,
          difficulty: 'HARD',
          obiettivo: 'Calcolare salti di Rankine-Hugoniot.',
          pagineAppuntiPreviste: 12
        },
        {
          code: codici.get('sf_b'),
          eserciziMinimi: 10,
          difficulty: 'HARD'
        }
      ]
    });

    const parsedOnlyMissing = parseAiEnrichResponse(jsonReply, materia.sfide, { onlyMissing: true });
    assert.equal(parsedOnlyMissing.valid, true);
    assert.equal(parsedOnlyMissing.items.length, 1);
    assert.equal(parsedOnlyMissing.items[0].patch.eserciziMinimi, 8);
    assert.equal(parsedOnlyMissing.items[0].patch.obiettivo, 'Calcolare salti di Rankine-Hugoniot.');
    assert.equal(parsedOnlyMissing.items[0].patch.oreStimate, undefined);

    const parsedRecal = parseAiEnrichResponse(jsonReply, materia.sfide, { onlyMissing: false });
    assert.equal(parsedRecal.valid, true);
    assert.equal(parsedRecal.items.length, 2);
    assert.equal(parsedRecal.items[0].patch.oreStimate, 6);
    assert.equal(parsedRecal.items[1].patch.eserciziMinimi, 10);

    const base = createDefaultState();
    const state = { ...base, materie: [materia] };
    const enriched = reducer(state, {
      type: 'ENRICH_SFIDE_IA',
      payload: { materiaId: 'mat_gas', items: parsedOnlyMissing.items }
    });
    const afterA = enriched.materie[0].sfide[0];
    assert.equal(afterA.eserciziMinimi, 8);
    assert.equal(afterA.obiettivo, 'Calcolare salti di Rankine-Hugoniot.');
    assert.equal(afterA.status, PERSISTED_STATUS.COMPLETED);
    assert.equal(afterA.focusMinutes, 180);
    assert.equal(afterA.note, 'Nota esistente');
    assert.equal(afterA.esercizi.length, 1);

    const restored = reducer(enriched, {
      type: 'RESTORE_ENRICH_SFIDE_IA',
      payload: {
        materiaId: 'mat_gas',
        previousSfide: state.materie[0].sfide
      }
    });
    assert.equal(restored.materie[0].sfide[0].eserciziMinimi, 0);
    assert.equal(restored.materie[0].sfide[0].obiettivo, '');
  });
});

describe('V45 · 11. Appunti Aerospaziale (Density, NoteViewer Parser & 0-API Flashcard)', () => {
  test('buildAiNotesPrompt supporta ESSENZIALE e SCRITTO; parseNoteSections e extractFlashQuestionsFromNotes analizzano le sezioni', () => {
    const sfide = [createSfida({ nome: 'Strato limite laminare', oreStimate: 3 })];
    const materia = { id: 'mat_aero', nome: 'Aerodinamica', cfu: 15, sfide };

    const promptEss = buildAiNotesPrompt({ materia, sfide, density: NOTE_DENSITY.ESSENZIALE });
    assert.match(promptEss, /## Formulario & Ipotesi/);
    assert.match(promptEss, /## Nucleo & Metodo/);
    assert.match(promptEss, /## 3 Domande flash/);
    assert.match(promptEss, /1600 caratteri/);

    const promptScritto = buildAiNotesPrompt({ materia, sfide, density: NOTE_DENSITY.SCRITTO });
    assert.match(promptScritto, /## Procedimento risolutivo/);
    assert.match(promptScritto, /2200 caratteri/);

    const sampleNote = [
      '## Da sapere subito',
      'Equazioni di Prandtl per Re grandi.',
      '',
      '## Formulario',
      '- δ/x ≈ 5.0 / √(Re_x)',
      '',
      '## Trappole',
      '- Confondere spessore di spostamento δ* e quantità di moto θ.',
      '',
      '## Domande flash',
      '- Quando si verifica separazione dello strato limite? -> Quando dp/dx > 0 (gradiente avverso) e ∂u/∂y|w = 0',
      '- Che scala ha δ/x in regime laminare? → 5.0 / √(Re_x)'
    ].join('\n');

    const sections = parseNoteSections(sampleNote);
    assert.equal(sections.length, 4);
    assert.equal(sections[0].kind, 'default');
    assert.equal(sections[1].kind, 'formula');
    assert.equal(sections[2].kind, 'warning');
    assert.equal(sections[3].kind, 'qa');

    const flash = extractFlashQuestionsFromNotes(sampleNote);
    assert.equal(flash.length, 2);
    assert.match(flash[0].domanda, /separazione dello strato limite/);
    assert.match(flash[0].traccia, /gradiente avverso/);
    assert.equal(flash[1].tipo, 'flash-appunti');
  });
});
