// =====================================================================
// ArachnoForge — src/utils/karenDecomposer.test.js
// Test unitari per K.A.R.E.N. Scompositore locale e fallback offline.
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { buildLocalMicroSteps, decomposeSfidaWithKaren } from './karenDecomposer.js';

describe('V60 M4 · karenDecomposer', () => {
  test('buildLocalMicroSteps genera 4-6 micro-step validi (10-15 min) per esami con scritto', () => {
    const steps = buildLocalMicroSteps({
      sfidaNome: 'Equazione di Eulero',
      difficulty: 'HARD',
      oreStimate: 4,
      hasScritto: true
    });
    assert.ok(steps.length >= 4 && steps.length <= 6);
    steps.forEach((st) => {
      assert.ok(st.id && st.label.length > 5);
      assert.ok(st.estMin >= 5 && st.estMin <= 30);
      assert.equal(st.done, false);
    });
    assert.ok(steps.some((st) => st.label.toLowerCase().includes('esercizio')));
  });

  test('buildLocalMicroSteps genera step adatti a esami solo orale', () => {
    const steps = buildLocalMicroSteps({
      sfidaNome: 'Storia dell’Aeronautica',
      difficulty: 'MEDIUM',
      oreStimate: 2,
      hasScritto: false
    });
    assert.ok(steps.length >= 3 && steps.length <= 6);
    assert.ok(steps.some((st) => st.label.toLowerCase().includes('orale')));
  });

  test('decomposeSfidaWithKaren ricade in modo pulito sul template locale senza API key', async () => {
    const result = await decomposeSfidaWithKaren({
      sfida: { nome: 'Flussi comprimibili', difficulty: 'HARD', oreStimate: 3 },
      materia: { nome: 'Aerodinamica' },
      haScritto: true
    });
    assert.equal(result.source, 'local');
    assert.ok(result.steps.length >= 4 && result.steps.length <= 6);
  });
});
