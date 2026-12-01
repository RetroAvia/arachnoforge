// =====================================================================
// ArachnoForge — src/utils/errorNotebook.js (V46)
// QUADERNO DEGLI ERRORI & PROMEMORIA D'ESAME:
//   - Tag rapidi 1-tap sugli esercizi con errori
//   - Raccolta ordinata delle "Note importanti da ricordare" per materia
//   - Checklist automatica Pre-Scritto (errori ricorrenti + note fissate)
// =====================================================================

export const ERROR_TAGS = {
  IPOTESI: 'IPOTESI',
  SEGNO: 'SEGNO',
  UNITA: 'UNITA',
  IMPOSTAZIONE: 'IMPOSTAZIONE',
  CALCOLO: 'CALCOLO'
};

export const ERROR_TAG_META = {
  IPOTESI: {
    id: ERROR_TAGS.IPOTESI,
    label: 'Ipotesi',
    tip: 'Verifica sempre ipotesi e condizioni al contorno prima di applicare la formula.'
  },
  SEGNO: {
    id: ERROR_TAGS.SEGNO,
    label: 'Segno / Verso',
    tip: 'Controlla convenzione assi, versori e segni in derivate o momenti.'
  },
  UNITA: {
    id: ERROR_TAGS.UNITA,
    label: 'Unità SI',
    tip: 'Uniforma subito tutte le grandezze in unità SI (Pa, kg, m, s, rad).'
  },
  IMPOSTAZIONE: {
    id: ERROR_TAGS.IMPOSTAZIONE,
    label: 'Impostazione',
    tip: 'Disegna schema di corpo libero / volume di controllo prima dei conti.'
  },
  CALCOLO: {
    id: ERROR_TAGS.CALCOLO,
    label: 'Calcolo',
    tip: 'Ricontrolla passaggi algebrici e ordini di grandezza a fine esercizio.'
  }
};

export const ERROR_TAG_LIST = Object.values(ERROR_TAG_META);

/** Raccoglie tutte le note "Da ricordare all'esame" di una materia. */
export function collectMateriaReminders(materia) {
  if (!materia || !Array.isArray(materia.sfide)) return [];
  const items = [];
  materia.sfide.forEach((s) => {
    if (!s || !Array.isArray(s.examReminders)) return;
    s.examReminders.forEach((r) => {
      if (!r || !r.text) return;
      items.push({
        id: r.id,
        text: r.text,
        createdAt: r.createdAt || '',
        pinned: r.pinned === true,
        done: r.done === true,
        sfidaId: s.id,
        sfidaNome: s.nome || 'Argomento',
        parentId: s.parentId || null
      });
    });
  });

  return items.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
}

/** Aggrega gli errori taggati nelle sessioni di esercizi di una materia. */
export function computeMateriaErrorStats(materia) {
  const counts = {};
  ERROR_TAG_LIST.forEach((t) => {
    counts[t.id] = 0;
  });

  let totalFatti = 0;
  let totalCorretti = 0;
  let totalErrorLogs = 0;

  if (materia && Array.isArray(materia.sfide)) {
    materia.sfide.forEach((s) => {
      if (!s || !Array.isArray(s.esercizi)) return;
      s.esercizi.forEach((e) => {
        if (!e) return;
        const f = Math.max(0, Math.round(Number(e.fatti) || 0));
        const c = Math.min(f, Math.max(0, Math.round(Number(e.corretti) || 0)));
        totalFatti += f;
        totalCorretti += c;
        if (Array.isArray(e.errorTags) && e.errorTags.length > 0) {
          totalErrorLogs += 1;
          e.errorTags.forEach((tag) => {
            if (counts[tag] !== undefined) counts[tag] += 1;
          });
        }
      });
    });
  }

  const topErrors = ERROR_TAG_LIST.map((m) => ({ ...m, count: counts[m.id] || 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);

  const accuracyPct = totalFatti > 0 ? Math.round((totalCorretti / totalFatti) * 100) : null;

  return {
    totalFatti,
    totalCorretti,
    totalErrori: Math.max(0, totalFatti - totalCorretti),
    accuracyPct,
    totalErrorLogs,
    topErrors
  };
}

/** Costruisce la Checklist Pre-Scritto da errori ricorrenti e promemoria attivi. */
export function buildPreExamChecklist(materia) {
  const errorStats = computeMateriaErrorStats(materia);
  const reminders = collectMateriaReminders(materia).filter((r) => !r.done);
  const pinnedReminders = reminders.filter((r) => r.pinned);
  const activeReminders = (pinnedReminders.length > 0 ? pinnedReminders : reminders).slice(0, 6);

  return {
    topErrors: errorStats.topErrors.slice(0, 3),
    reminders: activeReminders,
    activeReminderCount: reminders.length,
    totalFatti: errorStats.totalFatti,
    accuracyPct: errorStats.accuracyPct
  };
}
