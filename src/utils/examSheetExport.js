import { buildPreExamChecklist } from './errorNotebook.js';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Estrae le righe chiave della sezione "## Formulario" dagli appunti dei nodi
 * di una materia (per includerle nella scheda riassuntiva pre-esame).
 */
function extractFormulaHighlights(materia) {
  const sfide = Array.isArray(materia?.sfide) ? materia.sfide : [];
  const out = [];
  sfide.forEach((s) => {
    if (!s || !s.note) return;
    const match = String(s.note).match(/##\s*Formulario[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i);
    if (!match) return;
    const lines = match[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('<!--'));
    if (lines.length > 0) {
      out.push({ sfidaNome: s.nome || 'Argomento', lines: lines.slice(0, 8) });
    }
  });
  return out;
}

/**
 * Costruisce il "Foglio Pre-Esame" in Markdown (pronto per copia rapida,
 * Notion, Obsidian o GoodNotes).
 */
export function buildPreExamSheetMarkdown(materia, checklistInput = null) {
  if (!materia) return '';
  const checklist = checklistInput || buildPreExamChecklist(materia);
  const activeReminders = checklist.reminders.filter((r) => !r.done);
  const formulas = extractFormulaHighlights(materia);
  const lines = [`# Foglio Pre-Esame — ${materia.nome || 'Materia'}`, ''];

  const meta = [];
  if (materia.examDate) meta.push(`Appello: ${materia.examDate}`);
  if (checklist.totalFatti > 0) meta.push(`Esercizi: ${checklist.accuracyPct}% corretti su ${checklist.totalFatti}`);
  if (meta.length > 0) lines.push(meta.join(' · '), '');

  if (checklist.topErrors.length > 0) {
    lines.push('## Errori ricorrenti da evitare');
    checklist.topErrors.forEach((e) => {
      lines.push(`- **${e.label}** (×${e.count})${e.tip ? ` — ${e.tip}` : ''}`);
    });
    lines.push('');
  }

  lines.push(`## Da ricordare all'esame (${activeReminders.length})`);
  if (activeReminders.length === 0) {
    lines.push('- Nessuna nota attiva salvata.');
  } else {
    activeReminders.forEach((r) => {
      lines.push(`- ${r.pinned ? '★ ' : ''}[${r.sfidaNome}] ${r.text}`);
    });
  }

  if (formulas.length > 0) {
    lines.push('', '## Estratto Formule dai Nodi');
    formulas.forEach((f) => {
      lines.push(`### ${f.sfidaNome}`);
      f.lines.forEach((l) => lines.push(l.startsWith('-') ? l : `- ${l}`));
    });
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Costruisce una pagina HTML autonoma pronta per la stampa / esportazione PDF
 * da desktop o iPad (Safari Condividi -> Stampa / PDF / GoodNotes).
 */
export function buildPreExamSheetHtml(materia, checklistInput = null) {
  if (!materia) return '<!doctype html><html><body></body></html>';
  const checklist = checklistInput || buildPreExamChecklist(materia);
  const activeReminders = checklist.reminders.filter((r) => !r.done);
  const formulas = extractFormulaHighlights(materia);

  const errorsHtml =
    checklist.topErrors.length > 0
      ? `<section><h2>Errori ricorrenti negli esercizi</h2><ul>${checklist.topErrors
          .map(
            (e) =>
              `<li><strong>${escapeHtml(e.label)}</strong> (×${e.count})${e.tip ? ` — <span class="muted">${escapeHtml(e.tip)}</span>` : ''}</li>`
          )
          .join('')}</ul></section>`
      : '';

  const remindersHtml =
    activeReminders.length > 0
      ? `<ul>${activeReminders
          .map(
            (r) =>
              `<li>${r.pinned ? '<span class="pin">★</span> ' : ''}<strong>${escapeHtml(r.sfidaNome)}:</strong> ${escapeHtml(r.text)}</li>`
          )
          .join('')}</ul>`
      : '<p class="muted">Nessun promemoria attivo.</p>';

  const formulasHtml =
    formulas.length > 0
      ? `<section><h2>Formule chiave dagli appunti</h2>${formulas
          .map(
            (f) =>
              `<div class="card"><h3>${escapeHtml(f.sfidaNome)}</h3><ul>${f.lines
                .map((l) => `<li><code>${escapeHtml(l.replace(/^-\s*/, ''))}</code></li>`)
                .join('')}</ul></div>`
          )
          .join('')}</section>`
      : '';

  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Foglio Pre-Esame — ${escapeHtml(materia.nome || 'Materia')}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; max-width: 820px; margin: 28px auto; padding: 0 20px; line-height: 1.5; }
  header { border-bottom: 2px solid #e5e7eb; padding-bottom: 12px; margin-bottom: 20px; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  .meta { font-size: 13px; color: #4b5563; margin: 0; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.06em; color: #1f2937; margin: 20px 0 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
  h3 { font-size: 14px; margin: 0 0 6px; color: #111827; }
  ul { margin: 0; padding-left: 18px; }
  li { margin-bottom: 6px; font-size: 14px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; background: #f3f4f6; padding: 2px 5px; border-radius: 4px; }
  .pin { color: #d97706; font-weight: 700; }
  .muted { color: #6b7280; font-size: 13px; }
  .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 14px; margin-bottom: 10px; break-inside: avoid; }
  @media print { body { margin: 0; padding: 12mm; } }
</style>
</head>
<body>
  <header>
    <h1>Foglio Pre-Esame · ${escapeHtml(materia.nome || 'Materia')}</h1>
    <p class="meta">${[
      materia.examDate ? `Appello: ${escapeHtml(materia.examDate)}` : '',
      checklist.totalFatti > 0 ? `Accuratezza esercizi: ${checklist.accuracyPct}% (${checklist.totalFatti} svolti)` : '',
      `${activeReminders.length} note attive`
    ]
      .filter(Boolean)
      .join(' · ')}</p>
  </header>
  ${errorsHtml}
  <section>
    <h2>Da ricordare all'esame</h2>
    ${remindersHtml}
  </section>
  ${formulasHtml}
</body>
</html>`;
}
