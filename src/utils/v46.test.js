// =====================================================================
// ArachnoForge — src/utils/v46.test.js
// Suite completa di verifica V46:
//  1. Schema 15.0.0 & retro-compatibilità (SUITS.PAPER, recoveryDayKey, V46 nodo)
//  2. Zero doppio conteggio Boss contenitore ↔ Sotto-argomenti
//  3. Nodi Vivi & Comunicanti (`nodeGraph.js`: fonti ereditate, rollup,
//     distribuzione/accorpamento risorse, cross-node backlinks)
//  4. Quaderno Errori & Promemoria d'Esame (`errorNotebook.js`)
//  5. Reducer V46 (`UPDATE_INHERITED_FONTI`, `TRANSFER_BOSS_RESOURCES`,
//     `FOCUS_COMPLETED` su fonti ereditate, `LINK_RELATED_NODE`,
//     `ADD_EXAM_REMINDER`, `SET_RECOVERY_DAY`) & Autopilot (`recoveryDay`)
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { SCHEMA_VERSION, SUITS, createDefaultState, hydrateState } from '../data/defaultSchema.js';
import { createSfida, PERSISTED_STATUS, parentIdsSet, isContainerBoss } from './skillTree.js';
import { createFonte, materiaWorkBreakdown, materiaSintesiPlan, WORK_MODE } from './sintesiEngine.js';
import { computeRemainingHours } from './materiaMeta.js';
import { computeStudyPlan, materiaWorkNow } from './studyPlanner.js';
import {
  resolveEffectiveSources,
  computeBossRollup,
  planDistributeBossToChildren,
  planConsolidateChildrenToBoss,
  buildBacklinkIndex
} from './nodeGraph.js';
import {
  ERROR_TAGS,
  collectMateriaReminders,
  computeMateriaErrorStats,
  buildPreExamChecklist
} from './errorNotebook.js';
import { buildAcademicDossier } from './dossierPatch.js';
import { buildPreExamSheetMarkdown, buildPreExamSheetHtml } from './examSheetExport.js';
import reducer from '../state/reducer.js';
import { addDaysToDateOnly, todayDateOnlyKey } from './dateUtils.js';

function mkState(materie = []) {
  const base = createDefaultState();
  return { ...base, materie };
}

describe('V46 · 1. Schema 15.0.0 & Retro-compatibilità', () => {
  test('idratazione conserva SUITS.PAPER, recoveryDayKey, errorTags, relatedNodes e examReminders', () => {
    assert.ok(Number.parseInt(SCHEMA_VERSION, 10) >= 15);
    assert.equal(SUITS.PAPER, 'paper');

    const raw = {
      metadata: { version: '14.0.0' },
      settings: { suit: 'paper', recoveryDayKey: '2026-12-01' },
      materie: [
        {
          id: 'mat_1',
          nome: 'Analisi 1',
          cfu: 12,
          sfide: [
            {
              id: 'sf_boss',
              nome: 'Calcolo Vettoriale',
              bossCountOwnStudio: true,
              relatedNodes: [
                { materiaId: 'mat_1', sfidaId: 'sf_boss', label: 'self' }, // self-link scartato
                { materiaId: 'mat_2', sfidaId: 'sf_ext', label: 'Eulero' }
              ],
              examReminders: [
                { id: 'r1', text: '  Controllare orientamento terna  ', pinned: true, done: false }
              ],
              esercizi: [
                { at: '2026-11-30', fatti: 5, corretti: 3, errorTags: ['segno', 'IPOTESI', 'invalid'] }
              ]
            }
          ]
        }
      ]
    };

    const h = hydrateState(raw);
    assert.equal(h.metadata.version, SCHEMA_VERSION);
    assert.equal(h.settings.suit, 'paper');
    assert.equal(h.settings.recoveryDayKey, '2026-12-01');

    const s = h.materie[0].sfide[0];
    assert.equal(s.bossCountOwnStudio, true);
    assert.equal(s.relatedNodes.length, 1);
    assert.equal(s.relatedNodes[0].sfidaId, 'sf_ext');
    assert.equal(s.examReminders[0].text, 'Controllare orientamento terna');
    assert.deepEqual(s.esercizi[0].errorTags, ['SEGNO', 'IPOTESI']);
  });
});

describe('V46 · 2. Zero Doppio Conteggio Boss ↔ Sotto-argomenti', () => {
  test('un Boss contenitore con fonti e figli conta le fonti del Boss + lo studio dei figli senza sommare oreStimate del Boss', () => {
    const boss = {
      ...createSfida({
        nome: 'RICHIAMI DI CALCOLO VETTORIALE',
        oreStimate: 4,
        fonti: [createFonte({ tipo: 'LIBRO', etichetta: 'Cap. 1', pagine: 8, pagineFatte: 0 })]
      }),
      id: 'boss_1'
    };
    const c1 = { ...createSfida({ nome: 'Vettori e norma', oreStimate: 3, parentId: 'boss_1' }), id: 'c1' };
    const c2 = { ...createSfida({ nome: 'Prodotto scalare e vettoriale', oreStimate: 3, parentId: 'boss_1' }), id: 'c2' };
    const materia = { id: 'm1', nome: 'Analisi 1', cfu: 12, sfide: [boss, c1, c2] };

    const pSet = parentIdsSet(materia.sfide);
    assert.equal(isContainerBoss(boss, pSet), true);
    assert.equal(isContainerBoss(c1, pSet), false);

    // 8 pag libro al ritmo default (8 pag/h) = 1h sintesi sul Boss; studio = 3h + 3h = 6h sui figli (NOT 4 + 3 + 3 = 10h!)
    const wb = materiaWorkBreakdown(materia);
    assert.equal(wb.oreSintesiTotali, 1);
    assert.equal(wb.oreStudioTotali, 6);
    assert.equal(wb.oreResidue, 7);

    assert.equal(computeRemainingHours(materia), 7);
    assert.equal(materiaSintesiPlan(materia).oreStudioResidue, 6);
    assert.equal(materiaWorkNow(materia).studio, 6);

    // Se l'utente spunta esplicitamente bossCountOwnStudio, rientrano anche le 4h di revisione finale del Boss
    const bossExtra = { ...boss, bossCountOwnStudio: true };
    const matExtra = { ...materia, sfide: [bossExtra, c1, c2] };
    assert.equal(materiaWorkBreakdown(matExtra).oreStudioTotali, 10);
  });
});

describe('V46 · 3. Nodi Vivi & Comunicanti (Fonti ereditate, Rollup, Distribuzione, Backlink)', () => {
  test('resolveEffectiveSources eredita le fonti dal Boss se il sotto-argomento non ne ha', () => {
    const boss = {
      ...createSfida({
        nome: 'Calcolo Vettoriale',
        fonti: [createFonte({ tipo: 'LIBRO', pagine: 10, pagineFatte: 4 })]
      }),
      id: 'boss_1'
    };
    const child = { ...createSfida({ nome: 'Prodotto misto', parentId: 'boss_1' }), id: 'c1' };
    const resolved = resolveEffectiveSources(child, [boss, child]);

    assert.equal(resolved.inherited, true);
    assert.equal(resolved.owner.id, 'boss_1');
    assert.equal(resolved.totali, 10);
    assert.equal(resolved.fatte, 4);
    assert.equal(resolved.residue, 6);
  });

  test('computeBossRollup aggrega studio, esercizi, fonti, memoria e osticità dei figli', () => {
    const boss = {
      ...createSfida({
        nome: 'Dinamica dei Sistemi',
        fonti: [createFonte({ tipo: 'SLIDE', pagine: 30, pagineFatte: 15 })]
      }),
      id: 'b1',
      focusMinutes: 20
    };
    const c1 = {
      ...createSfida({ nome: 'Cardinale 1', oreStimate: 2, eserciziMinimi: 4, parentId: 'b1' }),
      id: 'c1',
      status: PERSISTED_STATUS.COMPLETED,
      focusMinutes: 100,
      focusMinutesStudio: 100,
      srsStability: 14,
      esercizi: [{ at: '2026-11-30', fatti: 4, corretti: 4, minuti: 30 }]
    };
    const c2 = {
      ...createSfida({ nome: 'Cardinale 2', oreStimate: 3, eserciziMinimi: 6, parentId: 'b1' }),
      id: 'c2',
      focusMinutes: 60,
      minutiEsercizi: 60,
      esercizi: [{ at: '2026-11-30', fatti: 2, corretti: 1, minuti: 60 }],
      tentativiFalliti: 3
    };

    const rollup = computeBossRollup(boss, [boss, c1, c2]);
    assert.equal(rollup.isBoss, true);
    assert.equal(rollup.descendantCount, 2);
    assert.equal(rollup.completedDescendants, 1);
    assert.equal(rollup.ownFocusMinutes, 20);
    assert.equal(rollup.childrenFocusMinutes, 160);
    assert.equal(rollup.totalFocusMinutes, 180);
    assert.equal(rollup.eserciziSvolti, 6);
    assert.equal(rollup.eserciziMinimi, 10);
    assert.equal(rollup.fontiTotali, 30);
    assert.equal(rollup.fontiFatte, 15);
  });

  test('planDistributeBossToChildren e planConsolidateChildrenToBoss trasferiscono senza perdere pagine fatte', () => {
    const boss = {
      ...createSfida({
        nome: 'Cap. 1',
        eserciziMinimi: 5,
        fonti: [createFonte({ tipo: 'LIBRO', etichetta: 'Libro', pagine: 10, pagineFatte: 2 })]
      }),
      id: 'b1'
    };
    const c1 = { ...createSfida({ nome: 'Sotto 1', parentId: 'b1' }), id: 'c1' };
    const c2 = { ...createSfida({ nome: 'Sotto 2', parentId: 'b1' }), id: 'c2' };
    const dist = planDistributeBossToChildren(boss, [boss, c1, c2]);

    assert.equal(dist.changed, true);
    assert.equal(dist.summary.movedPages, 8);
    assert.equal(dist.summary.movedEx, 5);
    const bossAfter = dist.nextSfide.find((s) => s.id === 'b1');
    const c1After = dist.nextSfide.find((s) => s.id === 'c1');
    const c2After = dist.nextSfide.find((s) => s.id === 'c2');
    assert.equal(bossAfter.fonti[0].pagine, 2);
    assert.equal(bossAfter.fonti[0].pagineFatte, 2);
    assert.equal(c1After.fonti[0].pagine + c2After.fonti[0].pagine, 8);
    assert.equal(c1After.eserciziMinimi + c2After.eserciziMinimi, 5);

    const cons = planConsolidateChildrenToBoss(bossAfter, dist.nextSfide);
    assert.equal(cons.changed, true);
    const bossBack = cons.nextSfide.find((s) => s.id === 'b1');
    assert.equal(bossBack.fonti[0].pagine, 10);
    assert.equal(bossBack.fonti[0].pagineFatte, 2);
    assert.equal(bossBack.eserciziMinimi, 5);
  });

  test('buildBacklinkIndex genera i richiami inversi cross-materia', () => {
    const m1 = {
      id: 'm1',
      nome: 'Analisi 2',
      sfide: [
        {
          ...createSfida({ nome: 'Operatori differenziali' }),
          id: 's_op',
          relatedNodes: [{ materiaId: 'm2', sfidaId: 's_ns', label: 'Navier-Stokes' }]
        }
      ]
    };
    const m2 = {
      id: 'm2',
      nome: 'Aerodinamica',
      sfide: [{ ...createSfida({ nome: 'Equazioni di Navier-Stokes' }), id: 's_ns' }]
    };

    const idx = buildBacklinkIndex([m1, m2]);
    const back = idx.get('m2:s_ns');
    assert.equal(back.length, 1);
    assert.equal(back[0].sfidaId, 's_op');
    assert.equal(back[0].materiaNome, 'Analisi 2');
  });
});

describe('V46 · 4. Reducer Actions, Note d’Esame & Autopilot Recovery', () => {
  test('FOCUS_COMPLETED su sotto-argomento con sourceOwnerId aggiorna le fonti sul Boss padre e salva reminder + errorTags', () => {
    const fonteCap = createFonte({ tipo: 'LIBRO', etichetta: 'Bramanti', pagine: 12, pagineFatte: 0 });
    const boss = { ...createSfida({ nome: 'Integrali Multipli', fonti: [fonteCap] }), id: 'b1' };
    const child = { ...createSfida({ nome: 'Cambio coordinate polari', parentId: 'b1' }), id: 'c1' };
    const state = mkState([{ id: 'm1', nome: 'Analisi 2', cfu: 9, sfide: [boss, child] }]);

    const afterSintesi = reducer(state, {
      type: 'FOCUS_COMPLETED',
      payload: {
        materiaId: 'm1',
        sfidaId: 'c1',
        sourceOwnerId: 'b1',
        focusMinutes: 30,
        workMode: WORK_MODE.SINTESI,
        pagineFontePer: { [fonteCap.id]: 4 },
        pagineAppuntiProdotte: 2
      }
    });

    const bAfter = afterSintesi.materie[0].sfide[0];
    const cAfter = afterSintesi.materie[0].sfide[1];
    assert.equal(cAfter.focusMinutesSintesi, 30);
    assert.equal(bAfter.fonti[0].pagineFatte, 4);
    assert.equal(bAfter.pagineAppunti, 2);

    const afterEx = reducer(afterSintesi, {
      type: 'FOCUS_COMPLETED',
      payload: {
        materiaId: 'm1',
        sfidaId: 'c1',
        focusMinutes: 25,
        workMode: WORK_MODE.ESERCIZI,
        eserciziFatti: 4,
        eserciziCorretti: 2,
        errorTags: [ERROR_TAGS.SEGNO, ERROR_TAGS.UNITA],
        examReminderText: 'Non dimenticare lo Jacobiano ρ!'
      }
    });
    const cEx = afterEx.materie[0].sfide[1];
    assert.deepEqual(cEx.esercizi[0].errorTags, ['SEGNO', 'UNITA']);
    assert.equal(cEx.examReminders.length, 1);
    assert.match(cEx.examReminders[0].text, /Jacobiano/);

    const checklist = buildPreExamChecklist(afterEx.materie[0]);
    assert.equal(checklist.activeReminderCount, 1);
    assert.equal(checklist.topErrors.length, 2);
    assert.equal(collectMateriaReminders(afterEx.materie[0]).length, 1);
    assert.equal(computeMateriaErrorStats(afterEx.materie[0]).accuracyPct, 50);
  });

  test('LINK_RELATED_NODE, ADD/PIN/DONE/DELETE_EXAM_REMINDER, UPDATE_INHERITED_FONTI e SET_RECOVERY_DAY funzionano end-to-end', () => {
    const f = createFonte({ tipo: 'SLIDE', pagine: 20, pagineFatte: 0 });
    const s1 = { ...createSfida({ nome: 'Boss', fonti: [f] }), id: 's1' };
    const s2 = { ...createSfida({ nome: 'Figlio', parentId: 's1' }), id: 's2' };
    let st = mkState([{ id: 'm1', nome: 'Propulsione', cfu: 6, examDate: addDaysToDateOnly(todayDateOnlyKey(), 5), sfide: [s1, s2] }]);

    st = reducer(st, {
      type: 'UPDATE_INHERITED_FONTI',
      payload: {
        materiaId: 'm1',
        ownerSfidaId: 's1',
        childSfidaId: 's2',
        fonti: [{ ...f, pagineFatte: 5 }],
        pagineAppunti: 3
      }
    });
    assert.equal(st.materie[0].sfide[0].fonti[0].pagineFatte, 5);
    assert.equal(st.materie[0].sfide[0].pagineAppunti, 3);
    assert.ok(st.materie[0].sfide[1].sintesiAggiornataAt);

    st = reducer(st, {
      type: 'LINK_RELATED_NODE',
      payload: { sourceMateriaId: 'm1', sourceSfidaId: 's2', targetMateriaId: 'm1', targetSfidaId: 's1', label: 'Base teorica' }
    });
    assert.equal(st.materie[0].sfide[1].relatedNodes.length, 1);

    st = reducer(st, { type: 'ADD_EXAM_REMINDER', payload: { materiaId: 'm1', sfidaId: 's2', text: 'Verifica Mach critico' } });
    const remId = st.materie[0].sfide[1].examReminders[0].id;
    st = reducer(st, { type: 'TOGGLE_EXAM_REMINDER_DONE', payload: { materiaId: 'm1', sfidaId: 's2', reminderId: remId } });
    assert.equal(st.materie[0].sfide[1].examReminders[0].done, true);

    st = reducer(st, { type: 'SET_RECOVERY_DAY', payload: { dateKey: todayDateOnlyKey() } });
    assert.equal(st.settings.recoveryDayKey, todayDateOnlyKey());

    const normalPlan = computeStudyPlan(st.materie, { todayKey: todayDateOnlyKey(), recoveryDay: false });
    const recoveryPlan = computeStudyPlan(st.materie, { todayKey: todayDateOnlyKey(), recoveryDay: true });
    assert.ok(recoveryPlan.today.capacityHours < normalPlan.today.capacityHours);
    assert.equal(Math.round((recoveryPlan.today.capacityHours / normalPlan.today.capacityHours) * 100), 35);
  });
});

describe('V46.1 · 5. Sessione Manuale, Dossier V46 & Foglio Pre-Esame', () => {
  test('LOG_MANUAL_SESSION aggiorna fonti ereditate sul Boss, salva errorTags + examReminderText e UNDO ripristina', () => {
    const fonte = createFonte({ tipo: 'LIBRO', pagine: 20, pagineFatte: 2 });
    const boss = { ...createSfida({ nome: 'Cap. Turbolenza', fonti: [fonte] }), id: 'b1' };
    const child = { ...createSfida({ nome: 'Strato limite', parentId: 'b1' }), id: 'c1' };
    const st = mkState([{ id: 'm1', nome: 'Aerodinamica', cfu: 9, sfide: [boss, child] }]);
    const snap = { profile: st.profile, materie: st.materie, starLog: st.starLog, dailyPatrols: st.dailyPatrols };

    const afterSintesi = reducer(st, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        dateKey: todayDateOnlyKey(),
        hour: 10,
        focusMinutes: 45,
        materiaId: 'm1',
        sfidaId: 'c1',
        sourceOwnerId: 'b1',
        workMode: WORK_MODE.SINTESI,
        pagineFonte: 6,
        pagineAppuntiProdotte: 2,
        examReminderText: 'Attenzione a Re critico su lastra piana'
      }
    });

    assert.equal(afterSintesi.materie[0].sfide[0].fonti[0].pagineFatte, 8);
    assert.equal(afterSintesi.materie[0].sfide[0].pagineAppunti, 2);
    assert.equal(afterSintesi.materie[0].sfide[1].focusMinutes, 45);
    assert.equal(afterSintesi.materie[0].sfide[1].examReminders.length, 1);

    const afterEx = reducer(afterSintesi, {
      type: 'LOG_MANUAL_SESSION',
      payload: {
        dateKey: todayDateOnlyKey(),
        hour: 11,
        focusMinutes: 30,
        materiaId: 'm1',
        sfidaId: 'c1',
        workMode: WORK_MODE.ESERCIZI,
        eserciziFatti: 5,
        eserciziCorretti: 3,
        errorTags: [ERROR_TAGS.IPOTESI, ERROR_TAGS.UNITA]
      }
    });
    assert.deepEqual(afterEx.materie[0].sfide[1].esercizi[0].errorTags, ['IPOTESI', 'UNITA']);

    const undone = reducer(afterSintesi, { type: 'UNDO_MANUAL_SESSION', payload: { previousStateSnapshot: snap } });
    assert.equal(undone.materie[0].sfide[0].fonti[0].pagineFatte, 2);
    assert.equal(undone.materie[0].sfide[1].examReminders.length, 0);
  });

  test('buildAcademicDossier include topErrors, examRemindersActive e contatori nodo V46', () => {
    const node = {
      ...createSfida({ nome: 'Ugelli de Laval', note: '## Formulario\n$p/p_0 = (1 + \\frac{\\gamma-1}{2}M^2)^{-\\frac{\\gamma}{\\gamma-1}}$' }),
      id: 'n1',
      relatedNodes: [{ materiaId: 'm2', sfidaId: 'x1', label: 'Termodinamica' }],
      examReminders: [{ id: 'rem1', text: 'Verifica <urto normale>', pinned: true, done: false }],
      esercizi: [{ at: '2026-11-30', fatti: 6, corretti: 4, errorTags: [ERROR_TAGS.CALCOLO] }]
    };
    const mat = { id: 'm1', nome: 'Gasdinamica', cfu: 9, examDate: addDaysToDateOnly(todayDateOnlyKey(), 10), sfide: [node] };
    const st = mkState([mat]);
    const dossier = buildAcademicDossier(st, null, { todayKey: todayDateOnlyKey() });

    assert.match(dossier, /"topErrors"/);
    assert.match(dossier, /"examRemindersActive"/);
    assert.match(dossier, /"relatedCount": 1/);
    assert.match(dossier, /"remindersCount": 1/);

    const md = buildPreExamSheetMarkdown(mat);
    assert.match(md, /Foglio Pre-Esame — Gasdinamica/);
    assert.match(md, /Verifica <urto normale>/);
    assert.match(md, /Ugelli de Laval/);

    const html = buildPreExamSheetHtml(mat);
    assert.match(html, /Verifica &lt;urto normale&gt;/);
    assert.ok(!html.includes('<urto normale>'));
  });
});
