// =====================================================================
// ArachnoForge — src/pages/quadrant-hub/ExerciseGymPanel.jsx (V60)
// Palestra Esercizi & Checklist Pre-Esame 48h per una materia:
//  - 4 livelli di autonomia 1-tap (Bloccato / Con aiuto / Autonomo / Sotto tempo)
//  - Contatore esercizi svolti + filtro rapidità
//  - Checklist automatica 48h con esportazione Markdown (GoodNotes)
// =====================================================================
import React, { useMemo, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import {
  AUTONOMY_ORDER,
  AUTONOMY_META,
  computeExerciseGymSummary,
  buildPreExam48hChecklist,
  formatPreExamChecklistMarkdown
} from '../../utils/exerciseGym.js';
import { goTo, ROUTES } from '../../hooks/useArachnoForgeRouter.js';
import { CARD, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BTN_SM, INPUT_SM } from '../../utils/designSystem.js';

export default function ExerciseGymPanel({
  materia,
  onUpsertExerciseType,
  onDeleteExerciseType,
  onCopySuccess
}) {
  const [filterAutonomy, setFilterAutonomy] = useState('ALL');
  const [newName, setNewName] = useState('');
  const [newSfidaId, setNewSfidaId] = useState('');
  const [copied, setCopied] = useState(false);

  const sfide = useMemo(() => (Array.isArray(materia?.sfide) ? materia.sfide.filter(Boolean) : []), [materia?.sfide]);
  const sfidaOptions = useMemo(
    () => sfide.map((s) => ({ value: s.id, label: s.nome || 'Argomento' })),
    [sfide]
  );

  const summary = useMemo(() => computeExerciseGymSummary(materia), [materia]);
  const checklist = useMemo(() => buildPreExam48hChecklist(materia), [materia]);

  const effectiveSfidaId = useMemo(() => {
    if (newSfidaId && sfide.some((s) => s.id === newSfidaId)) return newSfidaId;
    return sfide[0]?.id || '';
  }, [newSfidaId, sfide]);

  const filteredItems = useMemo(() => {
    if (filterAutonomy === 'ALL') return summary.items;
    return summary.items.filter((item) => item.autonomy === filterAutonomy);
  }, [summary.items, filterAutonomy]);

  const handleAdd = (e) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName || !effectiveSfidaId || !onUpsertExerciseType) return;
    onUpsertExerciseType(materia.id, effectiveSfidaId, {
      name: cleanName,
      autonomy: 'BLOCKED',
      count: 0
    });
    setNewName('');
  };

  const handleCopyMarkdown = async () => {
    const md = formatPreExamChecklistMarkdown(materia, checklist);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      onCopySuccess?.('Checklist Pre-Esame 48h copiata negli appunti.');
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      onCopySuccess?.('Impossibile copiare automaticamente: seleziona dal browser.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Riepilogo padronanza */}
      <section className={`${CARD} space-y-4`} aria-label="Riepilogo Palestra Esercizi">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="ds-eyebrow text-secondary">Palestra Esercizi</p>
            <h3 className="text-lg font-bold text-white mt-0.5">
              Padronanza pratica: <span className="ds-num text-secondary">{summary.masteryPct}%</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Traccia ogni tipologia d’esercizio fino a risolverla in autonomia sotto tempo d’esame.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => goTo(ROUTES.BOSS_FIGHT)} className={`${BTN_SECONDARY} ${BTN_SM}`}>
              <Icon name="crosshair" className="w-3.5 h-3.5" />
              Simula Esame
            </button>
          </div>
        </div>

        {/* Barra distribuzione 4 livelli */}
        {summary.total > 0 && (
          <div className="space-y-2">
            <div className="flex h-2 w-full rounded-full overflow-hidden bg-[var(--af-track)] gap-px" aria-hidden="true">
              {AUTONOMY_ORDER.map((lvl) => {
                const count = summary.byAutonomy[lvl] || 0;
                if (count === 0) return null;
                return (
                  <span
                    key={lvl}
                    className={`h-full ${AUTONOMY_META[lvl].bar}`}
                    style={{ width: `${(count / summary.total) * 100}%` }}
                    title={`${AUTONOMY_META[lvl].label}: ${count}`}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterAutonomy('ALL')}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  filterAutonomy === 'ALL' ? 'border-secondary bg-secondary/15 text-white' : 'border-line text-slate-400 hover:border-line-strong'
                }`}
              >
                Tutte ({summary.total})
              </button>
              {AUTONOMY_ORDER.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setFilterAutonomy(lvl)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ds-num ${
                    filterAutonomy === lvl ? AUTONOMY_META[lvl].pillActive : 'border-line text-slate-400 hover:border-line-strong'
                  }`}
                >
                  {AUTONOMY_META[lvl].label} ({summary.byAutonomy[lvl] || 0})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Aggiunta rapida tipologia */}
        {sfide.length > 0 ? (
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_200px_auto] gap-2 pt-2 border-t border-line">
            <input
              type="text"
              maxLength={120}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nuova tipologia (es. Bilancio qdm in volume di controllo)"
              className={INPUT_SM}
              aria-label="Nome tipologia esercizio"
            />
            <Dropdown
              value={effectiveSfidaId}
              onChange={setNewSfidaId}
              options={sfidaOptions}
              ariaLabel="Argomento associato"
            />
            <button type="submit" disabled={!newName.trim()} className={`${BTN_PRIMARY} ${BTN_SM}`}>
              <Icon name="plus" className="w-3.5 h-3.5" />
              Aggiungi
            </button>
          </form>
        ) : (
          <p className="text-xs text-slate-500 pt-2 border-t border-line">
            Aggiungi almeno un argomento nello Skill Tree per tracciare le tipologie di esercizi.
          </p>
        )}
      </section>

      {/* Lista tipologie */}
      {filteredItems.length > 0 && (
        <section className={`${CARD} space-y-2.5`} aria-label="Tipologie di esercizi">
          {filteredItems.map((item) => (
            <div
              key={`${item.sfidaId}-${item.id}`}
              className="rounded-xl border border-line bg-surface px-3.5 py-3 flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white break-words">{item.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {item.sfidaNome} · <span className="ds-num">{item.count} {item.count === 1 ? 'svolto' : 'svolti'}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpsertExerciseType?.(materia.id, item.sfidaId, {
                        id: item.id,
                        countDelta: 1
                      })
                    }
                    className={`${BTN_GHOST} ${BTN_SM} !text-[11px] ds-num`}
                    title="Registra un esercizio svolto"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteExerciseType?.(materia.id, item.sfidaId, item.id)}
                    className="ds-icon-btn !w-7 !h-7 text-slate-500 hover:text-primary"
                    aria-label={`Elimina ${item.name}`}
                  >
                    <Icon name="trash" className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Livello autonomia per ${item.name}`}>
                {AUTONOMY_ORDER.map((lvl) => {
                  const active = item.autonomy === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onUpsertExerciseType?.(materia.id, item.sfidaId, {
                          id: item.id,
                          autonomy: lvl
                        })
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active ? AUTONOMY_META[lvl].pillActive : 'border-line text-slate-400 hover:border-line-strong hover:text-slate-200'
                      }`}
                    >
                      {AUTONOMY_META[lvl].label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Checklist Pre-Esame 48h */}
      <section className={`${CARD} space-y-3`} aria-label="Checklist Pre-Esame 48h">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="ds-eyebrow text-accent">Ultimi 2 giorni</p>
            <h3 className="text-base font-bold text-white">Checklist Pre-Esame 48h</h3>
          </div>
          <button type="button" onClick={handleCopyMarkdown} className={`${BTN_SECONDARY} ${BTN_SM}`}>
            <Icon name={copied ? 'check' : 'copy'} className="w-3.5 h-3.5" />
            {copied ? 'Copiata' : 'Copia Markdown'}
          </button>
        </div>

        {checklist.weakTypes.length === 0 && checklist.topErrors.length === 0 && checklist.reminders.length === 0 ? (
          <p className="text-xs text-slate-500">
            Appena registri tipologie bloccate/con aiuto, tag errore o note d’esame, questa checklist si compila da sola per le ultime 48 ore.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {checklist.weakTypes.length > 0 && (
              <div className="ds-well p-3 space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-primary font-semibold">Tipologie critiche</p>
                <ul className="space-y-1 text-xs text-slate-200">
                  {checklist.weakTypes.map((wt) => (
                    <li key={`${wt.sfidaId}-${wt.id}`} className="flex items-center justify-between gap-2">
                      <span className="truncate">{wt.name}</span>
                      <span className={AUTONOMY_META[wt.autonomy].badge}>{AUTONOMY_META[wt.autonomy].shortLabel}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {checklist.topErrors.length > 0 && (
              <div className="ds-well p-3 space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.12em] text-accent font-semibold">Errori ricorrenti</p>
                <ul className="space-y-1 text-xs text-slate-200">
                  {checklist.topErrors.map((err) => (
                    <li key={err.id} className="space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{err.label}</span>
                        <span className="ds-badge ds-badge-amber ds-num">{err.count}x</span>
                      </div>
                      <p className="text-[11px] text-slate-400">{err.tip}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {checklist.reminders.length > 0 && (
              <div className="ds-well p-3 space-y-1.5 md:col-span-2">
                <p className="text-[11px] uppercase tracking-[0.12em] text-secondary font-semibold">Note d’esame fissate</p>
                <ul className="space-y-1 text-xs text-slate-200">
                  {checklist.reminders.map((rem) => (
                    <li key={rem.id} className="flex items-start gap-2">
                      <Icon name="pin" className="w-3 h-3 text-accent mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        {rem.text} <span className="text-slate-500">({rem.sfidaNome})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
