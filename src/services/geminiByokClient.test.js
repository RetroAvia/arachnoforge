import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  callGeminiByok,
  testGeminiByokKey,
  FALLBACK_BYOK_MODEL
} from './geminiByokClient.js';

function withMockFetch(impl, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = original;
    });
}

describe('geminiByokClient', () => {
  it('testGeminiByokKey imposta thinkingBudget: 0 e maxOutputTokens: 32 per gemini-2.5-flash', async () => {
    let capturedBody = null;
    await withMockFetch(
      async (_url, init) => {
        capturedBody = JSON.parse(init.body);
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }), { status: 200 });
      },
      async () => {
        const res = await testGeminiByokKey('AIzaFakeTestKey12345', 'gemini-2.5-flash');
        assert.deepEqual(res, { ok: true, model: 'gemini-2.5-flash' });
        assert.equal(capturedBody.generationConfig.maxOutputTokens, 32);
        assert.deepEqual(capturedBody.generationConfig.thinkingConfig, { thinkingBudget: 0 });
      }
    );
  });

  it('su 404 effettua fallback automatico a gemini-2.5-flash-lite', async () => {
    const urls = [];
    await withMockFetch(
      async (url) => {
        urls.push(url);
        if (urls.length === 1) {
          return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
        }
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }), { status: 200 });
      },
      async () => {
        const res = await callGeminiByok({ apiKey: 'AIzaFakeTestKey12345', prompt: 'Ciao', model: 'gemini-2.5-flash' });
        assert.equal(res.model, FALLBACK_BYOK_MODEL);
        assert.equal(urls.length, 2);
        assert.match(urls[1], /gemini-2\.5-flash-lite/);
      }
    );
  });

  it('distingue timeout interno da annullamento del chiamante', async () => {
    await withMockFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
      async () => {
        await assert.rejects(
          () => callGeminiByok({ apiKey: 'AIzaFakeTestKey12345', prompt: 'Ciao', timeoutMs: 15 }),
          /scaduta per timeout/i
        );

        const ac = new AbortController();
        setTimeout(() => ac.abort(), 10);
        await assert.rejects(
          () => callGeminiByok({ apiKey: 'AIzaFakeTestKey12345', prompt: 'Ciao', signal: ac.signal, timeoutMs: 5000 }),
          /Richiesta annullata/i
        );
      }
    );
  });

  it('restituisce messaggi chiari in italiano per 401/403, 429 e 500', async () => {
    for (const [status, pattern] of [
      [401, /Chiave API Gemini non valida/i],
      [403, /Chiave API Gemini non valida/i],
      [429, /Limite gratuito/i],
      [503, /momentaneamente non disponibile \(503\)/i]
    ]) {
      await withMockFetch(
        async () => new Response(JSON.stringify({ error: { message: 'detail' } }), { status }),
        async () => {
          await assert.rejects(
            () => callGeminiByok({ apiKey: 'AIzaFakeTestKey12345', prompt: 'Ciao' }),
            pattern
          );
        }
      );
    }
  });
});
