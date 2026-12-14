// =====================================================================
// ArachnoForge — src/utils/nodeGraph.js (V46)
// "NODI VIVI & COMUNICANTI":
//   - Ereditarietà fonti Padre (Boss) -> Figli (sotto-argomenti)
//   - Rollup completo di ore, esercizi, fonti, memoria FSRS e attrito
//   - Distribuzione / Accorpamento risorse tra Boss e figli senza perdite
//   - Cross-Node Links & Backlink bidirezionali tra argomenti/materie
//
// Modulo PURO: nessun React, nessuna mutazione degli input.
// =====================================================================
import { PERSISTED_STATUS, directChildrenOf, isContainerBoss } from './skillTree.js';
import { createFonte, nodeSources, nodeWorkBreakdown } from './sintesiEngine.js';
import { nodeRetrievability } from './spiderSense.js';
import { computeNodeFriction, FRICTION_LEVEL } from './friction.js';

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function hasChildren(sfida, siblings = []) {
  return directChildrenOf(sfida, siblings).length > 0;
}

/** Raccoglie tutta la discendenza di `sfidaId` in modo sicuro contro cicli. */
export function descendantsOf(sfidaId, siblings = []) {
  if (!sfidaId || !Array.isArray(siblings)) return [];
  const byParent = new Map();
  siblings.forEach((s) => {
    if (!s || !s.parentId || s.id === s.parentId) return;
    if (!byParent.has(s.parentId)) byParent.set(s.parentId, []);
    byParent.get(s.parentId).push(s);
  });

  const out = [];
  const visited = new Set([sfidaId]);
  const queue = [...(byParent.get(sfidaId) || [])];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || !cur.id || visited.has(cur.id)) continue;
    visited.add(cur.id);
    out.push(cur);
    const children = byParent.get(cur.id);
    if (children) queue.push(...children);
  }
  return out;
}

/** Wrapper comodo di `nodeWorkBreakdown` consapevole dei nodi Boss contenitori. */
export function effectiveNodeWorkBreakdown(sfida, siblings = [], calibration = null, opts = {}) {
  const containerBoss = isContainerBoss(sfida, siblings);
  return nodeWorkBreakdown(sfida, calibration, { ...opts, containerBoss });
}

/**
 * Risolve le fonti effettive di un nodo:
 *  - se il nodo ha fonti proprie (`totali > 0`), usa le proprie (`inherited: false`);
 *  - altrimenti risale la catena `parentId` fino al primo antenato con fonti (`inherited: true`);
 *  - altrimenti restituisce il bilancio vuoto sul nodo stesso.
 */
export function resolveEffectiveSources(sfida, siblings = []) {
  const own = nodeSources(sfida);
  if (!sfida) return { ...own, owner: null, inherited: false };
  if (own.totali > 0 || !sfida.parentId || !Array.isArray(siblings)) {
    return { ...own, owner: sfida, inherited: false };
  }

  const byId = new Map(siblings.filter((s) => s && s.id).map((s) => [s.id, s]));
  const visited = new Set([sfida.id]);
  let curId = sfida.parentId;
  while (curId && !visited.has(curId)) {
    visited.add(curId);
    const parent = byId.get(curId);
    if (!parent) break;
    const pSrc = nodeSources(parent);
    if (pSrc.totali > 0) {
      return { ...pSrc, owner: parent, inherited: true };
    }
    curId = parent.parentId;
  }

  return { ...own, owner: sfida, inherited: false };
}

/**
 * Aggrega sul Nodo Padre (Boss) il lavoro reale di tutta la discendenza:
 * ore Focus distinte tra proprie e figli, esercizi, fonti, memoria FSRS e attrito.
 */
export function computeBossRollup(boss, siblings = [], calibration = null, sessionStatsBySfidaId = null) {
  const children = descendantsOf(boss?.id, siblings);
  const all = boss ? [boss, ...children] : [];
  const bBossOwn = boss ? nodeWorkBreakdown(boss, calibration, { containerBoss: false }) : null;
  if (!boss || children.length === 0) {
    return {
      isBoss: false,
      descendantCount: 0,
      completedDescendants: 0,
      pendingDescendants: 0,
      ownFocusMinutes: Math.max(0, Number(boss?.focusMinutes) || 0),
      childrenFocusMinutes: 0,
      totalFocusMinutes: Math.max(0, Number(boss?.focusMinutes) || 0),
      sintesiMinutes: Math.max(0, Number(boss?.focusMinutesSintesi) || 0),
      studioMinutes: Math.max(0, Number(boss?.focusMinutesStudio) || 0),
      eserciziMinutes: Math.max(0, Number(boss?.minutiEsercizi) || 0),
      ripassoMinutes: Math.max(0, Number(boss?.minutiRipasso) || 0),
      eserciziSvolti: 0,
      eserciziCorretti: 0,
      eserciziMinimi: Math.max(0, Number(boss?.eserciziMinimi) || 0),
      ownFontiTotali: nodeSources(boss).totali,
      childrenFontiTotali: 0,
      fontiTotali: nodeSources(boss).totali,
      fontiFatte: nodeSources(boss).fatte,
      fontiResidue: nodeSources(boss).residue,
      fontiPct: nodeSources(boss).pct,
      ownPagineStudioTarget: bBossOwn?.pagineStudioTarget || 0,
      childrenPagineStudioTarget: 0,
      pagineStudioTarget: bBossOwn?.pagineStudioTarget || 0,
      ownPagineStudiate: bBossOwn?.pagineStudiate || 0,
      childrenPagineStudiate: 0,
      pagineStudiate: bBossOwn?.pagineStudiate || 0,
      pagineStudioResidue: bBossOwn?.pagineStudioResidue || 0,
      pagineStudioPct: bBossOwn?.pagineStudioPct || 0,
      oreResidueComplessive: 0,
      avgRetrievability: boss ? nodeRetrievability(boss) : null,
      hardCount: 0,
      maxFrictionLevel: FRICTION_LEVEL.NON_MISURATO
    };
  }

  let completedDescendants = 0;
  let ownFocusMinutes = 0;
  let childrenFocusMinutes = 0;
  let sintesiMinutes = 0;
  let studioMinutes = 0;
  let eserciziMinutes = 0;
  let ripassoMinutes = 0;
  let eserciziSvolti = 0;
  let eserciziCorretti = 0;
  let eserciziMinimi = 0;
  let ownFontiTotali = 0;
  let childrenFontiTotali = 0;
  let fontiTotali = 0;
  let fontiFatte = 0;
  let fontiResidue = 0;
  let childrenPagineStudioTarget = 0;
  let childrenPagineStudiate = 0;
  let oreResidueComplessive = 0;
  let hardCount = 0;
  let rSum = 0;
  let rCount = 0;

  const getStats = (id) =>
    sessionStatsBySfidaId && typeof sessionStatsBySfidaId.get === 'function' ? sessionStatsBySfidaId.get(id) || null : null;

  all.forEach((s, idx) => {
    const isSelf = idx === 0;
    const fMin = Math.max(0, Number(s.focusMinutes) || 0);
    if (isSelf) {
      ownFocusMinutes += fMin;
    } else {
      childrenFocusMinutes += fMin;
      if (s.status === PERSISTED_STATUS.COMPLETED) completedDescendants += 1;
      else {
        const bChild = effectiveNodeWorkBreakdown(s, siblings, calibration);
        oreResidueComplessive += bChild.oreResidue;
      }
      if (!isContainerBoss(s, siblings)) {
        const bLeaf = nodeWorkBreakdown(s, calibration, { containerBoss: false });
        childrenPagineStudioTarget += bLeaf.pagineStudioTarget;
        childrenPagineStudiate += bLeaf.pagineStudiate;
      }
      const r = nodeRetrievability(s);
      if (r != null) {
        rSum += r;
        rCount += 1;
      }
      const fr = computeNodeFriction(s, getStats(s.id));
      if (fr.level === FRICTION_LEVEL.OSTICO) hardCount += 1;
    }

    sintesiMinutes += Math.max(0, Number(s.focusMinutesSintesi) || 0);
    studioMinutes += Math.max(0, Number(s.focusMinutesStudio) || 0);
    eserciziMinutes += Math.max(0, Number(s.minutiEsercizi) || 0);
    ripassoMinutes += Math.max(0, Number(s.minutiRipasso) || 0);

    (Array.isArray(s.esercizi) ? s.esercizi : []).forEach((e) => {
      if (!e) return;
      eserciziSvolti += Math.max(0, Math.round(Number(e.fatti) || 0));
      eserciziCorretti += Math.max(0, Math.round(Number(e.corretti) || 0));
    });
    eserciziMinimi += Math.max(0, Math.round(Number(s.eserciziMinimi) || 0));

    const src = nodeSources(s);
    if (isSelf) ownFontiTotali += src.totali;
    else childrenFontiTotali += src.totali;
    fontiTotali += src.totali;
    fontiFatte += src.fatte;
    if (!src.conclusa && s.status !== PERSISTED_STATUS.COMPLETED) {
      fontiResidue += src.residue;
    }
  });

  // Aggiunge le sole eventuali componenti residue del Boss (fonti/esercizi/studio se attivo)
  const bBoss = effectiveNodeWorkBreakdown(boss, siblings, calibration);
  if (boss.status !== PERSISTED_STATUS.COMPLETED) {
    oreResidueComplessive += bBoss.oreResidue;
  }

  const ownPagineStudioTarget = bBossOwn?.pagineStudioTarget || 0;
  const ownPagineStudiate = bBossOwn?.pagineStudiate || 0;
  const pagineStudioTarget =
    childrenPagineStudioTarget > 0
      ? boss.bossCountOwnStudio
        ? childrenPagineStudioTarget + ownPagineStudioTarget
        : childrenPagineStudioTarget
      : ownPagineStudioTarget;
  const pagineStudiate =
    childrenPagineStudioTarget > 0
      ? boss.bossCountOwnStudio
        ? childrenPagineStudiate + ownPagineStudiate
        : childrenPagineStudiate
      : ownPagineStudiate;
  const pagineStudioResidue = Math.max(0, pagineStudioTarget - pagineStudiate);
  const pagineStudioPct = pagineStudioTarget > 0 ? Math.round((pagineStudiate / pagineStudioTarget) * 100) : 0;

  return {
    isBoss: true,
    descendantCount: children.length,
    completedDescendants,
    pendingDescendants: Math.max(0, children.length - completedDescendants),
    ownFocusMinutes,
    childrenFocusMinutes,
    totalFocusMinutes: ownFocusMinutes + childrenFocusMinutes,
    sintesiMinutes,
    studioMinutes,
    eserciziMinutes,
    ripassoMinutes,
    eserciziSvolti,
    eserciziCorretti,
    eserciziMinimi,
    ownFontiTotali,
    childrenFontiTotali,
    fontiTotali,
    fontiFatte,
    fontiResidue,
    fontiPct: fontiTotali > 0 ? Math.round((fontiFatte / fontiTotali) * 100) : 0,
    ownPagineStudioTarget,
    childrenPagineStudioTarget,
    pagineStudioTarget,
    ownPagineStudiate,
    childrenPagineStudiate,
    pagineStudiate,
    pagineStudioResidue,
    pagineStudioPct,
    oreResidueComplessive: round2(oreResidueComplessive),
    avgRetrievability: rCount > 0 ? Math.round((rSum / rCount) * 100) / 100 : null,
    hardCount,
    maxFrictionLevel: hardCount > 0 ? FRICTION_LEVEL.OSTICO : FRICTION_LEVEL.EQUILIBRATO
  };
}

/**
 * V48 — Ripartisce i minuti totali di una sessione sui sotto-argomenti
 * lavorati, in proporzione alle pagine studiate (o in parti uguali se non
 * sono state indicate pagine). Preserva esattamente la somma intera dei minuti.
 */
export function allocateSessionAcrossChildren(totalMinutes, allocations = []) {
  const total = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (total <= 0 || !Array.isArray(allocations) || allocations.length === 0) return [];

  const deduped = [];
  const seen = new Set();
  allocations.forEach((e) => {
    if (!e || typeof e.sfidaId !== 'string' || !e.sfidaId || seen.has(e.sfidaId)) return;
    const pag = Math.max(0, Math.round(Number(e.pagineStudiate) || 0));
    const worked = e.worked === true;
    const complete = e.complete === true;
    if (pag > 0 || worked || complete) {
      seen.add(e.sfidaId);
      deduped.push({ sfidaId: e.sfidaId, pagineStudiate: pag, complete });
    }
  });
  if (deduped.length === 0) return [];

  const hasPages = deduped.some((e) => e.pagineStudiate > 0);
  const weights = deduped.map((e) => (hasPages ? (e.pagineStudiate > 0 ? e.pagineStudiate : 1) : 1));
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const shares = deduped.map((e, i) => {
    const exact = (total * weights[i]) / weightSum;
    const floor = Math.floor(exact);
    return { ...e, minutes: floor, rem: exact - floor };
  });

  let remaining = total - shares.reduce((a, s) => a + s.minutes, 0);
  const byRem = [...shares].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < byRem.length && remaining > 0; i += 1) {
    byRem[i].minutes += 1;
    remaining -= 1;
  }

  // Garantisce almeno 1 minuto ad ogni sotto-argomento attivo quando total >= count
  if (total >= shares.length) {
    shares.forEach((s) => {
      if (s.minutes === 0) {
        const donor = [...shares].sort((a, b) => b.minutes - a.minutes)[0];
        if (donor && donor.minutes > 1) {
          donor.minutes -= 1;
          s.minutes += 1;
        }
      }
    });
  }

  return shares.map(({ sfidaId, minutes, pagineStudiate, complete }) => ({
    sfidaId,
    minutes,
    pagineStudiate,
    complete
  }));
}

/**
 * Distribuisce equamente le risorse residue (pagine di fonte / esercizi minimi)
 * dal Boss ai suoi figli diretti, preservando al 100% le pagine già snellite sul Boss.
 */
export function planDistributeBossToChildren(boss, siblings = [], { fonti = true, esercizi = true, pagine = true } = {}) {
  const children = directChildrenOf(boss, siblings);
  if (!boss || children.length === 0) return { changed: false, nextSfide: siblings, summary: null };

  const childMap = new Map(children.map((c) => [c.id, { ...c, fonti: [...(c.fonti || [])] }]));
  let updatedBoss = { ...boss };
  let movedPages = 0;
  let movedEx = 0;
  let movedTheoryPages = 0;

  if (fonti && Array.isArray(boss.fonti) && boss.fonti.length > 0) {
    const keptBossFonti = [];
    boss.fonti.forEach((f, fIdx) => {
      if (!f) return;
      const tot = Math.max(0, Math.round(Number(f.pagine) || 0));
      const done = Math.min(tot, Math.max(0, Math.round(Number(f.pagineFatte) || 0)));
      const rem = tot - done;
      if (rem <= 0) {
        keptBossFonti.push(f);
        return;
      }
      if (done > 0) {
        keptBossFonti.push({ ...f, pagine: done, pagineFatte: done });
      }
      const n = children.length;
      const base = Math.floor(rem / n);
      const extra = rem % n;
      children.forEach((c, idx) => {
        const share = base + (idx < extra ? 1 : 0);
        if (share <= 0) return;
        movedPages += share;
        const target = childMap.get(c.id);
        target.fonti.push({
          ...createFonte({
            tipo: f.tipo,
            etichetta: f.etichetta || `${boss.nome}`.slice(0, 40),
            pagine: share,
            pagineFatte: 0
          }),
          id: `fonte_dist_${boss.id}_${c.id}_${fIdx}`
        });
      });
    });
    if (movedPages > 0) {
      updatedBoss = { ...updatedBoss, fonti: keptBossFonti };
    }
  }

  if (esercizi && Number(boss.eserciziMinimi) > 0) {
    const totalEx = Math.max(0, Math.round(Number(boss.eserciziMinimi) || 0));
    const n = children.length;
    const base = Math.floor(totalEx / n);
    const extra = totalEx % n;
    children.forEach((c, idx) => {
      const share = base + (idx < extra ? 1 : 0);
      if (share <= 0) return;
      movedEx += share;
      const target = childMap.get(c.id);
      target.eserciziMinimi = Math.min(500, (Number(target.eserciziMinimi) || 0) + share);
    });
    if (movedEx > 0) {
      updatedBoss = { ...updatedBoss, eserciziMinimi: 0 };
    }
  }

  if (pagine && Number(boss.pagineAppunti) > 0) {
    const totApp = Math.max(0, Math.round(Number(boss.pagineAppunti) || 0));
    const doneApp = Math.min(totApp, Math.max(0, Math.round(Number(boss.pagineStudiate) || 0)));
    const remApp = totApp - doneApp;
    if (remApp > 0) {
      const n = children.length;
      const base = Math.floor(remApp / n);
      const extra = remApp % n;
      children.forEach((c, idx) => {
        const share = base + (idx < extra ? 1 : 0);
        if (share <= 0) return;
        movedTheoryPages += share;
        const target = childMap.get(c.id);
        target.pagineAppunti = (Number(target.pagineAppunti) || 0) + share;
      });
      if (movedTheoryPages > 0) {
        updatedBoss = {
          ...updatedBoss,
          pagineAppunti: doneApp > 0 ? doneApp : 0,
          pagineStudiate: doneApp > 0 ? doneApp : 0
        };
      }
    }
  }

  if (movedPages === 0 && movedEx === 0 && movedTheoryPages === 0) return { changed: false, nextSfide: siblings, summary: null };

  const nextSfide = siblings.map((s) => {
    if (!s) return s;
    if (s.id === boss.id) return updatedBoss;
    return childMap.get(s.id) || s;
  });

  return {
    changed: true,
    nextSfide,
    summary: { movedPages, movedEx, movedTheoryPages, childCount: children.length }
  };
}

/**
 * Accorpa sul Nodo Padre (Boss) le fonti ed eventualmente i target esercizi dei figli diretti,
 * conservando tutto lo storico (`pagineFatte` ed esercizi già svolti).
 */
export function planConsolidateChildrenToBoss(boss, siblings = [], { fonti = true, esercizi = true } = {}) {
  const children = directChildrenOf(boss, siblings);
  if (!boss || children.length === 0) return { changed: false, nextSfide: siblings, summary: null };

  const nextBoss = { ...boss, fonti: [...(boss.fonti || [])] };
  const updatedChildren = new Map();
  let movedPages = 0;
  let movedEx = 0;

  children.forEach((c) => {
    let nextChild = { ...c };
    let touched = false;

    if (fonti && Array.isArray(c.fonti) && c.fonti.length > 0) {
      c.fonti.forEach((f) => {
        if (!f || !(Number(f.pagine) > 0)) return;
        movedPages += Math.round(Number(f.pagine) || 0);
        // Unisce in una fonte dello stesso tipo/etichetta sul Boss se presente, per tenere l'elenco pulito
        const matchIdx = nextBoss.fonti.findIndex(
          (bf) => bf && bf.tipo === f.tipo && (bf.etichetta || '') === (f.etichetta || '')
        );
        if (matchIdx >= 0) {
          const prev = nextBoss.fonti[matchIdx];
          nextBoss.fonti[matchIdx] = {
            ...prev,
            pagine: (Number(prev.pagine) || 0) + (Number(f.pagine) || 0),
            pagineFatte: (Number(prev.pagineFatte) || 0) + (Number(f.pagineFatte) || 0)
          };
        } else {
          nextBoss.fonti.push({ ...f });
        }
      });
      nextChild = { ...nextChild, fonti: [] };
      touched = true;
    }

    if (esercizi && Number(c.eserciziMinimi) > 0) {
      const ex = Math.round(Number(c.eserciziMinimi) || 0);
      movedEx += ex;
      nextBoss.eserciziMinimi = Math.min(500, (Number(nextBoss.eserciziMinimi) || 0) + ex);
      nextChild = { ...nextChild, eserciziMinimi: 0 };
      touched = true;
    }

    if (touched) updatedChildren.set(c.id, nextChild);
  });

  if (movedPages === 0 && movedEx === 0) return { changed: false, nextSfide: siblings, summary: null };

  const nextSfide = siblings.map((s) => {
    if (!s) return s;
    if (s.id === boss.id) return nextBoss;
    return updatedChildren.get(s.id) || s;
  });

  return {
    changed: true,
    nextSfide,
    summary: { movedPages, movedEx, childCount: children.length }
  };
}

/**
 * Costruisce l'indice dei backlink ("Richiamato da") su tutte le materie del profilo.
 * Chiave mappa: `${targetMateriaId}:${targetSfidaId}`.
 */
export function buildBacklinkIndex(materie = []) {
  const index = new Map();
  if (!Array.isArray(materie)) return index;

  materie.forEach((m) => {
    if (!m || !m.id) return;
    (Array.isArray(m.sfide) ? m.sfide : []).forEach((s) => {
      if (!s || !s.id || !Array.isArray(s.relatedNodes)) return;
      s.relatedNodes.forEach((rel) => {
        if (!rel || !rel.materiaId || !rel.sfidaId) return;
        const key = `${rel.materiaId}:${rel.sfidaId}`;
        if (!index.has(key)) index.set(key, []);
        const list = index.get(key);
        if (!list.some((x) => x.materiaId === m.id && x.sfidaId === s.id)) {
          list.push({
            materiaId: m.id,
            materiaNome: m.nome || '',
            sfidaId: s.id,
            sfidaNome: s.nome || '',
            label: rel.label || ''
          });
        }
      });
    });
  });

  return index;
}
