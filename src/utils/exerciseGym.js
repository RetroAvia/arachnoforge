// =====================================================================
// ArachnoForge — src/utils/exerciseGym.js (V60)
// Motore puro per la Palestra Esercizi & Checklist Pre-Esame 48h:
//  - 4 livelli di autonomia: BLOCKED / AIDED / SOLO / TIMED
//  - Aggregazione per materia, masteryPct, weakTypes
//  - Checklist Pre-Esame 48h + export Markdown per GoodNotes
// =====================================================================
import { collectMateriaReminders, computeMateriaErrorStats } from './errorNotebook.js';

export const AUTONOMY_ORDER = ['BLOCKED', 'AIDED', 'SOLO', 'TIMED'];

export const AUTONOMY_META = {
  BLOCKED: {
    id: 'BLOCKED',
    label: 'Bloccato',
    shortLabel: 'Blocc.',
    score: 0,
    badge: 'ds-badge ds-badge-red',
    pillActive: 'border-primary bg-primary/15 text-primary',
    bar: 'bg-primary'
  },
  AIDED: {
    id: 'AIDED',
    label: 'Con aiuto',
    shortLabel: 'Aiuto',
    score: 35,
    badge: 'ds-badge ds-badge-amber',
    pillActive: 'border-accent bg-accent/15 text-accent',
    bar: 'bg-accent'
  },
  SOLO: {
    id: 'SOLO',
    label: 'Autonomo',
    shortLabel: 'Solo',
    score: 75,
    badge: 'ds-badge ds-badge-cyan',
    pillActive: 'border-secondary bg-secondary/15 text-secondary',
    bar: 'bg-secondary'
  },
  TIMED: {
    id: 'TIMED',
    label: 'Sotto tempo',
    shortLabel: 'Tempo',
    score: 100,
    badge: 'ds-badge ds-badge-green',
    pillActive: 'border-emerald-400 bg-emerald-500/15 text-emerald-300',
    bar: 'bg-emerald-400'
  }
};

export function collectMateriaExerciseTypes(materia) {
  if (!materia || !Array.isArray(materia.sfide)) return [];
  const items = [];
  materia.sfide.forEach((s) => {
    if (!s || !Array.isArray(s.exerciseTypes)) return;
    s.exerciseTypes.forEach((ex) => {
      if (!ex || !ex.name) return;
      const autonomy = AUTONOMY_META[ex.autonomy] ? ex.autonomy : 'BLOCKED';
      items.push({
        id: ex.id,
        name: ex.name,
        autonomy,
        count: Math.max(0, Math.round(Number(ex.count) || 0)),
        lastPracticedAt: ex.lastPracticedAt || null,
        sfidaId: s.id,
        sfidaNome: s.nome || 'Argomento'
      });
    });
  });
  return items;
}

export function computeExerciseGymSummary(materia) {
  const items = collectMateriaExerciseTypes(materia);
  const byAutonomy = { BLOCKED: 0, AIDED: 0, SOLO: 0, TIMED: 0 };
  let scoreSum = 0;

  items.forEach((item) => {
    byAutonomy[item.autonomy] += 1;
    scoreSum += AUTONOMY_META[item.autonomy].score;
  });

  const total = items.length;
  const masteryPct = total > 0 ? Math.round(scoreSum / total) : 0;

  const rankOf = (autonomy) => AUTONOMY_ORDER.indexOf(autonomy);
  const sortedByUrgency = [...items].sort((a, b) => {
    const rDiff = rankOf(a.autonomy) - rankOf(b.autonomy);
    if (rDiff !== 0) return rDiff;
    if (a.count !== b.count) return a.count - b.count;
    return String(a.name).localeCompare(String(b.name));
  });

  const weakTypes = sortedByUrgency.filter((i) => i.autonomy === 'BLOCKED' || i.autonomy === 'AIDED');
  const nextRecommendedDrill = weakTypes[0] || sortedByUrgency[0] || null;

  return {
    items,
    total,
    byAutonomy,
    masteryPct,
    weakTypes,
    nextRecommendedDrill
  };
}

export function buildPreExam48hChecklist(materia) {
  const gym = computeExerciseGymSummary(materia);
  const errorStats = computeMateriaErrorStats(materia);
  const activeReminders = collectMateriaReminders(materia).filter((r) => !r.done);
  const pinnedReminders = activeReminders.filter((r) => r.pinned);
  const reminders = (pinnedReminders.length > 0 ? pinnedReminders : activeReminders).slice(0, 8);

  return {
    materiaNome: materia?.nome || 'Materia',
    masteryPct: gym.masteryPct,
    totalTypes: gym.total,
    weakTypes: gym.weakTypes.slice(0, 6),
    topErrors: errorStats.topErrors.slice(0, 4),
    accuracyPct: errorStats.accuracyPct,
    totalFatti: errorStats.totalFatti,
    reminders
  };
}

export function formatPreExamChecklistMarkdown(materia, checklistInput = null) {
  const cl = checklistInput || buildPreExam48hChecklist(materia);
  const lines = [
    `# Checklist Pre-Esame 48h — ${cl.materiaNome}`,
    '',
    `- Copertura Palestra Esercizi: **${cl.masteryPct}%** (${cl.totalTypes} tipologie mappate)`
  ];
  if (cl.totalFatti > 0 && cl.accuracyPct != null) {
    lines.push(`- Accuratezza esercizi: **${cl.accuracyPct}%** (${cl.totalFatti} svolti)`);
  }

  if (cl.weakTypes.length > 0) {
    lines.push('', '## Tipologie da ripassare subito');
    cl.weakTypes.forEach((wt) => {
      const lbl = AUTONOMY_META[wt.autonomy]?.label || wt.autonomy;
      lines.push(`- [ ] **${wt.name}** (${wt.sfidaNome}) — *${lbl}*, ${wt.count} svolti`);
    });
  }

  if (cl.topErrors.length > 0) {
    lines.push('', '## Errori ricorrenti da controllare nello scritto');
    cl.topErrors.forEach((err) => {
      lines.push(`- [ ] **${err.label}** (${err.count}x) — ${err.tip}`);
    });
  }

  if (cl.reminders.length > 0) {
    lines.push('', '## Note critiche da ricordare');
    cl.reminders.forEach((rem) => {
      lines.push(`- [ ] ${rem.text} *(${rem.sfidaNome})*`);
    });
  }

  return lines.join('\n');
}
