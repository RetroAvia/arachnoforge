import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  validateBridgeRequest,
  sanitizeOutboundEvents,
  sanitizeBridgeResponse,
  isUserAllowed,
  parseAllowList
} from './_logic.ts';

Deno.test('validateBridgeRequest valida azioni, date e targetCalendarName', () => {
  const res = validateBridgeRequest(
    {
      action: 'sync',
      targetCalendarName: '  ArachnoForge · Studio ',
      importDaysAhead: 99,
      windowStart: '2026-12-08',
      windowEnd: '2026-12-15',
      desiredEvents: [
        {
          afUid: 'af_study_1',
          kind: 'STUDY',
          dateKey: '2026-12-08',
          endDateKey: '2026-12-08',
          allDay: false,
          startTime: '09:00',
          endTime: '11:00',
          title: 'Studio · Aerodinamica',
          description: '[AF_UID:af_study_1]'
        }
      ]
    },
    '2026-12-08'
  );
  assertEquals(res.ok, true);
  if (res.ok) {
    assertEquals(res.data.importDaysAhead, 14);
    assertEquals(res.data.desiredEvents.length, 1);
    assertEquals(res.data.targetCalendarName, 'ArachnoForge · Studio');
  }
});

Deno.test('validateBridgeRequest rifiuta azioni non note', () => {
  const res = validateBridgeRequest({ action: 'delete_everything' }, '2026-12-08');
  assertEquals(res.ok, false);
});

Deno.test('sanitizeOutboundEvents deduplica afUid e limita a 120', () => {
  const items = sanitizeOutboundEvents([
    { afUid: 'u1', dateKey: '2026-12-08', title: 'A' },
    { afUid: 'u1', dateKey: '2026-12-08', title: 'B' },
    { afUid: '', dateKey: '2026-12-08', title: 'Invalid' }
  ]);
  assertEquals(items.length, 1);
  assertEquals(items[0].title, 'A');
});

Deno.test('sanitizeBridgeResponse gestisce errore Apps Script', () => {
  const errRes = sanitizeBridgeResponse({ ok: false, error: 'unauthorized' });
  assertEquals(errRes.ok, false);
  assertEquals(errRes.error, 'unauthorized');
});

Deno.test('allowlist segue la stessa regola di sicurezza di karen-oracle', () => {
  const emails = parseAllowList('user@example.com');
  assertEquals(isUserAllowed({ id: '1', email: 'USER@example.com' }, [], emails, false), true);
  assertEquals(isUserAllowed({ id: '2', email: 'other@example.com' }, [], emails, false), false);
});
