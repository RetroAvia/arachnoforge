import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERIC_TOPIC_KEY,
  normalizeTopicQueue,
  createTopicTiming,
  flushTopicTiming,
  switchTopicTiming,
  resumeTopicTiming,
  liveTopicSecondsMap,
  mergeTopicSeconds,
  reconcileTopicMinutes,
  formatTopicElapsed
} from './multiTopicSession.js';

test('normalizeTopicQueue deduplicates, prepends primarySfidaId, filters blanks and caps length', () => {
  assert.deepEqual(normalizeTopicQueue(['b', 'a', 'b', '', null, GENERIC_TOPIC_KEY], 'a'), ['a', 'b']);
  assert.deepEqual(normalizeTopicQueue(['b', 'c'], 'a'), ['a', 'b', 'c']);
  const many = Array.from({ length: 20 }, (_, i) => `n${i}`);
  assert.equal(normalizeTopicQueue(many, null, 12).length, 12);
});

test('create/flush/switch/resume track elapsed seconds across switches and pauses accurately', () => {
  let t = createTopicTiming('a', 1000, true);
  // 10 min on topic a
  t = switchTopicTiming(t, 'b', 1000 + 600_000, true);
  assert.equal(Math.round(t.accumulatedSecondsBySfida.a), 600);
  assert.equal(t.activeSfidaId, 'b');

  // 5 min on topic b, then pause
  t = flushTopicTiming(t, 1000 + 900_000);
  assert.equal(Math.round(t.accumulatedSecondsBySfida.b), 300);
  assert.equal(t.segmentStartedAt, null);

  // 10 min paused — no time credited
  t = resumeTopicTiming(t, 1000 + 1_500_000);
  const live = liveTopicSecondsMap(t, 1000 + 1_560_000);
  assert.equal(Math.round(live.a), 600);
  assert.equal(Math.round(live.b), 360);
  // liveTopicSecondsMap must not mutate timing
  assert.equal(Math.round(t.accumulatedSecondsBySfida.b), 300);

  // Switch back to a while running
  t = switchTopicTiming(t, 'a', 1000 + 1_620_000, true);
  t = flushTopicTiming(t, 1000 + 1_740_000);
  assert.equal(Math.round(t.accumulatedSecondsBySfida.a), 720);
  assert.equal(Math.round(t.accumulatedSecondsBySfida.b), 420);
});

test('flushTopicTiming clamps extreme clock jumps and ignores negative spans', () => {
  const t = createTopicTiming('a', 10_000, true);
  const neg = flushTopicTiming(t, 5_000);
  assert.equal(neg.accumulatedSecondsBySfida.a, undefined);

  const clamped = flushTopicTiming(t, 10_000 + 100 * 3600 * 1000, 3600);
  assert.equal(clamped.accumulatedSecondsBySfida.a, 3600);
});

test('flushTopicTiming credits null activeSfidaId under GENERIC_TOPIC_KEY', () => {
  const t = createTopicTiming(null, 0, true);
  const f = flushTopicTiming(t, 120_000);
  assert.equal(f.accumulatedSecondsBySfida[GENERIC_TOPIC_KEY], 120);
});

test('mergeTopicSeconds sums across Overdrive blocks safely', () => {
  const merged = mergeTopicSeconds({ a: 300, b: 120 }, { b: 180, c: 60 });
  assert.deepEqual(merged, { a: 300, b: 300, c: 60 });
});

test('reconcileTopicMinutes preserves exact total via Hamilton rounding and respects queue order', () => {
  const res = reconcileTopicMinutes(30, { c: 600, a: 600, b: 600 }, ['a', 'b', 'c']);
  assert.deepEqual(
    res.map((r) => [r.sfidaId, r.minutes]),
    [
      ['a', 10],
      ['b', 10],
      ['c', 10]
    ]
  );

  // Uneven split summing strictly to totalMinutes
  const uneven = reconcileTopicMinutes(25, { a: 333, b: 333, c: 334 }, ['a', 'b', 'c']);
  assert.equal(uneven.reduce((s, r) => s + r.minutes, 0), 25);

  // Generic excluded when real topics exist
  const mixed = reconcileTopicMinutes(20, { [GENERIC_TOPIC_KEY]: 500, a: 600, b: 600 }, ['a', 'b']);
  assert.equal(mixed.length, 2);
  assert.equal(mixed.reduce((s, r) => s + r.minutes, 0), 20);

  // Guarantees >= 1 min for worked topics >= 15s when total >= count
  const small = reconcileTopicMinutes(20, { a: 1180, b: 20 }, ['a', 'b']);
  assert.equal(small.find((r) => r.sfidaId === 'b').minutes, 1);
  assert.equal(small.find((r) => r.sfidaId === 'a').minutes, 19);
  assert.equal(small.reduce((s, r) => s + r.minutes, 0), 20);
});

test('reconcileTopicMinutes returns empty array when only generic or zero total', () => {
  assert.deepEqual(reconcileTopicMinutes(25, { [GENERIC_TOPIC_KEY]: 1500 }), []);
  assert.deepEqual(reconcileTopicMinutes(0, { a: 600 }), []);
});

test('formatTopicElapsed formats MM:SS and H:MM:SS cleanly', () => {
  assert.equal(formatTopicElapsed(0), '00:00');
  assert.equal(formatTopicElapsed(65), '01:05');
  assert.equal(formatTopicElapsed(3661), '1:01:01');
});
