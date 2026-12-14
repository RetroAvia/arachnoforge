// =====================================================================
// ArachnoForge — src/utils/v48.test.js
// Suite di verifica V48:
//  1. Migrazione & stato `pagineStudiate` (output-based theory tracking)
//  2. Zero penalita per studenti veloci in `nodeWorkBreakdown` & `computeExamReadiness`
//  3. `allocateSessionAcrossChildren` & `computeBossRollup` senza doppio conteggio
//  4. `FOCUS_COMPLETED`, `LOG_MANUAL_SESSION`, `DELETE_MANUAL_SESSION` & `computePagesPerHour`
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultState, hydrateState } from '../data/defaultSchema.js';
import { createSfida, deriveNodeStatus, NODE_STATUS, PERSISTED_STATUS } from './skillTree.js';
import { WORK_MODE, nodeWorkBreakdown } from './sintesiEngine.js';
import { computeExamReadiness } from './examReadiness.js';
import { allocateSessionAcrossChildren, computeBossRollup, planDistributeBossToChildren } from './nodeGraph.js';
import { computePagesPerHour, PAGES_MIN_SAMPLES } from './calibration.js';
import { computeNodeTelemetry, NODE_MASTERY } from './nodeTelemetry.js';
import { pickNode } from './nowTarget.js';
import { addDaysToDateOnly, todayDateOnlyKey, daysBetweenDateKeys } from './dateUtils.js';
import reducer from '../state/reducer.js';

const OGGI = '2026-10-05';

describe('V48 · 1. Schema & deriveNodeStatus con pagineStudiate', () => {
  test('hydrateState migra pagineStudiate in sicurezza su nodi aperti, completati e gia tracciati', () => {
    const raw = {
      metadata: { version: '16.0.0' },
      materie: [
        {
          id: 'm1',
          nome: 'Analisi 1',
          cfu: 12,
          sfide: [
            { id: 'open_0', nome: 'Limiti', pagineAppunti: 10, status: 'PENDING' },
            { id: 'done_legacy', nome: 'Derivate', pagineAppunti: 12, status: 'COMPLETED' },
            { id: 'explicit_val', nome: 'Integrali', pagineAppunti: 20, pagineStudiate: 7, status: 'PENDING' }
          ]
        }
      ]
    };

    const h = hydrateState(raw);
    const [open0, doneLegacy, explicitVal] = h.materie[0].sfide;
    assert.equal(open0.pagineStudiate, 0);
    assert.equal(doneLegacy.pagineStudiate, 12);
    assert.equal(explicitVal.pagineStudiate, 7);
  });

  test('deriveNodeStatus porta a IN_PROGRESS un nodo con pagineStudiate > 0 anche senza timer', () => {
    const node = createSfida({ nome: 'Funzioni', pagineAppunti: 10, pagineStudiate: 3 });
    assert.equal(deriveNodeStatus(node, [node]), NODE_STATUS.IN_PROGRESS);
  });
});

describe('V48 · 2. Output-based theory progress & Zero Seat-Time Penalty', () => {
  test('finire 10/10 pagine in 30 min su 4h stimate azzera oreStudioResidueNette', () => {
    const node = {
      ...createSfida({ nome: 'Numeri Complessi', oreStimate: 4, pagineAppunti: 10, pagineStudiate: 10 }),
      focusMinutes: 30,
      focusMinutesStudio: 30
    };
    const b = nodeWorkBreakdown(node);
    assert.equal(b.pagineStudioTarget, 10);
    assert.equal(b.pagineStudiate, 10);
    assert.equal(b.pagineStudioResidue, 0);
    assert.equal(b.pagineStudioPct, 100);
    assert.equal(b.teoriaPagineCompletate, true);
    assert.equal(b.oreStudioResidueNette, 0);
  });

  test('studiare meta delle pagine scala proporzionalmente le ore residue (5/10 -> 50%)', () => {
    const node = {
      ...createSfida({ nome: 'Serie', oreStimate: 4, pagineAppunti: 10, pagineStudiate: 5 }),
      focusMinutes: 30,
      focusMinutesStudio: 30
    };
    const b = nodeWorkBreakdown(node);
    assert.equal(b.oreStudioTotali, 4);
    assert.equal(b.oreStudioResidueNette, 2);
  });

  test('computeExamReadiness esclude il Boss contenitore ed usa le pagine studiate per la copertura aperta', () => {
    const boss = {
      ...createSfida({ nome: 'Fondamenti e Numeri Complessi', oreStimate: 6 }),
      id: 'boss_1',
      focusMinutes: 2
    };
    const c1 = {
      ...createSfida({ nome: 'Nozioni di Base', oreStimate: 2, pagineAppunti: 10, pagineStudiate: 8, parentId: 'boss_1' }),
      id: 'c1',
      focusMinutes: 30,
      focusMinutesStudio: 30
    };
    const c2 = {
      ...createSfida({ nome: 'Numeri Complessi', oreStimate: 2, pagineAppunti: 10, pagineStudiate: 0, parentId: 'boss_1' }),
      id: 'c2'
    };

    const materia = {
      id: 'm1',
      nome: 'Analisi 1',
      cfu: 12,
      formatoEsame: 'SCRITTO_ORALE',
      examDate: addDaysToDateOnly(OGGI, 30),
      examPassed: false,
      sfide: [boss, c1, c2]
    };

    const readiness = computeExamReadiness(materia, null, null, { todayKey: OGGI });
    // Totale studio reale = c1 (2h) + c2 (2h) = 4h (boss escluso).
    // Copertura = (2h * 0.8 + 2h * 0) / 4h = 0.4 (con vecchio metodo tempo sarebbe stata 0.25/4 = 0.0625).
    assert.equal(Math.round(readiness.parts.coverage * 100), 40);
    assert.ok(readiness.rationale.includes('2 argomenti ancora aperti'));
  });
});

describe('V48 · 3. Boss Rollup, Distribuzione & allocateSessionAcrossChildren', () => {
  test('allocateSessionAcrossChildren ripartisce esattamente i minuti per pagine e gestisce nodi senza pagine', () => {
    const alloc = allocateSessionAcrossChildren(50, [
      { sfidaId: 'c1', pagineStudiate: 3, complete: false },
      { sfidaId: 'c2', pagineStudiate: 7, complete: true },
      { sfidaId: 'c3', pagineStudiate: 0, worked: false }
    ]);
    assert.equal(alloc.length, 2);
    assert.equal(alloc[0].sfidaId, 'c1');
    assert.equal(alloc[0].minutes, 15);
    assert.equal(alloc[1].sfidaId, 'c2');
    assert.equal(alloc[1].minutes, 35);
    assert.equal(alloc[1].complete, true);

    const equalSplit = allocateSessionAcrossChildren(31, [
      { sfidaId: 'a', pagineStudiate: 0, worked: true },
      { sfidaId: 'b', pagineStudiate: 0, worked: true },
      { sfidaId: 'c', pagineStudiate: 0, worked: true }
    ]);
    assert.equal(equalSplit.reduce((s, x) => s + x.minutes, 0), 31);
    assert.ok(equalSplit.every((x) => x.minutes >= 10));
  });

  test('computeBossRollup aggrega pagine di teoria dai figli senza doppio conteggio', () => {
    const boss = {
      ...createSfida({ nome: 'Cap. 1', pagineAppunti: 25, pagineStudiate: 0 }),
      id: 'b1'
    };
    const c1 = {
      ...createSfida({ nome: 'Sez. 1.1', pagineAppunti: 10, pagineStudiate: 10, parentId: 'b1' }),
      id: 'c1',
      status: PERSISTED_STATUS.COMPLETED
    };
    const c2 = {
      ...createSfida({ nome: 'Sez. 1.2', pagineAppunti: 15, pagineStudiate: 5, parentId: 'b1' }),
      id: 'c2'
    };

    const rollup = computeBossRollup(boss, [boss, c1, c2]);
    assert.equal(rollup.pagineStudioTarget, 25);
    assert.equal(rollup.pagineStudiate, 15);
    assert.equal(rollup.pagineStudioResidue, 10);
    assert.equal(rollup.pagineStudioPct, 60);
  });

  test('V48.0.1: Boss rispetta la somma esatta dei figli (6+6+2=14) ignorando vecchie pagineAppuntiPreviste stantie', () => {
    const boss = {
      ...createSfida({ nome: 'Fondamenti e Numeri Complessi', pagineAppunti: 20 }),
      id: 'b_repro'
    };
    const c1 = {
      ...createSfida({ nome: 'Nozioni di Base', pagineAppunti: 6, pagineAppuntiPreviste: 8, parentId: 'b_repro' }),
      id: 'c_repro_1'
    };
    const c2 = {
      ...createSfida({ nome: 'Funzioni Elementari', pagineAppunti: 6, pagineAppuntiPreviste: 6, parentId: 'b_repro' }),
      id: 'c_repro_2'
    };
    const c3 = {
      ...createSfida({ nome: 'Numeri Complessi', pagineAppunti: 2, pagineAppuntiPreviste: 6, parentId: 'b_repro' }),
      id: 'c_repro_3'
    };
    const all = [boss, c1, c2, c3];
    const rollup = computeBossRollup(boss, all);
    assert.equal(rollup.pagineStudioTarget, 14);
    assert.equal(nodeWorkBreakdown(c1).pagineStudioTarget, 6);
    assert.equal(nodeWorkBreakdown(c2).pagineStudioTarget, 6);
    assert.equal(nodeWorkBreakdown(c3).pagineStudioTarget, 2);
  });

  test('planDistributeBossToChildren distribuisce anche pagineAppunti residue dal Boss ai figli', () => {
    const boss = { ...createSfida({ nome: 'Cap. 1', pagineAppunti: 10, pagineStudiate: 2 }), id: 'b1' };
    const c1 = { ...createSfida({ nome: 'Sotto 1', parentId: 'b1' }), id: 'c1' };
    const c2 = { ...createSfida({ nome: 'Sotto 2', parentId: 'b1' }), id: 'c2' };
    const plan = planDistributeBossToChildren(boss, [boss, c1, c2]);
    assert.equal(plan.changed, true);
    assert.equal(plan.summary.movedTheoryPages, 8);
    const bAfter = plan.nextSfide.find((s) => s.id === 'b1');
    const c1After = plan.nextSfide.find((s) => s.id === 'c1');
    const c2After = plan.nextSfide.find((s) => s.id === 'c2');
    assert.equal(bAfter.pagineAppunti, 2);
    assert.equal(c1After.pagineAppunti + c2After.pagineAppunti, 8);
  });
});

describe('V48 · 4. Reducer STUDIO (singolo + Boss ripartito) & Calibrazione', () => {
  test('FOCUS_COMPLETED su nodo singolo aggiorna pagineStudiate (cappato) e logga nel StarLog', () => {
    const base = createDefaultState();
    const leaf = { ...createSfida({ nome: 'Nozioni di Base', pagineAppunti: 8 }), id: 'leaf_1' };
    let state = {
      ...base,
      materie: [{ id: 'm1', nome: 'Analisi 1', cfu: 12, sfide: [leaf] }]
    };

    state = reducer(state, {
      type: 'FOCUS_COMPLETED',
      payload: {
        materiaId: 'm1',
        sfidaId: 'leaf_1',
        focusMinutes: 45,
        workMode: WORK_MODE.STUDIO,
        pagineStudiate: 5
      }
    });

    const updated = state.materie[0].sfide[0];
    assert.equal(updated.pagineStudiate, 5);
    assert.equal(updated.focusMinutesStudio, 45);
    const session = state.starLog.find((e) => e.type === 'FOCUS_SESSION');
    assert.equal(session.pagineStudiate, 5);
  });

  test('FOCUS_COMPLETED sul Boss con bossAllocations accredita minuti e pagine sui sotto-argomenti, non sul Boss', () => {
    const base = createDefaultState();
    const boss = { ...createSfida({ nome: 'Fondamenti' }), id: 'boss_1' };
    const c1 = { ...createSfida({ nome: 'Nozioni', pagineAppunti: 10, parentId: 'boss_1' }), id: 'c1' };
    const c2 = { ...createSfida({ nome: 'Complessi', pagineAppunti: 20, parentId: 'boss_1' }), id: 'c2' };
    let state = {
      ...base,
      materie: [{ id: 'm1', nome: 'Analisi 1', cfu: 12, sfide: [boss, c1, c2] }]
    };

    state = reducer(state, {
      type: 'FOCUS_COMPLETED',
      payload: {
        materiaId: 'm1',
        sfidaId: 'boss_1',
        focusMinutes: 60,
        workMode: WORK_MODE.STUDIO,
        bossAllocations: [
          { sfidaId: 'c1', pagineStudiate: 4, complete: false },
          { sfidaId: 'c2', pagineStudiate: 8, complete: false }
        ]
      }
    });

    const bAfter = state.materie[0].sfide.find((s) => s.id === 'boss_1');
    const c1After = state.materie[0].sfide.find((s) => s.id === 'c1');
    const c2After = state.materie[0].sfide.find((s) => s.id === 'c2');
    assert.equal(bAfter.focusMinutes, 0);
    assert.equal(c1After.focusMinutesStudio, 20);
    assert.equal(c1After.pagineStudiate, 4);
    assert.equal(c2After.focusMinutesStudio, 40);
    assert.equal(c2After.pagineStudiate, 8);

    const dayAgg = state.starLog.find((e) => e.type === 'FOCUS_MINUTES');
    assert.equal(dayAgg.minutes, 60);
    const sess = state.starLog.find((e) => e.type === 'FOCUS_SESSION');
    assert.equal(sess.pagineStudiate, 12);
    assert.equal(sess.allocations.length, 2);
  });

  test('LOG_MANUAL_SESSION e DELETE_MANUAL_SESSION ripartiscono e stornano pagineStudiate e minuti sui figli', () => {
    const base = createDefaultState();
    const boss = { ...createSfida({ nome: 'Fondamenti' }), id: 'boss_1' };
    const c1 = { ...createSfida({ nome: 'Nozioni', pagineAppunti: 10, parentId: 'boss_1' }), id: 'c1' };
    const c2 = { ...createSfida({ nome: 'Complessi', pagineAppunti: 20, parentId: 'boss_1' }), id: 'c2' };
    let state = {
      ...base,
      materie: [{ id: 'm1', nome: 'Analisi 1', cfu: 12, sfide: [boss, c1, c2] }]
    };

    state = reducer(state, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_v48_1',
        focusMinutes: 45,
        materiaId: 'm1',
        sfidaId: 'boss_1',
        workMode: WORK_MODE.STUDIO,
        bossAllocations: [
          { sfidaId: 'c1', pagineStudiate: 3 },
          { sfidaId: 'c2', pagineStudiate: 6 }
        ]
      }
    });

    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c1').pagineStudiate, 3);
    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c1').focusMinutesStudio, 15);
    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c2').pagineStudiate, 6);
    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c2').focusMinutesStudio, 30);

    state = reducer(state, {
      type: 'DELETE_MANUAL_SESSION',
      payload: { sessionId: 'man_v48_1' }
    });

    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c1').pagineStudiate, 0);
    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c1').focusMinutesStudio, 0);
    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c2').pagineStudiate, 0);
    assert.equal(state.materie[0].sfide.find((s) => s.id === 'c2').focusMinutesStudio, 0);
  });

  test('computePagesPerHour impara il ritmo reale anche dalle sessioni STUDIO nello starLog', () => {
    const starLog = Array.from({ length: PAGES_MIN_SAMPLES }, () => ({
      type: 'FOCUS_SESSION',
      workMode: WORK_MODE.STUDIO,
      minutes: 60,
      pagineStudiate: 10
    }));
    const pace = computePagesPerHour([], starLog);
    assert.equal(pace.confident, true);
    assert.equal(pace.pagesPerHour, 10);
    assert.equal(pace.sampleSize, PAGES_MIN_SAMPLES);
  });
});

describe('V48 · 5. Telemetria & pickNode (Adesso)', () => {
  test('computeNodeTelemetry aggiorna mastery e readyGapText in base alle pagine studiate', () => {
    const inCorso = createSfida({ nome: 'Limiti', oreStimate: 4, pagineAppunti: 10, pagineStudiate: 4 });
    const telInCorso = computeNodeTelemetry(inCorso, { todayKey: OGGI });
    assert.equal(telInCorso.mastery, NODE_MASTERY.IN_CORSO);
    assert.match(telInCorso.readyGapText, /6 pag\. teoria/);

    const tuttoCoperto = createSfida({ nome: 'Limiti', oreStimate: 4, pagineAppunti: 10, pagineStudiate: 10 });
    const telPronto = computeNodeTelemetry(tuttoCoperto, { todayKey: OGGI });
    assert.equal(telPronto.readyGapText, 'Pronto per il completamento');
  });

  test('pickNode seleziona il nodo già avviato con pagine residue in WORK_MODE.STUDIO', () => {
    const n1 = { ...createSfida({ nome: 'Cap 1', pagineAppunti: 10, pagineStudiate: 10 }), id: 'n1' };
    const n2 = { ...createSfida({ nome: 'Cap 2', pagineAppunti: 10, pagineStudiate: 4 }), id: 'n2' };
    const n3 = { ...createSfida({ nome: 'Cap 3', pagineAppunti: 10, pagineStudiate: 0 }), id: 'n3' };
    const picked = pickNode({ sfide: [n1, n2, n3] }, WORK_MODE.STUDIO, OGGI);
    assert.equal(picked?.id, 'n2');
  });
});

describe('V48.1 · 6. Integrazione Pagine Studiate -> FSRS Spider-Sense', () => {
  test('chiudere un nodo dopo 6/6 pagine in STUDIO attiva FSRS con data ripasso reale e finestre esame', () => {
    const today = todayDateOnlyKey();
    const examDate = addDaysToDateOnly(today, 30);
    const base = createDefaultState();
    const leaf = { ...createSfida({ nome: 'Nozioni di Base', pagineAppunti: 6 }), id: 'leaf_fsrs' };
    let state = {
      ...base,
      materie: [{ id: 'm1', nome: 'Analisi 1', cfu: 12, examDate, sfide: [leaf] }]
    };

    state = reducer(state, {
      type: 'FOCUS_COMPLETED',
      payload: {
        materiaId: 'm1',
        sfidaId: 'leaf_fsrs',
        focusMinutes: 30,
        workMode: WORK_MODE.STUDIO,
        pagineStudiate: 6
      }
    });
    state = reducer(state, {
      type: 'COMPLETE_SFIDA',
      payload: { materiaId: 'm1', sfidaId: 'leaf_fsrs' }
    });

    const done = state.materie[0].sfide[0];
    assert.equal(done.status, PERSISTED_STATUS.COMPLETED);
    assert.equal(done.pagineStudiate, 6);
    assert.ok(done.srsStability > 0);
    assert.ok(done.srsDifficulty > 0);
    assert.ok(done.nextReviewDate > today && done.nextReviewDate < examDate);
    const gap = daysBetweenDateKeys(today, done.nextReviewDate);
    assert.ok(gap >= 1 && gap <= 3);
  });

  test('chiudere tutti i sotto-argomenti dopo ripartizione Boss attiva FSRS su ciascuno e sblocca il Boss', () => {
    const today = todayDateOnlyKey();
    const examDate = addDaysToDateOnly(today, 25);
    const base = createDefaultState();
    const boss = { ...createSfida({ nome: 'Fondamenti' }), id: 'boss_fsrs' };
    const c1 = { ...createSfida({ nome: 'Nozioni', pagineAppunti: 6, parentId: 'boss_fsrs' }), id: 'c1_fsrs' };
    const c2 = { ...createSfida({ nome: 'Complessi', pagineAppunti: 2, parentId: 'boss_fsrs' }), id: 'c2_fsrs' };
    let state = {
      ...base,
      materie: [{ id: 'm1', nome: 'Analisi 1', cfu: 12, examDate, sfide: [boss, c1, c2] }]
    };

    state = reducer(state, {
      type: 'FOCUS_COMPLETED',
      payload: {
        materiaId: 'm1',
        sfidaId: 'boss_fsrs',
        focusMinutes: 40,
        workMode: WORK_MODE.STUDIO,
        bossAllocations: [
          { sfidaId: 'c1_fsrs', pagineStudiate: 6, complete: true },
          { sfidaId: 'c2_fsrs', pagineStudiate: 2, complete: true }
        ]
      }
    });
    state = reducer(state, { type: 'COMPLETE_SFIDA', payload: { materiaId: 'm1', sfidaId: 'c1_fsrs' } });
    state = reducer(state, { type: 'COMPLETE_SFIDA', payload: { materiaId: 'm1', sfidaId: 'c2_fsrs' } });

    const sfide = state.materie[0].sfide;
    const c1After = sfide.find((s) => s.id === 'c1_fsrs');
    const c2After = sfide.find((s) => s.id === 'c2_fsrs');
    const bossAfter = sfide.find((s) => s.id === 'boss_fsrs');
    assert.equal(c1After.status, PERSISTED_STATUS.COMPLETED);
    assert.equal(c2After.status, PERSISTED_STATUS.COMPLETED);
    assert.ok(c1After.nextReviewDate && c2After.nextReviewDate);
    assert.equal(deriveNodeStatus(bossAfter, sfide), NODE_STATUS.AVAILABLE);
  });

  test('sessione manuale STUDIO + COMPLETE_SFIDA attiva FSRS con oreEffettiveStudio reali', () => {
    const today = todayDateOnlyKey();
    const base = createDefaultState();
    const leaf = { ...createSfida({ nome: 'Funzioni', pagineAppunti: 6, oreStimate: 4 }), id: 'leaf_man_fsrs' };
    let state = {
      ...base,
      materie: [{ id: 'm1', nome: 'Analisi 1', cfu: 12, examDate: addDaysToDateOnly(today, 20), sfide: [leaf] }]
    };

    state = reducer(state, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        sessionId: 'man_fsrs_1',
        focusMinutes: 45,
        materiaId: 'm1',
        sfidaId: 'leaf_man_fsrs',
        workMode: WORK_MODE.STUDIO,
        pagineStudiate: 6
      }
    });
    state = reducer(state, {
      type: 'COMPLETE_SFIDA',
      payload: { materiaId: 'm1', sfidaId: 'leaf_man_fsrs' }
    });

    const done = state.materie[0].sfide[0];
    assert.equal(done.status, PERSISTED_STATUS.COMPLETED);
    assert.equal(done.pagineStudiate, 6);
    assert.equal(done.oreEffettiveStudio, 0.75);
    assert.ok(done.srsStability > 0 && done.nextReviewDate);
  });
});
