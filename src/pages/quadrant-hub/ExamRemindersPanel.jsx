import React, { useMemo, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import MathText from '../../components/MathText.jsx';
import { buildPreExamChecklist } from '../../utils/errorNotebook.js';
import { buildPreExamSheetHtml, buildPreExamSheetMarkdown } from '../../utils/examSheetExport.js';
import { BADGE, BTN_GHOST, BTN_SECONDARY, BTN_SM, CARD, INPUT_SM } from '../../utils/designSystem.js';

/**
 * V46 — Bacheca "Da ricordare all'esame & Quaderno Errori".
 * Raccoglie in un unico posto le note critiche salvate durante lo studio o
 * gli esercizi (per ogni argomento della materia) e i pattern d'errore più
 * frequenti negli esercizi svolti.
 */
export default function ExamRemindersPanel({
  materia,
  onSelectNode,
  onAddReminder,
  onTogglePin,
  onToggleDone,
  onDeleteReminder,
  onCreateAnkiCard = null
}) {
  const sfide = useMemo(() => (Array.isArray(materia?.sfide) ? materia.sfide : []), [materia]);
  const checklist = useMemo(() => buildPreExamChecklist(materia), [materia]);
  const [targetSfidaId, setTargetSfidaId] = useState(() => sfide[0]?.id || '');
  const [newText, setNewText] = useState('');
  const [newPinned, setNewPinned] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [copiedSheet, setCopiedSheet] = useState(false);

  const handleCopySheet = async () => {
    const md = buildPreExamSheetMarkdown(materia, checklist);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedSheet(true);
      window.setTimeout(() => setCopiedSheet(false), 2000);
    } catch {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `foglio-pre-esame-${(materia.nome || 'materia').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  const handlePrintSheet = () => {
    const html = buildPreExamSheetHtml(materia, checklist);
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      window.setTimeout(() => win.print(), 250);
      return;
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `foglio-pre-esame-${(materia.nome || 'materia').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const effectiveTargetId = useMemo(() => {
    if (sfide.some((s) => s.id === targetSfidaId)) return targetSfidaId;
    return sfide[0]?.id || '';
  }, [sfide, targetSfidaId]);

  const sfidaOptions = useMemo(() => sfide.map((s) => ({ value: s.id, label: s.nome })), [sfide]);
  const sfidaById = useMemo(() => new Map(sfide.map((s) => [s.id, s])), [sfide]);

  const visibleReminders = useMemo(
    () => (showDone ? checklist.reminders : checklist.reminders.filter((r) => !r.done)),
    [checklist.reminders, showDone]
  );

  const doneCount = checklist.reminders.length - checklist.activeReminderCount;

  const handleCreate = (e) => {
    e.preventDefault();
    const text = newText.trim();
    if (!text || !effectiveTargetId) return;
    onAddReminder(effectiveTargetId, text, newPinned);
    setNewText('');
  };

  return (
    <div className="space-y-4">
      {/* Riepilogo Quaderno Errori */}
      <div className={`${CARD} space-y-3`}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="ds-eyebrow flex items-center gap-1.5">
              <Icon name="alertTriangle" className="w-3.5 h-3.5 text-accent" />
              Checklist Pre-Scritto · {materia.nome}
            </p>
            <h3 className="text-base font-semibold text-white mt-1">Punti critici e trappole ricorrenti</h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`${BADGE.amber} ds-num`}>
              <Icon name="pin" className="w-3 h-3" />
              {checklist.activeReminderCount} {checklist.activeReminderCount === 1 ? 'promemoria attivo' : 'promemoria attivi'}
            </span>
            {checklist.totalFatti > 0 && (
              <span className={`${checklist.accuracyPct >= 75 ? BADGE.green : BADGE.cyan} ds-num`}>
                {checklist.accuracyPct}% accuratezza ({checklist.totalFatti} es.)
              </span>
            )}
            <button type="button" onClick={handleCopySheet} className={`${BTN_GHOST} ${BTN_SM}`}>
              <Icon name={copiedSheet ? 'check' : 'copy'} className="w-3.5 h-3.5" />
              {copiedSheet ? 'Copiato!' : 'Copia Markdown'}
            </button>
            <button type="button" onClick={handlePrintSheet} className={`${BTN_GHOST} ${BTN_SM}`}>
              <Icon name="download" className="w-3.5 h-3.5" />
              Stampa / PDF
            </button>
          </div>
        </div>

        {checklist.topErrors.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs text-slate-400">Errori più frequenti registrati negli esercizi:</p>
            <div className="flex flex-wrap gap-2">
              {checklist.topErrors.map((err) => (
                <div
                  key={err.id}
                  title={err.tip}
                  className="inline-flex items-center gap-2 rounded-lg border border-accent/30 bg-accent/[0.07] px-2.5 py-1.5 text-xs"
                >
                  <span className="font-semibold text-accent">{err.label}</span>
                  <span className="text-slate-300 ds-num">×{err.count}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Nessun pattern d’errore ancora classificato: quando registri esercizi con errori puoi taggare il motivo (ipotesi, segni, unità, impostazione, calcolo).
          </p>
        )}
      </div>

      {/* Aggiungi nota rapidamente */}
      {sfide.length > 0 && (
        <form onSubmit={handleCreate} className="ds-well p-3.5 space-y-2.5">
          <p className="ds-eyebrow flex items-center gap-1.5">
            <Icon name="pin" className="w-3.5 h-3.5 text-accent" />
            Nuova nota da ricordare all’esame
          </p>
          <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-2">
            <Dropdown
              value={effectiveTargetId}
              onChange={setTargetSfidaId}
              options={sfidaOptions}
              placeholder="Scegli argomento"
              ariaLabel="Argomento della nota"
            />
            <input
              type="text"
              maxLength={240}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Es. Controllare sempre le condizioni al contorno su Navier-Stokes…"
              className={INPUT_SM}
            />
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              aria-pressed={newPinned}
              onClick={() => setNewPinned((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                newPinned ? 'border-accent/50 bg-accent/10 text-accent font-medium' : 'border-line bg-panel text-slate-400'
              }`}
            >
              <Icon name="pin" className="w-3 h-3" />
              {newPinned ? 'Fissata in evidenza' : 'Nota normale'}
            </button>
            <button type="submit" disabled={!newText.trim() || !effectiveTargetId} className={`${BTN_SECONDARY} ${BTN_SM}`}>
              <Icon name="plus" className="w-3.5 h-3.5" />
              Salva promemoria
            </button>
          </div>
        </form>
      )}

      {/* Elenco note */}
      <div className={`${CARD} space-y-3`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-sm font-semibold text-white">
            Promemoria salvati ({visibleReminders.length})
          </p>
          {doneCount > 0 && (
            <button type="button" onClick={() => setShowDone((v) => !v)} className={`${BTN_GHOST} ${BTN_SM}`}>
              {showDone ? 'Nascondi spuntati' : `Mostra spuntati (${doneCount})`}
            </button>
          )}
        </div>

        {visibleReminders.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            {checklist.reminders.length === 0
              ? 'Nessuna nota d’esame salvata qui. Puoi aggiungerle dal form sopra, dagli esercizi, dal Debriefing o nella Modalità Focus Zen.'
              : 'Tutti i promemoria attivi sono stati spuntati!'}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {visibleReminders.map((rem) => {
              const targetNode = sfidaById.get(rem.sfidaId);
              return (
                <li key={rem.id} className="py-3 first:pt-1 last:pb-1 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {rem.pinned && !rem.done && (
                        <span className={`${BADGE.amber} !text-[10px] !py-0 !px-1.5`}>Fissata</span>
                      )}
                      {targetNode && (
                        <button
                          type="button"
                          onClick={() => onSelectNode?.(targetNode)}
                          className="text-xs font-medium text-secondary hover:underline truncate max-w-full text-left"
                        >
                          {rem.sfidaNome}
                        </button>
                      )}
                    </div>
                    <div className={`text-sm leading-relaxed ${rem.done ? 'line-through text-slate-500' : 'text-slate-100'}`}>
                      <MathText text={rem.text} />
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onCreateAnkiCard && (
                      <button
                        type="button"
                        onClick={() => onCreateAnkiCard(rem, targetNode)}
                        title="Invia come carta Anki"
                        aria-label="Invia come carta Anki"
                        className="ds-icon-btn hover:!text-secondary"
                      >
                        <Icon name="layers" className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onTogglePin(rem.sfidaId, rem.id)}
                      title={rem.pinned ? 'Togli evidenza' : 'Fissa in evidenza'}
                      aria-label={rem.pinned ? 'Togli evidenza' : 'Fissa in evidenza'}
                      className={`ds-icon-btn ${rem.pinned ? '!text-accent' : ''}`}
                    >
                      <Icon name="pin" className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleDone(rem.sfidaId, rem.id)}
                      title={rem.done ? 'Riapri nota' : 'Segna come padroneggiata'}
                      aria-label={rem.done ? 'Riapri nota' : 'Segna come padroneggiata'}
                      className={`ds-icon-btn ${rem.done ? '!text-emerald-300' : ''}`}
                    >
                      <Icon name="check" className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(rem.sfidaId, rem.id)}
                      title="Elimina nota"
                      aria-label="Elimina nota"
                      className="ds-icon-btn hover:!text-primary"
                    >
                      <Icon name="trash" className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
