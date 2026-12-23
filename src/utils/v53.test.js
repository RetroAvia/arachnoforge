import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHashRoute, ROUTES, ROUTE_ALIASES } from '../hooks/useArachnoForgeRouter.js';

describe('V53 — Router friendly aliases', () => {
  test('tutti gli alias mappano a rotte valide di ROUTES', () => {
    const valid = new Set(Object.values(ROUTES));
    Object.entries(ROUTE_ALIASES).forEach(([alias, target]) => {
      assert.ok(valid.has(target), `alias "${alias}" punta a rotta inesistente: ${target}`);
    });
  });

  test('parseHashRoute risolve alias comuni e ignora query string e maiuscole', () => {
    assert.equal(parseHashRoute('#/route'), ROUTES.PIANO);
    assert.equal(parseHashRoute('#/settings?tab=sync'), ROUTES.CORE_CONFIG);
    assert.equal(parseHashRoute('#/matrix/'), ROUTES.QUADRANT_HUB);
    assert.equal(parseHashRoute('#/archives'), ROUTES.STAR_LOG);
    assert.equal(parseHashRoute('#/trophies'), ROUTES.ARMORY);
    assert.equal(parseHashRoute('#/telemetry'), ROUTES.SUIT_TELEMETRY);
    assert.equal(parseHashRoute('#/home'), ROUTES.MISSION_CONTROL);
    assert.equal(parseHashRoute('#/PLAN'), ROUTES.PIANO);
  });

  test('hash sconosciuto continua a ricadere su MISSION_CONTROL', () => {
    assert.equal(parseHashRoute('#/rotta-inesistente?sandbox=1'), ROUTES.MISSION_CONTROL);
    assert.equal(parseHashRoute(''), ROUTES.MISSION_CONTROL);
  });
});

describe('V53 — Scorciatoie Alt+1..0 coerenti tra Sidebar e CommandPalette', () => {
  const sidebarSrc = readFileSync(new URL('../components/Sidebar.jsx', import.meta.url), 'utf-8');
  const paletteSrc = readFileSync(new URL('../components/CommandPalette.jsx', import.meta.url), 'utf-8');

  function extractKeys(src, blockMarker) {
    const start = src.indexOf(blockMarker);
    assert.ok(start >= 0, `marker non trovato: ${blockMarker}`);
    const end = src.indexOf('];', start);
    const block = src.slice(start, end);
    return [...block.matchAll(/route:\s*ROUTES\.([A-Z_]+).*?key:\s*'([0-9])'/g)].map((m) => [m[1], m[2]]);
  }

  test('entrambi elencano tutte le 10 rotte nell’ordine sequenziale 1..9, 0', () => {
    const expected = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    const sidebarEntries = extractKeys(sidebarSrc, 'const NAV_ITEMS = [');
    const paletteEntries = extractKeys(paletteSrc, 'export const NAV = [');
    assert.deepEqual(
      sidebarEntries.map((x) => x[1]),
      expected
    );
    assert.deepEqual(
      paletteEntries.map((x) => x[1]),
      expected
    );
    assert.deepEqual(sidebarEntries, paletteEntries);
  });
});
