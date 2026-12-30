// =====================================================================
// ArachnoForge — src/utils/dependencyGraph.test.js
// Test unitari per layout e stati di Carriera Vanvitelli e Argomenti.
// =====================================================================
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { buildCareerGraph, buildSubjectTopicGraph } from './dependencyGraph.js';

describe('V60 M5 · dependencyGraph', () => {
  test('buildCareerGraph mappa stati, critical path e coordinate finite', () => {
    const materie = [
      { id: 'm1', courseId: 'analisi1', nome: 'Analisi Matematica 1', examPassed: true, sfide: [] },
      {
        id: 'm2',
        courseId: 'analisi2',
        nome: 'Analisi Matematica 2',
        examPassed: false,
        sfide: [
          { id: 's1', nome: 'Serie', status: 'COMPLETED' },
          { id: 's2', nome: 'Integrali doppi', status: 'PENDING' }
        ]
      }
    ];

    const graph = buildCareerGraph(materie);
    assert.ok(graph.nodes.length >= 15);
    assert.ok(graph.edges.length >= 8);
    assert.ok(graph.criticalPath.length >= 2);

    const a1 = graph.nodes.find((n) => n.id === 'analisi1');
    const a2 = graph.nodes.find((n) => n.id === 'analisi2');
    const ca = graph.nodes.find((n) => n.id === 'costruzioniAero');
    assert.equal(a1.status, 'PASSED');
    assert.equal(a2.status, 'IN_PROGRESS');
    assert.equal(a2.progressPct, 50);
    assert.equal(ca.status, 'BLOCKED');

    graph.nodes.forEach((n) => {
      assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
      assert.ok(n.width > 0 && n.height > 0);
    });
  });

  test('buildSubjectTopicGraph crea gerarchia parentId e archi relatedNodes', () => {
    const materia = {
      id: 'm_aero',
      nome: 'Aerodinamica',
      sfide: [
        { id: 'root1', nome: 'Flusso potenziale', status: 'COMPLETED', parentId: null, oreStimate: 3 },
        { id: 'child1', nome: 'Kutta-Joukowski', status: 'PENDING', parentId: 'root1', oreStimate: 2, relatedNodes: [{ materiaId: 'm_aero', sfidaId: 'root2' }] },
        { id: 'root2', nome: 'Strato limite', status: 'PENDING', parentId: null, oreStimate: 4 }
      ]
    };

    const graph = buildSubjectTopicGraph(materia);
    assert.equal(graph.nodes.length, 3);
    assert.ok(graph.edges.some((e) => e.from === 'root1' && e.to === 'child1' && e.kind === 'hierarchy'));
    assert.ok(graph.edges.some((e) => e.from === 'child1' && e.to === 'root2' && e.kind === 'related'));

    const r1 = graph.nodes.find((n) => n.id === 'root1');
    const c1 = graph.nodes.find((n) => n.id === 'child1');
    assert.ok(c1.x > r1.x);
  });

  test('buildSubjectTopicGraph gestisce materia vuota senza crash', () => {
    const graph = buildSubjectTopicGraph({ id: 'empty', sfide: [] });
    assert.equal(graph.nodes.length, 0);
    assert.equal(graph.edges.length, 0);
  });
});
