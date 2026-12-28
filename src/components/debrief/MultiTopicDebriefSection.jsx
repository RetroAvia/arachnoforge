import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { WORK_MODE, WORK_MODE_META, nodeWorkBreakdown } from '../../utils/sintesiEngine.js';
import { REVIEW_RATING_META, previewReviewIntervals, reviewLoadByDate } from '../../utils/spiderSense.js';
import { planningExamDate } from '../../utils/appelli.js';
import { todayDateOnlyKey } from '../../utils/dateUtils.js';
import { INPUT_SM } from '../../utils/designSystem.js';
import { RECALL_ORDER, intero, giorniLabel } from './debriefHelpers.js';

/**
 * Ripartizione multi-argomento nel Debriefing: consente di assegnare minuti,
 * modalità di lavoro, pagine/esercizi/voto di ripasso e chiusura per ciascun nodo.
 */
function MultiTopicDebriefSection({
  minutes,
  submitting,
  multiTopicNodes,
  multiTopicIds,
  multiMinutes,
  setMultiMinutes,
  multiModes,
  setMultiModes,
  multiPages,
  setMultiPages,
  multiFontePages,
  setMultiFontePages,
  multiExDone,
  setMultiExDone,
  multiExOk,
  setMultiExOk,
  multiRecall,
  setMultiRecall,
  multiComplete,
  setMultiComplete,
  multiMinutesSum,
  rebalanceMultiMinutes,
  removeTopicFromMulti,
  multiAvailableToAdd,
  multiPickerOpen,
  setMultiPickerOpen,
  addTopicToMulti,
  calibration,
  materia,
  sfideMateria
}) {
  return (
    <div className="ds-well p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="ds-eyebrow flex items-center gap-1.5">
          <Icon name="layers" className="w-3.5 h-3.5 text-secondary" />
          Ripartizione sessione (aggiorna K.A.R.E.N.)
        </p>
        <div className="flex items-center gap-2 text-xs">
          <span className={`ds-num font-semibold ${multiMinutesSum === minutes ? 'text-emerald-300' : 'text-accent'}`}>
            {multiMinutesSum}/{minutes} min
          </span>
          {multiMinutesSum !== minutes && (
            <button
              type="button"
              disabled={submitting}
              onClick={rebalanceMultiMinutes}
              className="rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/20 transition-colors"
            >
              Ribilancia
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2.5 max-h-[340px] overflow-y-auto af-scroll pr-1">
        {multiTopicNodes.map((n) => {
          const nMode = multiModes[n.id] || WORK_MODE.STUDIO;
          const nCompleted = n.status === 'COMPLETED';
          const nBreak = nodeWorkBreakdown(n, calibration, { materiaId: materia?.id || null });
          const nModes = nCompleted ? [WORK_MODE.RIPASSO, WORK_MODE.ESERCIZI] : [WORK_MODE.STUDIO, WORK_MODE.SINTESI, WORK_MODE.ESERCIZI];
          const nOggiPag = intero(multiPages[n.id]);
          const nRestano = nBreak.pagineStudioResidue;
          const nCanClose = !nCompleted && nMode !== WORK_MODE.RIPASSO;
          const nMissingRecall = nMode === WORK_MODE.RIPASSO && nCompleted && !multiRecall[n.id];
          const nAnteprima =
            nMode === WORK_MODE.RIPASSO && nCompleted
              ? (() => {
                  try {
                    return previewReviewIntervals(n, planningExamDate(materia), {
                      todayKey: todayDateOnlyKey(),
                      load: reviewLoadByDate(sfideMateria, n.id)
                    });
                  } catch {
                    return null;
                  }
                })()
              : null;

          return (
            <div
              key={n.id}
              className={`rounded-xl border p-3 space-y-2.5 bg-panel transition-colors ${
                nMissingRecall ? 'border-accent/50' : 'border-line'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5 flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-100 leading-snug break-words">{n.nome}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 ds-num">
                    {nCompleted
                      ? 'Completato · ripasso Spider-Sense'
                      : nBreak.pagineStudioTarget > 0
                      ? `${nBreak.pagineStudiate}/${nBreak.pagineStudioTarget} pag. studiate`
                      : 'Senza pagine assegnate'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={minutes}
                    step={1}
                    inputMode="numeric"
                    value={multiMinutes[n.id] ?? '0'}
                    disabled={submitting}
                    aria-label={`Minuti dedicati a ${n.nome}`}
                    onChange={(e) => setMultiMinutes((prev) => ({ ...prev, [n.id]: e.target.value }))}
                    className={`${INPUT_SM} !w-16 text-right ds-num`}
                  />
                  <span className="text-xs text-slate-500">min</span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => removeTopicFromMulti(n.id)}
                    aria-label={`Rimuovi ${n.nome}`}
                    className="ds-icon-btn !w-7 !h-7 hover:!text-primary"
                    title={multiTopicIds.length <= 2 ? 'Torna a singolo argomento' : 'Rimuovi argomento'}
                  >
                    <Icon name="close" className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {nModes.map((m) => {
                  const meta = WORK_MODE_META[m];
                  const active = nMode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={submitting}
                      onClick={() => setMultiModes((prev) => ({ ...prev, [n.id]: m }))}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                        active ? `${meta.border} ${meta.bg} ${meta.color}` : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon name={meta.icon} className="w-3 h-3" />
                      {meta.label}
                    </button>
                  );
                })}
                {nCanClose && (
                  <button
                    type="button"
                    disabled={submitting}
                    aria-pressed={!!multiComplete[n.id]}
                    onClick={() => setMultiComplete((prev) => ({ ...prev, [n.id]: !prev[n.id] }))}
                    className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      multiComplete[n.id]
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon name="check" className="w-3 h-3" />
                    {multiComplete[n.id] ? 'Chiude & avvia FSRS' : 'Chiudi nodo'}
                  </button>
                )}
              </div>

              {nMode === WORK_MODE.STUDIO && (
                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                  <span className="text-xs text-slate-400">Pagine studiate oggi</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <input
                      type="number"
                      min={0}
                      max={nRestano > 0 ? nRestano : undefined}
                      step={1}
                      inputMode="numeric"
                      value={multiPages[n.id] ?? ''}
                      placeholder="0"
                      disabled={submitting || (nBreak.pagineStudioTarget > 0 && nRestano === 0)}
                      aria-label={`Pagine studiate su ${n.nome}`}
                      onChange={(e) => {
                        const v = e.target.value;
                        const pg = intero(v);
                        setMultiPages((prev) => ({ ...prev, [n.id]: v }));
                        if (nBreak.pagineStudioTarget > 0 && nRestano > 0 && pg >= nRestano) {
                          setMultiComplete((prev) => ({ ...prev, [n.id]: true }));
                        }
                      }}
                      className={`${INPUT_SM} !w-16 text-right ds-num`}
                    />
                    {nRestano > 0 && (
                      <>
                        {[1, 2].filter((st) => st < nRestano).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              const nextV = Math.min(nRestano, nOggiPag + st);
                              setMultiPages((prev) => ({ ...prev, [n.id]: String(nextV) }));
                              if (nextV >= nRestano) setMultiComplete((prev) => ({ ...prev, [n.id]: true }));
                            }}
                            className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-slate-300 hover:border-secondary/60 hover:text-secondary ds-num"
                          >
                            +{st}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setMultiPages((prev) => ({ ...prev, [n.id]: String(nRestano) }));
                            setMultiComplete((prev) => ({ ...prev, [n.id]: true }));
                          }}
                          className="rounded-md border border-secondary/40 bg-secondary/10 px-2 py-1 text-[11px] font-medium text-secondary hover:bg-secondary/20 ds-num"
                        >
                          Tutte ({nRestano})
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {nMode === WORK_MODE.SINTESI && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-slate-400">Pagine di fonte snellite</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={multiFontePages[n.id] ?? ''}
                    placeholder="0"
                    disabled={submitting}
                    aria-label={`Pagine di fonte snellite su ${n.nome}`}
                    onChange={(e) => setMultiFontePages((prev) => ({ ...prev, [n.id]: e.target.value }))}
                    className={`${INPUT_SM} !w-20 text-right ds-num`}
                  />
                </div>
              )}

              {nMode === WORK_MODE.ESERCIZI && (
                <div className="flex items-center gap-3 flex-wrap pt-0.5">
                  <label className="flex items-center gap-1.5 text-xs text-slate-400">
                    Svolti
                    <input
                      type="number"
                      min={0}
                      max={200}
                      step={1}
                      inputMode="numeric"
                      value={multiExDone[n.id] ?? ''}
                      placeholder="0"
                      disabled={submitting}
                      onChange={(e) => setMultiExDone((prev) => ({ ...prev, [n.id]: e.target.value }))}
                      className={`${INPUT_SM} !w-16 text-right ds-num`}
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-400">
                    Corretti
                    <input
                      type="number"
                      min={0}
                      max={intero(multiExDone[n.id]) || 200}
                      step={1}
                      inputMode="numeric"
                      value={multiExOk[n.id] ?? ''}
                      placeholder="0"
                      disabled={submitting || intero(multiExDone[n.id]) === 0}
                      onChange={(e) => setMultiExOk((prev) => ({ ...prev, [n.id]: e.target.value }))}
                      className={`${INPUT_SM} !w-16 text-right ds-num`}
                    />
                  </label>
                </div>
              )}

              {nMode === WORK_MODE.RIPASSO && nCompleted && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="radiogroup" aria-label={`Quanto ricordavi di ${n.nome}`}>
                    {RECALL_ORDER.map((r) => {
                      const meta = REVIEW_RATING_META[r];
                      const attivo = multiRecall[n.id] === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={attivo}
                          disabled={submitting}
                          onClick={() => setMultiRecall((prev) => ({ ...prev, [n.id]: r }))}
                          className={`rounded-lg border px-2 py-1.5 text-left transition-colors disabled:opacity-40 ${
                            attivo ? `${meta.border} bg-white/[0.06]` : 'border-line bg-surface hover:border-line-strong'
                          }`}
                        >
                          <span className={`block text-[11px] font-semibold ${attivo ? meta.color : 'text-slate-200'}`}>{meta.label}</span>
                          {nAnteprima?.[r] != null && (
                            <span className="block text-[10px] text-slate-500 ds-num">{giorniLabel(nAnteprima[r])}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {nMissingRecall && (
                    <p className="text-[11px] text-accent">Seleziona quanto ricordavi per aggiornare lo Spider-Sense.</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {multiAvailableToAdd.length > 0 && (
        <div className="space-y-2">
          {!multiPickerOpen ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setMultiPickerOpen(true)}
              className="ds-btn ds-btn-ghost ds-btn-sm"
            >
              <Icon name="plusCircle" className="w-3.5 h-3.5 text-secondary" />
              Aggiungi un altro argomento
            </button>
          ) : (
            <div className="rounded-lg border border-line bg-panel p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">Scegli argomento da aggiungere</span>
                <button type="button" onClick={() => setMultiPickerOpen(false)} className="ds-icon-btn !w-6 !h-6">
                  <Icon name="close" className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto af-scroll">
                {multiAvailableToAdd.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => addTopicToMulti(s.id)}
                    className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-slate-200 hover:border-secondary/60 hover:text-secondary transition-colors"
                  >
                    {s.nome}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(MultiTopicDebriefSection);
