import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { hmacSha256Hex, verifyHmacRequest, sanitizeVitruvianSync, sanitizeThoughtPayload } from './_logic.ts';

Deno.test('verifyHmacRequest accepts valid fresh signatures and rejects stale/tampered ones', async () => {
  const secret = 'test-secret-key';
  const body = JSON.stringify({ event: 'vitruvian_sync' });
  const now = 1750000000;
  const sig = await hmacSha256Hex(`${now}.${body}`, secret);

  assertEquals(await verifyHmacRequest({ bodyText: body, timestamp: String(now), signature: sig, secret, nowSec: now + 10 }), true);
  assertEquals(await verifyHmacRequest({ bodyText: body, timestamp: String(now), signature: sig, secret, nowSec: now + 600 }), false);
  assertEquals(await verifyHmacRequest({ bodyText: body + 'x', timestamp: String(now), signature: sig, secret, nowSec: now }), false);
});

Deno.test('sanitizeVitruvianSync clamps out-of-range numbers and builds subjective log', () => {
  const out = sanitizeVitruvianSync(
    {
      day: '2026-12-20',
      sleep_total_min: 460,
      hrv_ms: 68,
      vitruvian_readiness: 140,
      mental_log: { mood_score: 4, rumination_score: 2, anxiety_score: 2, mental_clarity: 4, caffeine_mg: 180 },
    },
    '2026-12-20'
  );
  assertEquals(out.biometrics.vitruvian_readiness, 100);
  assertEquals(out.biometrics.hrv_ms, 68);
  assertEquals(out.subjective?.mood, 4);
  assertEquals(out.subjective?.clarity_level, 4);
});

Deno.test('sanitizeThoughtPayload requires non-empty thought text', () => {
  assertEquals(sanitizeThoughtPayload({ thought_text: '   ' }), null);
  const res = sanitizeThoughtPayload({ thought_text: 'Ripassare integrali', category: 'esame', intensity: 4, source_app: 'arachnoforge' });
  assertEquals(res?.category, 'esame');
  assertEquals(res?.intensity, 4);
});
