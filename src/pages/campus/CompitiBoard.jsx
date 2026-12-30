import React, { useMemo, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { useArachnoForge } from '../../context/ArachnoForgeContext.jsx';
import { goTo, ROUTES } from '../../hooks/useArachnoForgeRouter.js';
import { CARD, INPUT, BTN_PRIMARY, BTN_GHOST, BADGE } from '../../utils/designSystem.js';

/**
 * V56 — Bacheca Compiti & Esercizi importata da Notion e integrata in Campus.
 */
export default function CompitiBoard() {
  const { state, actions, pushToast } = useArachnoForge();
  const [statusFilter, setStatusFilter] = useState('todo');
  const [materiaFilter, setMateriaFilter] = useState('all');
  const [title, setTitle] = useState('');
  const [materiaLabel, setMateriaLabel] = useState('Analisi Matematica');
  const [dueDate, setDueDate] = useState('');

  const compiti = useMemo(() => (Array.isArray(state?.compiti) ? state.compiti : []), [state?.compiti]);

  const materieOptions = useMemo(() => {
    const set = new Set([
      'Analisi Matematica',
      'Meccanica del Volo & Costruzioni',
      'Disegno Tecnico Industriale',
      ...compiti.map((c) => c.materiaLabel).filter(Boolean),
    ]);
    return [...set];
  }, [compiti]);

  const filtered = useMemo(() => {
    return compiti.filter((c) => {
      if (statusFilter === 'todo' && c.done) return false;
      if (statusFilter === 'done' && !c.done) return false;
      if (materiaFilter !== 'all' && c.materiaLabel !== materiaFilter) return false;
      return true;
    });
  }, [compiti, statusFilter, materiaFilter]);

  const openCount = compiti.filter((c) => !c.done).length;
  const doneCount = compiti.filter((c) => c.done).length;

  const handleAdd = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    actions.addCompito({
      title: title.trim(),
      materiaLabel: materiaLabel.trim() || 'Generale',
      dueDate,
      done: false,
    });
    setTitle('');
    setDueDate('');
    pushToast('Esercizio aggiunto in bacheca', 'success');
  };

  return (
    <section className={`${CARD} space-y-4`} aria-label="Compiti ed esercizi">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <span className="ds-icon-tile text-secondary">
            <Icon name="check" className="w-[18px] h-[18px]" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-white">Compiti & Esercizi</h2>
            <p className="text-[13px] text-slate-400">
              {openCount} da fare · {doneCount} completati · importati dal piano Notion
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('af:open-formulary'))}
          className={`${BTN_GHOST} !py-1.5 !px-3 !text-xs`}
        >
          <Icon name="book" className="w-3.5 h-3.5 text-secondary" />
          Formulario KaTeX
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'todo', label: `Da fare (${openCount})` },
            { id: 'done', label: `Completati (${doneCount})` },
            { id: 'all', label: `Tutti (${compiti.length})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                statusFilter === f.id
                  ? 'border-secondary/60 bg-secondary/15 text-secondary'
                  : 'border-line bg-surface/60 text-slate-400 hover:border-line-strong'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <select
          value={materiaFilter}
          onChange={(e) => setMateriaFilter(e.target.value)}
          className={`${INPUT} !w-auto !py-1 !text-xs`}
          aria-label="Filtra per materia"
        >
          <option value="all">Tutte le materie</option>
          {materieOptions.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-[1fr_200px_140px_auto] gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nuovo esercizio o consegna…"
          className={INPUT}
        />
        <select
          value={materiaLabel}
          onChange={(e) => setMateriaLabel(e.target.value)}
          className={INPUT}
          aria-label="Materia"
        >
          {materieOptions.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className={INPUT}
          aria-label="Scadenza"
        />
        <button type="submit" className={BTN_PRIMARY}>
          <Icon name="plus" className="w-4 h-4" />
          Aggiungi
        </button>
      </form>

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-500 rounded-xl border border-line bg-surface/50 px-4 py-5 text-center">
          Nessun esercizio in questa vista.
        </p>
      ) : (
        <ul className="space-y-2">
          {filtered.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-3 rounded-xl border border-line bg-surface/65 px-3.5 py-2.5 transition-colors hover:border-line-strong"
            >
              <button
                type="button"
                onClick={() => actions.toggleCompito(c.id)}
                aria-label={c.done ? 'Segna da fare' : 'Segna completato'}
                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  c.done
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/25 hover:border-secondary'
                }`}
              >
                {c.done && <Icon name="check" className="w-3.5 h-3.5" />}
              </button>

              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium ${c.done ? 'line-through text-slate-500' : 'text-slate-100'}`}>
                  {c.title}
                </p>
                <div className="flex items-center gap-2 flex-wrap mt-0.5">
                  <span className={BADGE.slate}>{c.materiaLabel}</span>
                  {c.dueDate && <span className="text-[11px] font-mono text-accent">{c.dueDate}</span>}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!c.done && (
                  <button
                    type="button"
                    onClick={() => goTo(ROUTES.MISSION_CONTROL)}
                    className="ds-btn ds-btn-ghost ds-btn-sm"
                    title="Vai al Tactical Timer"
                  >
                    <Icon name="play" className="w-3.5 h-3.5 text-secondary" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => actions.deleteCompito(c.id)}
                  className="ds-icon-btn hover:!text-primary"
                  aria-label="Elimina esercizio"
                >
                  <Icon name="trash" className="w-3.5 h-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
