// =====================================================================
// ArachnoForge — src/utils/dependencyGraph.js (V60)
// Motore puro di layout per i due grafi interattivi SVG:
//  1. buildCareerGraph(materie): mappa ufficiale Vanvitelli per Anno,
//     con stato esami, critical path e prerequisiti diretti.
//  2. buildSubjectTopicGraph(materia): DAG argomenti di una materia
//     (`parentId` gerarchico + `relatedNodes` trasversali).
// Zero librerie esterne, zero coordinate NaN.
// =====================================================================
import { VANVITELLI_COURSES, getMissingPrerequisites } from '../data/vanvitelliCourseMap.js';
import { deriveNodeStatus, NODE_STATUS } from './skillTree.js';

const CAREER_NODE_W = 196;
const CAREER_NODE_H = 68;
const CAREER_COL_GAP = 84;
const CAREER_ROW_GAP = 22;
const GRAPH_PAD = 40;

const TOPIC_NODE_W = 190;
const TOPIC_NODE_H = 64;
const TOPIC_COL_GAP = 76;
const TOPIC_ROW_GAP = 20;

function courseProgressPct(materia) {
  if (!materia) return 0;
  if (materia.examPassed) return 100;
  const sfide = Array.isArray(materia.sfide) ? materia.sfide.filter(Boolean) : [];
  if (sfide.length === 0) return 0;
  const done = sfide.filter((s) => s.status === 'COMPLETED').length;
  return Math.round((done / sfide.length) * 100);
}

/**
 * Calcola il cammino di propedeuticità più lungo (critical path) tra
 * i corsi non ancora superati per evidenziare i colli di bottiglia.
 */
function computeCareerCriticalPath(courses, passedIds) {
  const active = courses.filter((c) => !passedIds.has(c.id));
  const activeIds = new Set(active.map((c) => c.id));
  const memo = new Map();

  const longestFrom = (id) => {
    if (memo.has(id)) return memo.get(id);
    const dependents = active.filter((c) => c.prereq.includes(id));
    if (dependents.length === 0) {
      const res = [id];
      memo.set(id, res);
      return res;
    }
    let best = [id];
    dependents.forEach((dep) => {
      if (!activeIds.has(dep.id)) return;
      const tail = longestFrom(dep.id);
      if (1 + tail.length > best.length) best = [id, ...tail];
    });
    memo.set(id, best);
    return best;
  };

  let bestPath = [];
  active.forEach((c) => {
    const candidate = longestFrom(c.id);
    if (candidate.length > bestPath.length) bestPath = candidate;
  });

  const nodeSet = new Set(bestPath);
  const edgeSet = new Set();
  for (let i = 0; i < bestPath.length - 1; i += 1) {
    edgeSet.add(`${bestPath[i]}->${bestPath[i + 1]}`);
  }
  return { path: bestPath, nodeSet, edgeSet };
}

export function buildCareerGraph(materie = []) {
  const safeMaterie = Array.isArray(materie) ? materie.filter(Boolean) : [];
  const courses = VANVITELLI_COURSES.filter((c) => !c.bucket);
  const materiaByCourseId = new Map();
  safeMaterie.forEach((m) => {
    if (m.courseId) materiaByCourseId.set(m.courseId, m);
  });

  const passedIds = new Set();
  courses.forEach((c) => {
    const m = materiaByCourseId.get(c.id) || safeMaterie.find((x) => (x.nome || '').trim().toLowerCase() === c.nome.trim().toLowerCase());
    if (m?.examPassed) passedIds.add(c.id);
  });

  const critical = computeCareerCriticalPath(courses, passedIds);

  const years = [1, 2, 3];
  const byYear = new Map(years.map((y) => [y, []]));
  courses.forEach((c) => {
    const y = byYear.has(c.anno) ? c.anno : 3;
    byYear.get(y).push(c);
  });

  const nodes = [];
  const nodeById = new Map();
  let maxRows = 1;

  years.forEach((y) => {
    const list = byYear.get(y) || [];
    if (list.length > maxRows) maxRows = list.length;
  });

  const totalHeight = GRAPH_PAD * 2 + maxRows * CAREER_NODE_H + Math.max(0, maxRows - 1) * CAREER_ROW_GAP;
  const totalWidth = GRAPH_PAD * 2 + years.length * CAREER_NODE_W + (years.length - 1) * CAREER_COL_GAP;

  years.forEach((year, colIdx) => {
    const list = byYear.get(year) || [];
    const colHeight = list.length * CAREER_NODE_H + Math.max(0, list.length - 1) * CAREER_ROW_GAP;
    const startY = Math.round((totalHeight - colHeight) / 2);
    const x = GRAPH_PAD + colIdx * (CAREER_NODE_W + CAREER_COL_GAP);

    list.forEach((course, rowIdx) => {
      const m =
        materiaByCourseId.get(course.id) ||
        safeMaterie.find((item) => (item.nome || '').trim().toLowerCase() === course.nome.trim().toLowerCase()) ||
        null;
      const missing = getMissingPrerequisites(course.id, safeMaterie, m?.id || null);

      let status = 'UNLOCKED';
      if (m?.examPassed) status = 'PASSED';
      else if (m) status = 'IN_PROGRESS';
      else if (missing.length > 0) status = 'BLOCKED';

      const node = {
        id: course.id,
        label: course.nome,
        sublabel: `${course.cfu} CFU · ${year}° anno`,
        status,
        progressPct: courseProgressPct(m),
        isCritical: critical.nodeSet.has(course.id) && status !== 'PASSED',
        materiaId: m?.id || null,
        courseId: course.id,
        examDate: m?.examDate || null,
        voto: m?.voto || null,
        missingPrereqs: missing.map((p) => p.nome),
        x,
        y: startY + rowIdx * (CAREER_NODE_H + CAREER_ROW_GAP),
        width: CAREER_NODE_W,
        height: CAREER_NODE_H,
        column: colIdx
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    });
  });

  const edges = [];
  courses.forEach((course) => {
    const target = nodeById.get(course.id);
    if (!target) return;
    course.prereq.forEach((pid) => {
      const source = nodeById.get(pid);
      if (!source) return;
      const key = `${pid}->${course.id}`;
      edges.push({
        id: key,
        from: pid,
        to: course.id,
        kind: 'prereq',
        isCritical: critical.edgeSet.has(key)
      });
    });
  });

  const columns = years.map((y, idx) => ({
    label: `${y}° Anno`,
    x: GRAPH_PAD + idx * (CAREER_NODE_W + CAREER_COL_GAP) + CAREER_NODE_W / 2
  }));

  return {
    kind: 'career',
    width: totalWidth,
    height: totalHeight,
    columns,
    nodes,
    edges,
    criticalPath: critical.path
  };
}

export function buildSubjectTopicGraph(materia) {
  const sfide = Array.isArray(materia?.sfide) ? materia.sfide.filter(Boolean) : [];
  if (sfide.length === 0) {
    return { kind: 'topic', width: 480, height: 220, columns: [], nodes: [], edges: [] };
  }

  const byId = new Map(sfide.map((s) => [s.id, s]));
  const depthMemo = new Map();

  const depthOf = (node, visiting = new Set()) => {
    if (!node) return 0;
    if (depthMemo.has(node.id)) return depthMemo.get(node.id);
    if (visiting.has(node.id)) return 0;
    if (!node.parentId || !byId.has(node.parentId)) {
      depthMemo.set(node.id, 0);
      return 0;
    }
    visiting.add(node.id);
    const d = 1 + depthOf(byId.get(node.parentId), visiting);
    visiting.delete(node.id);
    depthMemo.set(node.id, d);
    return d;
  };

  let maxDepth = 0;
  const byDepth = new Map();
  sfide.forEach((s) => {
    const d = depthOf(s);
    if (d > maxDepth) maxDepth = d;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d).push(s);
  });

  let maxRows = 1;
  byDepth.forEach((list) => {
    if (list.length > maxRows) maxRows = list.length;
  });

  const colCount = maxDepth + 1;
  const totalWidth = GRAPH_PAD * 2 + colCount * TOPIC_NODE_W + Math.max(0, colCount - 1) * TOPIC_COL_GAP;
  const totalHeight = GRAPH_PAD * 2 + maxRows * TOPIC_NODE_H + Math.max(0, maxRows - 1) * TOPIC_ROW_GAP;

  const nodes = [];
  const nodeById = new Map();

  for (let d = 0; d <= maxDepth; d += 1) {
    const list = byDepth.get(d) || [];
    const colHeight = list.length * TOPIC_NODE_H + Math.max(0, list.length - 1) * TOPIC_ROW_GAP;
    const startY = Math.round((totalHeight - colHeight) / 2);
    const x = GRAPH_PAD + d * (TOPIC_NODE_W + TOPIC_COL_GAP);

    list.forEach((s, rowIdx) => {
      const derivedStatus = deriveNodeStatus(s, sfide);
      const ms = Array.isArray(s.microSteps) ? s.microSteps : [];
      const msDone = ms.filter((x) => x.done).length;
      const statusMap = {
        [NODE_STATUS.COMPLETED]: 'PASSED',
        [NODE_STATUS.NEEDS_REVIEW]: 'REVIEW',
        [NODE_STATUS.IN_PROGRESS]: 'IN_PROGRESS',
        [NODE_STATUS.AVAILABLE]: 'UNLOCKED',
        [NODE_STATUS.LOCKED]: 'BLOCKED'
      };
      const node = {
        id: s.id,
        label: s.nome || 'Argomento',
        sublabel: ms.length > 0 ? `${msDone}/${ms.length} step · ${s.oreStimate || 2}h` : `${s.oreStimate || 2}h stimate`,
        status: statusMap[derivedStatus] || 'UNLOCKED',
        progressPct: derivedStatus === NODE_STATUS.COMPLETED ? 100 : ms.length > 0 ? Math.round((msDone / ms.length) * 100) : 0,
        isCritical: false,
        sfidaId: s.id,
        materiaId: materia.id,
        x,
        y: startY + rowIdx * (TOPIC_NODE_H + TOPIC_ROW_GAP),
        width: TOPIC_NODE_W,
        height: TOPIC_NODE_H,
        column: d
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    });
  }

  const edges = [];
  const edgeKeys = new Set();
  sfide.forEach((s) => {
    if (s.parentId && nodeById.has(s.parentId) && nodeById.has(s.id)) {
      const key = `${s.parentId}->${s.id}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        edges.push({ id: key, from: s.parentId, to: s.id, kind: 'hierarchy', isCritical: false });
      }
    }
    if (Array.isArray(s.relatedNodes)) {
      s.relatedNodes.forEach((rel) => {
        if (rel?.materiaId !== materia.id || !nodeById.has(rel.sfidaId)) return;
        const key = `rel:${s.id}->${rel.sfidaId}`;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          edges.push({ id: key, from: s.id, to: rel.sfidaId, kind: 'related', isCritical: false });
        }
      });
    }
  });

  const columns = Array.from({ length: colCount }, (_, d) => ({
    label: d === 0 ? 'Capitoli' : `Livello ${d}`,
    x: GRAPH_PAD + d * (TOPIC_NODE_W + TOPIC_COL_GAP) + TOPIC_NODE_W / 2
  }));

  return {
    kind: 'topic',
    width: totalWidth,
    height: totalHeight,
    columns,
    nodes,
    edges
  };
}
