import test from 'node:test';
import assert from 'node:assert/strict';
import { VANVITELLI_COURSES } from '../data/vanvitelliCourseMap.js';
import {
  NOTION_COURSE_META,
  NOTION_ELECTIVES,
  NOTION_EXAM_SNAPSHOT,
  NOTION_COMPITI_SEED,
} from '../data/notionUniversitySeed.js';
import { DEFAULT_AEROSPACE_FORMULAS } from '../data/aerospaceFormulary.js';
import { createDefaultState, hydrateState } from '../data/defaultSchema.js';
import { reducer } from '../state/reducer.js';

test('V56 — VANVITELLI_COURSES keeps exact 180 CFU sum untouched', () => {
  const total = VANVITELLI_COURSES.reduce((sum, c) => sum + c.cfu, 0);
  assert.equal(total, 180);
  assert.equal(NOTION_ELECTIVES.length, 2);
});

test('V56 — Notion metadata, exam snapshot & formulary integrity', () => {
  assert.ok(Object.keys(NOTION_COURSE_META).length >= 15);
  assert.equal(NOTION_COMPITI_SEED.length, 11);
  assert.ok(DEFAULT_AEROSPACE_FORMULAS.length >= 9);
  assert.ok(NOTION_EXAM_SNAPSHOT.some((e) => e.courseId === 'fisica' && e.voto === 28));
  for (const [id, meta] of Object.entries(NOTION_COURSE_META)) {
    assert.ok(
      VANVITELLI_COURSES.some((c) => c.id === id),
      `Unknown courseId in NOTION_COURSE_META: ${id}`,
    );
    if (meta.schedaUrl) assert.ok(meta.schedaUrl.startsWith('https://www.ingegneria.unicampania.it/'));
  }
});

test('V56 — hydrateState seeds compiti & customFormulas without clobbering existing data', () => {
  const fresh = createDefaultState();
  assert.equal(fresh.compiti.length, 11);
  assert.deepEqual(fresh.customFormulas, []);

  const legacy = { ...fresh };
  delete legacy.compiti;
  delete legacy.customFormulas;
  const migrated = hydrateState(legacy);
  assert.equal(migrated.compiti.length, 11);
  assert.deepEqual(migrated.customFormulas, []);

  const existing = {
    ...fresh,
    compiti: [{ id: 'custom-1', title: 'Esercizio mio', materiaLabel: 'Fisica', done: true, dueDate: '' }],
    customFormulas: [{ id: 'cf-1', title: 'Reynolds', latex: 'Re=\\rho V L/\\mu', category: 'Personalizzate' }],
  };
  const preserved = hydrateState(existing);
  assert.equal(preserved.compiti.length, 1);
  assert.equal(preserved.compiti[0].title, 'Esercizio mio');
  assert.equal(preserved.customFormulas.length, 1);
});

test('V56 — reducer handles compiti, customFormulas & non-destructive Notion sync', () => {
  let state = createDefaultState();

  state = reducer(state, {
    type: 'ADD_CUSTOM_FORMULA',
    payload: { id: 'f1', title: 'Bernoulli', latex: 'p + \\frac{1}{2}\\rho v^2 = cost', category: 'Personalizzate' },
  });
  assert.equal(state.customFormulas.length, 1);
  state = reducer(state, { type: 'DELETE_CUSTOM_FORMULA', payload: { id: 'f1' } });
  assert.equal(state.customFormulas.length, 0);

  state = reducer(state, { type: 'ADD_COMPITO', payload: { id: 'c1', title: 'Test esercizio', materiaLabel: 'Analisi' } });
  assert.equal(state.compiti[0].done, false);
  state = reducer(state, { type: 'TOGGLE_COMPITO', payload: { id: 'c1' } });
  assert.equal(state.compiti[0].done, true);
  state = reducer(state, { type: 'DELETE_COMPITO', payload: { id: 'c1' } });
  assert.equal(state.compiti.length, 11);

  state = reducer(state, {
    type: 'ADD_MATERIA',
    payload: { nome: 'Fisica', courseId: 'fisica', cfu: 12, professore: 'Mio Docente' },
  });
  state = reducer(state, {
    type: 'ADD_MATERIA',
    payload: { nome: 'Aerodinamica', courseId: 'aerodinamica', cfu: 15 },
  });
  state = reducer(state, { type: 'SYNC_NOTION_METADATA', payload: { includePassedExams: false } });
  const fisica = state.materie.find((m) => m.courseId === 'fisica');
  const aero = state.materie.find((m) => m.courseId === 'aerodinamica');
  // Never overwrites user's existing professor
  assert.equal(fisica.professore, 'Mio Docente');
  // Fills missing professor & link
  assert.equal(aero.professore, 'Antonio Viviani');
  assert.ok(aero.schedaUrl.includes('ingegneria.unicampania.it'));
  // Does not touch examPassed when includePassedExams is false
  assert.equal(fisica.examPassed, false);

  state = reducer(state, { type: 'SYNC_NOTION_METADATA', payload: { includePassedExams: true } });
  const fisicaAfter = state.materie.find((m) => m.courseId === 'fisica');
  assert.equal(fisicaAfter.examPassed, true);
  assert.equal(fisicaAfter.voto, 28);
});
