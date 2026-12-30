import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUTES,
  PILLARS,
  CORE_PILLARS,
  parseHashRoute,
  getPillarForRoute,
  getRouteMeta
} from './useArachnoForgeRouter.js';

describe('V60 M1 — Architettura 4+1 Pilastri & Router', () => {
  test('ogni rotta di ROUTES appartiene esattamente a uno dei PILLARS', () => {
    const allRoutes = Object.values(ROUTES);
    const seen = new Map();

    PILLARS.forEach((pillar) => {
      assert.ok(Array.isArray(pillar.routes) && pillar.routes.length > 0, `pilastro "${pillar.id}" senza rotte`);
      assert.ok(pillar.routes.includes(pillar.defaultRoute), `defaultRoute non inclusa in "${pillar.id}"`);
      pillar.routes.forEach((route) => {
        seen.set(route, (seen.get(route) || 0) + 1);
      });
    });

    allRoutes.forEach((route) => {
      assert.equal(seen.get(route), 1, `rotta "${route}" deve comparire in esattamente 1 pilastro`);
    });
    assert.equal(seen.size, allRoutes.length);
  });

  test('CORE_PILLARS contiene esattamente i 4 pilastri principali senza Impostazioni', () => {
    assert.equal(CORE_PILLARS.length, 4);
    assert.deepEqual(
      CORE_PILLARS.map((p) => p.id),
      ['oggi', 'materie', 'piano', 'analisi']
    );
  });

  test('getPillarForRoute e getRouteMeta restituiscono metadati coerenti per tutte le rotte', () => {
    Object.values(ROUTES).forEach((route) => {
      const pillar = getPillarForRoute(route);
      assert.ok(pillar.routes.includes(route));
      const meta = getRouteMeta(route);
      assert.equal(meta.pillar.id, pillar.id);
      assert.ok(typeof meta.title === 'string' && meta.title.length > 0);
    });

    // Fallback per rotta sconosciuta -> Oggi
    assert.equal(getPillarForRoute('rotta-sconosciuta').id, 'oggi');
    assert.equal(getRouteMeta(ROUTES.BOSS_FIGHT).title, 'Simulatore Esami · Materie');
    assert.equal(getRouteMeta(ROUTES.CORE_CONFIG).title, 'Impostazioni');
  });

  test('parseHashRoute risolve i nuovi alias italiani V60 e conserva query-strip/fallback', () => {
    assert.equal(parseHashRoute('#/oggi'), ROUTES.MISSION_CONTROL);
    assert.equal(parseHashRoute('#/materie?id=analisi1'), ROUTES.QUADRANT_HUB);
    assert.equal(parseHashRoute('#/esami'), ROUTES.BOSS_FIGHT);
    assert.equal(parseHashRoute('#/calendario'), ROUTES.PIANO);
    assert.equal(parseHashRoute('#/analisi'), ROUTES.STAR_LOG);
    assert.equal(parseHashRoute('#/energia'), ROUTES.SUIT_TELEMETRY);
    assert.equal(parseHashRoute('#/traguardi'), ROUTES.ARMORY);
    assert.equal(parseHashRoute('#/profilo'), ROUTES.ARMORY);
    assert.equal(parseHashRoute('#/impostazioni/'), ROUTES.CORE_CONFIG);
    assert.equal(parseHashRoute('#/boh'), ROUTES.MISSION_CONTROL);
  });
});
