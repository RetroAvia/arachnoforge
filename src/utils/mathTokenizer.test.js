// =====================================================================
// ArachnoForge — src/utils/mathTokenizer.test.js
// Test unitari V47 per lo scanner KaTeX (`tokenizeMath`).
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeMath } from './mathTokenizer.js';

describe('V47 · mathTokenizer', () => {
  test('gestisce input vuoti e testo puro senza formule', () => {
    assert.deepEqual(tokenizeMath(''), []);
    assert.deepEqual(tokenizeMath(null), []);
    assert.deepEqual(tokenizeMath('Solo testo normale'), [{ type: 'text', value: 'Solo testo normale' }]);
  });

  test('preserva \\$ letterale senza inghiottire le formule successive', () => {
    const tokens = tokenizeMath('Budget \\$50 e formula $E = mc^2$ finale');
    assert.deepEqual(tokens, [
      { type: 'text', value: 'Budget $50 e formula ' },
      { type: 'math', display: false, value: 'E = mc^2' },
      { type: 'text', value: ' finale' }
    ]);
  });

  test('supporta blocchi $$...$$ e inline $...$ misti', () => {
    const tokens = tokenizeMath('Equazione:\n$$\\nabla \\cdot \\mathbf{u} = 0$$\ncon $Re > 2300$.');
    assert.equal(tokens.length, 5);
    assert.equal(tokens[1].type, 'math');
    assert.equal(tokens[1].display, true);
    assert.equal(tokens[1].value, '\\nabla \\cdot \\mathbf{u} = 0');
    assert.equal(tokens[3].type, 'math');
    assert.equal(tokens[3].display, false);
    assert.equal(tokens[3].value, 'Re > 2300');
  });
});
